#!/usr/bin/env node
// rekap.mjs — tarik data survei kepuasan dari Supabase ke folder lokal.
//
// Pemakaian:
//   node rekap.mjs            -> tarik data, tulis data/kepuasan.jsonl + data/rekap.csv
//   node rekap.mjs --watch    -> ulangi tiap 30 detik (Ctrl+C untuk berhenti)
//
// Butuh file .env.local berisi:
//   SUPABASE_URL=https://<project>.supabase.co
//   SUPABASE_SERVICE_KEY=<service_role key>
//
// service_role key bersifat RAHASIA (bisa baca & hapus semua data).
// Jangan pernah commit file .env.local atau membagikan key ini.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const I = require('./docs/js/questions.js');

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, 'data');
const JSONL_PATH = join(DATA_DIR, 'kepuasan.jsonl');
const CSV_PATH = join(DATA_DIR, 'rekap.csv');
const ENV_PATH = join(__dirname, '.env.local');

async function loadEnv() {
  if (!existsSync(ENV_PATH)) {
    throw new Error(
      `File .env.local tidak ditemukan di ${ENV_PATH}\n` +
        `Buat file itu berisi SUPABASE_URL dan SUPABASE_SERVICE_KEY.`
    );
  }
  const text = await readFile(ENV_PATH, 'utf8');
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    env[m[1]] = v;
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) {
    throw new Error('.env.local harus berisi SUPABASE_URL dan SUPABASE_SERVICE_KEY.');
  }
  return env;
}

async function fetchAll(env) {
  const url =
    env.SUPABASE_URL.replace(/\/$/, '') +
    '/rest/v1/kepuasan_respons?select=*&order=created_at.desc';
  const res = await fetch(url, {
    headers: {
      apikey: env.SUPABASE_SERVICE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Supabase ${res.status}: ${body.slice(0, 300)}`);
  }
  return res.json();
}

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return `"${s.replace(/"/g, '""')}"`;
}

async function tarik() {
  const env = await loadEnv();
  await mkdir(DATA_DIR, { recursive: true });

  const rows = await fetchAll(env);

  // 1) Snapshot JSONL: satu baris JSON per respons (data terbaru dari server).
  const jsonl = rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');
  await writeFile(JSONL_PATH, jsonl, 'utf8');

  // 2) CSV "Data Mentah" (sama dengan sheet Data Mentah di XLSX admin).
  const kolom = I.kolomDataMentah();
  const header = ['No', ...kolom.map((c) => c.label)].map(csvCell).join(',');
  const csvRows = rows.map((r, i) => {
    const vals = [i + 1, ...I.dataMentahRow(r)];
    return vals.map(csvCell).join(',');
  });
  const csv = '\uFEFF' + [header, ...csvRows].join('\n') + '\n';
  await writeFile(CSV_PATH, csv, 'utf8');

  // 3) Ringkasan konsol
  const devices = new Set(rows.map((r) => r.device_id));
  const ulang = rows.filter((r) => r.is_repeat).length;
  console.log(`\n[${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Makassar' })} WITA]`);
  console.log(`Total respons   : ${rows.length}`);
  console.log(`Perangkat unik  : ${devices.size}`);
  console.log(`Isian ulang     : ${ulang}`);
  console.log(`  -> ${JSONL_PATH}`);
  console.log(`  -> ${CSV_PATH}`);
}

async function main() {
  const watch = process.argv.includes('--watch');
  if (!watch) {
    await tarik();
    return;
  }
  console.log('Mode --watch: mengecek data tiap 30 detik. Ctrl+C untuk berhenti.');
  await tarik();
  setInterval(() => {
    tarik().catch((e) => console.error('Gagal menarik:', e.message));
  }, 30_000);
}

main().catch((e) => {
  console.error('ERROR:', e.message);
  process.exit(1);
});
