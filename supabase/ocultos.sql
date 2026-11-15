-- Marcapaginapp · libros ocultos
-- Los libros que el lector oculta se guardan aquí y no en «libraries» (que ven sus amigos).
-- Solo su dueño puede leerlos o cambiarlos: ni los amigos ni nadie más los reciben.
create table if not exists public.private_books (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  data jsonb not null default '{"books":[]}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.private_books enable row level security;

drop policy if exists "ver mis libros ocultos" on public.private_books;
drop policy if exists "crear mis libros ocultos" on public.private_books;
drop policy if exists "cambiar mis libros ocultos" on public.private_books;
drop policy if exists "borrar mis libros ocultos" on public.private_books;
create policy "ver mis libros ocultos" on public.private_books for select using (auth.uid() = user_id);
create policy "crear mis libros ocultos" on public.private_books for insert with check (auth.uid() = user_id);
create policy "cambiar mis libros ocultos" on public.private_books for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "borrar mis libros ocultos" on public.private_books for delete using (auth.uid() = user_id);
