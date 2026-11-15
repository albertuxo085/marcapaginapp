// Marcapaginapp · función «notify» (Supabase Edge Functions)
// La web la llama justo después de enviar un mensaje. Comprueba que el mensaje es de quien llama
// y avisa a quien lo recibe:
//  1. Notificación en sus móviles/ordenadores donde haya activado los avisos (Web Push).
//  2. Si no tiene ninguno activo, un correo, solo con el primer mensaje sin leer de esa persona
//     (si te escriben cinco seguidos, llega un solo correo) y si no ha desactivado los correos.
// La notificación va sin contenido: dice «Tienes mensajes nuevos» y abre la app en Mensajes.
// Secretos necesarios para el correo (Edge Functions → Secrets): GMAIL_USER y GMAIL_APP_PASSWORD.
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

async function sendPush(endpoint: string) {
  const v = await getVapid();
  const enc = (o: unknown) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const unsigned = enc({ typ: 'JWT', alg: 'ES256' }) + '.' +
    enc({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: APP });
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, v.priv, new TextEncoder().encode(unsigned));
  const r = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `vapid t=${unsigned}.${b64u(sig)}, k=${v.pub}`, TTL: '86400', Urgency: 'high', 'Content-Length': '0' },
  });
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
    const { data: m } = await admin.from('messages').select('*').eq('id', body.id).maybeSingle();
    if (!m || m.sender !== who.user.id) return json({ error: 'Mensaje no válido' }, 400);
    if (m.read_at) return json({ ok: true, skipped: 'ya leído' });

    const { data: subs } = await admin.from('push_subs').select('endpoint').eq('user_id', m.recipient);
    let pushed = 0;
    for (const s of subs || []) { try { if (await sendPush(s.endpoint)) pushed++; } catch (e) { console.error(e); } }

    let mailed = false;
    if (!pushed) {
      const { count } = await admin.from('messages').select('id', { count: 'exact', head: true })
        .eq('sender', m.sender).eq('recipient', m.recipient).is('read_at', null);
      const { data: profs } = await admin.from('profiles').select('id,name,notify_email').in('id', [m.sender, m.recipient]);
      const rec = profs?.find((p) => p.id === m.recipient), snd = profs?.find((p) => p.id === m.sender);
      if (count === 1 && rec?.notify_email !== false) {
        const { data: ru } = await admin.auth.admin.getUserById(m.recipient);
        if (ru?.user?.email) mailed = await sendMail(ru.user.email, snd?.name || 'Un amigo', m.text);
      }
    }
    return json({ ok: true, pushed, mailed });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
