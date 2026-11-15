-- Marcapaginapp: borrar la cuenta propia y hora de los «me gusta» (para los avisos).
-- Se ejecuta después de schema.sql y amistades.sql; se puede repetir sin romper nada.

-- Hora de cada «me gusta», para ordenar los avisos
alter table public.likes add column if not exists created_at timestamptz not null default now();

-- Borrar mi cuenta: elimina el usuario y, en cascada, su perfil, biblioteca, actividad,
-- me gusta, comentarios y amistades (todas esas tablas apuntan a auth.users con «on delete cascade»).
-- Solo puede borrarse a sí mismo: usa el usuario de la sesión, nunca un id que llegue de fuera.
-- La foto de perfil la borra la web antes, con el almacén de Supabase (no deja borrarla desde SQL).
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sin sesión'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
