-- Marcapaginapp: archivos de los libros (EPUB y PDF) para leerlos dentro de la app.
-- Cada lector solo ve, sube y borra los suyos: nunca se comparten con amigos.
-- Se puede ejecutar más de una vez sin romper nada.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ebooks', 'ebooks', false, 52428800,
        array['application/epub+zip', 'application/pdf', 'application/octet-stream'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Los archivos van en una carpeta con el id del lector: <id>/<libro>.epub
drop policy if exists "ver mis libros" on storage.objects;
drop policy if exists "subir mis libros" on storage.objects;
drop policy if exists "cambiar mis libros" on storage.objects;
drop policy if exists "borrar mis libros" on storage.objects;
create policy "ver mis libros" on storage.objects for select to authenticated
  using (bucket_id = 'ebooks' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "subir mis libros" on storage.objects for insert to authenticated
  with check (bucket_id = 'ebooks' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "cambiar mis libros" on storage.objects for update to authenticated
  using (bucket_id = 'ebooks' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'ebooks' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "borrar mis libros" on storage.objects for delete to authenticated
  using (bucket_id = 'ebooks' and (storage.foldername(name))[1] = auth.uid()::text);
