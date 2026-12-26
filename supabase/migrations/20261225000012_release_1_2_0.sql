-- Cadence SRM: the Downloads page offers version 1.2.0.
update public.app_releases set is_latest = false where version <> '1.2.0';
insert into public.app_releases (platform, version, filename, download_url, size_bytes, sha256, release_notes, is_latest) values
  ('android-apk', '1.2.0', 'Cadence-SRM-v1.2.0.apk', 'https://github.com/nagasaipradhyumnapoola/cadence-srm-releases/releases/download/v1.2.0/Cadence-SRM-v1.2.0.apk', 4564451, 'edc36707948105d4b89960dd8ace81ed12de11580a22dee3188b5f08bb9b9e67', 'Cadence for Android 8.0 and later.', true),
  ('windows-exe', '1.2.0', 'Cadence-Desktop-v1.2.0.exe', 'https://github.com/nagasaipradhyumnapoola/cadence-srm-releases/releases/download/v1.2.0/Cadence-Desktop-v1.2.0.exe', 8366592, '84914757807ffb295d5bb81e5b38abad4156df4ac9b11a53c74c6d47ea73b66c', 'Cadence for Windows.', true)
on conflict (platform, version) do update set filename = excluded.filename, download_url = excluded.download_url,
  size_bytes = excluded.size_bytes, sha256 = excluded.sha256, release_notes = excluded.release_notes, is_latest = true;
