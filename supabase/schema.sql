-- =====================================================================
-- Survei Kepuasan Peserta Pelatihan Tenaga Pendidik 2026
-- Jalankan sekali di Supabase SQL Editor (atau via Management API).
-- Bersifat idempoten: aman dijalankan ulang.
-- =====================================================================

-- 1) Tabel respons -----------------------------------------------------
create table if not exists public.kepuasan_respons (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  nama text not null,
  lembaga text not null,
  device_id text not null,
  attempt_no integer not null default 1,
  is_repeat boolean not null default false,
  answers jsonb not null,
  catatan text,
  app_version text,
  constraint kepuasan_nama_len check (char_length(btrim(nama)) between 2 and 120),
  constraint kepuasan_lembaga_check check (
    lembaga in (
      'SK Tobaraka & SM Gorontalo',
      'SM Wonua Barakati',
      'SM Lagaligo',
      'SK L. Lontara',
      'SM Negeri Cinta'
    )
  ),
  constraint kepuasan_device_len check (char_length(device_id) between 8 and 80),
  constraint kepuasan_answers_obj check (jsonb_typeof(answers) = 'object'),
  constraint kepuasan_answers_size check (pg_column_size(answers) < 20000),
  constraint kepuasan_catatan_len check (catatan is null or char_length(catatan) <= 1500)
);

create index if not exists kepuasan_respons_device_idx
  on public.kepuasan_respons (device_id);
create index if not exists kepuasan_respons_created_idx
  on public.kepuasan_respons (created_at desc);

-- 2) Trigger: nomor urut isian per perangkat, tandai isian ulang --------
--    (isian ulang TETAP diizinkan; hanya ditandai untuk analisis admin.)
create or replace function public.kepuasan_set_attempt()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- paksa waktu & nomor urut dari server (jangan percaya nilai kiriman klien)
  new.created_at := now();
  select coalesce(max(attempt_no), 0) + 1
    into new.attempt_no
    from public.kepuasan_respons
   where device_id = new.device_id;
  new.is_repeat := new.attempt_no > 1;
  return new;
end;
$$;

drop trigger if exists trg_kepuasan_set_attempt on public.kepuasan_respons;
create trigger trg_kepuasan_set_attempt
  before insert on public.kepuasan_respons
  for each row execute function public.kepuasan_set_attempt();

-- 3) Row Level Security ------------------------------------------------
alter table public.kepuasan_respons enable row level security;

drop policy if exists "kepuasan_insert_publik" on public.kepuasan_respons;
create policy "kepuasan_insert_publik"
  on public.kepuasan_respons
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "kepuasan_admin_select" on public.kepuasan_respons;
create policy "kepuasan_admin_select"
  on public.kepuasan_respons
  for select
  to authenticated
  using (true);

drop policy if exists "kepuasan_admin_update" on public.kepuasan_respons;
create policy "kepuasan_admin_update"
  on public.kepuasan_respons
  for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "kepuasan_admin_delete" on public.kepuasan_respons;
create policy "kepuasan_admin_delete"
  on public.kepuasan_respons
  for delete
  to authenticated
  using (true);

-- 4) RPC cek perangkat: hanya mengembalikan jumlah & waktu terakhir ----
--    Dipakai form untuk menampilkan notifikasi "perangkat ini sudah
--    pernah mengisi" tanpa membuka akses SELECT ke tabel.
create or replace function public.cek_perangkat(p_device text)
returns table (jumlah bigint, terakhir timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::bigint, max(created_at)
    from public.kepuasan_respons
   where device_id = p_device;
$$;

revoke all on function public.cek_perangkat(text) from public;
grant execute on function public.cek_perangkat(text) to anon, authenticated;

-- 5) Pengaturan buka/tutup pengisian ----------------------------------
create table if not exists public.kepuasan_pengaturan (
  id integer primary key default 1,
  pengisian_dibuka boolean not null default true,
  diperbarui_pada timestamptz not null default now(),
  constraint kepuasan_pengaturan_satu_baris check (id = 1)
);

insert into public.kepuasan_pengaturan (id, pengisian_dibuka)
values (1, true)
on conflict (id) do nothing;

alter table public.kepuasan_pengaturan enable row level security;

drop policy if exists "kepuasan_pengaturan_baca" on public.kepuasan_pengaturan;
create policy "kepuasan_pengaturan_baca"
  on public.kepuasan_pengaturan
  for select
  to anon, authenticated
  using (true);

drop policy if exists "kepuasan_pengaturan_admin_update" on public.kepuasan_pengaturan;
create policy "kepuasan_pengaturan_admin_update"
  on public.kepuasan_pengaturan
  for update
  to authenticated
  using (true)
  with check (id = 1);

-- 6) Hak akses tabel (Supabase biasanya sudah memberi grant default;
--    ditulis eksplisit agar pasti).
grant insert on table public.kepuasan_respons to anon, authenticated;
grant select, update, delete on table public.kepuasan_respons to authenticated;
grant select on table public.kepuasan_pengaturan to anon, authenticated;
grant update on table public.kepuasan_pengaturan to authenticated;

-- 7) Catatan akun admin ------------------------------------------------
-- User admin dibuat lewat endpoint Auth admin (service_role), BUKAN di sini:
--   POST {SUPABASE_URL}/auth/v1/admin/users
--   { "email": "admin@admin.kepuasan.local", "password": "<rahasia>", "email_confirm": true }
-- (sudah dilakukan oleh script provisioning; lihat .env.local lokal)
