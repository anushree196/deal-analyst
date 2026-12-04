-- Private bucket for decks, bios, financials, memos. Object paths start with "<team_id>/".
insert into storage.buckets (id, name, public, file_size_limit)
values ('uploads', 'uploads', false, 52428800) -- 50 MB, the free-plan per-file limit
on conflict (id) do nothing;

create policy "uploads: members read" on storage.objects for select to authenticated
  using (bucket_id = 'uploads' and private.is_member(private.try_uuid((storage.foldername(name))[1])));

create policy "uploads: writers insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'uploads' and private.can_write(private.try_uuid((storage.foldername(name))[1])));

create policy "uploads: writers update" on storage.objects for update to authenticated
  using (bucket_id = 'uploads' and private.can_write(private.try_uuid((storage.foldername(name))[1])))
  with check (bucket_id = 'uploads' and private.can_write(private.try_uuid((storage.foldername(name))[1])));

create policy "uploads: writers delete" on storage.objects for delete to authenticated
  using (bucket_id = 'uploads' and private.can_write(private.try_uuid((storage.foldername(name))[1])));
