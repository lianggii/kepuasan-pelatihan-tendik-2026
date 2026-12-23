/* Instrumen Kepuasan Peserta Pelatihan Tenaga Pendidik 2026
 * ------------------------------------------------------------------
 * SUMBER TUNGGAL definisi instrumen. Dipakai oleh:
 *   - form peserta  (docs/index.html + docs/js/form.js)
 *   - dashboard admin (docs/admin.html + docs/js/admin.js)
 *   - rekap.mjs (tarik data via service_role key)
 *
 * Dibungkus UMD: di browser -> window.INSTRUMEN, di Node -> module.exports.
 * Jika mengubah kode butir / daftar sesi, sesuaikan juga:
 *   supabase/schema.sql (constraint lembaga), lalu deploy ulang.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.INSTRUMEN = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const APP_VERSION = '1.0.0';

  const EVENT = {
    nama: 'Pelatihan Tenaga Pendidik',
    tanggal: 'Senin–Selasa, 21–22 Desember 2026',
    zona: 'WITA',
  };

  // Daftar resmi SK/SM (sama dengan aplikasi presensi). Jangan diketik bebas di form.
  const LEMBAGA = [
    'SK Tobaraka & SM Gorontalo',
    'SM Wonua Barakati',
    'SM Lagaligo',
    'SK L. Lontara',
    'SM Negeri Cinta',
  ];

  // Skala 1–5. Urutan tampil di legenda: 5 turun ke 1.
  const SKALA = [
    { nilai: 5, label: 'Sangat Baik', singkat: 'SB', ket: 'Sangat sesuai / melebihi harapan' },
    { nilai: 4, label: 'Baik', singkat: 'B', ket: 'Sesuai harapan' },
    { nilai: 3, label: 'Cukup', singkat: 'C', ket: 'Cukup, masih ada kekurangan' },
    { nilai: 2, label: 'Kurang', singkat: 'K', ket: 'Banyak kekurangan' },
    { nilai: 1, label: 'Sangat Kurang', singkat: 'SK', ket: 'Tidak sesuai kebutuhan' },
  ];

  // Urutan tombol di form (1 -> 5).
  const SKALA_NAIK = SKALA.slice().sort(function (a, b) {
    return a.nilai - b.nilai;
  });

  // Aspek penilaian narasumber (A1–A5) untuk tiap sesi.
  const ASPEK_NARASUMBER = [
    {
      kode: 'A1',
      label: 'Penguasaan Materi',
      ket: 'Menguasai materi, kompeten, dan menjawab pertanyaan dengan tepat.',
    },
    {
      kode: 'A2',
      label: 'Kejelasan Penyampaian',
      ket: 'Mudah dipahami, sistematis, dan bahasa yang digunakan jelas.',
    },
    {
      kode: 'A3',
      label: 'Interaksi & Motivasi',
      ket: 'Mampu berinteraksi, menjawab pertanyaan, dan memotivasi peserta.',
    },
    {
      kode: 'A4',
      label: 'Kesesuaian Materi',
      ket: 'Materi sesuai dengan tema dan kebutuhan pelatihan.',
    },
    {
      kode: 'A5',
      label: 'Disiplin & Media',
      ket: 'Tepat waktu, disiplin, serta penggunaan media/alat peraga.',
    },
  ];

  // Rundown 2 hari (sama dengan gambar rundown & aplikasi presensi).
  const SESI = [
    {
      id: 1,
      kode: 'S1',
      hari: 1,
      hariLabel: 'Hari 1 — Senin, 21 Desember 2026',
      tanggal: '2026-12-21',
      waktu: '09.30–12.00',
      durasi: '2 Jam 30 Menit',
      materi: 'Pembukaan & Standar Kompetensi Tenaga Pendidik',
      narasumber: 'Bg. Adam AB',
      pic: 'Bd. Alisya',
    },
    {
      id: 2,
      kode: 'S2',
      hari: 1,
      hariLabel: 'Hari 1 — Senin, 21 Desember 2026',
      tanggal: '2026-12-21',
      waktu: '13.00–15.00',
      durasi: '2 Jam',
      materi: 'Literasi & Numerasi',
      narasumber: 'Bd. Hanna',
      pic: 'Dd. Ailsie',
    },
    {
      id: 3,
      kode: 'S3',
      hari: 1,
      hariLabel: 'Hari 1 — Senin, 21 Desember 2026',
      tanggal: '2026-12-21',
      waktu: '15.30–17.30',
      durasi: '2 Jam',
      materi: 'Kemitraan Orang Tua & Manajemen ST',
      narasumber: 'Bd. Sabrina',
      pic: 'Bd. Asiya',
    },
    {
      id: 4,
      kode: 'S4',
      hari: 2,
      hariLabel: 'Hari 2 — Selasa, 22 Desember 2026',
      tanggal: '2026-12-22',
      waktu: '10.00–12.00',
      durasi: '2 Jam',
      materi: 'Implementasi Pembelajaran Berbasis IT',
      narasumber: 'Bg. Reuven',
      pic: 'Bd. Ambarwati',
    },
    {
      id: 5,
      kode: 'S5',
      hari: 2,
      hariLabel: 'Hari 2 — Selasa, 22 Desember 2026',
      tanggal: '2026-12-22',
      waktu: '13.00–15.00',
      durasi: '2 Jam',
      materi: 'Belajar di Alam',
      narasumber: 'Bd. Adistia',
      pic: 'Dd. Amerta',
    },
    {
      id: 6,
      kode: 'S6',
      hari: 2,
      hariLabel: 'Hari 2 — Selasa, 22 Desember 2026',
      tanggal: '2026-12-22',
      waktu: '15.30–17.30',
      durasi: '2 Jam',
      materi: 'Deep Learning (Pembelajaran Mendalam) & Penutupan',
      narasumber: 'Bg. Abisaka',
      pic: 'Bd. Ariana',
    },
  ];

  // Penilaian penyelenggara (B1–B10).
  const PENYELENGGARA = [
    { kode: 'B1', label: 'Ruang Pelatihan', ket: 'Kesiapan dan kenyamanan ruang pelatihan.' },
    { kode: 'B2', label: 'Fasilitas', ket: 'Ketersediaan dan fungsi proyektor, sound, jaringan, ATK.' },
    { kode: 'B3', label: 'Ketepatan Waktu', ket: 'Mulai, istirahat, dan selesai sesuai rundown.' },
    { kode: 'B4', label: 'Konsumsi', ket: 'Kualitas makan siang dan konsumsi istirahat.' },
    { kode: 'B5', label: 'Administrasi', ket: 'Proses registrasi/pendaftaran mudah dan cepat.' },
    { kode: 'B6', label: 'Komunikasi', ket: 'Kejelasan informasi sebelum dan selama pelatihan.' },
    { kode: 'B7', label: 'Host / PIC', ket: 'Keramahan, responsivitas, dan kesigapan Host/PIC tiap sesi.' },
    { kode: 'B8', label: 'Bahan & Materi', ket: 'Kelengkapan dan kemanfaatan bahan/materi yang dibagikan.' },
    { kode: 'B9', label: 'Diskusi & Tanya Jawab', ket: 'Pengelolaan waktu diskusi dan sesi tanya jawab.' },
    { kode: 'B10', label: 'Keseluruhan Penyelenggaraan', ket: 'Penilaian keseluruhan terhadap penyelenggara.' },
  ];

  // Penilaian umum (C1–C2).
  const UMUM = [
    { kode: 'C1', label: 'Kemanfaatan Pelatihan', ket: 'Seberapa bermanfaat pelatihan ini bagi tugas Anda.' },
    { kode: 'C2', label: 'Rencana Penerapan', ket: 'Seberapa besar rencana menerapkan materi di sekolah/unit.' },
  ];

  // Kategori skor (rentang 1–5, panjang interval 0,8).
  const KATEGORI = [
    { kode: 'sb', min: 4.21, max: 5.0, label: 'Sangat Baik' },
    { kode: 'b', min: 3.41, max: 4.2, label: 'Baik' },
    { kode: 'c', min: 2.61, max: 3.4, label: 'Cukup' },
    { kode: 'k', min: 1.81, max: 2.6, label: 'Kurang' },
    { kode: 'sk', min: 1.0, max: 1.8, label: 'Sangat Kurang' },
  ];

  // Semua butir berskala 1–5 dalam urutan baku (dipakai export & statistik).
  function semuaButir() {
    const out = [];
    SESI.forEach(function (s) {
      ASPEK_NARASUMBER.forEach(function (a) {
        out.push({
          kode: s.kode + '_' + a.kode,
          tipe: 'narasumber',
          kodeSesi: s.kode,
          narasumber: s.narasumber,
          aspekKode: a.kode,
          label: a.kode + '. ' + a.label,
          ket: a.ket,
          labelPanjang: s.kode + ' (' + s.narasumber + ') — ' + a.kode + ' ' + a.label,
        });
      });
    });
    PENYELENGGARA.forEach(function (b) {
      out.push({
        kode: b.kode,
        tipe: 'penyelenggara',
        label: b.kode + '. ' + b.label,
        ket: b.ket,
        labelPanjang: b.kode + ' ' + b.label,
      });
    });
    UMUM.forEach(function (c) {
      out.push({
        kode: c.kode,
        tipe: 'umum',
        label: c.kode + '. ' + c.label,
        ket: c.ket,
        labelPanjang: c.kode + ' ' + c.label,
      });
    });
    return out;
  }

  function sesiByKode(kode) {
    return SESI.find(function (s) {
      return s.kode === kode;
    }) || null;
  }

  // Kategori dari skor rata-rata (1–5). null bila tidak ada data.
  function kategori(nilai) {
    if (nilai === null || nilai === undefined || nilai === '' || isNaN(Number(nilai))) return null;
    const v = Math.round(Number(nilai) * 100) / 100;
    if (v >= 4.21) return KATEGORI[0];
    if (v >= 3.41) return KATEGORI[1];
    if (v >= 2.61) return KATEGORI[2];
    if (v >= 1.81) return KATEGORI[3];
    return KATEGORI[4];
  }

  function labelSkala(nilai) {
    const s = SKALA.find(function (x) {
      return x.nilai === Number(nilai);
    });
    return s ? s.label : '';
  }

  // Waktu dalam WITA, mis. "23 Des 2026, 19.45 WITA".
  function formatWita(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    try {
      return (
        d.toLocaleString('id-ID', {
          timeZone: 'Asia/Makassar',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }) + ' WITA'
      );
    } catch (e) {
      return String(iso);
    }
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  // Tanggal + jam WITA untuk nama file, mis. "20261223_2015".
  function stampWita(date) {
    const d = date ? new Date(date) : new Date();
    const parts = {};
    try {
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Makassar',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      })
        .formatToParts(d)
        .forEach(function (p) {
          parts[p.type] = p.value;
        });
    } catch (e) {
      return (
        d.getFullYear() +
        pad2(d.getMonth() + 1) +
        pad2(d.getDate()) +
        '_' +
        pad2(d.getHours()) +
        pad2(d.getMinutes())
      );
    }
    return parts.year + parts.month + parts.day + '_' + parts.hour + parts.minute;
  }

  // Kolom "Data Mentah" (satu baris per respons). Dipakai XLSX admin & CSV rekap.mjs.
  function kolomDataMentah() {
    const cols = [
      { key: '_waktu', label: 'Waktu Isi (WITA)' },
      { key: 'nama', label: 'Nama' },
      { key: 'lembaga', label: 'SK/SM' },
      { key: '_perangkat', label: 'ID Perangkat' },
      { key: '_ke', label: 'Ke-' },
      { key: '_ulang', label: 'Isian Ulang' },
    ];
    SESI.forEach(function (s) {
      ASPEK_NARASUMBER.forEach(function (a) {
        cols.push({
          key: s.kode + '_' + a.kode,
          label: s.kode + ' — ' + s.narasumber + ' — ' + a.kode + ' ' + a.label,
        });
      });
    });
    PENYELENGGARA.forEach(function (b) {
      cols.push({ key: b.kode, label: b.kode + ' ' + b.label });
    });
    UMUM.forEach(function (c) {
      cols.push({ key: c.kode, label: c.kode + ' ' + c.label });
    });
    cols.push({ key: 'materi_terbaik', label: 'Materi Paling Bermanfaat' });
    cols.push({ key: 'materi_perbaikan', label: 'Materi Perlu Diperbaiki' });
    cols.push({ key: 'catatan', label: 'Kritik & Saran' });
    return cols;
  }

  function labelMateri(kode) {
    const s = sesiByKode(kode);
    return s ? kode + ' — ' + s.materi : '';
  }

  // Nilai satu kolom Data Mentah untuk satu baris respons.
  function nilaiDataMentah(row, key) {
    const ans = row && row.answers && typeof row.answers === 'object' ? row.answers : {};
    if (key === '_waktu') return formatWita(row.created_at);
    if (key === '_perangkat') return String(row.device_id || '').slice(0, 8);
    if (key === '_ke') return row.attempt_no || 1;
    if (key === '_ulang') return row.is_repeat ? 'Ya' : 'Tidak';
    if (key === 'nama') return row.nama || '';
    if (key === 'lembaga') return row.lembaga || '';
    if (key === 'catatan') return row.catatan || '';
    if (key === 'materi_terbaik' || key === 'materi_perbaikan') {
      return ans[key] ? labelMateri(ans[key]) : '';
    }
    const v = ans[key];
    return typeof v === 'number' && v >= 1 && v <= 5 ? v : '';
  }

  function dataMentahRow(row) {
    return kolomDataMentah().map(function (c) {
      return nilaiDataMentah(row, c.key);
    });
  }

  return {
    APP_VERSION: APP_VERSION,
    EVENT: EVENT,
    LEMBAGA: LEMBAGA,
    SKALA: SKALA,
    SKALA_NAIK: SKALA_NAIK,
    ASPEK_NARASUMBER: ASPEK_NARASUMBER,
    SESI: SESI,
    PENYELENGGARA: PENYELENGGARA,
    UMUM: UMUM,
    KATEGORI: KATEGORI,
    semuaButir: semuaButir,
    sesiByKode: sesiByKode,
    kategori: kategori,
    labelSkala: labelSkala,
    formatWita: formatWita,
    stampWita: stampWita,
    kolomDataMentah: kolomDataMentah,
    labelMateri: labelMateri,
    dataMentahRow: dataMentahRow,
  };
});
