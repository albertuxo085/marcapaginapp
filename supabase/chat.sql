-- Marcapaginapp: mensajes privados entre amigos (solo texto).
-- Solo se puede escribir a quien ya es tu amigo; cada mensaje lo ven únicamente quien lo envía y quien lo recibe.
-- Se ejecuta después de amistades.sql; se puede repetir sin romper nada.

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references auth.users on delete cascade default auth.uid(),
  recipient uuid not null references auth.users on delete cascade,
  text text not null check (char_length(text) between 1 and 1000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists messages_recipient on public.messages (recipient, read_at);
create index if not exists messages_created on public.messages (created_at desc);

alter table public.messages enable row level security;
grant select, insert, delete on public.messages to authenticated;
revoke update on public.messages from authenticated;
grant update (read_at) on public.messages to authenticated; -- solo se puede marcar como leído

drop policy if exists "leer mis mensajes" on public.messages;
drop policy if exists "escribir a amigos" on public.messages;
drop policy if exists "marcar leido" on public.messages;
drop policy if exists "borrar lo que envie" on public.messages;
create policy "leer mis mensajes" on public.messages for select to authenticated
  using (auth.uid() = sender or auth.uid() = recipient);
create policy "escribir a amigos" on public.messages for insert to authenticated
  with check (sender = auth.uid() and public.is_friend(recipient));
create policy "marcar leido" on public.messages for update to authenticated
  using (recipient = auth.uid()) with check (recipient = auth.uid());
create policy "borrar lo que envie" on public.messages for delete to authenticated
  using (sender = auth.uid());

-- Avisos en tiempo real
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;
