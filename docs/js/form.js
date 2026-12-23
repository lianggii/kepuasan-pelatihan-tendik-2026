/* Logika halaman survei kepuasan peserta. */
(function () {
  'use strict';

  const I = window.INSTRUMEN;
  const cfg = window.KEPUASAN_CONFIG || {};
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);

  const KEY_DEVICE = 'kepuasan_device_v1';
  const KEY_DRAFT = 'kepuasan_draft_v1';
  const KEY_SUBMITTED = 'kepuasan_pernah_isi_v1';
  const COOKIE_DEVICE = 'kepuasan_device';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const state = {
    deviceId: '',
    nama: '',
    lembaga: '',
    answers: {}, // kode butir -> 1..5
    tidakDiikuti: new Set(), // 'S1'..'S6'
    materiTerbaik: '',
    materiPerbaikan: '',
    catatan: '',
    dibuka: true,
    mengirim: false,
  };

  let saveTimer = null;
  let serverJumlah = 0;
  let serverTerakhir = null;
  let localSubmitted = false;

  // ---------------- util ----------------
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(msg, jenis) {
    const box = $('#toastBox');
    if (!box) return;
    const color =
      jenis === 'error'
        ? 'bg-rose-600'
        : jenis === 'success'
          ? 'bg-emerald-600'
          : 'bg-navy';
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

  function jamWita() {
    try {
      return new Date().toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Makassar',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch (e) {
      return '';
    }
  }

  function isSuccessVisible() {
    const el = $('#successPanel');
    return el && !el.classList.contains('hidden');
  }

  // ---------------- identitas perangkat ----------------
  function getCookie(name) {
    const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  }

  function setCookie(name, value, days) {
    try {
      const maxAge = days * 24 * 60 * 60;
      document.cookie =
        name + '=' + encodeURIComponent(value) + '; path=/; max-age=' + maxAge + '; SameSite=Lax';
    } catch (e) {
      /* cookie diblokir: abaikan */
    }
  }

  function uuid() {
    try {
      if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    } catch (e) {
      /* lanjut fallback */
    }
    const acak = () => Math.random().toString(16).slice(2);
    return 'dev-' + Date.now().toString(16) + '-' + acak() + acak();
  }

  function getDeviceId() {
    let id = '';
    try {
      id = localStorage.getItem(KEY_DEVICE) || '';
    } catch (e) {
      /* storage diblokir */
    }
    if (!id) id = getCookie(COOKIE_DEVICE);
    if (!id) id = uuid();
    try {
      localStorage.setItem(KEY_DEVICE, id);
    } catch (e) {
      /* abaikan */
    }
    setCookie(COOKIE_DEVICE, id, 730);
    return id;
  }

  // ---------------- render statis ----------------
  function buildStaticOptions() {
    const selLembaga = $('#lembaga');
    selLembaga.insertAdjacentHTML(
      'beforeend',
      I.LEMBAGA.map((l) => '<option value="' + esc(l) + '">' + esc(l) + '</option>').join('')
    );

    const legend = I.SKALA.map(
      (s) =>
        '<li class="flex items-start gap-2">' +
        '<span class="mt-0.5 inline-flex w-5 h-5 shrink-0 items-center justify-center rounded-md bg-navy text-white text-[11px] font-bold">' +
        s.nilai +
        '</span>' +
        '<span><b class="text-navy">' +
        esc(s.label) +
        '</b><span class="text-slate-500"> — ' +
        esc(s.ket) +
        '</span></span></li>'
    ).join('');
    $('#skalaLegend').innerHTML = legend;

    const opsiMateri = I.SESI.map(
      (s) =>
        '<option value="' +
        s.kode +
        '">' +
        s.kode +
        ' — ' +
        esc(s.materi) +
        ' (' +
        esc(s.narasumber) +
        ')</option>'
    ).join('');
    $('#materiTerbaik').insertAdjacentHTML('beforeend', opsiMateri);
    $('#materiPerbaikan').insertAdjacentHTML('beforeend', opsiMateri);
  }

  function ratingRowHtml(key, label, ket) {
    const btns = I.SKALA_NAIK.map(
      (x) =>
        '<button type="button" class="rate-btn" data-val="' +
        x.nilai +
        '" aria-label="' +
        x.nilai +
        ' — ' +
        esc(x.label) +
        '" aria-pressed="false" title="' +
        x.nilai +
        ' · ' +
        esc(x.label) +
        '">' +
        x.nilai +
        '</button>'
    ).join('');
    return (
      '<div class="rating-row rounded-xl border border-slate-200 p-3" data-key="' +
      key +
      '">' +
      '<div class="flex items-start justify-between gap-2">' +
      '<div class="min-w-0">' +
      '<div class="text-[13px] sm:text-sm font-semibold text-navy leading-snug">' +
      esc(label) +
      '</div>' +
      '<div class="text-[11px] text-slate-500 mt-0.5 leading-snug">' +
      esc(ket) +
      '</div>' +
      '</div>' +
      '<span class="nilai-badge shrink-0">Belum</span>' +
      '</div>' +
      '<div class="rating-btns grid grid-cols-5 gap-1.5 mt-2.5">' +
      btns +
      '</div>' +
      '</div>'
    );
  }

  function renderSesiCards() {
    $('#sesiContainer').innerHTML = I.SESI.map((s) => {
      const rows = I.ASPEK_NARASUMBER.map((a) =>
        ratingRowHtml(s.kode + '_' + a.kode, a.kode + '. ' + a.label, a.ket)
      ).join('');
      return (
        '<div class="sesi-card card-shadow rounded-2xl border border-slate-200 overflow-hidden" data-sesi="' +
        s.kode +
        '">' +
        '<div class="bg-navy text-white px-4 py-3">' +
        '<div class="flex items-center justify-between gap-2">' +
        '<span class="text-[11px] font-bold tracking-wide px-2 py-0.5 rounded-md bg-teal text-white">' +
        s.kode +
        '</span>' +
        '<span class="text-[11px] text-slate-300">' +
        esc(s.hariLabel) +
        ' · ' +
        esc(s.waktu) +
        ' WITA</span>' +
        '</div>' +
        '<h3 class="mt-1.5 text-sm sm:text-base font-bold leading-snug">' +
        esc(s.materi) +
        '</h3>' +
        '<p class="text-[11px] sm:text-xs text-slate-200 mt-1">Narasumber: <span class="font-semibold text-white">' +
        esc(s.narasumber) +
        '</span> &nbsp;·&nbsp; PIC: ' +
        esc(s.pic) +
        '</p>' +
        '</div>' +
        '<div class="p-3 sm:p-4 bg-white">' +
        '<label class="flex items-center gap-2 text-xs sm:text-sm text-slate-600 cursor-pointer select-none">' +
        '<input type="checkbox" class="skip-checkbox w-4 h-4 rounded border-slate-300 accent-teal" data-sesi="' +
        s.kode +
        '" />' +
        '<span>Saya <b>tidak mengikuti</b> sesi ini</span>' +
        '</label>' +
        '<div class="rating-list mt-3 space-y-2.5">' +
        rows +
        '</div>' +
        '</div>' +
        '</div>'
      );
    }).join('');
  }

  function renderBAndC() {
    $('#penyelenggaraContainer').innerHTML = I.PENYELENGGARA.map((b) =>
      ratingRowHtml(b.kode, b.kode + '. ' + b.label, b.ket)
    ).join('');
    $('#umumContainer').innerHTML = I.UMUM.map((c) =>
      ratingRowHtml(c.kode, c.kode + '. ' + c.label, c.ket)
    ).join('');
  }

  // ---------------- sinkronisasi UI ----------------
  function applyRowUI(key) {
    const row = document.querySelector('.rating-row[data-key="' + key + '"]');
    if (!row) return;
    const val = state.answers[key];
    $$('.rate-btn', row).forEach((btn) => {
      const on = Number(btn.dataset.val) === Number(val);
      btn.classList.toggle('selected', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const badge = $('.nilai-badge', row);
    if (badge) {
      if (val) {
        badge.dataset.val = String(val);
        badge.textContent = val + ' · ' + I.labelSkala(val);
      } else {
        delete badge.dataset.val;
        badge.textContent = 'Belum';
      }
    }
    if (val) row.classList.remove('is-invalid');
  }

  function applySesiUI(kode) {
    const card = document.querySelector('.sesi-card[data-sesi="' + kode + '"]');
    if (!card) return;
    const skip = state.tidakDiikuti.has(kode);
    card.classList.toggle('is-skip', skip);
    const cb = $('.skip-checkbox', card);
    if (cb) cb.checked = skip;
    I.ASPEK_NARASUMBER.forEach((a) => {
      const key = kode + '_' + a.kode;
      const row = $('.rating-row[data-key="' + key + '"]', card);
      if (!row) return;
      if (skip) {
        $$('.rate-btn', row).forEach((b) => {
          b.disabled = true;
          b.classList.remove('selected');
          b.setAttribute('aria-pressed', 'false');
        });
        const badge = $('.nilai-badge', row);
        if (badge) {
          delete badge.dataset.val;
          badge.textContent = 'Tidak diikuti';
        }
        row.classList.remove('is-invalid');
      } else {
        $$('.rate-btn', row).forEach((b) => {
          b.disabled = false;
        });
        applyRowUI(key);
      }
    });
  }

  function syncInputs() {
    const nama = $('#nama');
    const lembaga = $('#lembaga');
    if (nama) nama.value = state.nama;
    if (lembaga) lembaga.value = state.lembaga;
    const mt = $('#materiTerbaik');
    const mp = $('#materiPerbaikan');
    const cat = $('#catatan');
    if (mt) mt.value = state.materiTerbaik;
    if (mp) mp.value = state.materiPerbaikan;
    if (cat) cat.value = state.catatan;
  }

  function updateCatatanCount() {
    const el = $('#catatanCount');
    if (el) el.textContent = String(state.catatan.length);
  }

  function syncAllUI() {
    I.SESI.forEach((s) => applySesiUI(s.kode));
    I.PENYELENGGARA.concat(I.UMUM).forEach((x) => applyRowUI(x.kode));
    syncInputs();
    updateCatatanCount();
    updateProgress();
  }

  // ---------------- progres & validasi ----------------
  function itemWajib() {
    const list = [];
    I.SESI.forEach((s) => {
      if (state.tidakDiikuti.has(s.kode)) return;
      I.ASPEK_NARASUMBER.forEach((a) => list.push(s.kode + '_' + a.kode));
    });
    I.PENYELENGGARA.forEach((b) => list.push(b.kode));
    I.UMUM.forEach((c) => list.push(c.kode));
    return list;
  }

  function isNilaiValid(v) {
    return typeof v === 'number' && v >= 1 && v <= 5;
  }

  function computeProgress() {
    const req = itemWajib();
    const doneItems = req.filter((k) => isNilaiValid(state.answers[k])).length;
    const extras = [
      state.nama.trim().length >= 2,
      I.LEMBAGA.includes(state.lembaga),
      !!state.materiTerbaik,
    ];
    const done = doneItems + extras.filter(Boolean).length;
    const total = req.length + extras.length;
    return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
  }

  function updateProgress() {
    const p = computeProgress();
    const fill = $('#progressBarFill');
    const txt = $('#progressText');
    if (fill) fill.style.width = p.pct + '%';
    if (txt) txt.textContent = 'Progres pengisian: ' + p.done + '/' + p.total + ' (' + p.pct + '%)';
  }

  function validate() {
    const errors = [];
    const missing = itemWajib().filter((k) => !isNilaiValid(state.answers[k]));
    if (state.nama.trim().length < 2) {
      errors.push({ field: 'nama', msg: 'Nama wajib diisi (minimal 2 karakter).' });
    }
    if (!I.LEMBAGA.includes(state.lembaga)) {
      errors.push({ field: 'lembaga', msg: 'SK/SM wajib dipilih dari daftar.' });
    }
    if (missing.length) {
      errors.push({ keys: missing, msg: missing.length + ' butir penilaian belum diisi.' });
    }
    if (!state.materiTerbaik) {
      errors.push({ field: 'materiTerbaik', msg: 'Pilih materi yang paling bermanfaat.' });
    }
    return { ok: errors.length === 0, errors, missing };
  }

  function setFieldError(field, show) {
    const errId = { nama: 'err-nama', lembaga: 'err-lembaga', materiTerbaik: 'err-materiTerbaik' }[field];
    const inputId = field;
    const err = errId ? document.getElementById(errId) : null;
    const input = inputId ? document.getElementById(inputId) : null;
    if (err) err.classList.toggle('hidden', !show);
    if (input) input.classList.toggle('input-invalid', !!show);
  }

  function clearValidationUI() {
    ['nama', 'lembaga', 'materiTerbaik'].forEach((f) => setFieldError(f, false));
    $$('.rating-row.is-invalid').forEach((r) => r.classList.remove('is-invalid'));
    $('#validationSummary').classList.add('hidden');
  }

  function showValidationErrors(v) {
    const box = $('#validationSummary');
    const list = $('#validationList');
    list.innerHTML = v.errors.map((er) => '<li>' + esc(er.msg) + '</li>').join('');
    box.classList.remove('hidden');

    const missing = new Set(v.missing || []);
    v.errors.forEach((er) => {
      if (er.field) setFieldError(er.field, true);
    });
    missing.forEach((key) => {
      const row = document.querySelector('.rating-row[data-key="' + key + '"]');
      if (row) row.classList.add('is-invalid');
    });

    let target = null;
    if (v.errors.some((er) => er.field)) {
      const firstField = v.errors.find((er) => er.field).field;
      target = document.getElementById(firstField);
    }
    if (!target && missing.size) {
      target = document.querySelector('.rating-row[data-key="' + Array.from(missing)[0] + '"]');
    }
    if (target && target.scrollIntoView) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (target.focus) {
        try {
          target.focus({ preventScroll: true });
        } catch (e) {
          /* abaikan */
        }
      }
    }
    toast('Masih ada isian yang belum lengkap. Periksa bagian yang ditandai merah.', 'error');
  }

  function maybeHideSummary() {
    const box = $('#validationSummary');
    if (box.classList.contains('hidden')) return;
    if (validate().ok) box.classList.add('hidden');
  }

  // ---------------- draft ----------------
  function saveDraft() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(
          KEY_DRAFT,
          JSON.stringify({
            v: 1,
            savedAt: new Date().toISOString(),
            nama: state.nama,
            lembaga: state.lembaga,
            answers: state.answers,
            tidakDiikuti: Array.from(state.tidakDiikuti),
            materiTerbaik: state.materiTerbaik,
            materiPerbaikan: state.materiPerbaikan,
            catatan: state.catatan,
          })
        );
        const el = $('#draftStatus');
        if (el) el.textContent = 'Draf tersimpan ' + jamWita();
      } catch (e) {
        /* storage penuh/diblokir: abaikan */
      }
    }, 250);
  }

  function restoreDraft() {
    let raw = null;
    try {
      raw = localStorage.getItem(KEY_DRAFT);
    } catch (e) {
      return false;
    }
    if (!raw) return false;
    try {
      const d = JSON.parse(raw);
      if (!d || d.v !== 1) return false;
      const kodeSesiValid = new Set(I.SESI.map((s) => s.kode));
      const kodeButirValid = new Set(I.semuaButir().map((x) => x.kode));
      const answers = {};
      if (d.answers && typeof d.answers === 'object') {
        Object.keys(d.answers).forEach((k) => {
          if (kodeButirValid.has(k) && isNilaiValid(d.answers[k])) answers[k] = d.answers[k];
        });
      }
      state.answers = answers;
      state.tidakDiikuti = new Set(
        Array.isArray(d.tidakDiikuti) ? d.tidakDiikuti.filter((k) => kodeSesiValid.has(k)) : []
      );
      state.nama = typeof d.nama === 'string' ? d.nama.slice(0, 120) : '';
      state.lembaga = I.LEMBAGA.includes(d.lembaga) ? d.lembaga : '';
      state.materiTerbaik = kodeSesiValid.has(d.materiTerbaik) ? d.materiTerbaik : '';
      state.materiPerbaikan = kodeSesiValid.has(d.materiPerbaikan) ? d.materiPerbaikan : '';
      state.catatan = typeof d.catatan === 'string' ? d.catatan.slice(0, 1500) : '';
      return true;
    } catch (e) {
      return false;
    }
  }

  // ---------------- notifikasi perangkat ----------------
  function renderRepeatNotice() {
    const box = $('#repeatNotice');
    const txt = $('#repeatNoticeText');
    if (!box || !txt) return;
    if (isSuccessVisible()) {
      box.classList.add('hidden');
      return;
    }
    if (serverJumlah > 0) {
      const waktu = serverTerakhir ? I.formatWita(serverTerakhir) : '';
      txt.innerHTML =
        'Perangkat ini <b>sudah pernah mengirim isian</b>' +
        (waktu ? ' pada ' + esc(waktu) : '') +
        ' (' +
        serverJumlah +
        ' kali). Kamu tetap boleh mengisi dan mengirim lagi — namun bila ini bukan disengaja, cukup satu kali isian saja.';
      box.classList.remove('hidden');
    } else if (localSubmitted) {
      txt.innerHTML =
        'Perangkat ini tercatat <b>pernah mengirim isian</b>. Kamu tetap boleh mengisi dan mengirim lagi.';
      box.classList.remove('hidden');
    } else {
      box.classList.add('hidden');
    }
  }

  async function cekPerangkat() {
    try {
      const { data, error } = await sb.rpc('cek_perangkat', { p_device: state.deviceId });
      if (!error && data) {
        const row = Array.isArray(data) ? data[0] : data;
        if (row) {
          serverJumlah = Number(row.jumlah || 0);
          serverTerakhir = row.terakhir || null;
        }
      }
    } catch (e) {
      /* offline: pakai status lokal */
    }
    renderRepeatNotice();
    if (isSuccessVisible()) {
      const info = $('#successText');
      if (info && localSubmitted) {
        const waktu = serverTerakhir ? I.formatWita(serverTerakhir) : I.formatWita(new Date().toISOString());
        info.textContent = 'Jawaban Anda telah tersimpan pada ' + waktu + '.';
      }
    }
  }

  async function cekPengaturan() {
    try {
      const { data, error } = await sb
        .from('kepuasan_pengaturan')
        .select('pengisian_dibuka')
        .eq('id', 1)
        .maybeSingle();
      if (!error && data) state.dibuka = data.pengisian_dibuka !== false;
    } catch (e) {
      /* offline: anggap dibuka */
    }
    applyStatusDibuka();
  }

  function applyStatusDibuka() {
    const banner = $('#closedBanner');
    if (banner) banner.classList.toggle('hidden', state.dibuka);
    const btn = $('#btnSubmit');
    if (btn) btn.disabled = !state.dibuka || state.mengirim;
  }

  // ---------------- submit ----------------
  function buildAnswers() {
    const answers = {};
    I.SESI.forEach((s) => {
      const skip = state.tidakDiikuti.has(s.kode);
      I.ASPEK_NARASUMBER.forEach((a) => {
        const key = s.kode + '_' + a.kode;
        answers[key] = skip ? null : state.answers[key];
      });
    });
    I.PENYELENGGARA.forEach((b) => {
      answers[b.kode] = state.answers[b.kode];
    });
    I.UMUM.forEach((c) => {
      answers[c.kode] = state.answers[c.kode];
    });
    answers.materi_terbaik = state.materiTerbaik || null;
    answers.materi_perbaikan = state.materiPerbaikan || null;
    return answers;
  }

  function setSubmitting(on) {
    const btn = $('#btnSubmit');
    const txt = $('#btnSubmitText');
    if (btn) btn.disabled = on || !state.dibuka;
    if (txt) txt.textContent = on ? 'Mengirim…' : 'Kirim Jawaban';
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (state.mengirim) return;
    if (!state.dibuka) {
      toast('Pengisian survei sedang ditutup.', 'info');
      return;
    }
    clearValidationUI();
    const v = validate();
    if (!v.ok) {
      showValidationErrors(v);
      return;
    }

    state.mengirim = true;
    setSubmitting(true);
    try {
      const payload = {
        nama: state.nama.trim().replace(/\s+/g, ' '),
        lembaga: state.lembaga,
        device_id: state.deviceId,
        answers: buildAnswers(),
        catatan: state.catatan.trim() || null,
        app_version: I.APP_VERSION,
      };
      const { error } = await sb.from('kepuasan_respons').insert(payload);
      if (error) throw error;

      try {
        localStorage.removeItem(KEY_DRAFT);
        localStorage.setItem(KEY_SUBMITTED, new Date().toISOString());
      } catch (err) {
        /* abaikan */
      }
      localSubmitted = true;
      const draftEl = $('#draftStatus');
      if (draftEl) draftEl.textContent = '';

      showSuccess(payload);
      await cekPerangkat();
    } catch (err) {
      console.error(err);
      const pesan = (err && err.message) || 'terjadi kesalahan jaringan.';
      toast('Gagal mengirim: ' + pesan + ' Silakan coba lagi.', 'error');
    } finally {
      state.mengirim = false;
      setSubmitting(false);
    }
  }

  function showSuccess(payload) {
    const tbl = $('#surveyForm');
    const pw = $('#progressWrap');
    const panel = $('#successPanel');
    if (tbl) tbl.classList.add('hidden');
    if (pw) pw.classList.add('hidden');
    panel.classList.remove('hidden');

    const waktu = I.formatWita(new Date().toISOString());
    $('#successText').textContent =
      'Jawaban atas nama ' + payload.nama + ' telah tersimpan pada ' + waktu + '.';

    const nilai = Object.values(payload.answers).filter(
      (x) => typeof x === 'number' && x >= 1 && x <= 5
    );
    const rata = nilai.length ? nilai.reduce((a, b) => a + b, 0) / nilai.length : null;
    const kat = I.kategori(rata);
    const sesiDinilai = I.SESI.filter((s) => !state.tidakDiikuti.has(s.kode)).length;

    const rows = [
      ['Nama', payload.nama],
      ['SK/SM', payload.lembaga],
      ['Sesi dinilai', sesiDinilai + ' dari ' + I.SESI.length],
      [
        'Rata-rata penilaian Anda',
        rata === null ? '-' : rata.toFixed(2).replace('.', ',') + (kat ? ' (' + kat.label + ')' : ''),
      ],
    ];
    $('#successSummary').innerHTML = rows
      .map(
        (r) =>
          '<div class="flex justify-between gap-3"><span class="text-slate-500">' +
          esc(r[0]) +
          '</span><span class="font-semibold text-navy text-right">' +
          esc(r[1]) +
          '</span></div>'
      )
      .join('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleIsiLagi() {
    // Pertahankan nama & SK/SM (kemungkinan koreksi); kosongkan jawaban.
    state.answers = {};
    state.tidakDiikuti = new Set();
    state.materiTerbaik = '';
    state.materiPerbaikan = '';
    state.catatan = '';
    clearValidationUI();
    $('#successPanel').classList.add('hidden');
    $('#surveyForm').classList.remove('hidden');
    $('#progressWrap').classList.remove('hidden');
    syncAllUI();
    renderRepeatNotice();
    saveDraft();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    cekPerangkat();
  }

  // ---------------- events ----------------
  function bindEvents() {
    const form = $('#surveyForm');
    form.addEventListener('submit', handleSubmit);

    $('#nama').addEventListener('input', (e) => {
      state.nama = e.target.value;
      setFieldError('nama', false);
      updateProgress();
      saveDraft();
      maybeHideSummary();
    });

    $('#lembaga').addEventListener('change', (e) => {
      state.lembaga = e.target.value;
      setFieldError('lembaga', false);
      updateProgress();
      saveDraft();
      maybeHideSummary();
    });

    $('#materiTerbaik').addEventListener('change', (e) => {
      state.materiTerbaik = e.target.value;
      setFieldError('materiTerbaik', false);
      updateProgress();
      saveDraft();
      maybeHideSummary();
    });

    $('#materiPerbaikan').addEventListener('change', (e) => {
      state.materiPerbaikan = e.target.value;
      saveDraft();
    });

    $('#catatan').addEventListener('input', (e) => {
      state.catatan = e.target.value;
      updateCatatanCount();
      saveDraft();
    });

    ['#sesiContainer', '#penyelenggaraContainer', '#umumContainer'].forEach((sel) => {
      const box = $(sel);
      if (!box) return;
      box.addEventListener('click', (e) => {
        const btn = e.target.closest('.rate-btn');
        if (!btn || btn.disabled) return;
        const row = btn.closest('.rating-row');
        if (!row) return;
        const key = row.dataset.key;
        state.answers[key] = Number(btn.dataset.val);
        applyRowUI(key);
        updateProgress();
        saveDraft();
        maybeHideSummary();
      });
      box.addEventListener('change', (e) => {
        const cb = e.target.closest('.skip-checkbox');
        if (!cb) return;
        const kode = cb.dataset.sesi;
        if (cb.checked) {
          state.tidakDiikuti.add(kode);
        } else {
          state.tidakDiikuti.delete(kode);
        }
        applySesiUI(kode);
        updateProgress();
        saveDraft();
        if (cb.checked) clearValidationUI();
        else maybeHideSummary();
      });
    });

    $('#btnIsiLagi').addEventListener('click', handleIsiLagi);
  }

  // ---------------- init ----------------
  function init() {
    state.deviceId = getDeviceId();
    try {
      localSubmitted = !!localStorage.getItem(KEY_SUBMITTED);
    } catch (e) {
      localSubmitted = false;
    }
    buildStaticOptions();
    renderSesiCards();
    renderBAndC();
    bindEvents();

    const restored = restoreDraft();
    syncAllUI();
    if (restored) {
      toast('Draf jawaban sebelumnya dipulihkan.', 'info');
      const el = $('#draftStatus');
      if (el) el.textContent = 'Draf dipulihkan';
    }
    renderRepeatNotice();
    cekPerangkat();
    cekPengaturan();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
