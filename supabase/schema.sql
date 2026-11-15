-- Marcapaginapp: base de datos para Supabase.
-- Pégalo entero en Supabase → SQL Editor → New query → Run.
-- Se puede ejecutar más de una vez sin romper nada.

-- Perfiles: nombre visible de cada lector
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default 'Lector' check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);

-- Biblioteca de cada lector (libros, reto, racha) en un único documento JSON
create table if not exists public.libraries (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Actividad: empezó, terminó, quiere leer, se unió, importó
create table if not exists public.feed (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  type text not null check (type in ('want','start','finish','dnf','review','join','import')),
  book_id text,
  title text,
  author text,
  cover text,
  rating int check (rating between 0 and 5),
  count int,
  created_at timestamptz not null default now()
);
-- Para bases creadas antes de existir «No terminados» y las opiniones
alter table public.feed add column if not exists review text check (char_length(review) <= 2000);
alter table public.feed drop constraint if exists feed_type_check;
alter table public.feed add constraint feed_type_check check (type in ('want','start','finish','dnf','review','join','import'));
create index if not exists feed_created_at on public.feed (created_at desc);

create table if not exists public.likes (
  event_id uuid references public.feed on delete cascade,
  user_id uuid references auth.users on delete cascade default auth.uid(),
  primary key (event_id, user_id)
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.feed on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  text text not null check (char_length(text) between 1 and 280),
  created_at timestamptz not null default now()
);

-- Seguridad: cualquier lector con sesión ve todo; cada uno solo cambia lo suyo
grant select, insert, update, delete on public.profiles, public.libraries, public.feed, public.likes, public.comments to authenticated;
alter table public.profiles  enable row level security;
alter table public.libraries enable row level security;
alter table public.feed      enable row level security;
alter table public.likes     enable row level security;
alter table public.comments  enable row level security;

drop policy if exists "leer perfiles" on public.profiles;
drop policy if exists "editar mi perfil" on public.profiles;
drop policy if exists "crear mi perfil" on public.profiles;
create policy "leer perfiles" on public.profiles for select to authenticated using (true);
create policy "crear mi perfil" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "editar mi perfil" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "leer bibliotecas" on public.libraries;
drop policy if exists "crear mi biblioteca" on public.libraries;
drop policy if exists "editar mi biblioteca" on public.libraries;
drop policy if exists "borrar mi biblioteca" on public.libraries;
create policy "leer bibliotecas" on public.libraries for select to authenticated using (true);
create policy "crear mi biblioteca" on public.libraries for insert to authenticated with check (user_id = auth.uid());
create policy "editar mi biblioteca" on public.libraries for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "borrar mi biblioteca" on public.libraries for delete to authenticated using (user_id = auth.uid());

drop policy if exists "leer actividad" on public.feed;
drop policy if exists "publicar actividad" on public.feed;
drop policy if exists "editar mi actividad" on public.feed;
drop policy if exists "borrar mi actividad" on public.feed;
create policy "leer actividad" on public.feed for select to authenticated using (true);
create policy "publicar actividad" on public.feed for insert to authenticated with check (user_id = auth.uid());
create policy "editar mi actividad" on public.feed for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "borrar mi actividad" on public.feed for delete to authenticated using (user_id = auth.uid());

drop policy if exists "leer me gusta" on public.likes;
drop policy if exists "dar me gusta" on public.likes;
drop policy if exists "quitar me gusta" on public.likes;
create policy "leer me gusta" on public.likes for select to authenticated using (true);
create policy "dar me gusta" on public.likes for insert to authenticated with check (user_id = auth.uid());
create policy "quitar me gusta" on public.likes for delete to authenticated using (user_id = auth.uid());

drop policy if exists "leer comentarios" on public.comments;
drop policy if exists "comentar" on public.comments;
drop policy if exists "borrar mi comentario" on public.comments;
create policy "leer comentarios" on public.comments for select to authenticated using (true);
create policy "comentar" on public.comments for insert to authenticated with check (user_id = auth.uid());
create policy "borrar mi comentario" on public.comments for delete to authenticated using (user_id = auth.uid());

-- Al registrarse alguien, se crea su perfil con el nombre que escribió
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(nullif(left(trim(new.raw_user_meta_data->>'name'), 40), ''), split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Avisos en tiempo real cuando cambia algo
do $$
declare t text;
begin
  foreach t in array array['profiles','libraries','feed','likes','comments'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
