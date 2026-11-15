-- Marcapaginapp: avisos de mensajes nuevos (notificaciones en el móvil y correo).
-- Se ejecuta después de chat.sql; se puede repetir sin romper nada.

-- Dispositivos donde cada lector ha activado las notificaciones
create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  p256dh text,
  auth text,
  created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;
grant select, insert, update, delete on public.push_subs to authenticated;
drop policy if exists "mis dispositivos" on public.push_subs;
create policy "mis dispositivos" on public.push_subs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Claves internas del servidor (la clave de las notificaciones). Nadie desde la web puede leerlas.
create table if not exists public.app_keys (name text primary key, value jsonb not null);
alter table public.app_keys enable row level security;
revoke all on public.app_keys from anon, authenticated;

-- Cada lector decide si quiere avisos por correo
alter table public.profiles add column if not exists notify_email boolean not null default true;
