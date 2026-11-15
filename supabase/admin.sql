-- Marcapaginapp: administradores. Solo se añaden desde aquí (SQL Editor), nunca desde la web.
create table if not exists public.admins (
  user_id uuid primary key references auth.users on delete cascade
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;
grant select on public.admins to authenticated;
drop policy if exists "saber si soy admin" on public.admins;
create policy "saber si soy admin" on public.admins for select to authenticated using (user_id = auth.uid());

-- Para hacer admin a alguien (cuando ya tenga su cuenta):
-- insert into public.admins (user_id) select id from auth.users where email = 'correo@ejemplo.com' on conflict do nothing;
