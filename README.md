# Survei Kepuasan Peserta — Pelatihan Tenaga Pendidik 2026

Aplikasi survei online (satu halaman) untuk mengukur kepuasan peserta tendik terhadap **narasumber** dan **penyelenggara** Pelatihan Tenaga Pendidik, Senin–Selasa 21–22 Desember 2026 (WITA).

- **Pengisi (peserta)**: buka halaman → isi nama & SK/SM (pilih dari daftar) → nilai 6 sesi (42 butir, skala 1–5) → kirim. Satu kali per perangkat dianjurkan, tetapi **isian ulang diperbolehkan** dan diberi notifikasi + ditandai di data admin.
- **Admin**: login username/password di `admin.html` → lihat dashboard, filter, **ekspor XLSX multi-sheet / CSV / JSON**, cetak PDF ringkasan, salin ringkasan teks, buka/tutup pengisian, hapus respons.

URL publik: `https://lianggii.github.io/kepuasan-pelatihan-tendik-2026/`
Dashboard admin: `https://lianggii.github.io/kepuasan-pelatihan-tendik-2026/admin.html`

## Arsitektur

```
Pengisi (HP)    ──INSERT + RPC cek_perangkat──►  Supabase Postgres (tabel kepuasan_respons)
Admin (browser) ──login Auth──► SELECT/UPDATE/DELETE ──► dashboard + export (XLSX/CSV/JSON/cetak)
Laptop admin    ──node rekap.mjs (service_role)──► data/kepuasan.jsonl + data/rekap.csv
```

- Halaman statis di **GitHub Pages** (folder `docs/`), tanpa build step.
- Data & login admin di **Supabase** (Postgres + Auth). `anon` hanya boleh INSERT ke `kepuasan_respons` + memanggil RPC `cek_perangkat` + membaca `kepuasan_pengaturan`; SELECT/UPDATE/DELETE hanya untuk user login (`authenticated`).
- Definisi instrumen ada di satu file: `docs/js/questions.js` (dipakai form, admin, dan `rekap.mjs`).

## Struktur

```
docs/
  index.html            Form survei peserta
  admin.html            Dashboard admin
  poster.html           Poster A4 + QR (untuk dicetak/ditampilkan)
  css/style.css         Gaya bersama
  js/config.js          URL + anon key Supabase (publik)
  js/questions.js       SUMBER TUNGGAL instrumen (sesi, narasumber, butir, skala, kategori)
  js/form.js            Logika form peserta
  js/admin.js           Logika dashboard + ekspor
  assets/qr.png         QR menuju form
supabase/schema.sql     Tabel, trigger, RLS, RPC (idempoten — aman dijalankan ulang)
rekap.mjs               Tarik data ke lokal (butuh .env.local, service_role key)
.env.local              RAHASIA (gitignored): SUPABASE_URL, SUPABASE_SERVICE_KEY, ADMIN_*
```

## Login Admin

- URL: `.../admin.html`
- Username: `admin`
- Email akun di Supabase Auth: `admin@admin.kepuasan.local`
- Password: lihat di `.env.local` (lokal, gitignored) atau atur ulang lewat dashboard Supabase → Authentication → Users. **Jangan taruh password di repo.**

Ganti password kapan saja lewat dashboard Supabase (Authentication → Users → user admin → Reset/Update password).

## Instrumen (ringkas)

- **Identitas**: Nama (wajib) dan SK/SM (dropdown wajib — 5 lembaga).
- **A. Narasumber**: 6 sesi × 5 aspek (A1 Penguasaan Materi, A2 Kejelasan Penyampaian, A3 Interaksi & Motivasi, A4 Kesesuaian Materi, A5 Disiplin & Media). Tiap sesi bisa ditandai *“tidak mengikuti”* (nilai kosong, tidak dihitung).
- **B. Penyelenggara**: B1–B10.
- **C. Umum**: C1 Kemanfaatan, C2 Rencana Penerapan; materi paling bermanfaat (wajib), materi perlu diperbaiki (opsional), kritik & saran (opsional, maks 1500 karakter).
- **Skala 1–5**: 1 Sangat Kurang · 2 Kurang · 3 Cukup · 4 Baik · 5 Sangat Baik.
- **Kategori rata-rata**: ≥4,21 Sangat Baik · 3,41–4,20 Baik · 2,61–3,40 Cukup · 1,81–2,60 Kurang · 1,00–1,80 Sangat Kurang.
- **Kode butir**: `S1_A1` … `S6_A5`, `B1` … `B10`, `C1`, `C2`, plus `materi_terbaik`, `materi_perbaikan`, dan kolom `catatan`.

## Satu perangkat & isian ulang

- Perangkat dikenali dari `device_id` (UUID acak di `localStorage` + cookie `kepuasan_device`; disimpan 2 tahun).
- Isian **boleh lebih dari sekali**; setiap kali kirim tetap tersimpan. Bila perangkat sudah pernah mengirim, form menampilkan banner: *“Perangkat ini sudah pernah mengirim isian pada … (N kali). Kamu tetap boleh mengisi dan mengirim lagi.”*
- Di data, `attempt_no` = urutan isian per perangkat dan `is_repeat` = `true` untuk isian ke-2 dan seterusnya (diisi otomatis oleh trigger server).
- Menghapus `localStorage`/cookie atau mode incognito membuat perangkat dianggap baru — batasan yang diketahui.

## Ekspor

Semua tombol ekspor mengikuti **filter aktif** (SK/SM, cari nama, hanya isian ulang).

| Tombol | Isi |
|---|---|
| Excel (XLSX) lengkap | 8 sheet: `Rekap`, `Per Sesi`, `Per Aspek`, `Penyelenggara`, `Umum & Pilihan`, `Saran`, `Data Mentah`, `Kamus Kode` |
| CSV Data Mentah | 1 baris per respons, UTF-8 BOM, dipisah koma |
| JSON Backup | Semua baris mentah + filter + kamus butir |
| Cetak / PDF | Ringkasan 1–2 halaman (A4) lewat print browser → pilih “Save as PDF” |
| Salin Ringkasan | Teks singkat (indeks, rata-rata per sesi, sesi tertinggi/terendah) ke clipboard |

Catatan kolom **Data Mentah**: sel kosong pada `S1_A1`…`S6_A5` berarti sesi ditandai “tidak mengikuti”; nilai kosong tidak dihitung dalam rata-rata. Arahkan kursor ke header di Excel/lihat sheet `Kamus Kode` untuk arti kode.

## Menarik data ke folder lokal

```bash
cd ~/Projects/kepuasan-tendik-2026
node rekap.mjs            # sekali jalan
node rekap.mjs --watch    # ulangi tiap 30 detik
```

Hasil (gitignored, berisi data pribadi):
- `data/kepuasan.jsonl` — snapshot terbaru, satu baris JSON per respons
- `data/rekap.csv` — tabel Data Mentah, siap dibuka di Excel

Butuh `.env.local` berisi `SUPABASE_URL` dan `SUPABASE_SERVICE_KEY`. **service_role key rahasia** — jangan commit/bagikan.

## Mengubah daftar lembaga / narasumber

1. Ubah `LEMBAGA`, `SESI`, `PENYELENGGARA`, atau `UMUM` di `docs/js/questions.js`.
2. Bila daftar `LEMBAGA` berubah, perbarui juga `constraint kepuasan_lembaga_check` di Supabase:
   ```sql
   alter table public.kepuasan_respons drop constraint kepuasan_lembaga_check;
   alter table public.kepuasan_respons add constraint kepuasan_lembaga_check
     check (lembaga in ('SK Tobaraka & SM Gorontalo', 'SM Wonua Barakati', 'SM Lagaligo', 'SK L. Lontara', 'SM Negeri Cinta'));
   ```
3. Commit & push `docs/` — GitHub Pages deploy otomatis (1–2 menit).

## Operasional & batasan

- Supabase free tier **pause setelah 7 hari tanpa aktivitas**; data tetap aman, buka dashboard Supabase untuk restore. Export arsip XLSX/JSON setelah acara selesai.
- `SUPABASE_ANON_KEY` di `docs/js/config.js` memang publik; keamanan bergantung pada RLS (anon hanya INSERT + RPC status + baca pengaturan).
- Kunci `kepuasan_pengaturan.pengisian_dibuka` diatur admin dari tombol **Pengisian: dibuka/ditutup**; saat ditutup, tombol kirim di form peserta dinonaktifkan dan banner muncul.
- Kunci sesi/jam tidak diterapkan — survei dibuka kapan saja tanpa batas waktu (sesuai keputusan).
- Saran/teks pengguna di-escape saat ditampilkan di admin (cegah XSS).

## Keamanan

- RLS `kepuasan_respons`: `INSERT` untuk `anon` + `authenticated`; `SELECT`/`UPDATE`/`DELETE` hanya `authenticated`.
- `cek_perangkat(text)` = `security definer`, hanya mengembalikan jumlah & waktu terakhir (tidak membuka baris/data).
- Trigger server memaksa `created_at = now()` dan menghitung `attempt_no`/`is_repeat` (nilai kiriman klien diabaikan).
- `.env.local` & `.supabase-token` di-gitignore; `service_role` key tidak pernah masuk repo.
