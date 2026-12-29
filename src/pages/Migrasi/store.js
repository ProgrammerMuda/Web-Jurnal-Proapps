// Riwayat migrasi disimpan di kunci localStorage-nya sendiri. Data menu lain baru berubah saat Building
// Manager menyetujui (approveAll), lewat apply.js.
import { useSyncExternalStore } from 'react';
import { isNewSite, siteKey } from '@/lib/site.js';
import { nowIso } from '@/pages/Penjualan/utils.js';
import { archivedInvoices, holdsFor, isInvoice, issuesFor, snapshotOf, statusOf, viewOf } from './engine.js';
import { addAccounts } from '@/pages/DaftarAkun/accounts.js';
import { applyMigration, newAccounts } from './apply.js';
import { kindOf, KINDS } from './kinds.js';
import { appData, setMaster } from './master.js';
import { readPart } from './reader.js';

const KEY = siteKey('proapps.migrasi.v4');
// Klien yang mengerjakan migrasinya sendiri: Finance menjalankan, lalu Chief Finance dan Building
// Manager menyetujui berurutan. Tim ProApps memantau dan memberi catatan, tanpa bisa mengubah data
// atau menyetujui.
export const ROLES = { finance: 'Finance', kepala: 'Chief Finance', bm: 'Building Manager', tim: 'Tim ProApps', super: 'Superadmin', lihat: 'Pengguna lain' };
// Perannya mengikuti "Lihat sebagai" di kaki halaman; peran lain hanya bisa melihat.
export const PROAPPS = 'proapps';
export const roleFrom = (pbRole) => ({ accounting: 'finance', finance: 'finance', cfo: 'kepala', bm: 'bm', superadmin: 'super', [PROAPPS]: 'tim' })[pbRole] ?? 'lihat';
export const canWork = (role) => ['finance', 'super'].includes(role);
export const canApprove = (role, status) => (status === 'cfo' && ['kepala', 'super'].includes(role)) || (status === 'bm' && ['bm', 'super'].includes(role));
let actor = 'finance';
export const actAs = (role) => { actor = role; };

export const SOURCES = [{ value: 'mekari', label: 'Mekari Jurnal' }, { value: 'accurate', label: 'Accurate' }];
export const sourceLabel = (m) => SOURCES.find((s) => s.value === m.source)?.label ?? m.source;
export { TODAY as today } from '@/lib/today.js';

export const readInto = (sheets, part, name) => ({ name, at: nowIso(), ...readPart(sheets, part) });

let state;
const subs = new Set();
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(saved)) return saved;
  } catch { /* data rusak: dianggap belum ada migrasi */ }
  return [];
}
const get = () => (state === undefined ? (state = load()) : state);
function set(next) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    return false; // penyimpanan browser penuh; keadaan lama dipertahankan
  }
  state = next;
  subs.forEach((f) => f());
  return true;
}
const subscribe = (f) => (subs.add(f), () => subs.delete(f));
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    state = load();
    subs.forEach((f) => f());
  });

export const useMigrasi = () => useSyncExternalStore(subscribe, get);
export const resetDemo = () => set([]);
/** Site Baru dikosongkan seluruhnya. Demo Site tidak bisa, karena data contohnya ikut dipakai menu lain. */
export function emptySite() {
  if (!isNewSite) return;
  const suffix = siteKey('');
  // Halaman ditutup dulu supaya data yang masih terbuka tidak tersimpan lagi.
  window.addEventListener('pagehide', () => Object.keys(localStorage).filter((k) => k.endsWith(suffix)).forEach((k) => localStorage.removeItem(k)), { once: true });
  window.location.reload();
}

/** Submit form: baru di sini migrasinya terbentuk dan mendapat nomor. Mengembalikan migrasinya, atau null kalau gagal. */
export function submitMigration({ source, cutoff, kind, data }) {
  if (!canWork(actor)) return null;
  const list = get();
  const at = nowIso();
  const id = Math.max(0, ...list.map((m) => m.id)) + 1;
  const m = {
    id, no: `MIG/${at.slice(0, 7).replace('-', '')}/${String(id).padStart(4, '0')}`, source, cutoff, kind, data, createdAt: at, by: actor,
    map: {}, rules: {}, merge: {}, notes: {}, chat: [], gates: {}, returned: null, doneAt: null, canceledAt: null, log: [{ at, by: actor, text: 'Membuat migrasi' }],
  };
  return set([...list, m]) ? m : null;
}

/** Satu pintu untuk semua perubahan migrasi. Yang sudah selesai atau dibatalkan hanya bisa diberi catatan. */
export function change(id, text, fn, { note = false } = {}) {
  const old = get().find((m) => m.id === id);
  if (!old || actor === 'lihat' || (!note && (actor === 'tim' || old.doneAt || old.canceledAt))) return false;
  const m = structuredClone(old);
  const by = { by: actor, at: nowIso() };
  fn(m, by);
  if (text) m.log.push({ ...by, text });
  return set(get().map((x) => (x.id === id ? m : x)));
}
export const addNote = (id, text) => change(id, null, (m, by) => { m.chat.push({ text, ...by }); }, { note: true });

// ---- Pengajuan dan persetujuan, satu atau beberapa sekaligus ----
/** Data yang dipakai data lain didahulukan, misalnya Kontak sebelum Faktur. */
export const inOrder = (list) => [...list].sort((a, b) => KINDS.findIndex((k) => k.key === a.kind) - KINDS.findIndex((k) => k.key === b.kind) || a.id - b.id);
/** Alasan migrasi ini belum bisa diajukan (`siap`) atau disetujui (`cfo`, `bm`); kosong kalau bisa. */
export const stoppedBy = (list, m, stage) => [...holdsFor(list, m, stage).map((x) => `${kindOf(x.kind).label} ${x.no} belum ${stage === 'siap' ? 'diajukan' : 'disetujui'}`), ...issuesFor(list, m)];
// Tiap langkah diperiksa ulang dengan keadaan terbaru, karena yang sebelumnya bisa memengaruhi yang berikutnya.
const each = (ids, step) => inOrder(get().filter((m) => ids.includes(m.id))).filter((m) => step(get().find((x) => x.id === m.id))).length;
/** Mengembalikan jumlah yang berhasil diajukan. */
export const submitAll = (ids) => each(ids, (m) => {
  if (!canWork(actor) || m.gates.ajukan || stoppedBy(get(), m, 'siap').length) return false;
  const seq = Math.max(0, ...get().map((x) => x.gates.ajukan?.seq ?? 0)) + 1;
  const app = snapshotOf(get(), m);
  return change(m.id, 'Mengajukan persetujuan', (x, by) => { x.app = app; x.gates = { ajukan: { ...by, seq } }; x.returned = null; });
});
/**
 * Mengembalikan jumlah yang berhasil disetujui di tahap `stage`. Di tahap terakhir (`bm`) datanya dimasukkan ke
 * menu aslinya: `save` menerima data ProApps yang baru, sekali untuk semua migrasi yang disetujui.
 */
export function approveAll(ids, stage, save) {
  const before = appData();
  const n = each(ids, (m) => approve(m, stage));
  if (appData() !== before) save?.(appData());
  return n;
}
function approve(m, stage) {
  if (statusOf(get(), m) !== stage || !canApprove(actor, stage) || stoppedBy(get(), m, stage).length) return false;
  const last = stage === 'bm';
  const seq = Math.max(0, ...get().map((x) => x.doneSeq ?? 0)) + 1;
  let next;
  if (last) {
    const p = viewOf(get(), m);
    const added = newAccounts(p);
    if (added.length && !addAccounts(added)) return false; // penyimpanan browser penuh
    next = applyMigration(p, appData(), ROLES[actor]);
  }
  const ok = change(m.id, last ? 'Menyetujui. Data masuk ke Jurnal ProApps' : 'Menyetujui', (x, by) => { x.gates[stage] = by; if (last) Object.assign(x, { doneAt: by.at, doneSeq: seq }); });
  if (ok && last) setMaster(next);
  return ok;
}
/** Dikembalikan, ditarik, atau dibatalkan: persetujuan data yang memakainya ikut diulang, karena isinya bisa berubah. */
export function sendBack(id, text, fn) {
  const m = get().find((x) => x.id === id);
  const users = get().filter((x) => x.id !== id && !x.canceledAt && !x.doneAt && x.gates.cfo && holdsFor(get(), x, 'bm').includes(m));
  if (!change(id, text, (x, by) => { x.gates = {}; if (!x.canceledAt) delete x.app; fn?.(x, by); })) return false;
  for (const x of users) change(x.id, `Persetujuan diulang karena ${kindOf(m.kind).label} ${m.no} berubah`, (y) => { delete y.gates.cfo; });
  return true;
}

/** Faktur dan saldo yang sudah selesai dipindah, dari semua migrasi, untuk menu Arsip Data Lama. */
const inArchive = (m) => !!m.doneAt && (isInvoice(m.kind) || m.kind === 'saldo');
export const hasArchive = (list) => list.some(inArchive);
export function archiveOf(list) {
  const done = list.filter(inArchive);
  if (!done.length) return null;
  return {
    cutoff: done.map((m) => m.cutoff).sort().at(-1),
    invoices: done.filter((m) => isInvoice(m.kind)).flatMap((m) => archivedInvoices(viewOf(list, m)).map((i) => ({ ...i, kind: m.kind, no: m.no, cutoff: m.cutoff }))),
    balances: done.filter((m) => m.kind === 'saldo').flatMap((m) => m.data.main.rows),
  };
}
