/* Dashboard admin survei kepuasan peserta. */
(function () {
  'use strict';

  const I = window.INSTRUMEN;
  const cfg = window.KEPUASAN_CONFIG || {};
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const state = {
    rows: [],
    pengaturan: { pengisian_dibuka: true },
    filter: { lembaga: '', cari: '', hanyaUlang: false },
    session: null,
    selectedDeleteId: null,
  };

  // ---------------- util ----------------
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmt(n, digit) {
    if (n === null || n === undefined || isNaN(n)) return '–';
    const d = digit == null ? 2 : digit;
    return Number(n).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function fmtInt(n) {
    return Number(n || 0).toLocaleString('id-ID');
  }

  function angka(n) {
    if (n === null || n === undefined || isNaN(n)) return '';
    return Math.round(Number(n) * 100) / 100;
  }

  function katLabel(mean) {
    const k = I.kategori(mean);
    return k ? k.label : '';
  }

  function badgeKat(mean) {
    const k = I.kategori(mean);
    if (!k) return '<span class="kat kat-none">Belum ada data</span>';
    return '<span class="kat kat-' + k.kode + '">' + k.label + '</span>';
  }

  function barKelas(mean) {
    const k = I.kategori(mean);
    return k ? 'v-' + k.kode : '';
  }

  function toast(msg, jenis) {
    const box = $('#toastBox');
    if (!box) return;
    const color =
      jenis === 'error' ? 'bg-rose-600' : jenis === 'success' ? 'bg-emerald-600' : 'bg-navy';
    const div = document.createElement('div');
    div.className =
      'animate-toast pointer-events-auto w-full text-center text-white text-sm font-medium px-4 py-2.5 rounded-xl shadow-lg ' +
      color;
    div.textContent = msg;
    box.appendChild(div);
    setTimeout(() => {
      div.style.transition = 'opacity .25s ease';
      div.style.opacity = '0';
      setTimeout(() => div.remove(), 300);
    }, 3800);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  // ---------------- auth ----------------
  function showLogin() {
    $('#loginPanel').classList.remove('hidden');
    $('#appPanel').classList.add('hidden');
    $('#adminBar').classList.add('hidden');
  }

  function showApp() {
    $('#loginPanel').classList.add('hidden');
    $('#appPanel').classList.remove('hidden');
    $('#adminBar').classList.remove('hidden');
  }

  async function onLoggedIn(session) {
    if (state.session) return;
    state.session = session || {};
    $('#adminEmail').textContent = (session && session.user && session.user.email) || '';
    showApp();
    await loadAll();
  }

  async function handleLogin(e) {
    e.preventDefault();
    const username = $('#adminUser').value.trim().toLowerCase();
    const password = $('#adminPass').value;
    const err = $('#loginError');
    err.classList.add('hidden');
    if (!username || !password) {
      err.textContent = 'Username dan password wajib diisi.';
      err.classList.remove('hidden');
      return;
    }
    const domain = cfg.ADMIN_EMAIL_DOMAIN || 'admin.kepuasan.local';
    const email = username.indexOf('@') > -1 ? username : username + '@' + domain;
    const btn = $('#loginBtn');
    btn.disabled = true;
    btn.textContent = 'Memeriksa…';
    try {
      const { data, error } = await sb.auth.signInWithPassword({ email: email, password: password });
      if (error) {
        err.textContent = 'Login gagal. Periksa username dan password.';
        err.classList.remove('hidden');
        return;
      }
      $('#adminPass').value = '';
      if (data && data.session) await onLoggedIn(data.session);
    } catch (e2) {
      err.textContent = 'Tidak dapat terhubung ke server. Coba lagi.';
      err.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Masuk';
    }
  }

  async function handleLogout() {
    try {
      await sb.auth.signOut();
    } catch (e) {
      /* abaikan */
    }
  }

  // ---------------- data ----------------
  async function loadAll() {
    const [resRows, resPeng] = await Promise.all([
      sb.from('kepuasan_respons').select('*').order('created_at', { ascending: false }),
      sb.from('kepuasan_pengaturan').select('pengisian_dibuka, diperbarui_pada').eq('id', 1).maybeSingle(),
    ]);
    if (resRows.error) {
      console.error(resRows.error);
      toast('Gagal memuat data: ' + resRows.error.message, 'error');
      return;
    }
    state.rows = resRows.data || [];
    if (!resPeng.error && resPeng.data) {
      state.pengaturan = resPeng.data;
    }
    renderToggle();
    renderDashboard();
  }

  function filteredRows() {
    const f = state.filter;
    const cari = f.cari ? f.cari.toLowerCase() : '';
    return state.rows.filter(function (r) {
      if (f.lembaga && r.lembaga !== f.lembaga) return false;
      if (f.hanyaUlang && !r.is_repeat) return false;
      if (cari && String(r.nama || '').toLowerCase().indexOf(cari) === -1) return false;
      return true;
    });
  }

  function barisFilterDesc() {
    const f = state.filter;
    const parts = [];
    if (f.lembaga) parts.push('SK/SM: ' + f.lembaga);
    if (f.cari) parts.push('Cari nama: "' + f.cari + '"');
    if (f.hanyaUlang) parts.push('Hanya isian ulang');
    return parts.length ? parts.join('; ') : 'Semua data';
  }

  // ---------------- perhitungan ----------------
  function nilaiButir(rows, key) {
    const out = [];
    rows.forEach(function (r) {
      const v = r.answers && r.answers[key];
      if (typeof v === 'number' && v >= 1 && v <= 5) out.push(v);
    });
    return out;
  }

  function rata(arr) {
    if (!arr || !arr.length) return null;
    let s = 0;
    for (let i = 0; i < arr.length; i++) s += arr[i];
    return s / arr.length;
  }

  function poolNilai(rows, items, tipe) {
    const out = [];
    items.forEach(function (it) {
      if (it.tipe !== tipe) return;
      nilaiButir(rows, it.kode).forEach(function (v) {
        out.push(v);
      });
    });
    return out;
  }

  function hitungPilihan(rows, key) {
    const map = {};
    rows.forEach(function (r) {
      const v = r.answers && r.answers[key];
      if (v) map[v] = (map[v] || 0) + 1;
    });
    return I.SESI.map(function (s) {
      return { kode: s.kode, materi: s.materi, jumlah: map[s.kode] || 0 };
    })
      .filter(function (x) {
        return x.jumlah > 0;
      })
      .sort(function (a, b) {
        return b.jumlah - a.jumlah;
      });
  }

  function meanBaris(r) {
    const vals = [];
    I.semuaButir().forEach(function (it) {
      const v = r.answers && r.answers[it.kode];
      if (typeof v === 'number' && v >= 1 && v <= 5) vals.push(v);
    });
    return rata(vals);
  }

  function hitung(rows) {
    const items = I.semuaButir();
    const h = { total: rows.length, unik: 0, ulang: 0, item: {} };
    const dev = new Set();
    let minT = null;
    let maxT = null;
    let minIso = null;
    let maxIso = null;
    rows.forEach(function (r) {
      if (r.device_id) dev.add(r.device_id);
      if (r.is_repeat) h.ulang++;
      if (r.created_at) {
        const t = new Date(r.created_at).getTime();
        if (!isNaN(t)) {
          if (minT === null || t < minT) {
            minT = t;
            minIso = r.created_at;
          }
          if (maxT === null || t > maxT) {
            maxT = t;
            maxIso = r.created_at;
          }
        }
      }
    });
    h.unik = dev.size;
    h.periode = minIso ? I.formatWita(minIso) + ' s.d. ' + I.formatWita(maxIso) : '–';

    items.forEach(function (it) {
      const vals = nilaiButir(rows, it.kode);
      const dist = [0, 0, 0, 0, 0];
      vals.forEach(function (v) {
        dist[v - 1]++;
      });
      h.item[it.kode] = { n: vals.length, mean: rata(vals), dist: dist };
    });

    h.sesi = I.SESI.map(function (s) {
      const valsSesi = [];
      const aspek = I.ASPEK_NARASUMBER.map(function (a) {
        const k = s.kode + '_' + a.kode;
        const vals = nilaiButir(rows, k);
        vals.forEach(function (v) {
          valsSesi.push(v);
        });
        return { kode: a.kode, label: a.label, n: vals.length, mean: rata(vals) };
      });
      const responden = rows.filter(function (r) {
        return I.ASPEK_NARASUMBER.some(function (a) {
          const v = r.answers && r.answers[s.kode + '_' + a.kode];
          return typeof v === 'number' && v >= 1 && v <= 5;
        });
      }).length;
      return Object.assign({}, s, {
        aspek: aspek,
        responden: responden,
        mean: rata(valsSesi),
      });
    });

    h.penyelenggara = I.PENYELENGGARA.map(function (b) {
      const info = h.item[b.kode];
      return { kode: b.kode, label: b.label, ket: b.ket, n: info.n, mean: info.mean, dist: info.dist };
    });
    h.umum = I.UMUM.map(function (c) {
      const info = h.item[c.kode];
      return { kode: c.kode, label: c.label, ket: c.ket, n: info.n, mean: info.mean, dist: info.dist };
    });

    h.meanNarasumber = rata(poolNilai(rows, items, 'narasumber'));
    h.meanPenyelenggara = rata(poolNilai(rows, items, 'penyelenggara'));
    h.meanUmum = rata(poolNilai(rows, items, 'umum'));
    h.meanTotal = rata(
      poolNilai(rows, items, 'narasumber')
        .concat(poolNilai(rows, items, 'penyelenggara'))
        .concat(poolNilai(rows, items, 'umum'))
    );
    h.pilihanTerbaik = hitungPilihan(rows, 'materi_terbaik');
    h.pilihanPerbaikan = hitungPilihan(rows, 'materi_perbaikan');
    return h;
  }

  // ---------------- render dashboard ----------------
  function renderToggle() {
    const open = state.pengaturan.pengisian_dibuka !== false;
    const btn = $('#btnTogglePengisian');
    if (!btn) return;
    btn.className =
      'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition ' +
      (open
        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
        : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100');
    $('#pengisianStatus').textContent = 'Pengisian: ' + (open ? 'dibuka' : 'ditutup');
  }

  function renderStatCards(h) {
    const cards = [
      { label: 'Total Respons', val: h.total, sub: 'sesuai filter aktif' },
      { label: 'Perangkat Unik', val: h.unik, sub: 'responden unik' },
      { label: 'Isian Ulang', val: h.ulang, sub: 'perangkat mengisi > 1×' },
    ];
    $('#statCards').innerHTML = cards
      .map(
        (c) =>
          '<div class="bg-white card-shadow rounded-2xl border border-slate-200 p-4">' +
          '<div class="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">' +
          c.label +
          '</div>' +
          '<div class="mt-1 text-2xl sm:text-3xl font-extrabold text-navy tabular-nums">' +
          fmtInt(c.val) +
          '</div>' +
          '<div class="text-[11px] text-slate-400 mt-0.5">' +
          c.sub +
          '</div>' +
          '</div>'
      ).join('');
  }

  function renderIndeks(h) {
    const kat = I.kategori(h.meanTotal);
    $('#indeksCard').innerHTML =
      '<div class="bg-navy text-white card-shadow rounded-2xl p-4 h-full">' +
      '<div class="text-[11px] uppercase tracking-wider text-slate-300 font-semibold">Indeks Kepuasan Total</div>' +
      '<div class="mt-1 flex items-end gap-1.5">' +
      '<span class="text-3xl sm:text-4xl font-extrabold tabular-nums leading-none">' +
      fmt(h.meanTotal) +
      '</span>' +
      '<span class="text-xs text-slate-300 mb-0.5">/ 5,00</span>' +
      '</div>' +
      '<div class="mt-2">' +
      (kat
        ? '<span class="kat kat-' + kat.kode + '">' + kat.label + '</span>'
        : '<span class="text-[11px] text-slate-300">Belum ada data</span>') +
      '</div>' +
      '<div class="mt-2.5 h-2 rounded-full bg-white/15 overflow-hidden">' +
      '<div class="h-full rounded-full bg-teal" style="width:' +
      (h.meanTotal ? Math.round((h.meanTotal / 5) * 100) : 0) +
      '%"></div>' +
      '</div>' +
      '</div>';
  }

  function ringkasCard(label, mean) {
    return (
      '<div class="bg-white card-shadow rounded-2xl border border-slate-200 p-4">' +
      '<div class="flex items-center justify-between gap-2"><span class="text-[11px] sm:text-xs font-semibold text-slate-500">' +
      label +
      '</span>' +
      badgeKat(mean) +
      '</div>' +
      '<div class="mt-1.5 flex items-end gap-1.5"><span class="text-2xl font-extrabold text-navy tabular-nums leading-none">' +
      fmt(mean) +
      '</span><span class="text-[11px] text-slate-400 mb-0.5">/ 5,00</span></div>' +
      '<div class="bar-track mt-2"><div class="bar-fill ' +
      barKelas(mean) +
      '" style="width:' +
      (mean ? Math.round((mean / 5) * 100) : 0) +
      '%"></div></div>' +
      '</div>'
    );
  }

  function renderRingkasTipe(h) {
    $('#ringkasTipe').innerHTML =
      ringkasCard('Narasumber (A1–A5)', h.meanNarasumber) +
      ringkasCard('Penyelenggara (B1–B10)', h.meanPenyelenggara) +
      ringkasCard('Kemanfaatan & Penerapan (C1–C2)', h.meanUmum);
  }

  function renderSesi(h) {
    const list = h.sesi.slice().sort(function (a, b) {
      if (a.mean === null) return 1;
      if (b.mean === null) return -1;
      return b.mean - a.mean;
    });
    $('#sesiBars').innerHTML = list
      .map(function (s) {
        return (
          '<div>' +
          '<div class="flex items-start justify-between gap-2">' +
          '<div class="min-w-0 text-xs sm:text-sm">' +
          '<span class="inline-flex px-1.5 py-0.5 rounded bg-navy text-white text-[10px] font-bold align-middle">' +
          s.kode +
          '</span> ' +
          '<span class="font-semibold text-navy align-middle">' +
          esc(s.narasumber) +
          '</span> ' +
          '<span class="text-slate-300">·</span> ' +
          '<span class="text-slate-600">' +
          esc(s.materi) +
          '</span> ' +
          '<span class="text-[11px] text-slate-400">(n=' +
          s.responden +
          ')</span>' +
          '</div>' +
          '<div class="shrink-0 flex items-center gap-1.5">' +
          '<span class="text-sm font-bold tabular-nums text-navy">' +
          fmt(s.mean) +
          '</span>' +
          badgeKat(s.mean) +
          '</div>' +
          '</div>' +
          '<div class="bar-track mt-1.5"><div class="bar-fill ' +
          barKelas(s.mean) +
          '" style="width:' +
          (s.mean ? Math.round((s.mean / 5) * 100) : 0) +
          '%"></div></div>' +
          '</div>'
        );
      })
      .join('');

    $('#sesiTableBody').innerHTML = h.sesi
      .map(function (s) {
        return (
          '<tr class="border-b border-slate-100 last:border-0">' +
          '<td class="py-2.5 pl-4 sm:pl-0 pr-2"><div class="font-semibold text-navy">' +
          s.kode +
          ' <span class="font-normal text-slate-500">· ' +
          esc(s.narasumber) +
          '</span></div><div class="text-[11px] text-slate-400 max-w-[230px] truncate">' +
          esc(s.materi) +
          '</div></td>' +
          '<td class="py-2.5 px-2 text-center text-slate-500">' +
          s.responden +
          '</td>' +
          s.aspek
            .map(function (a) {
              return (
                '<td class="py-2.5 px-2 text-center tabular-nums" title="' +
                esc(a.label) +
                ' (n=' +
                a.n +
                ')">' +
                fmt(a.mean) +
                '</td>'
              );
            })
            .join('') +
          '<td class="py-2.5 px-2 text-center font-bold tabular-nums text-navy">' +
          fmt(s.mean) +
          '</td>' +
          '<td class="py-2.5 pl-2 pr-4 sm:pr-0">' +
          badgeKat(s.mean) +
          '</td>' +
          '</tr>'
        );
      })
      .join('');
  }

  function renderPenyelenggara(h) {
    $('#penyelenggaraList').innerHTML = h.penyelenggara
      .map(function (b) {
        return (
          '<div>' +
          '<div class="flex items-start justify-between gap-2">' +
          '<div class="min-w-0 text-xs sm:text-sm">' +
          '<span class="font-bold text-navy">' +
          b.kode +
          '</span> <span class="text-slate-700 font-medium">' +
          esc(b.label) +
          '</span>' +
          '<div class="text-[11px] text-slate-400">' +
          esc(b.ket) +
          ' · n=' +
          b.n +
          '</div>' +
          '</div>' +
          '<div class="shrink-0 flex items-center gap-1.5">' +
          '<span class="text-sm font-bold tabular-nums text-navy">' +
          fmt(b.mean) +
          '</span>' +
          badgeKat(b.mean) +
          '</div>' +
          '</div>' +
          '<div class="bar-track mt-1.5"><div class="bar-fill ' +
          barKelas(b.mean) +
          '" style="width:' +
          (b.mean ? Math.round((b.mean / 5) * 100) : 0) +
          '%"></div></div>' +
          '</div>'
        );
      })
      .join('');
  }

  function renderUmum(h) {
    $('#umumList').innerHTML = h.umum
      .map(function (c) {
        return (
          '<div>' +
          '<div class="flex items-start justify-between gap-2">' +
          '<div class="min-w-0 text-xs sm:text-sm">' +
          '<span class="font-bold text-navy">' +
          c.kode +
          '</span> <span class="text-slate-700 font-medium">' +
          esc(c.label) +
          '</span>' +
          '<div class="text-[11px] text-slate-400">' +
          esc(c.ket) +
          ' · n=' +
          c.n +
          '</div>' +
          '</div>' +
          '<div class="shrink-0 flex items-center gap-1.5">' +
          '<span class="text-sm font-bold tabular-nums text-navy">' +
          fmt(c.mean) +
          '</span>' +
          badgeKat(c.mean) +
          '</div>' +
          '</div>' +
          '<div class="bar-track mt-1.5"><div class="bar-fill ' +
          barKelas(c.mean) +
          '" style="width:' +
          (c.mean ? Math.round((c.mean / 5) * 100) : 0) +
          '%"></div></div>' +
          '</div>'
        );
      })
      .join('');

    renderPilihan('#pilihanTerbaik', h.pilihanTerbaik, h.total);
    renderPilihan('#pilihanPerbaikan', h.pilihanPerbaikan, h.total);
  }

  function renderPilihan(sel, arr, total) {
    const el = $(sel);
    if (!el) return;
    if (!arr.length) {
      el.innerHTML = '<p class="text-xs text-slate-400">Belum ada data.</p>';
      return;
    }
    el.innerHTML = arr
      .map(function (x) {
        const pct = total ? Math.round((x.jumlah / total) * 100) : 0;
        return (
          '<div>' +
          '<div class="flex justify-between gap-2 text-xs">' +
          '<span class="text-slate-700 min-w-0"><b class="text-navy">' +
          x.kode +
          '</b> — ' +
          esc(x.materi) +
          '</span>' +
          '<span class="shrink-0 font-semibold tabular-nums text-navy">' +
          x.jumlah +
          ' <span class="font-normal text-slate-400">(' +
          pct +
          '%)</span></span>' +
          '</div>' +
          '<div class="bar-track h-1.5 mt-1"><div class="bar-fill" style="width:' +
          pct +
          '%"></div></div>' +
          '</div>'
        );
      })
      .join('');
  }

  function renderSaran(rows) {
    const list = rows.filter(function (r) {
      return r.catatan && String(r.catatan).trim();
    });
    $('#saranCount').textContent = list.length + ' masukan';
    if (!list.length) {
      $('#saranList').innerHTML = '<p class="text-xs text-slate-400">Belum ada kritik &amp; saran yang ditulis.</p>';
      return;
    }
    const tampil = list.slice(0, 80);
    const html = tampil
      .map(function (r) {
        const ans = r.answers || {};
        const chips = [];
        if (ans.materi_terbaik) {
          chips.push(
            '<span class="inline-block rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100 px-2 py-0.5 text-[10px] font-medium">Terbaik: ' +
              esc(I.labelMateri(ans.materi_terbaik)) +
              '</span>'
          );
        }
        if (ans.materi_perbaikan) {
          chips.push(
            '<span class="inline-block rounded-full bg-amber-50 text-amber-700 border border-amber-100 px-2 py-0.5 text-[10px] font-medium">Perlu diperbaiki: ' +
              esc(I.labelMateri(ans.materi_perbaikan)) +
              '</span>'
          );
        }
        return (
          '<div class="rounded-xl border border-slate-200 bg-slate-50/60 p-3">' +
          '<div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500">' +
          '<span class="font-semibold text-navy">' +
          esc(r.nama || '-') +
          '</span><span>·</span><span>' +
          esc(r.lembaga || '-') +
          '</span><span>·</span><span>' +
          esc(I.formatWita(r.created_at)) +
          '</span>' +
          '</div>' +
          '<p class="mt-1 text-sm text-slate-700 whitespace-pre-line break-words">' +
          esc(String(r.catatan).trim()) +
          '</p>' +
          (chips.length ? '<div class="mt-2 flex flex-wrap gap-1.5">' + chips.join('') + '</div>' : '') +
          '</div>'
        );
      })
      .join('');
    $('#saranList').innerHTML =
      html +
      (list.length > tampil.length
        ? '<p class="text-xs text-slate-400 pt-1">Menampilkan 80 dari ' +
          list.length +
          ' masukan. Ekspor XLSX untuk melihat semuanya.</p>'
        : '');
  }

  function renderResponsTable(rows) {
    $('#responsCount').textContent = 'Menampilkan ' + rows.length + ' respons';
    const tbody = $('#responsTableBody');
    if (!rows.length) {
      tbody.innerHTML =
        '<tr><td colspan="6" class="py-6 text-center text-slate-400">Belum ada data.</td></tr>';
      return;
    }
    tbody.innerHTML = rows
      .map(function (r) {
        return (
          '<tr class="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">' +
          '<td class="py-2.5 pl-4 sm:pl-0 pr-2 whitespace-nowrap text-[11px] sm:text-xs text-slate-500">' +
          esc(I.formatWita(r.created_at)) +
          '</td>' +
          '<td class="py-2.5 px-2 font-medium text-navy">' +
          esc(r.nama || '-') +
          '</td>' +
          '<td class="py-2.5 px-2 text-slate-600">' +
          esc(r.lembaga || '-') +
          '</td>' +
          '<td class="py-2.5 px-2 text-center whitespace-nowrap">' +
          (r.attempt_no || 1) +
          (r.is_repeat ? ' <span class="kat kat-k">ulang</span>' : '') +
          '</td>' +
          '<td class="py-2.5 px-2 text-center tabular-nums">' +
          fmt(meanBaris(r)) +
          '</td>' +
          '<td class="py-2.5 pl-2 pr-4 sm:pr-0 text-right whitespace-nowrap">' +
          '<button type="button" data-detail="' +
          esc(r.id) +
          '" class="text-xs font-semibold text-teal hover:underline">Detail</button>' +
          '<span class="text-slate-300 mx-1">|</span>' +
          '<button type="button" data-hapus="' +
          esc(r.id) +
          '" class="text-xs font-semibold text-rose-600 hover:underline">Hapus</button>' +
          '</td>' +
          '</tr>'
        );
      })
      .join('');
  }

  function renderDashboard() {
    const rows = filteredRows();
    const h = hitung(rows);
    $('#exportFilterNote').textContent = barisFilterDesc();
    renderStatCards(h);
    renderIndeks(h);
    renderRingkasTipe(h);
    renderSesi(h);
    renderPenyelenggara(h);
    renderUmum(h);
    renderSaran(rows);
    renderResponsTable(rows);
  }

  // ---------------- detail & hapus ----------------
  function detailRow(label, val) {
    const v = typeof val === 'number' ? val : null;
    return (
      '<div class="flex items-center justify-between gap-2 py-1 border-b border-slate-100 last:border-0">' +
      '<span class="text-xs text-slate-600">' +
      esc(label) +
      '</span>' +
      '<span class="shrink-0 text-xs font-semibold ' +
      (v ? 'text-navy' : 'text-slate-400') +
      '">' +
      (v ? v + ' · ' + esc(I.labelSkala(v)) : '—') +
      '</span>' +
      '</div>'
    );
  }

  function showDetail(id) {
    const r = state.rows.find(function (x) {
      return x.id === id;
    });
    if (!r) return;
    const ans = r.answers || {};
    $('#detailSub').textContent = (r.nama || '-') + ' · ' + (r.lembaga || '-');

    const info = [
      ['Waktu', I.formatWita(r.created_at)],
      ['Nama', r.nama || '-'],
      ['SK/SM', r.lembaga || '-'],
      ['Perangkat', String(r.device_id || '').slice(0, 8)],
      ['Isian ke-', String(r.attempt_no || 1) + (r.is_repeat ? ' (ulang)' : '')],
      ['Versi aplikasi', r.app_version || '-'],
    ];
    let html =
      '<div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs sm:text-sm">' +
      info
        .map(function (x) {
          return (
            '<div class="flex justify-between gap-2 sm:block">' +
            '<span class="text-slate-500">' +
            esc(x[0]) +
            '</span>' +
            '<span class="font-semibold text-navy sm:block">' +
            esc(x[1]) +
            '</span>' +
            '</div>'
          );
        })
        .join('') +
      '</div>';

    html +=
      '<div><h4 class="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">Narasumber</h4><div class="space-y-2">';
    I.SESI.forEach(function (s) {
      const adaNilai = I.ASPEK_NARASUMBER.some(function (a) {
        const v = ans[s.kode + '_' + a.kode];
        return typeof v === 'number';
      });
      html +=
        '<div class="rounded-xl border border-slate-200 p-3">' +
        '<div class="text-xs font-bold text-navy mb-1">' +
        s.kode +
        ' · ' +
        esc(s.narasumber) +
        ' <span class="font-normal text-slate-500">— ' +
        esc(s.materi) +
        '</span></div>' +
        (adaNilai
          ? I.ASPEK_NARASUMBER.map(function (a) {
              return detailRow(a.kode + '. ' + a.label, ans[s.kode + '_' + a.kode]);
            }).join('')
          : '<div class="text-xs text-slate-400">Tidak mengikuti sesi ini</div>') +
        '</div>';
    });
    html += '</div>';

    html +=
      '<div><h4 class="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">Penyelenggara</h4><div class="rounded-xl border border-slate-200 p-3">' +
      I.PENYELENGGARA.map(function (b) {
        return detailRow(b.kode + '. ' + b.label, ans[b.kode]);
      }).join('') +
      '</div></div>';

    html +=
      '<div><h4 class="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">Penilaian Umum</h4><div class="rounded-xl border border-slate-200 p-3">' +
      I.UMUM.map(function (c) {
        return detailRow(c.kode + '. ' + c.label, ans[c.kode]);
      }).join('') +
      '</div></div>';

    html +=
      '<div><h4 class="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">Pilihan &amp; Catatan</h4><div class="rounded-xl border border-slate-200 p-3 space-y-1.5 text-xs">' +
      '<div><span class="text-slate-500">Materi paling bermanfaat:</span> <span class="font-semibold text-navy">' +
      (ans.materi_terbaik ? esc(I.labelMateri(ans.materi_terbaik)) : '—') +
      '</span></div>' +
      '<div><span class="text-slate-500">Materi perlu diperbaiki:</span> <span class="font-semibold text-navy">' +
      (ans.materi_perbaikan ? esc(I.labelMateri(ans.materi_perbaikan)) : '—') +
      '</span></div>' +
      '<div><span class="text-slate-500">Kritik &amp; saran:</span>' +
      (r.catatan && String(r.catatan).trim()
        ? '<p class="mt-1 text-slate-700 whitespace-pre-line break-words">' + esc(String(r.catatan).trim()) + '</p>'
        : ' <span class="text-slate-400">—</span>') +
      '</div></div></div>';

    $('#detailBody').innerHTML = html;
    $('#detailModal').classList.remove('hidden');
  }

  function closeDetail() {
    $('#detailModal').classList.add('hidden');
  }

  function askDelete(id) {
    const r = state.rows.find(function (x) {
      return x.id === id;
    });
    if (!r) return;
    state.selectedDeleteId = id;
    $('#deleteText').textContent =
      'Respons atas nama "' +
      (r.nama || '-') +
      '" (' +
      (r.lembaga || '-') +
      ', ' +
      I.formatWita(r.created_at) +
      ') akan dihapus permanen dari server dan tidak bisa dikembalikan.';
    $('#deleteModal').classList.remove('hidden');
  }

  function closeDelete() {
    state.selectedDeleteId = null;
    $('#deleteModal').classList.add('hidden');
  }

  async function confirmDelete() {
    const id = state.selectedDeleteId;
    if (!id) return;
    const btn = $('#btnDeleteConfirm');
    btn.disabled = true;
    btn.textContent = 'Menghapus…';
    try {
      const { error } = await sb.from('kepuasan_respons').delete().eq('id', id);
      if (error) {
        toast('Gagal menghapus: ' + error.message, 'error');
        return;
      }
      closeDelete();
      toast('Respons dihapus.', 'success');
      await loadAll();
    } catch (e) {
      toast('Gagal menghapus: ' + (e.message || 'kesalahan jaringan.'), 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Ya, Hapus';
    }
  }

  async function togglePengisian() {
    const target = !(state.pengaturan.pengisian_dibuka !== false);
    const { error } = await sb
      .from('kepuasan_pengaturan')
      .update({ pengisian_dibuka: target, diperbarui_pada: new Date().toISOString() })
      .eq('id', 1);
    if (error) {
      toast('Gagal mengubah status: ' + error.message, 'error');
      return;
    }
    state.pengaturan.pengisian_dibuka = target;
    renderToggle();
    toast(target ? 'Pengisian survei dibuka.' : 'Pengisian survei ditutup.', 'success');
  }

  // ---------------- ekspor ----------------
  function namaFile(ext) {
    return 'kepuasan-tendik-2026_' + I.stampWita() + '.' + ext;
  }

  function buatWorkbook(rows, h) {
    const XLSX = window.XLSX;
    const wb = XLSX.utils.book_new();
    const filterDesc = barisFilterDesc();
    const tgl = I.formatWita(new Date().toISOString());
    const kelasTipe = { narasumber: 'Narasumber', penyelenggara: 'Penyelenggara', umum: 'Umum' };

    function lebar(cols) {
      return cols.map(function (w) {
        return { wch: w };
      });
    }

    // 1) Rekap
    const aoaRekap = [
      ['REKAP KEPUASAN PESERTA — ' + String(I.EVENT.nama).toUpperCase()],
      [I.EVENT.tanggal + ' (' + I.EVENT.zona + ')'],
      [],
      ['Diekspor (WITA)', tgl],
      ['Filter data', filterDesc],
      [],
      ['RINGKASAN'],
      ['Jumlah respons', h.total],
      ['Perangkat unik', h.unik],
      ['Isian ulang (perangkat sama)', h.ulang],
      ['Periode pengisian', h.periode],
      [],
      ['INDEKS KEPUASAN', 'Skor (1–5)', 'Kategori'],
      ['Indeks Kepuasan Total', angka(h.meanTotal), katLabel(h.meanTotal)],
      ['Narasumber (A1–A5)', angka(h.meanNarasumber), katLabel(h.meanNarasumber)],
      ['Penyelenggara (B1–B10)', angka(h.meanPenyelenggara), katLabel(h.meanPenyelenggara)],
      ['Kemanfaatan & Penerapan (C1–C2)', angka(h.meanUmum), katLabel(h.meanUmum)],
      [],
      ['SKOR PER SESI / NARASUMBER'],
      ['Sesi', 'Hari', 'Waktu', 'Materi', 'Narasumber', 'PIC', 'Responden', 'A1', 'A2', 'A3', 'A4', 'A5', 'Rerata Sesi', 'Kategori'],
    ];
    h.sesi.forEach(function (s) {
      aoaRekap.push([
        s.kode, s.hariLabel, s.waktu, s.materi, s.narasumber, s.pic, s.responden,
        angka(s.aspek[0].mean), angka(s.aspek[1].mean), angka(s.aspek[2].mean), angka(s.aspek[3].mean), angka(s.aspek[4].mean),
        angka(s.mean), katLabel(s.mean),
      ]);
    });
    aoaRekap.push([]);
    aoaRekap.push(['SKOR PENYELENGGARA (B1–B10)']);
    aoaRekap.push(['Kode', 'Aspek', 'Keterangan', 'Responden', 'Skor Rata-rata', 'Kategori', '1', '2', '3', '4', '5']);
    h.penyelenggara.forEach(function (b) {
      aoaRekap.push([b.kode, b.label, b.ket, b.n, angka(b.mean), katLabel(b.mean), b.dist[0], b.dist[1], b.dist[2], b.dist[3], b.dist[4]]);
    });
    let ws = XLSX.utils.aoa_to_sheet(aoaRekap);
    ws['!cols'] = lebar([30, 30, 12, 44, 22, 20, 11, 8, 8, 8, 8, 8, 12, 14]);
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap');

    // 2) Per Sesi
    const aoaSesi = [
      ['Sesi', 'Hari', 'Tanggal', 'Waktu', 'Durasi', 'Materi', 'Narasumber', 'PIC', 'Responden',
        'A1 Penguasaan Materi', 'A2 Kejelasan Penyampaian', 'A3 Interaksi & Motivasi', 'A4 Kesesuaian Materi', 'A5 Disiplin & Media', 'Rerata Sesi', 'Kategori'],
    ];
    h.sesi.forEach(function (s) {
      aoaSesi.push([
        s.kode, s.hariLabel, s.tanggal, s.waktu, s.durasi, s.materi, s.narasumber, s.pic, s.responden,
        angka(s.aspek[0].mean), angka(s.aspek[1].mean), angka(s.aspek[2].mean), angka(s.aspek[3].mean), angka(s.aspek[4].mean),
        angka(s.mean), katLabel(s.mean),
      ]);
    });
    ws = XLSX.utils.aoa_to_sheet(aoaSesi);
    ws['!cols'] = lebar([6, 32, 11, 11, 14, 44, 20, 16, 11, 12, 12, 12, 12, 12, 12, 14]);
    XLSX.utils.book_append_sheet(wb, ws, 'Per Sesi');

    // 3) Per Aspek (semua butir skor)
    const aoaAspek = [
      ['Kode', 'Kelompok', 'Sesi', 'Narasumber', 'Aspek', 'Keterangan', 'Responden', '1', '2', '3', '4', '5', 'Rata-rata', 'Kategori'],
    ];
    I.semuaButir().forEach(function (it) {
      const info = h.item[it.kode];
      aoaAspek.push([
        it.kode, kelasTipe[it.tipe], it.tipe === 'narasumber' ? it.kodeSesi : '-', it.narasumber || '-',
        it.label, it.ket, info.n, info.dist[0], info.dist[1], info.dist[2], info.dist[3], info.dist[4],
        angka(info.mean), katLabel(info.mean),
      ]);
    });
    ws = XLSX.utils.aoa_to_sheet(aoaAspek);
    ws['!cols'] = lebar([9, 14, 6, 18, 32, 46, 11, 6, 6, 6, 6, 6, 11, 14]);
    XLSX.utils.book_append_sheet(wb, ws, 'Per Aspek');

    // 4) Penyelenggara
    const aoaPen = [
      ['Kode', 'Aspek', 'Keterangan', 'Responden', '1', '2', '3', '4', '5', 'Skor Rata-rata', 'Kategori'],
    ];
    h.penyelenggara.forEach(function (b) {
      aoaPen.push([b.kode, b.label, b.ket, b.n, b.dist[0], b.dist[1], b.dist[2], b.dist[3], b.dist[4], angka(b.mean), katLabel(b.mean)]);
    });
    ws = XLSX.utils.aoa_to_sheet(aoaPen);
    ws['!cols'] = lebar([7, 32, 48, 11, 6, 6, 6, 6, 6, 13, 14]);
    XLSX.utils.book_append_sheet(wb, ws, 'Penyelenggara');

    // 5) Umum & Pilihan
    const aoaUmum = [
      ['PENILAIAN UMUM (C1–C2)'],
      ['Kode', 'Aspek', 'Keterangan', 'Responden', '1', '2', '3', '4', '5', 'Skor Rata-rata', 'Kategori'],
    ];
    h.umum.forEach(function (c) {
      aoaUmum.push([c.kode, c.label, c.ket, c.n, c.dist[0], c.dist[1], c.dist[2], c.dist[3], c.dist[4], angka(c.mean), katLabel(c.mean)]);
    });
    aoaUmum.push([], ['MATERI PALING BERMANFAAT'], ['Kode', 'Materi', 'Jumlah', 'Persen']);
    h.pilihanTerbaik.forEach(function (x) {
      aoaUmum.push([x.kode, x.materi, x.jumlah, (h.total ? Math.round((x.jumlah / h.total) * 1000) / 10 : 0) + '%']);
    });
    aoaUmum.push([], ['MATERI PERLU DIPERBAIKI'], ['Kode', 'Materi', 'Jumlah', 'Persen']);
    h.pilihanPerbaikan.forEach(function (x) {
      aoaUmum.push([x.kode, x.materi, x.jumlah, (h.total ? Math.round((x.jumlah / h.total) * 1000) / 10 : 0) + '%']);
    });
    ws = XLSX.utils.aoa_to_sheet(aoaUmum);
    ws['!cols'] = lebar([7, 32, 46, 11, 6, 6, 6, 6, 6, 13, 14]);
    XLSX.utils.book_append_sheet(wb, ws, 'Umum & Pilihan');

    // 6) Saran
    const aoaSaran = [
      ['No', 'Waktu (WITA)', 'Nama', 'SK/SM', 'C1', 'C2', 'Materi Paling Bermanfaat', 'Materi Perlu Diperbaiki', 'Kritik & Saran'],
    ];
    rows
      .filter(function (r) {
        return r.catatan && String(r.catatan).trim();
      })
      .forEach(function (r, i) {
        const ans = r.answers || {};
        aoaSaran.push([
          i + 1, I.formatWita(r.created_at), r.nama || '', r.lembaga || '',
          angka(ans.C1), angka(ans.C2),
          ans.materi_terbaik ? I.labelMateri(ans.materi_terbaik) : '',
          ans.materi_perbaikan ? I.labelMateri(ans.materi_perbaikan) : '',
          String(r.catatan).trim(),
        ]);
      });
    ws = XLSX.utils.aoa_to_sheet(aoaSaran);
    ws['!cols'] = lebar([5, 22, 24, 28, 6, 6, 36, 36, 60]);
    XLSX.utils.book_append_sheet(wb, ws, 'Saran');

    // 7) Data Mentah
    const kolom = I.kolomDataMentah();
    const aoaMentah = [['No'].concat(kolom.map(function (c) { return c.label; }))];
    rows.forEach(function (r, i) {
      aoaMentah.push([i + 1].concat(I.dataMentahRow(r)));
    });
    ws = XLSX.utils.aoa_to_sheet(aoaMentah);
    ws['!cols'] = lebar([5].concat(kolom.map(function (c) { return Math.min(Math.max(c.label.length + 2, 10), 44); })));
    if (rows.length) {
      ws['!autofilter'] = {
        ref: XLSX.utils.encode_range({
          s: { r: 0, c: 0 },
          e: { r: aoaMentah.length - 1, c: kolom.length },
        }),
      };
    }
    XLSX.utils.book_append_sheet(wb, ws, 'Data Mentah');

    // 8) Kamus Kode
    const aoaKamus = [
      ['KAMUS KODE & SKALA'],
      [],
      ['SKALA 1–5'],
      ['Nilai', 'Label', 'Keterangan'],
    ];
    I.SKALA.forEach(function (s) {
      aoaKamus.push([s.nilai, s.label, s.ket]);
    });
    aoaKamus.push([], ['KATEGORI RATA-RATA'], ['Kategori', 'Rentang Skor']);
    I.KATEGORI.forEach(function (k) {
      aoaKamus.push([k.label, fmt(k.min) + ' – ' + fmt(k.max)]);
    });
    aoaKamus.push([], ['BUTIR PENILAIAN'], ['Kode', 'Kelompok', 'Sesi / Narasumber', 'Butir', 'Keterangan']);
    I.semuaButir().forEach(function (it) {
      aoaKamus.push([
        it.kode, kelasTipe[it.tipe], it.tipe === 'narasumber' ? it.kodeSesi + ' — ' + it.narasumber : '-',
        it.label, it.ket,
      ]);
    });
    aoaKamus.push(
      [],
      ['KOLOM TAMBAHAN DATA MENTAH'],
      ['Kolom', 'Keterangan'],
      ['Waktu Isi (WITA)', 'Waktu pengiriman responden (zona WITA / Asia/Makassar)'],
      ['ID Perangkat', '8 karakter awal ID perangkat (untuk mendeteksi isian ulang, bukan data pribadi)'],
      ['Ke-', 'Urutan isian dari perangkat yang sama (1 = pertama)'],
      ['Isian Ulang', '"Ya" bila perangkat yang sama pernah mengirim sebelumnya'],
      ['Materi Paling Bermanfaat', 'Pilihan materi (kode S1–S6)'],
      ['Materi Perlu Diperbaiki', 'Pilihan materi (kode S1–S6, opsional)'],
      [],
      ['Catatan', 'Sel kosong pada S1_A1 … S6_A5 berarti responden menandai sesi tersebut "tidak diikuti".'],
      ['Catatan', 'Skor 1–5; kosong = tidak dinilai, tidak dihitung dalam rata-rata.']
    );
    ws = XLSX.utils.aoa_to_sheet(aoaKamus);
    ws['!cols'] = lebar([28, 16, 28, 40, 48]);
    XLSX.utils.book_append_sheet(wb, ws, 'Kamus Kode');

    return wb;
  }

  function exportXlsx() {
    try {
      const rows = filteredRows();
      const h = hitung(rows);
      const wb = buatWorkbook(rows, h);
      window.XLSX.writeFile(wb, namaFile('xlsx'));
      toast('File XLSX lengkap diunduh.', 'success');
    } catch (e) {
      console.error(e);
      toast('Gagal membuat XLSX: ' + (e.message || 'kesalahan.'), 'error');
    }
  }

  function exportCsv() {
    try {
      const rows = filteredRows();
      const kolom = I.kolomDataMentah();
      const aoa = [['No'].concat(kolom.map(function (c) { return c.label; }))];
      rows.forEach(function (r, i) {
        aoa.push([i + 1].concat(I.dataMentahRow(r)));
      });
      const ws = window.XLSX.utils.aoa_to_sheet(aoa);
      const csv = '\uFEFF' + window.XLSX.utils.sheet_to_csv(ws, { FS: ',' });
      downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), namaFile('csv'));
      toast('File CSV diunduh.', 'success');
    } catch (e) {
      console.error(e);
      toast('Gagal membuat CSV: ' + (e.message || 'kesalahan.'), 'error');
    }
  }

  function exportJson() {
    try {
      const rows = filteredRows();
      const payload = {
        aplikasi: 'survei-kepuasan-pelatihan-tendik-2026',
        versi: I.APP_VERSION,
        diekspor: new Date().toISOString(),
        filter: barisFilterDesc(),
        jumlah: rows.length,
        kamus: I.semuaButir(),
        data: rows,
      };
      downloadBlob(
        new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
        'kepuasan-tendik-2026_backup_' + I.stampWita() + '.json'
      );
      toast('Backup JSON diunduh.', 'success');
    } catch (e) {
      toast('Gagal membuat JSON: ' + (e.message || 'kesalahan.'), 'error');
    }
  }

  function buatHtmlCetak(rows, h) {
    const barisSesi = h.sesi
      .map(function (s) {
        return (
          '<tr><td>' + s.kode + '</td><td>' + esc(s.narasumber) + '</td><td>' + esc(s.materi) + '</td>' +
          '<td class="c">' + s.responden + '</td>' +
          s.aspek.map(function (a) { return '<td class="c">' + fmt(a.mean) + '</td>'; }).join('') +
          '<td class="c"><b>' + fmt(s.mean) + '</b></td><td>' + esc(katLabel(s.mean)) + '</td></tr>'
        );
      })
      .join('');
    const barisPen = h.penyelenggara
      .map(function (b) {
        return (
          '<tr><td>' + b.kode + '</td><td>' + esc(b.label) + '</td><td class="c">' + b.n + '</td>' +
          '<td class="c"><b>' + fmt(b.mean) + '</b></td><td>' + esc(katLabel(b.mean)) + '</td></tr>'
        );
      })
      .join('');
    const barisUmum = h.umum
      .map(function (c) {
        return (
          '<tr><td>' + c.kode + '</td><td>' + esc(c.label) + '</td><td class="c">' + c.n + '</td>' +
          '<td class="c"><b>' + fmt(c.mean) + '</b></td><td>' + esc(katLabel(c.mean)) + '</td></tr>'
        );
      })
      .join('');
    const kat = I.kategori(h.meanTotal);
    const saran = rows.filter(function (r) {
      return r.catatan && String(r.catatan).trim();
    });

    return (
      '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>Laporan Kepuasan Peserta</title>' +
      '<style>' +
      '@page{size:A4;margin:15mm}' +
      'body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;font-size:11px;line-height:1.45}' +
      'h1{font-size:17px;color:#1a2e4c;margin:0 0 2px}' +
      'h2{font-size:13px;color:#1a2e4c;margin:16px 0 6px;border-bottom:2px solid #1b9a84;padding-bottom:2px}' +
      '.meta{color:#475569;font-size:10px;margin-bottom:10px}' +
      'table{width:100%;border-collapse:collapse;font-size:10px;margin-bottom:4px}' +
      'th,td{border:1px solid #cbd5e1;padding:3px 5px;vertical-align:top;text-align:left}' +
      'th{background:#1a2e4c;color:#fff;font-weight:600}' +
      '.c{text-align:center;font-variant-numeric:tabular-nums}' +
      '.stat{display:flex;gap:10px;margin:8px 0 4px}' +
      '.stat div{flex:1;border:1px solid #cbd5e1;border-radius:6px;padding:7px 9px}' +
      '.stat b{display:block;font-size:17px;color:#1a2e4c}' +
      '.stat span{font-size:9px;color:#64748b;text-transform:uppercase;letter-spacing:.04em}' +
      '.saran{border:1px solid #cbd5e1;border-radius:6px;padding:6px 8px;margin-bottom:5px;page-break-inside:avoid}' +
      '.saran .who{font-size:9px;color:#64748b;margin-bottom:2px}' +
      '</style></head><body>' +
      '<h1>Laporan Kepuasan Peserta — ' + esc(I.EVENT.nama) + '</h1>' +
      '<div class="meta">' + esc(I.EVENT.tanggal) + ' (' + esc(I.EVENT.zona) + ') · Diekspor ' + esc(I.formatWita(new Date().toISOString())) + ' · Filter: ' + esc(barisFilterDesc()) + '</div>' +
      '<div class="stat">' +
      '<div><span>Total Respons</span><b>' + fmtInt(h.total) + '</b></div>' +
      '<div><span>Perangkat Unik</span><b>' + fmtInt(h.unik) + '</b></div>' +
      '<div><span>Isian Ulang</span><b>' + fmtInt(h.ulang) + '</b></div>' +
      '<div><span>Indeks Kepuasan</span><b>' + fmt(h.meanTotal) + ' / 5</b>' + (kat ? esc(kat.label) : '') + '</div>' +
      '</div>' +
      '<h2>Indeks Kepuasan</h2>' +
      '<table><tr><th>Komponen</th><th class="c">Skor (1–5)</th><th>Kategori</th></tr>' +
      '<tr><td>Indeks Kepuasan Total</td><td class="c"><b>' + fmt(h.meanTotal) + '</b></td><td>' + esc(katLabel(h.meanTotal)) + '</td></tr>' +
      '<tr><td>Narasumber (A1–A5)</td><td class="c">' + fmt(h.meanNarasumber) + '</td><td>' + esc(katLabel(h.meanNarasumber)) + '</td></tr>' +
      '<tr><td>Penyelenggara (B1–B10)</td><td class="c">' + fmt(h.meanPenyelenggara) + '</td><td>' + esc(katLabel(h.meanPenyelenggara)) + '</td></tr>' +
      '<tr><td>Kemanfaatan &amp; Penerapan (C1–C2)</td><td class="c">' + fmt(h.meanUmum) + '</td><td>' + esc(katLabel(h.meanUmum)) + '</td></tr>' +
      '</table>' +
      '<h2>Skor per Sesi / Narasumber</h2>' +
      '<table><tr><th>Sesi</th><th>Narasumber</th><th>Materi</th><th class="c">n</th><th class="c">A1</th><th class="c">A2</th><th class="c">A3</th><th class="c">A4</th><th class="c">A5</th><th class="c">Rerata</th><th>Kategori</th></tr>' +
      barisSesi + '</table>' +
      '<h2>Skor Penyelenggara (B1–B10)</h2>' +
      '<table><tr><th>Kode</th><th>Aspek</th><th class="c">n</th><th class="c">Skor</th><th>Kategori</th></tr>' + barisPen + '</table>' +
      '<h2>Penilaian Umum (C1–C2)</h2>' +
      '<table><tr><th>Kode</th><th>Aspek</th><th class="c">n</th><th class="c">Skor</th><th>Kategori</th></tr>' + barisUmum + '</table>' +
      '<h2>Kritik &amp; Saran (' + saran.length + ')</h2>' +
      (saran.length
        ? saran.slice(0, 50).map(function (r) {
            return (
              '<div class="saran"><div class="who">' + esc(r.nama || '-') + ' · ' + esc(r.lembaga || '-') + ' · ' + esc(I.formatWita(r.created_at)) + '</div>' +
              esc(String(r.catatan).trim()).replace(/\n/g, '<br>') + '</div>'
            );
          }).join('') + (saran.length > 50 ? '<div class="meta">Menampilkan 50 dari ' + saran.length + ' masukan; lihat XLSX untuk semuanya.</div>' : '')
        : '<div class="meta">Tidak ada kritik &amp; saran yang ditulis.</div>') +
      '</body></html>'
    );
  }

  function cetakPdf() {
    try {
      const rows = filteredRows();
      const h = hitung(rows);
      const frame = document.getElementById('printFrame');
      frame.onload = function () {
        try {
          frame.contentWindow.focus();
          frame.contentWindow.print();
        } catch (e) {
          toast('Gagal membuka jendela cetak: ' + e.message, 'error');
        }
      };
      frame.srcdoc = buatHtmlCetak(rows, h);
    } catch (e) {
      console.error(e);
      toast('Gagal menyiapkan cetakan: ' + e.message, 'error');
    }
  }

  function teksRingkasan(rows, h) {
    const lines = [];
    lines.push('REKAP KEPUASAN PESERTA — ' + String(I.EVENT.nama).toUpperCase());
    lines.push(I.EVENT.tanggal + ' (' + I.EVENT.zona + ')');
    lines.push('Filter: ' + barisFilterDesc());
    lines.push('');
    lines.push('Jumlah respons: ' + h.total + ' (perangkat unik: ' + h.unik + ', isian ulang: ' + h.ulang + ')');
    lines.push('Indeks Kepuasan Total: ' + fmt(h.meanTotal) + ' / 5,00' + (I.kategori(h.meanTotal) ? ' (' + I.kategori(h.meanTotal).label + ')' : ''));
    lines.push('- Narasumber (A1–A5): ' + fmt(h.meanNarasumber) + ' (' + (katLabel(h.meanNarasumber) || '-') + ')');
    lines.push('- Penyelenggara (B1–B10): ' + fmt(h.meanPenyelenggara) + ' (' + (katLabel(h.meanPenyelenggara) || '-') + ')');
    lines.push('- Kemanfaatan & Penerapan (C1–C2): ' + fmt(h.meanUmum) + ' (' + (katLabel(h.meanUmum) || '-') + ')');
    lines.push('');
    lines.push('Rata-rata per sesi:');
    h.sesi.forEach(function (s) {
      lines.push('- ' + s.kode + ' ' + s.narasumber + ': ' + fmt(s.mean) + ' (' + (katLabel(s.mean) || '-') + ')');
    });
    const valid = h.sesi
      .filter(function (s) {
        return s.mean !== null;
      })
      .sort(function (a, b) {
        return b.mean - a.mean;
      });
    if (valid.length) {
      lines.push('');
      lines.push('Sesi tertinggi: ' + valid[0].kode + ' — ' + valid[0].narasumber + ' (' + fmt(valid[0].mean) + ')');
      lines.push('Sesi terendah: ' + valid[valid.length - 1].kode + ' — ' + valid[valid.length - 1].narasumber + ' (' + fmt(valid[valid.length - 1].mean) + ')');
    }
    return lines.join('\n');
  }

  async function salinRingkasan() {
    const rows = filteredRows();
    const h = hitung(rows);
    const teks = teksRingkasan(rows, h);
    try {
      await navigator.clipboard.writeText(teks);
      toast('Ringkasan disalin ke clipboard.', 'success');
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = teks;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        toast('Ringkasan disalin ke clipboard.', 'success');
      } catch (e2) {
        toast('Gagal menyalin: ' + (e.message || 'clipboard tidak tersedia.'), 'error');
      }
      ta.remove();
    }
  }

  // ---------------- events & init ----------------
  function bindEvents() {
    $('#loginForm').addEventListener('submit', handleLogin);
    $('#btnLogout').addEventListener('click', handleLogout);
    $('#btnLogoutMobile').addEventListener('click', handleLogout);
    $('#btnRefresh').addEventListener('click', loadAll);
    $('#btnTogglePengisian').addEventListener('click', togglePengisian);

    $('#filterLembaga').addEventListener('change', function (e) {
      state.filter.lembaga = e.target.value;
      renderDashboard();
    });
    $('#filterCari').addEventListener('input', function (e) {
      state.filter.cari = e.target.value.trim();
      renderDashboard();
    });
    $('#filterUlang').addEventListener('change', function (e) {
      state.filter.hanyaUlang = e.target.checked;
      renderDashboard();
    });
    $('#btnResetFilter').addEventListener('click', function () {
      state.filter = { lembaga: '', cari: '', hanyaUlang: false };
      $('#filterLembaga').value = '';
      $('#filterCari').value = '';
      $('#filterUlang').checked = false;
      renderDashboard();
    });

    $('#btnExportXlsx').addEventListener('click', exportXlsx);
    $('#btnExportCsv').addEventListener('click', exportCsv);
    $('#btnExportJson').addEventListener('click', exportJson);
    $('#btnPrint').addEventListener('click', cetakPdf);
    $('#btnCopySummary').addEventListener('click', salinRingkasan);

    $('#responsTableBody').addEventListener('click', function (e) {
      const btnDetail = e.target.closest('[data-detail]');
      if (btnDetail) {
        showDetail(btnDetail.getAttribute('data-detail'));
        return;
      }
      const btnHapus = e.target.closest('[data-hapus]');
      if (btnHapus) askDelete(btnHapus.getAttribute('data-hapus'));
    });

    $('#detailClose').addEventListener('click', closeDetail);
    $('#detailModal').addEventListener('click', function (e) {
      if (e.target === $('#detailModal')) closeDetail();
    });
    $('#btnDeleteCancel').addEventListener('click', closeDelete);
    $('#btnDeleteConfirm').addEventListener('click', confirmDelete);
    $('#deleteModal').addEventListener('click', function (e) {
      if (e.target === $('#deleteModal')) closeDelete();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeDetail();
        closeDelete();
      }
    });
  }

  async function init() {
    const selLembaga = $('#filterLembaga');
    I.LEMBAGA.forEach(function (l) {
      const opt = document.createElement('option');
      opt.value = l;
      opt.textContent = l;
      selLembaga.appendChild(opt);
    });
    bindEvents();

    sb.auth.onAuthStateChange(function (event, session) {
      if (event === 'SIGNED_OUT') {
        state.session = null;
        state.rows = [];
        showLogin();
      } else if (session && !state.session && event === 'SIGNED_IN') {
        onLoggedIn(session);
      }
    });

    try {
      const { data } = await sb.auth.getSession();
      if (data && data.session) {
        await onLoggedIn(data.session);
      } else {
        showLogin();
      }
    } catch (e) {
      showLogin();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
