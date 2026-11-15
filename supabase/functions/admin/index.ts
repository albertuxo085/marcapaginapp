// Marcapaginapp · función «admin»: lo que puede hacer un administrador desde la web.
// Solo responde a usuarios que estén en la tabla public.admins.
//   list            → todos los usuarios (correo, nombre, @usuario, alta, último acceso, nº de libros)
//   set_email       → cambiar el correo con el que entra un usuario
//   reset           → enviarle el correo para que elija una contraseña nueva
//   delete          → borrar su cuenta y todo lo suyo (no se puede borrar a sí mismo)
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const APP = 'https://marcapaginapp.pages.dev/';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
    const { data: who } = await admin.auth.getUser(token);
    if (!who?.user) return json({ error: 'Sin sesión' }, 401);
    const { data: isAdm } = await admin.from('admins').select('user_id').eq('user_id', who.user.id).maybeSingle();
    if (!isAdm) return json({ error: 'No eres administrador' }, 403);

    const body = await req.json().catch(() => ({}));
    if (body.action === 'list') {
      const { data: list, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
      if (error) throw error;
      const [{ data: profs }, { data: libs }] = await Promise.all([
        admin.from('profiles').select('id,name,nick'),
        admin.from('libraries').select('user_id,data'),
      ]);
      const users = list.users.map((u) => {
        const p = profs?.find((x) => x.id === u.id), l = libs?.find((x) => x.user_id === u.id);
        return { id: u.id, email: u.email, name: p?.name || '', nick: p?.nick || '', created_at: u.created_at,
          last_sign_in_at: u.last_sign_in_at, books: (l?.data?.books || []).length, me: u.id === who.user.id };
      }).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
      return json({ users });
    }

    const { data: target } = await admin.auth.admin.getUserById(String(body.id || ''));
    if (!target?.user) return json({ error: 'Usuario no encontrado' }, 404);

    if (body.action === 'set_email') {
      const email = String(body.email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Ese correo no es válido' }, 400);
      const { error } = await admin.auth.admin.updateUserById(target.user.id, { email, email_confirm: true });
      if (error) return json({ error: /already|registered|exists/i.test(error.message) ? 'Ese correo ya lo usa otra cuenta' : error.message }, 400);
      return json({ ok: true });
    }
    if (body.action === 'reset') {
      const { error } = await admin.auth.resetPasswordForEmail(target.user.email!, { redirectTo: APP });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }
    if (body.action === 'delete') {
      if (target.user.id === who.user.id) return json({ error: 'No puedes borrar tu propia cuenta desde aquí' }, 400);
      const id = target.user.id;
      await admin.storage.from('avatars').remove([`${id}/avatar.jpg`]).catch(() => {});
      const { data: files } = await admin.storage.from('ebooks').list(id, { limit: 1000 });
      if (files?.length) await admin.storage.from('ebooks').remove(files.map((f) => `${id}/${f.name}`)).catch(() => {});
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }
    return json({ error: 'Acción desconocida' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
