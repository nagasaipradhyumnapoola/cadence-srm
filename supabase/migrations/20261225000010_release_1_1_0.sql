-- Cadence SRM: the Downloads page offers version 1.1.0.
update public.app_releases set is_latest = false where version <> '1.1.0';
insert into public.app_releases (platform, version, filename, download_url, size_bytes, sha256, release_notes, is_latest) values
  ('android-apk', '1.1.0', 'Cadence-SRM-v1.1.0.apk', 'https://github.com/nagasaipradhyumnapoola/cadence-srm-releases/releases/download/v1.1.0/Cadence-SRM-v1.1.0.apk', 4559975, '942859a4d6662fc13514fc7157c2a6a27d807a7bca50f5b6fc55006582de6904', 'Cadence for Android 8.0 and later.', true),
  ('windows-exe', '1.1.0', 'Cadence-Desktop-v1.1.0.exe', 'https://github.com/nagasaipradhyumnapoola/cadence-srm-releases/releases/download/v1.1.0/Cadence-Desktop-v1.1.0.exe', 8370176, '6f21c8b288e47872e30f5922736b322d4f854b43bc30c3ab32fc0a7f4757c729', 'Cadence for Windows.', true)
on conflict (platform, version) do update set filename = excluded.filename, download_url = excluded.download_url,
  size_bytes = excluded.size_bytes, sha256 = excluded.sha256, release_notes = excluded.release_notes, is_latest = true;
