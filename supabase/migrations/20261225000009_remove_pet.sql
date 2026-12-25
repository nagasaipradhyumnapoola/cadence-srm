-- Cadence SRM — Removes the desktop pet's saved name and colour.
-- Apply after the web app that no longer reads these columns is deployed.
do $$
declare
  v_def text;
begin
  select pg_get_functiondef(p.oid) into v_def
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where p.prosrc like '%pet_name, pet_theme%' and n.nspname in ('public', 'private');
  if v_def is not null then
    execute replace(v_def, ', pet_name, pet_theme', '');
  end if;
end $$;

alter table public.profiles drop column if exists pet_name, drop column if exists pet_theme;
