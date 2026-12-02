alter table public.profiles
  add column title text;

alter table public.profiles
  add constraint profiles_title_len check (title is null or char_length(btrim(title)) between 1 and 40);

notify pgrst, 'reload schema';
