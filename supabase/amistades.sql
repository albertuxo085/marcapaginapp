-- Marcapaginapp: amistades con solicitud (como Instagram).
-- Cada lector solo ve la biblioteca y la actividad de sus amigos aceptados.
-- Se ejecuta después de schema.sql y se puede repetir sin romper nada.

-- Nombre de usuario (@nick) para que te encuentren
alter table public.profiles add column if not exists nick text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_nick_format') then
    alter table public.profiles add constraint profiles_nick_format check (nick ~ '^[a-z0-9._]{3,20}$');
  end if;
end $$;
create unique index if not exists profiles_nick_unique on public.profiles (nick);
-- Para avisar al registrarse si el @usuario ya está cogido
create or replace function public.nick_taken(n text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where nick = lower(trim(n)));
$$;
grant execute on function public.nick_taken(text) to anon, authenticated;

-- Solicitudes y amistades: una fila por pareja, «pending» hasta que el otro acepta
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references auth.users on delete cascade default auth.uid(),
  addressee uuid not null references auth.users on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz not null default now(),
  check (requester <> addressee)
);
create unique index if not exists friendships_pair on public.friendships (least(requester, addressee), greatest(requester, addressee));
alter table public.friendships enable row level security;
revoke update on public.friendships from authenticated;
grant select, insert, delete on public.friendships to authenticated;
grant update (status) on public.friendships to authenticated;

drop policy if exists "ver mis amistades" on public.friendships;
drop policy if exists "pedir amistad" on public.friendships;
drop policy if exists "aceptar amistad" on public.friendships;
drop policy if exists "borrar amistad" on public.friendships;
create policy "ver mis amistades" on public.friendships for select to authenticated using (auth.uid() in (requester, addressee));
create policy "pedir amistad" on public.friendships for insert to authenticated with check (requester = auth.uid() and status = 'pending');
create policy "aceptar amistad" on public.friendships for update to authenticated using (addressee = auth.uid()) with check (addressee = auth.uid() and status = 'accepted');
create policy "borrar amistad" on public.friendships for delete to authenticated using (auth.uid() in (requester, addressee));

create or replace function public.is_friend(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.friendships f where f.status = 'accepted'
    and ((f.requester = auth.uid() and f.addressee = other) or (f.addressee = auth.uid() and f.requester = other)));
$$;

-- Foto de perfil: se guarda en el almacén «avatars», cada uno en su carpeta
alter table public.profiles add column if not exists avatar_url text;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg','image/png','image/webp'];
drop policy if exists "ver fotos de perfil" on storage.objects;
drop policy if exists "subir mi foto" on storage.objects;
drop policy if exists "cambiar mi foto" on storage.objects;
drop policy if exists "borrar mi foto" on storage.objects;
create policy "ver fotos de perfil" on storage.objects for select to authenticated using (bucket_id = 'avatars');
create policy "subir mi foto" on storage.objects for insert to authenticated with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "cambiar mi foto" on storage.objects for update to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "borrar mi foto" on storage.objects for delete to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Buscar lectores: por @nick (empieza por…) o por correo exacto. Nunca devuelve el correo.
drop function if exists public.find_users(text);
create or replace function public.find_users(q text) returns table (id uuid, name text, nick text, avatar_url text)
language sql stable security definer set search_path = public, auth as $$
  with t as (select trim(q) as s)
  select p.id, p.name, p.nick, p.avatar_url from public.profiles p join auth.users u on u.id = p.id, t
  where p.id <> auth.uid() and (
    (position('@' in t.s) > 1 and lower(u.email) = lower(t.s))
    or (position('@' in t.s) <= 1 and length(ltrim(t.s, '@')) >= 2 and p.nick like lower(ltrim(t.s, '@')) || '%')
  )
  order by p.nick limit 10;
$$;
revoke all on function public.find_users(text) from public, anon;
grant execute on function public.find_users(text) to authenticated;

-- Lo que se ve: lo tuyo y lo de tus amigos aceptados
drop policy if exists "leer bibliotecas" on public.libraries;
create policy "leer bibliotecas" on public.libraries for select to authenticated using (user_id = auth.uid() or public.is_friend(user_id));
drop policy if exists "leer actividad" on public.feed;
create policy "leer actividad" on public.feed for select to authenticated using (user_id = auth.uid() or public.is_friend(user_id));
drop policy if exists "leer me gusta" on public.likes;
drop policy if exists "dar me gusta" on public.likes;
create policy "leer me gusta" on public.likes for select to authenticated using (exists (select 1 from public.feed f where f.id = event_id));
create policy "dar me gusta" on public.likes for insert to authenticated with check (user_id = auth.uid() and exists (select 1 from public.feed f where f.id = event_id));
drop policy if exists "leer comentarios" on public.comments;
drop policy if exists "comentar" on public.comments;
create policy "leer comentarios" on public.comments for select to authenticated using (exists (select 1 from public.feed f where f.id = event_id));
create policy "comentar" on public.comments for insert to authenticated with check (user_id = auth.uid() and exists (select 1 from public.feed f where f.id = event_id));

-- Al registrarse se guarda también el @nick elegido, si es válido y está libre
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare n text := lower(trim(new.raw_user_meta_data->>'nick'));
begin
  if n !~ '^[a-z0-9._]{3,20}$' or exists (select 1 from public.profiles where nick = n) then n := null; end if;
  insert into public.profiles (id, name, nick)
  values (new.id, coalesce(nullif(left(trim(new.raw_user_meta_data->>'name'), 40), ''), split_part(new.email, '@', 1)), n)
  on conflict (id) do nothing;
  return new;
end $$;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friendships') then
    alter publication supabase_realtime add table public.friendships;
  end if;
end $$;
