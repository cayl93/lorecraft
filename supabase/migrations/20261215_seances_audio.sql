-- Bucket privé pour l'audio des séances et les extraits de voix (empreintes vocales).
-- Seul le MJ (public.is_mj()) peut y écrire, lire et supprimer.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('seances-audio', 'seances-audio', false, 52428800, array['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav', 'audio/x-m4a', 'application/octet-stream'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "seances_audio_mj_lecture" on storage.objects;
drop policy if exists "seances_audio_mj_ajout" on storage.objects;
drop policy if exists "seances_audio_mj_maj" on storage.objects;
drop policy if exists "seances_audio_mj_suppression" on storage.objects;
create policy "seances_audio_mj_lecture" on storage.objects for select to authenticated using (bucket_id = 'seances-audio' and public.is_mj());
create policy "seances_audio_mj_ajout" on storage.objects for insert to authenticated with check (bucket_id = 'seances-audio' and public.is_mj());
create policy "seances_audio_mj_maj" on storage.objects for update to authenticated using (bucket_id = 'seances-audio' and public.is_mj()) with check (bucket_id = 'seances-audio' and public.is_mj());
create policy "seances_audio_mj_suppression" on storage.objects for delete to authenticated using (bucket_id = 'seances-audio' and public.is_mj());
