// Marcapaginapp · función «notify» (Supabase Edge Functions)
// La web la llama justo después de enviar un mensaje. Comprueba que el mensaje es de quien llama
// y avisa a quien lo recibe:
//  1. Notificación en sus móviles/ordenadores donde haya activado los avisos (Web Push).
//  2. Si no tiene ninguno activo, un correo, solo con el primer mensaje sin leer de esa persona
//     (si te escriben cinco seguidos, llega un solo correo) y si no ha desactivado los correos.
// La notificación lleva quién escribe y el principio del mensaje, cifrados para ese dispositivo (RFC 8291),
// y al tocarla abre la app en Mensajes.
// Además, action «broadcast» (solo administradores): aviso a todos, p. ej. «Hay una versión nueva».
// Secretos necesarios para el correo (Edge Functions → Secrets): GMAIL_USER y GMAIL_APP_PASSWORD.
// Y para la app nativa de Android (Firebase): FCM_SERVICE_ACCOUNT (JSON de la cuenta de servicio de Firebase).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts';

const APP = 'https://marcapaginapp.pages.dev';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const b64u = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

// Clave de las notificaciones (VAPID): se crea sola la primera vez y se guarda en app_keys,
// una tabla que nadie puede leer desde la web.
let vapid: { priv: CryptoKey; pub: string } | null = null;
async function getVapid() {
  if (vapid) return vapid;
  const read = async () => (await admin.from('app_keys').select('value').eq('name', 'vapid').maybeSingle()).data?.value;
  let jwk = await read();
  if (!jwk) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
    const { error } = await admin.from('app_keys').insert({ name: 'vapid', value: jwk });
    if (error) jwk = await read(); // otra llamada la creó a la vez
  }
  const priv = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const pubKey = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify']);
  vapid = { priv, pub: b64u(await crypto.subtle.exportKey('raw', pubKey)) };
  return vapid;
}

// Cifrado del contenido del aviso (RFC 8291, «aes128gcm»): solo el dispositivo de destino puede leerlo,
// ni el servicio de notificaciones (Google, Mozilla, Apple) ve el texto.
const fromB64u = (s: string) => {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s + '='.repeat((4 - s.length % 4) % 4)), (c) => c.charCodeAt(0));
};
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const txt = (s: string) => new TextEncoder().encode(s);
async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}
async function encryptPayload(p256dh: string, auth: string, data: unknown) {
  const uaPub = fromB64u(p256dh), authSecret = fromB64u(auth);
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(authSecret, shared, cat(txt('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, txt('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, txt('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const plain = cat(txt(JSON.stringify(data)), new Uint8Array([2])); // 2 = último (y único) bloque
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, plain));
  const rs = new Uint8Array([0, 0, 16, 0]); // tamaño de bloque 4096
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

// App nativa de Android: los avisos van por Firebase Cloud Messaging (dispositivos guardados como «fcm:<código>»).
// Usa la cuenta de servicio de Firebase, guardada como secreto FCM_SERVICE_ACCOUNT (el JSON completo).
let fcmAuth: { token: string; exp: number; project: string } | null = null;
async function fcmAccess() {
  if (fcmAuth && fcmAuth.exp > Date.now() + 60_000) return fcmAuth;
  const raw = Deno.env.get('FCM_SERVICE_ACCOUNT');
  if (!raw) return null;
  const sa = JSON.parse(raw);
  const now = Math.floor(Date.now() / 1000);
  const enc = (o: unknown) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const unsigned = enc({ alg: 'RS256', typ: 'JWT' }) + '.' + enc({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  });
  const pem = String(sa.private_key).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const key = await crypto.subtle.importKey('pkcs8', fromB64u(pem), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + b64u(sig) }),
  });
  const j = await r.json();
  if (!j.access_token) { console.error('fcm: sin acceso', j.error || r.status); return null; }
  fcmAuth = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000, project: sa.project_id };
  return fcmAuth;
}
async function sendFcm(endpoint: string, note: Record<string, unknown>) {
  const a = await fcmAccess();
  if (!a) return false;
  const data: Record<string, string> = {};
  for (const [k, v] of Object.entries(note)) if (v != null) data[k] = String(v);
  if (!data.url) data.url = './#mensajes';
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${a.project}/messages:send`, {
    method: 'POST', headers: { Authorization: 'Bearer ' + a.token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { token: endpoint.slice(4), data, android: { priority: 'HIGH' } } }),
  });
  if (!r.ok) {
    const t = await r.text();
    // Ese móvil ya no tiene la app (o cambió de código): se olvida
    if (r.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(t)) await admin.from('push_subs').delete().eq('endpoint', endpoint);
    else console.error('fcm', r.status, t);
  }
  return r.ok;
}

async function sendPush(s: { endpoint: string; p256dh?: string; auth?: string }, data?: unknown) {
  const endpoint = s.endpoint;
  if (endpoint.startsWith('fcm:')) return sendFcm(endpoint, (data || {}) as Record<string, unknown>);
  const v = await getVapid();
  const enc = (o: unknown) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const unsigned = enc({ typ: 'JWT', alg: 'ES256' }) + '.' +
    enc({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: APP });
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, v.priv, new TextEncoder().encode(unsigned));
  const headers: Record<string, string> = { Authorization: `vapid t=${unsigned}.${b64u(sig)}, k=${v.pub}`, TTL: '86400', Urgency: 'high' };
  let body: Uint8Array | undefined;
  // Con las claves del dispositivo, el aviso lleva quién escribe y el principio del mensaje; sin ellas, va vacío (aviso genérico)
  if (data && s.p256dh && s.auth) {
    try { body = await encryptPayload(s.p256dh, s.auth, data); headers['Content-Encoding'] = 'aes128gcm'; headers['Content-Type'] = 'application/octet-stream'; }
    catch (e) { console.error('cifrado', e); body = undefined; }
  }
  if (!body) headers['Content-Length'] = '0';
  const r = await fetch(endpoint, { method: 'POST', headers, body });
  // Ese dispositivo ya no acepta avisos (desinstaló la app o quitó el permiso): se olvida
  if (r.status === 404 || r.status === 410) await admin.from('push_subs').delete().eq('endpoint', endpoint);
  else if (!r.ok) console.error('push', r.status, await r.text());
  return r.ok;
}

async function sendMail(to: string, from: string, text: string) {
  const user = Deno.env.get('GMAIL_USER'), pass = Deno.env.get('GMAIL_APP_PASSWORD');
  if (!user || !pass) return false;
  const client = new SMTPClient({ connection: { hostname: 'smtp.gmail.com', port: 465, tls: true, auth: { username: user, password: pass } } });
  const snip = text.length > 300 ? text.slice(0, 300) + '…' : text;
  await client.send({
    from: `Marcapaginapp <${user}>`,
    to,
    subject: `💬 ${from} te ha escrito en Marcapaginapp`,
    content: `${from} te ha escrito:\n\n«${snip}»\n\nContesta en ${APP}/#mensajes\n\nPuedes desactivar estos correos en tu cuenta de Marcapaginapp.`,
    html: `<div style="font-family:system-ui,sans-serif;max-width:480px">
      <p><b>${esc(from)}</b> te ha escrito en Marcapaginapp:</p>
      <blockquote style="margin:12px 0;padding:10px 14px;background:#E6ECEA;border-radius:12px">${esc(snip)}</blockquote>
      <p><a href="${APP}/#mensajes" style="display:inline-block;background:#0F6E66;color:#fff;padding:10px 16px;border-radius:10px;text-decoration:none">Contestar</a></p>
      <p style="color:#566865;font-size:13px">Solo te avisamos del primer mensaje sin leer. Puedes desactivar estos correos en tu cuenta de Marcapaginapp.</p></div>`,
  });
  await client.close();
  return true;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    if (body.action === 'key') return json({ key: (await getVapid()).pub });

    const token = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
    const { data: who } = await admin.auth.getUser(token);
    if (!who?.user) return json({ error: 'Sin sesión' }, 401);

    // «Avisar a todos» (solo administradores): notificación a todos los dispositivos apuntados,
    // por ejemplo para anunciar una versión nueva de la app. Al tocarla se abre la app.
    if (body.action === 'broadcast') {
      const { data: isAdm } = await admin.from('admins').select('user_id').eq('user_id', who.user.id).maybeSingle();
      if (!isAdm) return json({ error: 'No eres administrador' }, 403);
      const text = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
      if (!text) return json({ error: 'Falta el texto del aviso' }, 400);
      const note = { title: '📣 Marcapaginapp', body: text, tag: 'anuncio', url: './', at: new Date().toISOString() };
      const { data: subs } = await admin.from('push_subs').select('endpoint,p256dh,auth,user_id');
      let pushed = 0;
      const people = new Set<string>();
      await Promise.all((subs || []).map(async (s) => {
        try { if (await sendPush(s, note)) { pushed++; people.add(s.user_id); } } catch (e) { console.error(e); }
      }));
      return json({ ok: true, pushed, people: people.size });
    }

    const { data: m } = await admin.from('messages').select('*').eq('id', body.id).maybeSingle();
    if (!m || m.sender !== who.user.id) return json({ error: 'Mensaje no válido' }, 400);
    if (m.read_at) return json({ ok: true, skipped: 'ya leído' });

    const { data: profs } = await admin.from('profiles').select('id,name,notify_email').in('id', [m.sender, m.recipient]);
    const rec = profs?.find((p) => p.id === m.recipient), snd = profs?.find((p) => p.id === m.sender);
    const senderName = snd?.name || 'Un amigo';
    const snippet = String(m.text || '').replace(/\s+/g, ' ').trim();
    const note = { url: './#mensajes', title: `💬 ${senderName}`, body: snippet.length > 140 ? snippet.slice(0, 140) + '…' : snippet || 'Te ha escrito', tag: 'msg-' + m.sender, at: m.created_at };

    const { data: subs } = await admin.from('push_subs').select('endpoint,p256dh,auth').eq('user_id', m.recipient);
    let pushed = 0;
    for (const s of subs || []) { try { if (await sendPush(s, note)) pushed++; } catch (e) { console.error(e); } }

    let mailed = false;
    if (!pushed) {
      const { count } = await admin.from('messages').select('id', { count: 'exact', head: true })
        .eq('sender', m.sender).eq('recipient', m.recipient).is('read_at', null);
      if (count === 1 && rec?.notify_email !== false) {
        const { data: ru } = await admin.auth.admin.getUserById(m.recipient);
        if (ru?.user?.email) mailed = await sendMail(ru.user.email, senderName, m.text);
      }
    }
    return json({ ok: true, pushed, mailed });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
