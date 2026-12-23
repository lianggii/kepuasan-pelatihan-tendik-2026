#!/usr/bin/env node
// scripts/provision.mjs — provisioning proyek Supabase untuk survei kepuasan.
//
// Pemakaian:
//   1) Simpan Personal Access Token Supabase di file:
//        ~/Projects/kepuasan-tendik-2026/.supabase-token
//      (buat di https://supabase.com/dashboard/account/tokens)
//   2) node scripts/provision.mjs
//
// Yang dilakukan:
//   - membuat proyek Supabase baru (free tier) di region ap-southeast-1
//   - menunggu sampai proyek aktif, mengambil anon & service_role key
//   - menjalankan supabase/schema.sql
//   - membuat user admin (admin@admin.kepuasan.local) dengan password acak
//   - menulis .env.local + docs/js/config.js (gitignored / siap commit)
//   - menyimpan status proyek di supabase/project-info.json
//
// Aman dijalankan ulang: bila proyek dengan nama sama sudah ada, dipakai ulang.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const TOKEN_PATH = join(ROOT, '.supabase-token');
const ENV_PATH = join(ROOT, '.env.local');
const CONFIG_PATH = join(ROOT, 'docs/js/config.js');
const SCHEMA_PATH = join(ROOT, 'supabase/schema.sql');
const INFO_PATH = join(ROOT, 'supabase/project-info.json');

const PROJECT_NAME = process.env.PROJECT_NAME || 'kepuasan-pelatihan-tendik-2026';
const REGION = process.env.SUPABASE_REGION || 'ap-southeast-1';
const ADMIN_EMAIL = 'admin@admin.kepuasan.local';
const API = 'https://api.supabase.com/v1';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function bacaToken() {
  if (!existsSync(TOKEN_PATH)) {
    throw new Error(
      `File token tidak ditemukan: ${TOKEN_PATH}\n` +
        `Buat Personal Access Token di https://supabase.com/dashboard/account/tokens lalu simpan ke file tersebut.`
    );
  }
  const t = readFileSync(TOKEN_PATH, 'utf8').trim();
  if (!t) throw new Error('File .supabase-token kosong.');
  return t;
}

async function api(token, method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const msg = typeof data === 'string' ? data : JSON.stringify(data);
    throw new Error(`Supabase API ${method} ${path} → ${res.status}: ${String(msg).slice(0, 500)}`);
  }
  return data;
}

function bacaEnvLama() {
  const env = {};
  if (!existsSync(ENV_PATH)) return env;
  const text = readFileSync(ENV_PATH, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return env;
}

async function pilihOrganisasi(token) {
  if (process.env.SUPABASE_ORG_ID) return process.env.SUPABASE_ORG_ID;
  const orgs = await api(token, 'GET', '/organizations');
  if (!Array.isArray(orgs) || !orgs.length) {
    throw new Error('Tidak ada organisasi di akun Supabase ini. Buat organisasi dulu di dashboard.');
  }
  console.log('Organisasi:', orgs.map((o) => `${o.slug || o.name} (${o.id})`).join(', '));
  return orgs[0].id;
}

async function cariProyek(token, orgId) {
  const projects = await api(token, 'GET', `/projects?organization_id=${encodeURIComponent(orgId)}`);
  if (!Array.isArray(projects)) return null;
  return projects.find((p) => p.name === PROJECT_NAME) || null;
}

async function buatProyek(token, orgId) {
  const dbPass = randomBytes(18).toString('base64url') + 'aA1!';
  console.log(`Membuat proyek "${PROJECT_NAME}" di region ${REGION}…`);
  try {
    return await api(token, 'POST', '/projects', {
      organization_id: orgId,
      name: PROJECT_NAME,
      db_pass: dbPass,
      region: REGION,
      plan: 'free',
    });
  } catch (e) {
    // fallback tanpa plan bila API menolak field plan
    console.warn('Percobaan pertama gagal, mencoba tanpa field plan…');
    return await api(token, 'POST', '/projects', {
      organization_id: orgId,
      name: PROJECT_NAME,
      db_pass: dbPass,
      region: REGION,
    });
  }
}

async function tungguAktif(token, ref) {
  const batas = Date.now() + 8 * 60 * 1000;
  let terakhir = '';
  while (Date.now() < batas) {
    const p = await api(token, 'GET', `/projects/${ref}`);
    const status = p.status || '';
    if (status !== terakhir) {
      console.log('Status proyek:', status);
      terakhir = status;
    }
    if (status === 'ACTIVE_HEALTHY') return p;
    if (['INACTIVE', 'REMOVED', 'PAUSED'].includes(status)) {
      throw new Error(`Proyek berstatus ${status}. Cek dashboard Supabase.`);
    }
    await sleep(5000);
  }
  throw new Error('Menunggu proyek aktif terlalu lama (8 menit). Cek dashboard lalu jalankan ulang script.');
}

async function ambilKeys(token, ref) {
  let keys = await api(token, 'GET', `/projects/${ref}/api-keys?reveal=true`);
  if (!Array.isArray(keys)) keys = [];
  const anon = keys.find((k) => k.name === 'anon' || k.type === 'legacy' && k.name === 'anon');
  const service = keys.find((k) => k.name === 'service_role');
  if (!service) {
    // fallback endpoint lama
    keys = await api(token, 'GET', `/projects/${ref}/api-keys`);
    const s2 = keys.find((k) => k.name === 'service_role');
    if (s2) return { anon: (keys.find((k) => k.name === 'anon') || {}).api_key, service: s2.api_key };
  }
  return {
    anon: anon ? anon.api_key : null,
    service: service ? service.api_key : null,
  };
}

async function jalankanSchema(token, ref) {
  const sql = await readFile(SCHEMA_PATH, 'utf8');
  console.log('Menjalankan supabase/schema.sql…');
  await api(token, 'POST', `/projects/${ref}/database/query`, { query: sql });
  console.log('Schema diterapkan.');
}

async function buatAdmin(url, serviceKey, password) {
  const res = await fetch(url + '/auth/v1/admin/users', {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email: ADMIN_EMAIL, password, email_confirm: true }),
  });
  const text = await res.text();
  if (res.ok) {
    console.log('User admin dibuat:', ADMIN_EMAIL);
    return;
  }
  if (res.status === 422 || /already|registered|exists/i.test(text)) {
    console.log('User admin sudah ada, dilewati.');
    return;
  }
  throw new Error(`Gagal membuat user admin (${res.status}): ${text.slice(0, 300)}`);
}

async function main() {
  const token = bacaToken();
  const envLama = bacaEnvLama();

  const orgId = await pilihOrganisasi(token);
  let proyek = await cariProyek(token, orgId);
  if (!proyek) {
    proyek = await buatProyek(token, orgId);
  } else {
    console.log('Proyek dengan nama sama sudah ada, dipakai ulang:', proyek.id);
  }
  const ref = proyek.id;
  await tungguAktif(token, ref);

  const keys = await ambilKeys(token, ref);
  if (!keys.anon || !keys.service) {
    throw new Error('Gagal mengambil anon/service_role key dari API.');
  }
  const url = `https://${ref}.supabase.co`;

  await jalankanSchema(token, ref);

  // Password admin: pakai yang lama bila ada, atau buat baru.
  let adminPass = envLama.ADMIN_PASSWORD || '';
  const adminBaru = !adminPass;
  if (!adminPass) adminPass = randomBytes(12).toString('base64url') + '!A7';
  await buatAdmin(url, keys.service, adminPass);

  // .env.local
  await mkdir(ROOT, { recursive: true });
  const envText = [
    '# RAHASIA — jangan commit/bagikan file ini',
    `SUPABASE_URL=${url}`,
    `SUPABASE_REF=${ref}`,
    `SUPABASE_ANON_KEY=${keys.anon}`,
    `SUPABASE_SERVICE_KEY=${keys.service}`,
    `ADMIN_USERNAME=admin`,
    `ADMIN_EMAIL=${ADMIN_EMAIL}`,
    `ADMIN_PASSWORD=${adminPass}`,
    '',
  ].join('\n');
  await writeFile(ENV_PATH, envText, { encoding: 'utf8', mode: 0o600 });

  // docs/js/config.js
  const config = `// Konfigurasi publik Supabase.
// anon key AMAN dipublikasikan selama RLS tabel benar (anon hanya boleh INSERT).
// JANGAN pernah menaruh service_role key di file ini.
window.KEPUASAN_CONFIG = {
  SUPABASE_URL: '${url}',
  SUPABASE_ANON_KEY: '${keys.anon}',
  ADMIN_EMAIL_DOMAIN: 'admin.kepuasan.local',
};
`;
  await writeFile(CONFIG_PATH, config, 'utf8');

  await writeFile(
    INFO_PATH,
    JSON.stringify({ project: PROJECT_NAME, ref, url, region: REGION, createdAt: new Date().toISOString() }, null, 2) + '\n',
    'utf8'
  );

  console.log('\nSELESAI.');
  console.log('  URL          :', url);
  console.log('  Dashboard    : https://supabase.com/dashboard/project/' + ref);
  console.log('  .env.local   : ditulis (rahasia, gitignored)');
  console.log('  config.js    : ditulis (publik)');
  console.log('  Admin user   : admin / lihat ADMIN_PASSWORD di .env.local' + (adminBaru ? '' : ' (tidak diubah)'));
}

main().catch((e) => {
  console.error('\nERROR:', e.message);
  process.exit(1);
});
