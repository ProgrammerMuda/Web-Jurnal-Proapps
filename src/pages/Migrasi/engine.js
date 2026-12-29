// Penyesuaian data aplikasi lama ke Jurnal ProApps dan semua hitungan turunannya. Berkas ini tidak
// menyimpan apa pun: masukannya satu migrasi, keluarannya apa yang perlu ditampilkan.
import { keyOf } from '@/lib/importSheet.js';
import { accounts } from '@/pages/DaftarAkun/accounts.js';
import { categories as accountCategories } from '@/pages/DaftarAkun/accountRules.js';
import { frozenMessage } from '@/pages/Gudang/opname.js';
import { dateError, isPublished, openingOf } from '@/pages/SaldoAwal/opening.js';
import { openingConflict } from '@/pages/Gudang/openingStock.js';
import { formatDate } from '@/pages/Penjualan/utils.js';
import { isPostable } from '@/pages/Penjualan/data.js';
import { payableAccounts } from '@/pages/LaporanKeuangan/aging.js';
import { RECEIVABLE_ACCOUNTS } from '@/pages/Penjualan/receivables.js';
import { isDated, kindOf } from './kinds.js';
import { appData, masterRows } from './master.js';
import { cents, joinFiles, sumOf } from './reader.js';

export const NEW = '__baru';
export const rowsOf = (p, kind, part = 'main') => p.data[kind]?.[part]?.rows ?? [];
const groupBy = (list, get) => {
  const map = new Map();
  for (const x of list) {
    const key = get(x);
    if (map.has(key)) map.get(key).push(x);
    else map.set(key, [x]);
  }
  return map;
};
// Data lain yang dipakai untuk mencocokkan, selain yang sudah ada di ProApps. Data master (`needs`) dipakai
// begitu migrasinya dibuat, supaya Finance tidak menunggu persetujuannya. Sisanya dipakai kalau diajukan lebih dulu, jadi saldo yang sama
// diperiksa sekali saja, yaitu di migrasi yang diajukan belakangan.
const LINKS = { saldo: ['akun', 'faktur', 'pembelian', 'biaya', 'aset', 'stok'], jurnal: ['akun'], faktur: ['kontak', 'produk', 'akun', 'saldo'], pembelian: ['kontak', 'akun', 'saldo'], biaya: ['kontak', 'akun', 'saldo'], aset: ['akun', 'saldo'], stok: ['produk', 'gudang', 'akun', 'saldo'] };
// ---- Migrasi berulang ----
// Jenis data yang sama boleh dimigrasi berkali-kali. Data yang sudah ada di ProApps atau di migrasi sebelumnya
// tidak ikut lagi: yang sama persis dilewati, yang isinya berbeda diputuskan Finance.
const alive = (list, kind) => list.filter((x) => x.kind === kind && !x.canceledAt);
const passed = (x, stage) => !!x.doneAt || !!(stage === 'siap' ? x.gates.ajukan : stage === 'cfo' && x.gates.cfo);
/** Yang sudah masuk ke ProApps selalu didahulukan, sisanya menurut nomor migrasi. */
const goesBefore = (x, m) => (x.doneAt && m.doneAt ? (x.doneSeq ?? 0) - (m.doneSeq ?? 0) || x.id - m.id : x.doneAt ? -1 : m.doneAt ? 1 : x.id - m.id) < 0;
const pastOf = (list, m) => alive(list, m.kind).filter((x) => x.id !== m.id && goesBefore(x, m)).sort((a, b) => (goesBefore(a, b) ? -1 : 1));
const lineId = (r) => `${r.f ?? ''}|${r.n}|${keyOf(r.v.warehouse)}`;
// Yang tidak ikut masuk tidak dianggap sudah ada: faktur setelah tanggal pindah dan stok yang tidak dipindah.
const mainRows = (m) => (m.data[kindOf(m.kind).parts[0].id]?.rows ?? []).filter((r) => (isInvoice(m.kind) ? !(r.v.date > m.cutoff) && !isPaidCost(m.kind, r) : m.kind !== 'stok' || (r.v.qty > 0 && !m.app?.skip?.includes(lineId(r)))));
/** Dokumen dengan sisa tagihan. */
export const isInvoice = (key) => key === 'faktur' || isBill(key);
/** Faktur pembelian dan biaya sama-sama mengisi Hutang Usaha, jadi totalnya diperiksa bersama. */
export const isBill = (key) => key === 'pembelian' || key === 'biaya';
const TWIN = { pembelian: 'biaya', biaya: 'pembelian' };
const PARTY = { faktur: 'Pelanggan', pembelian: 'Vendor', biaya: 'Penerima' };
const isPaidCost = (kind, r) => kind === 'biaya' && r.v.open === 0;
const cellText = (v) => (typeof v === 'number' ? v.toLocaleString('id-ID') : String(v ?? '').trim());

// Begitu diajukan, data ProApps yang dipakai ikut disimpan di `m.app`, supaya yang diperiksa penyetuju tidak
// berubah kalau kontak atau produknya diubah belakangan.
// Data master yang bisa dibuat langsung dari satu jenis migrasi: [jenis nama, bagian file, kolom].
const MADE = {
  faktur: { kontak: ['pelanggan', 'header', 'customer'], produk: ['produk', 'detail', 'product'] },
  pembelian: { kontak: ['vendor', 'header', 'customer'] },
  biaya: { kontak: ['vendor', 'header', 'customer'] },
  stok: { produk: ['produk', 'main', 'product'], gudang: ['gudang', 'main', 'warehouse'] },
};
// Termasuk yang dibuat langsung dari migrasi faktur atau stok yang sudah selesai.
const liveRows = (list, kind) => [...masterRows(kind), ...Object.entries(MADE).filter(([, made]) => made[kind]).flatMap(([from, made]) => madeBy(alive(list, from).filter((x) => x.doneAt), ...made[kind])).map((r) => ({ ...r, app: true }))];
const appRows = (list, m, kind) => (m.app ? m.app[kind] ?? [] : liveRows(list, kind));
const MASTERS = ['kontak', 'produk', 'kategori', 'satuan', 'gudang'];
/** Penanda data yang sama antar migrasi. */
const rowId = (m) => {
  const [main] = kindOf(m.kind).parts;
  return (r) => (main.same ?? [main.key]).map((k) => keyOf(cellText(r.v[k]))).join('|');
};
export function snapshotOf(list, m) {
  const p = viewOf(list, m);
  const texts = kindOf(m.kind).parts.flatMap((x) => (m.data[x.id]?.rows ?? []).flatMap((r) => [r.v.name, r.v.customer, r.v.product, r.v.warehouse]));
  const used = new Set([...texts, ...Object.values(p.map)].map(keyOf));
  const app = Object.fromEntries(MASTERS.filter((k) => k === m.kind || (LINKS[m.kind] ?? []).includes(k))
    .map((k) => [k, liveRows(list, k).filter((r) => used.has(keyOf(r.v.name)) || used.has(keyOf(contactLabel(r))))]));
  if (isInvoice(m.kind) || ['aset', 'jurnal'].includes(m.kind)) {
    const ids = new Set((m.data[kindOf(m.kind).parts[0].id]?.rows ?? []).map(rowId(m)));
    app[m.kind] = masterRows(m.kind).filter((r) => ids.has(rowId(m)(r)));
  }
  if (m.kind === 'stok') app.skip = stockLines(p).filter((l) => l.skipped).map((l) => l.id);
  return app;
}
const IN_APP = { no: 'data di ProApps' };
// Isian yang kosong di file bukan perbedaan, dan tipe kontak cukup salah satunya yang sama.
const differsFromApp = (f, now, old) => {
  const a = keyOf(cellText(now));
  const b = keyOf(cellText(old));
  if (!a || a === b) return false;
  if (f.key === 'type') return !b.split(/[,/]/).some((x) => x.trim() === a);
  return f.key !== 'phone' || a.replace(/\D/g, '') !== b.replace(/\D/g, '');
};

function ownOf(list, m) {
  const past = pastOf(list, m);
  const app = appRows(list, m, m.kind);
  const parts = (keep) => Object.fromEntries(Object.entries(m.data).map(([k, file]) => [k, { ...file, rows: file.rows.filter(keep) }]));
  if (!past.length && !app.length) return { past, before: [], repeats: [], paid: m.kind === 'biaya' ? m.data.header.rows.filter((r) => isPaidCost(m.kind, r)).length : 0, data: m.kind === 'biaya' ? parts((r) => !isPaidCost(m.kind, r)) : m.data };
  const [main] = kindOf(m.kind).parts;
  const idOf = rowId(m);
  const fields = main.fields.filter((f) => !['status', 'account'].includes(f.key));
  const sign = (rows) => [...new Set(rows.map((r) => fields.map((f) => keyOf(cellText(r.v[f.key]))).join('|')))].sort().join('\n');
  const known = new Map();
  const addApp = () => { for (const [id, rows] of groupBy(app, idOf)) if (!known.has(id)) known.set(id, { from: IN_APP, rows }); };
  // Transaksi yang sudah masuk lewat migrasi dibandingkan dengan file lamanya, bukan dengan sisa tagihan sekarang.
  if (MASTERS.includes(m.kind)) addApp();
  for (const from of past) for (const [id, rows] of groupBy(mainRows(from), idOf)) if (!known.has(id)) known.set(id, { from, rows });
  addApp();
  const repeats = [...groupBy(m.data[main.id]?.rows ?? [], idOf)].filter(([id]) => known.has(id)).map(([id, rows]) => {
    const { from, rows: old } = known.get(id);
    const differ = (f, now, then) => (from === IN_APP ? f.key in then.v && differsFromApp(f, now.v[f.key], then.v[f.key]) : keyOf(cellText(now.v[f.key])) !== keyOf(cellText(then.v[f.key])));
    const same = from === IN_APP ? rows.every((r) => old.some((o) => !fields.some((f) => differ(f, r, o)))) : sign(rows) === sign(old);
    const changes = fields.filter((f) => differ(f, rows[0], old[0])).map((f) => `${f.label} ${cellText(old[0].v[f.key]) || 'kosong'} jadi ${cellText(rows[0].v[f.key]) || 'kosong'}`);
    return { label: m.kind === 'stok' ? `${rows[0].v.product}, ${rows[0].v.warehouse}` : rows[0].v[(main.same ?? [main.key])[0]], count: m.kind === 'jurnal' ? rows.length : 1, n: rows[0].n, from: { id: from.id, no: from.no }, same, changes: changes.join(', ') || 'jumlah barisnya berbeda' };
  });
  const data = parts((r) => !known.has(idOf(r)) && !isPaidCost(m.kind, r));
  const paid = (m.data[main.id]?.rows ?? []).filter((r) => !known.has(idOf(r)) && isPaidCost(m.kind, r)).length;
  const before = [...known.values()].filter((x) => x.from !== IN_APP && x.from.cutoff <= m.cutoff).map((x) => x.rows[0]);
  return { past, before, repeats, paid, data };
}
/** Kontak dan produk yang dibuat dari migrasi faktur sebelumnya, supaya tidak dibuat dua kali. */
function madeBy(past, type, part, field) {
  return past.flatMap((x) => [...groupBy(x.data[part]?.rows ?? [], (r) => keyOf(r.v[field])).values()]
    .filter(([r]) => x.map[mapKey(type, r.v[field])] === NEW)
    .map(([r]) => ({ n: r.n, by: x.id, v: { name: r.v[field] }, s: {} })));
}

/** Satu migrasi beserta data lain yang terkait. Semua hitungan di berkas ini memakai bentuk ini (`p`). */
// `deep` = ikut menghitung stok dari migrasi lain; dimatikan saat menghitung migrasi lain itu sendiri.
export function viewOf(list, one, deep = true) {
  const m = list.find((x) => x.id === one.id) ?? one; // `one` boleh berupa hasil fungsi ini
  const own = ownOf(list, m);
  const { needs } = kindOf(m.kind);
  const submitted = (x) => x.gates.ajukan && (!m.gates.ajukan || (x.gates.ajukan.seq ?? 0) < (m.gates.ajukan.seq ?? 0));
  // Migrasi susulan dengan tanggal setelah saldo awal tidak dibandingkan dengan saldo itu.
  const later = (x) => (x.kind === 'saldo' ? own.past.length > 0 && m.cutoff > x.cutoff : m.kind === 'saldo' && x.cutoff > m.cutoff && pastOf(list, x).length > 0);
  const usable = (x) => (needs.includes(x.kind) ? !m.doneAt || (x.doneAt && (x.doneSeq ?? 0) <= (m.doneSeq ?? 0)) : submitted(x) && !later(x));
  const linked = (LINKS[m.kind] ?? []).flatMap((k) => alive(list, k).filter(usable));
  // Faktur Pembelian dan Biaya saling dihitung begitu dibuat, supaya selisih hutangnya tidak perlu dijelaskan
  // dua kali. Yang dibuat setelah migrasi ini diajukan tidak ikut, supaya yang diperiksa penyetuju tidak berubah.
  const until = m.gates.ajukan?.at;
  const twins = deep && TWIN[m.kind] ? alive(list, TWIN[m.kind]).filter((x) => !(until && x.createdAt > until) && !(x.cutoff > m.cutoff && pastOf(list, x).length)) : [];
  const otherOwed = twins.flatMap((x) => invoicesOf(viewOf(list, x, false)).filter((i) => !i.skipped && !i.duplicate && i.open).map((i) => ({ ...i, kind: x.kind })));
  const data = {};
  for (const [kind, group] of groupBy(linked, (x) => x.kind)) {
    const parts = group.map((x) => Object.entries(ownOf(list, x).data).map(([k, file]) => [k, { ...file, rows: file.rows.map((r) => ({ ...r, by: x.id })) }]));
    data[kind] = Object.fromEntries([...groupBy(parts.flat(), ([k]) => k)].map(([k, files]) => [k, joinFiles(files.map(([, file]) => file))]));
  }
  data[m.kind] = own.data;
  if (MADE[m.kind]) {
    for (const [kind, from] of Object.entries(MADE[m.kind])) {
      let rows = [...(data[kind]?.main.rows ?? [])];
      const add = (more) => {
        const names = new Set(rows.map((r) => keyOf(r.v.name)));
        rows.push(...more.filter((r) => !names.has(keyOf(r.v.name))));
      };
      const live = appRows(list, m, kind).filter((r) => m.kind !== 'faktur' || r.v.sellable !== false); // produk yang hanya dibeli tidak dipakai di faktur penjualan
      if (m.kind === 'stok') { // yang sudah ada di ProApps dipakai lebih dulu, karena stok dan satuannya diketahui
        const file = rows;
        rows = [...live];
        add(file);
      } else add(live);
      add([...groupBy(madeBy(own.past, ...from), (r) => keyOf(r.v.name)).values()].map(([r]) => r));
      // Kontak baru di Faktur Pembelian langsung bisa dipakai di Biaya. Tidak sebaliknya, supaya tidak saling menunggu.
      if (m.kind === 'biaya') add(madeBy(twins, ...from));
      data[kind] = { main: { ...data[kind]?.main, rows } };
    }
  }
  const otherDates = [...linked, ...twins].filter((x) => isDated(kindOf(x.kind)) && x.cutoff !== m.cutoff).map(({ kind, cutoff }) => ({ kind, cutoff }));
  const stockFrom = !deep ? [] : m.kind === 'saldo' ? linked.filter((x) => x.kind === 'stok') : m.kind === 'stok' ? own.past : [];
  const otherStock = stockFrom.flatMap((x) => stockLines(viewOf(list, x, false)).filter((l) => !l.skipped).map((l) => ({ ...l, no: x.no, cutoff: x.cutoff })));
  // Pilihan nama dari migrasi sebelumnya dipakai lagi, kecuali "buat baru" karena datanya sekarang sudah ada.
  const earlier = own.past.map((x) => Object.fromEntries(Object.entries(x.map).filter(([k, v]) => v !== NEW || k.startsWith('akun:'))));
  const made = new Set(m.kind === 'biaya' ? madeBy(twins, 'vendor', 'header', 'customer').map((r) => mapKey('vendor', r.v.name)) : []);
  const mine = Object.fromEntries(Object.entries(m.map).filter(([k, v]) => v !== NEW || !made.has(k)));
  return {
    ...m, data, opening: alive(list, 'saldo').length > 0, otherDates, otherStock, otherOwed, repeats: own.repeats, before: own.before, paid: own.paid,
    map: Object.assign({}, ...earlier, ...linked.map((x) => x.map), mine),
    rules: { ...Object.assign({}, ...linked.map((x) => x.rules), m.rules), known: m.rules.known },
  };
}
/** Migrasi lain yang datanya dipakai di sini dan belum melewati tahap ini, misalnya Kontak untuk Faktur. */
export function holdsFor(list, m, stage) {
  const p = viewOf(list, m);
  const ids = new Set(p.repeats.map((r) => r.from.id).filter(Boolean));
  const need = (rows) => rows.length && !rows.some((r) => r.app || list.find((x) => x.id === r.by)?.doneAt) && ids.add(rows[0].by);
  for (const q of questionsOf(p, m.kind)) {
    if (q.type === 'akun') need(rowsOf(p, 'akun').filter((r) => m.kind !== 'akun' && keyOf(r.v.code) === keyOf(q.value)));
    else if (q.chosen && q.chosen !== NEW) need(rowsOf(p, ['pelanggan', 'vendor'].includes(q.type) ? 'kontak' : q.type).filter((r) => r.v.name === q.chosen || contactLabel(r) === q.chosen));
  }
  return list.filter((x) => ids.has(x.id) && !passed(x, stage));
}
/** Migrasi terakhir untuk jenis data ini yang tidak dibatalkan. */
export const existing = (list, key) => alive(list, key).at(-1);

const accountText = (a) => `${a.code} · ${a.name}`;

// ---- Mencari pasangan ----
// Hanya kecocokan yang pasti dan tunggal yang dipasangkan sendiri. Nomor akun yang sama dengan nama
// berbeda hanya jadi saran, karena bagan akun aplikasi lama dan ProApps memakai nomor yang mirip.
function matchAccount(name, code) {
  const list = accounts.filter(isPostable);
  const same = list.filter((a) => keyOf(a.name) === keyOf(name));
  if (same.length === 1) return { auto: same[0].code, reason: same[0].code === code ? 'Nomor dan nama sama' : 'Nama sama' };
  const byCode = list.find((a) => a.code === code);
  return { suggest: byCode?.code ?? null, missing: !byCode, reason: byCode ? 'Nomor sama, nama berbeda' : 'Tidak ada yang sama' };
}
export const contactLabel = (c) => [c.v.name, [c.v.company, c.v.address, c.v.email].find((x) => x && keyOf(x) !== keyOf(c.v.name))].filter(Boolean).join(' · ');

function question(type, value, label, match, options, answer) {
  const chosen = answer ?? match.auto ?? null;
  return { type, value, label, ...match, options, chosen, answered: answer !== undefined, open: !chosen };
}

export const mapKey = (type, value) => `${type}:${keyOf(value)}`;

function accountQuestions(p) {
  const seen = new Map();
  for (const r of [...rowsOf(p, 'akun'), ...rowsOf(p, 'saldo'), ...rowsOf(p, 'jurnal')])
    if (!seen.has(keyOf(r.v.code))) seen.set(keyOf(r.v.code), r.v);
  // Akun baru butuh kategori, dan itu hanya ada di file Daftar Akun.
  const options = (v) => [...(v.category ? [{ value: NEW, label: 'Buat akun baru di ProApps' }] : []), ...accounts.filter(isPostable).map((a) => ({ value: a.code, label: accountText(a) }))];
  return [...seen.values()].map((v) => {
    const net = rowsOf(p, 'saldo').filter((r) => keyOf(r.v.code) === keyOf(v.code)).reduce((t, r) => t + Math.abs(r.v.debit - r.v.credit), 0);
    return { ...question('akun', v.code, `${v.code} · ${v.name}`, matchAccount(v.name, v.code), () => options(v), p.map[mapKey('akun', v.code)]), amount: net, name: v.name, category: v.category };
  });
}

function contactQuestions(p, key) {
  const type = isBill(key) ? 'vendor' : 'pelanggan';
  const byName = groupBy(rowsOf(p, 'kontak'), (c) => keyOf(c.v.name));
  // Keterangan tambahan hanya ditulis untuk nama yang kembar.
  const labelOf = (c) => (byName.get(keyOf(c.v.name)).length > 1 ? contactLabel(c) : c.v.name);
  const all = rowsOf(p, 'kontak').map(labelOf);
  return [...groupBy(rowsOf(p, key, 'header'), (r) => keyOf(r.v.customer)).values()].map((list) => {
    const value = list[0].v.customer;
    const found = byName.get(keyOf(value)) ?? [];
    const match = found.length === 1
      ? { auto: found[0].v.name, reason: 'Nama sama' }
      : { suggest: null, missing: !found.length, reason: found.length ? `Nama sama, ${found.length} kontak` : 'Tidak ada di Kontak' };
    const labels = [...new Set(found.length > 1 ? found.map(contactLabel) : all)];
    const options = () => [...labels.map((l) => ({ value: l, label: l })), { value: NEW, label: 'Buat kontak baru' }];
    return { ...question(type, value, value, match, options, p.map[mapKey(type, value)]), count: list.length, amount: sumOf(list, 'open') };
  });
}

// Nama produk dan gudang di file stok. Kode produk yang sama hanya jadi saran, karena namanya berbeda.
const STOCK_NAMES = { produk: ['product', 'produk', 'Produk & Jasa'], gudang: ['warehouse', 'gudang', 'Gudang'] };
function stockQuestions(p, type) {
  const [field, noun, place] = STOCK_NAMES[type];
  const rows = rowsOf(p, type);
  const names = [...new Set(rows.map((r) => r.v.name))];
  const byName = groupBy(names, keyOf);
  return [...groupBy(rowsOf(p, 'stok').filter((r) => r.v.qty && r.v[field]), (r) => keyOf(r.v[field])).values()].map((list) => {
    const value = list[0].v[field];
    const hits = byName.get(keyOf(value)) ?? [];
    const code = type === 'produk' && list.map((r) => r.v.sku).find(Boolean);
    const twins = code ? rows.filter((r) => keyOf(r.v.sku) === keyOf(code)) : [];
    const match = hits.length === 1 ? { auto: hits[0], reason: 'Nama sama' }
      : hits.length ? { suggest: null, missing: false, reason: `Nama sama, ${hits.length} ${noun}` }
        : twins.length === 1 ? { suggest: twins[0].v.name, missing: false, reason: 'SKU sama, nama berbeda' }
          : { suggest: null, missing: true, reason: `Tidak ada di ${place}` };
    const options = () => [{ value: NEW, label: `Buat ${noun} baru` }, ...names.map((n) => ({ value: n, label: n }))];
    return { ...question(type, value, value, match, options, p.map[mapKey(type, value)]), count: list.length };
  });
}

function productQuestions(p) {
  const names = [...new Set(rowsOf(p, 'produk').map((r) => r.v.name))];
  return [...groupBy(rowsOf(p, 'faktur', 'detail'), (r) => keyOf(r.v.product)).values()].map((list) => {
    const value = list[0].v.product;
    const hits = names.filter((n) => keyOf(n) === keyOf(value));
    const match = hits.length === 1 ? { auto: hits[0], reason: 'Nama sama' } : { suggest: null, missing: !hits.length, reason: hits.length ? `Nama sama, ${hits.length} produk` : 'Tidak ada di Produk & Jasa' };
    const options = () => [{ value: NEW, label: 'Buat produk baru' }, ...names.map((n) => ({ value: n, label: n }))];
    return { ...question('produk', value, value, match, options, p.map[mapKey('produk', value)]), count: list.length, amount: cents(list.reduce((t, r) => t + (r.v.amount ?? r.v.qty * r.v.price), 0)) };
  });
}

export function questionsOf(p, kind) {
  if (kind === 'faktur') return [...contactQuestions(p, kind), ...productQuestions(p)];
  if (isBill(kind)) return contactQuestions(p, kind);
  if (kind === 'stok') return [...stockQuestions(p, 'gudang'), ...stockQuestions(p, 'produk')];
  if (['akun', 'saldo', 'jurnal'].includes(kind)) {
    const all = accountQuestions(p);
    const used = new Set(rowsOf(p, kind).map((r) => keyOf(r.v.code)));
    return all.filter((q) => used.has(keyOf(q.value)));
  }
  return [];
}

// Kategori akun baru: dari kategori di file, dan kalau tidak dikenal dari nomornya.
const BY_NAME = [[/kas|bank|cash/, 'Kas & Bank'], [/piutang|receivable/, 'Akun Piutang'], [/persediaan|inventory/, 'Persediaan'], [/akumulasi|depresiasi|amortisasi|penyusutan/, 'Depresiasi & Amortisasi'], [/(aset|aktiva|harta) tetap|fixed asset/, 'Aktiva Tetap'], [/jangka panjang|long term/, 'Kewajiban Jangka Panjang'], [/^(akun )?h?utang( usaha)?$|payable/, 'Akun Hutang'], [/pendapatan lain/, 'Pendapatan Lainnya'], [/beban lain|biaya lain/, 'Beban Lainnya']];
const BY_CODE = { 1: 'Aktiva Lancar Lainnya', 2: 'Kewajiban Lancar Lainnya', 3: 'Ekuitas', 4: 'Pendapatan', 5: 'Harga Pokok Penjualan', 6: 'Beban', 7: 'Pendapatan Lainnya', 8: 'Beban Lainnya' };
export function categoryFor(text, code) {
  const names = Object.keys(accountCategories);
  return names.find((c) => keyOf(c) === keyOf(text)) ?? BY_NAME.find(([re]) => re.test(keyOf(text)))?.[1] ?? BY_CODE[String(code)[0]] ?? 'Beban';
}
/** Nomor akun lama kalau belum dipakai akun lain, selain itu nomor kosong berikutnya. */
export function freeCode(code, more = []) {
  const taken = new Set([...accounts, ...more].map((a) => a.code));
  let next = code;
  while (taken.has(next)) next = next.replace(/\d+$/, (n) => String(Number(n) + 1).padStart(n.length, '0'));
  return next;
}
export const targetAccount = (q) => {
  if (!q?.chosen) return null;
  if (q.chosen === NEW) {
    const made = accounts.find((a) => keyOf(a.name) === keyOf(q.name)); // sudah dibuat migrasi sebelumnya
    return made ? { code: made.code, name: made.name, category: made.category, label: accountText(made) } : { code: freeCode(q.value), name: q.name, category: categoryFor(q.category, q.value), isNew: true, label: `${freeCode(q.value)} · ${q.name} (baru)` };
  }
  const a = accounts.find((x) => x.code === q.chosen);
  return { code: a.code, name: a.name, category: a.category, label: accountText(a) };
};

// ---- Faktur penjualan (dua file digabung lewat nomor faktur) dan faktur pembelian atau biaya (tanpa rincian barang) ----
const invoiceKind = (p) => (isBill(p.kind) ? p.kind : 'faktur');
const invoiceId = (key, v) => (isBill(key) ? `${keyOf(v.number)}|${keyOf(v.customer)}` : keyOf(v.number));
export function invoicesOf(p, key = invoiceKind(p)) {
  const bill = isBill(key);
  const lines = groupBy(bill ? [] : rowsOf(p, 'faktur', 'detail'), (r) => keyOf(r.v.number));
  const customers = new Map(contactQuestions(p, key).map((q) => [keyOf(q.value), q]));
  const seen = new Map();
  // Biaya dengan beberapa akun ditulis satu baris per akun.
  const costs = groupBy(key === 'biaya' ? rowsOf(p, key, 'header') : [], (r) => invoiceId(key, r.v));
  return rowsOf(p, key, 'header').flatMap((r) => {
    // File gabungan mengulang total di tiap baris produk; baris yang persis sama dihitung sekali.
    const id = invoiceId(key, r.v);
    const first = seen.get(id);
    if (first && first.v.total === r.v.total && first.v.open === r.v.open && first.v.customer === r.v.customer) return [];
    const duplicate = !!first;
    if (!first) seen.set(id, r);
    const own = lines.get(id) ?? [];
    const items = own.map((l) => ({ product: l.v.product, qty: l.v.qty, unit: l.v.unit, price: l.v.price, amount: l.v.amount ?? cents(l.v.qty * l.v.price) }));
    const q = customers.get(keyOf(r.v.customer));
    const due = r.v.due || own.map((l) => l.v.due).find(Boolean) || '';
    const late = r.v.date > p.cutoff;
    const gap = items.length ? cents(r.v.total - items.reduce((t, l) => t + l.amount, 0)) : 0;
    const extra = (product, amount) => items.push({ product, qty: 1, unit: '', price: amount, amount });
    if (gap && p.rules.gap) extra('Selisih dari aplikasi lama', gap);
    if (!bill && !own.length && p.rules.noDetail) extra('Tagihan dari aplikasi lama', r.v.total);
    return [{
      n: r.n, file: r.f, src: r.s, number: r.v.number, contact: r.v.customer, customer: q?.chosen === NEW ? `${r.v.customer} (kontak baru)` : q?.chosen ?? r.v.customer, open: r.v.open, total: r.v.total, date: r.v.date,
      account: [...new Set((costs.get(id) ?? []).map((x) => x.v.account).filter(Boolean))].join(', '),
      due: due || (p.rules.noDue ? r.v.date : ''), missingDue: !due, items, bare: !bill && !own.length, gap, duplicate, late,
      skipped: late && !!p.rules.after, unresolved: !q?.chosen, error: r.e,
    }];
  });
}

// ---- Stok: harga dari file stoknya sendiri, atau dari Ringkasan Persediaan ----
/** Satu baris per produk per gudang. `why` = alasan tidak bisa dipindah, `skipped` = tidak ikut masuk. */
export function stockLines(p) {
  const target = (type) => {
    const names = new Map(stockQuestions(p, type).map((q) => [keyOf(q.value), q.chosen]));
    const master = new Map(rowsOf(p, type).map((r) => [keyOf(r.v.name), r]));
    return (value) => {
      const chosen = names.get(keyOf(value));
      return { name: !chosen || chosen === NEW ? value : chosen, isNew: chosen === NEW, open: !chosen, v: chosen && chosen !== NEW ? master.get(keyOf(chosen))?.v : null };
    };
  };
  const productOf = target('produk');
  const warehouseOf = target('gudang');
  const prices = new Map();
  for (const r of rowsOf(p, 'stok', 'harga')) for (const k of [`sku:${keyOf(r.v.sku)}`, `nama:${keyOf(r.v.product)}`]) if (!prices.has(k)) prices.set(k, r.v);
  const live = !p.doneAt && appData(); // yang sudah masuk tidak dinilai ulang dengan transaksi sesudahnya
  const seen = new Set();
  return rowsOf(p, 'stok').map((r) => {
    const { qty } = r.v;
    const product = productOf(r.v.product);
    const warehouse = warehouseOf(r.v.warehouse);
    const listed = prices.get(`nama:${keyOf(r.v.product)}`) ?? (r.v.sku ? prices.get(`sku:${keyOf(r.v.sku)}`) : null);
    const unit = r.v.cost || (r.v.value ? r.v.value / qty : listed?.value > 0 && listed.qty > 0 ? listed.value / listed.qty : listed?.cost) || 0;
    // Harga rata-rata di laporan sudah dibulatkan, jadi beda kecil dianggap wajar.
    const gap = r.v.value && r.v.cost && Math.abs(qty * r.v.cost - r.v.value) > Math.abs(qty) * 0.5 + 1 ? cents(r.v.value - qty * r.v.cost) : 0;
    const amount = cents(r.v.value || qty * unit);
    const key = `${keyOf(warehouse.name)}|${keyOf(product.name)}`;
    const why = {};
    if (live && qty > 0) {
      const w = warehouse.v?.id && live.warehouses.find((x) => x.id === warehouse.v.id);
      if (w && w.status !== 'active') why.gudang = `${w.name} sudah tidak aktif`;
      else if (w) why.gudang = frozenMessage(live.stockOpnames, w.id, w.name);
      if (product.v?.tracked === false) why.dilacak = 'Stoknya tidak dilacak di Produk & Jasa';
      if (w && product.v?.id) why.transaksi = openingConflict({ productId: product.v.id, warehouseId: w.id, date: p.cutoff }, { moves: live.stockMoves, openings: live.stockOpenings, opnames: live.stockOpnames });
      why.transaksi ||= p.otherStock?.find((o) => o.key === key) && `Sudah dipindah di ${p.otherStock.find((o) => o.key === key).no}`;
    }
    if (qty < 0) why.minus = 'Stoknya minus';
    const stop = ['minus', 'gudang', 'dilacak', 'transaksi'].find((k) => why[k]);
    const skipped = !qty || (p.doneAt ? !!p.app?.skip?.includes(lineId(r)) : !!(stop && p.rules[stop]));
    const duplicate = !skipped && !stop && seen.has(key);
    if (!skipped && !stop) seen.add(key);
    return {
      id: lineId(r), n: r.n, file: r.f, src: r.s, error: r.e, key, qty, cost: cents(gap ? r.v.value / qty : unit), amount, product, warehouse, duplicate, skipped, stop, why: stop && why[stop],
      unit: product.v?.stockUnit || product.v?.unit || r.v.unit || '',
      unitDiffers: !!(r.v.unit && (product.v?.stockUnit || product.v?.unit) && keyOf(r.v.unit) !== keyOf(product.v.stockUnit || product.v.unit)),
      gap,
    };
  });
}
function stockChecks(p, add) {
  if (p.kind !== 'stok') return;
  const all = stockLines(p);
  const lines = all.filter((l) => l.qty && !l.stop && !l.error);
  const row = (l, sub) => ({ label: l.product.name, sub: [l.warehouse.name, sub].filter(Boolean).join(', '), n: l.n });
  const stopped = (id, title, text) => add({ id, level: 'block', kind: 'stok', rule: id, action: 'Jangan dipindah', title, text, items: all.filter((l) => l.stop === id).map((l) => row(l, id === 'minus' ? `jumlah ${cellText(l.qty)}` : l.why)) });
  stopped('minus', 'Stok minus', 'Betulkan di aplikasi lama lalu unggah ulang, atau catat stoknya nanti lewat Stok Opname.');
  stopped('gudang', 'Gudang belum bisa diisi', 'Aktifkan gudangnya atau selesaikan opname-nya dulu. Kalau dilewati, stoknya bisa dipindah lewat migrasi berikutnya.');
  stopped('dilacak', 'Stok produk tidak dilacak', 'Nyalakan pelacakan stok di Produk & Jasa, atau jangan dipindah.');
  stopped('transaksi', 'Barang sudah punya stok di ProApps', 'Kalau dipindah lagi, stoknya jadi dobel. Kalau jumlahnya berbeda, perbaiki lewat Stok Opname.');
  add({ id: 'kembarStok', level: 'block', kind: 'stok', title: 'Barang tertulis dua kali di gudang yang sama', text: 'Satukan barisnya di file lalu unggah ulang, atau periksa pasangan namanya.', items: lines.filter((l) => l.duplicate).map((l) => row(l)) });
  add({ id: 'harga', level: 'block', kind: 'stok', title: 'Harga barang tidak ada', text: 'Unggah juga Ringkasan Persediaan yang berisi harga rata-rata, atau isi harganya di file.', items: lines.filter((l) => !(l.cost > 0)).map((l) => row(l)) });
  add({ id: 'satuan', level: 'block', kind: 'stok', rule: 'unit', action: 'Satuannya sama', title: 'Satuan berbeda dari produknya', text: 'Pastikan jumlahnya sudah dalam satuan di ProApps. Kalau belum, ubah jumlahnya di file lalu unggah ulang.', items: lines.filter((l) => l.unitDiffers).map((l) => row(l, `${l.src.unit} di file, ${l.unit} di ProApps`)) });
  add({ id: 'nilai', level: 'block', kind: 'stok', rule: 'value', action: 'Pakai nilai di file', title: 'Nilai tidak sama dengan jumlah kali harga', text: 'Harga per satuan dihitung ulang dari nilai dibagi jumlah.', items: lines.filter((l) => l.gap).map((l) => ({ ...row(l), amount: l.gap })) });
}

// ---- Gabungan faktur: satu tagihan yang di aplikasi lama dipecah jadi beberapa faktur ----
// Patokannya kontak dan bulan tagihan yang sama. Di apartemen nama kontaknya nomor unit, jadi unit milik
// orang yang sama tidak tercampur. Ini hanya usulan: Finance yang memutuskan, dan keputusannya batal
// sendiri kalau isi filenya berubah (`sign`).
export function bundlesOf(p) {
  if (p.kind !== 'faktur') return [];
  const usable = invoicesOf(p).filter((i) => !i.late && !i.duplicate && !i.error && !i.unresolved && i.date);
  return [...groupBy(usable, (i) => `${keyOf(i.customer)}|${i.date.slice(0, 7)}`)]
    .filter(([, list]) => list.length > 1 && list.some((i) => i.open > 0))
    .map(([key, invoices], x) => {
      const month = key.slice(-7);
      const products = invoices.map((i) => [...new Set(i.items.map((l) => keyOf(l.product)))]).flat();
      const dues = [...new Set(invoices.map((i) => i.due).filter(Boolean))].sort();
      const sign = invoices.map((i) => i.number).join('|');
      return {
        key, sign, month, invoices, customer: invoices[0].customer, number: `GAB/${month.replace('-', '')}/${String(p.id).padStart(4, '0')}-${String(x + 1).padStart(2, '0')}`,
        total: cents(invoices.reduce((t, i) => t + i.total, 0)), open: cents(invoices.reduce((t, i) => t + i.open, 0)), due: dues[0] ?? '',
        // Yang perlu dilihat satu per satu, jadi tidak ikut "Gabungkan semua".
        doubts: [new Set(products).size < products.length && 'Ada produk yang sama di lebih dari satu faktur', dues.length > 1 && 'Jatuh tempo berbeda, dipakai yang paling awal'].filter(Boolean),
        on: p.merge?.[key] === sign,
      };
    });
}
const mergedInto = (p) => new Map(bundlesOf(p).filter((b) => b.on).flatMap((b) => b.invoices.map((i) => [keyOf(i.number), b])));
/** Faktur seperti yang masuk ke ProApps: yang digabung jadi satu, tiap barisnya membawa nomor faktur lamanya. */
export function finalInvoices(p) {
  const into = mergedInto(p);
  return invoicesOf(p).flatMap((i) => {
    const b = !i.duplicate && into.get(keyOf(i.number));
    if (!b) return [i];
    if (b.invoices[0].number !== i.number) return [];
    return [{
      ...i, number: b.number, sources: b.invoices, total: b.total, open: b.open, due: b.due, date: b.invoices.map((x) => x.date).sort()[0],
      items: b.invoices.flatMap((x) => x.items.map((l) => ({ ...l, ref: x.number }))),
    }];
  });
}
/** Faktur lama apa adanya untuk arsip; `into` = nomor faktur gabungannya di ProApps. */
export function archivedInvoices(p) {
  const into = mergedInto(p);
  return invoicesOf(p).filter((i) => !i.skipped).map((i) => ({ ...i, into: into.get(keyOf(i.number))?.number }));
}

// ---- Isi file ----
export function kindState(p) {
  const kind = kindOf(p.kind);
  const errors = kind.parts.flatMap((x) => (p.data[p.kind][x.id]?.rows ?? []).filter((r) => r.e).map((r) => ({ ...r, part: x.label })));
  const questions = questionsOf(p, p.kind);
  return { kind, errors, questions, open: questions.filter((q) => q.open), count: rowsOf(p, p.kind, kind.parts[0].id).length };
}

// ---- Pemeriksaan data ----
// rule: keputusan yang bisa diterapkan sekaligus ke semua baris yang kena. Tanpa rule, filenya harus diganti.
export function checksOf(p) {
  const list = [];
  const add = (c) => c.items.length && list.push({ ...c, count: c.items.length, applied: !!(c.rule && p.rules[c.rule]) });
  const doc = invoiceKind(p);
  const noun = kindOf(doc).noun;
  const active = invoicesOf(p).filter((i) => !i.skipped);
  const row = (i, sub) => ({ label: i.number, sub: sub ?? i.customer, amount: i.total, n: i.n });
  const saldo = rowsOf(p, 'saldo');
  const off = cents(sumOf(saldo, 'debit') - sumOf(saldo, 'credit'));

  add({ id: 'saldo', level: 'block', kind: 'saldo', title: 'Neraca saldo tidak seimbang', text: 'Total debit dan kredit berbeda. Ekspor ulang Neraca Saldo dari aplikasi lama.', items: off ? [{ label: 'Selisih debit dan kredit', amount: off }] : [] });
  add({ id: 'berubah', level: 'block', kind: p.kind, rule: 'known', action: 'Pakai data yang sudah ada', title: 'Sudah ada di ProApps, tapi isinya berbeda', text: isInvoice(p.kind) ? 'Tagihan yang sudah masuk tidak ditimpa. Kalau sudah dibayar di aplikasi lama, catat pembayarannya di Jurnal ProApps.' : p.kind === 'stok' ? 'Stok yang sudah dipindah tidak ditimpa. Kalau jumlahnya berubah, catat lewat Stok Opname.' : 'Data yang sudah ada tidak ditimpa. Kalau ini memang data baru, bedakan nama atau nomornya, lalu unggah ulang.', items: p.repeats.filter((r) => !r.same).map((r) => ({ label: r.label, sub: `${r.changes}, dibanding ${r.from.no}`, n: r.n })) });
  add({ id: 'kembar', level: 'block', kind: doc, title: `Nomor ${noun} dipakai dua kali`, text: 'Isi kedua barisnya berbeda. Perbaiki di aplikasi lama, lalu unggah ulang.', items: active.filter((i) => i.duplicate).map((i) => row(i)) });
  const known = new Set(rowsOf(p, 'faktur', 'header').map((r) => keyOf(r.v.number)));
  const orphans = [...groupBy(rowsOf(p, 'faktur', 'detail').filter((r) => !known.has(keyOf(r.v.number))), (r) => keyOf(r.v.number)).values()];
  add({ id: 'yatim', level: 'block', kind: 'faktur', title: 'Rincian tanpa file total', text: 'Nomor faktur ini ada di file rincian, tapi tidak ada di file total dan sisa tagihan. Unggah ulang beserta file totalnya.', items: orphans.map((l) => ({ label: l[0].v.number, sub: l[0].v.customer, n: l[0].n, amount: cents(l.reduce((t, r) => t + (r.v.amount ?? r.v.qty * r.v.price), 0)) })) });
  add({ id: 'lebih', level: 'block', kind: doc, title: 'Sisa tagihan tidak masuk akal', text: `Sisa tagihan negatif atau melebihi total ${noun}. Periksa di aplikasi lama, lalu unggah ulang.`, items: active.filter((i) => i.open < 0 || i.open > i.total).map((i) => row(i)) });
  add({ id: 'setelah', level: 'block', kind: doc, rule: 'after', action: 'Jangan dipindah', title: `${noun === 'biaya' ? 'Biaya' : 'Faktur'} setelah tanggal pindah`, text: `${noun === 'biaya' ? 'Biaya' : 'Faktur'} ini dibuat setelah tanggal pindah, jadi tidak termasuk saldo awal. Bisa dipindah lewat migrasi berikutnya.`, items: invoicesOf(p).filter((i) => i.late).map((i) => row(i)) });
  add({ id: 'selisih', level: 'block', kind: 'faktur', rule: 'gap', action: 'Tambahkan baris selisih', title: 'Total produk berbeda dari total faktur', text: 'Biasanya karena pajak, diskon, atau biaya yang tidak ada di rincian. Selisihnya dicatat sebagai baris "Selisih dari aplikasi lama", total faktur tidak berubah.', items: active.filter((i) => i.gap).map((i) => ({ ...row(i), amount: i.gap })) });
  add({ id: 'rincian', level: 'block', kind: 'faktur', rule: 'noDetail', action: 'Isi satu baris umum', title: 'Faktur tanpa rincian produk', text: 'Nomor fakturnya tidak ada di file rincian. Isinya jadi satu baris "Tagihan dari aplikasi lama" sebesar total faktur.', items: active.filter((i) => i.bare).map((i) => row(i)) });
  add({ id: 'tempo', level: 'block', kind: doc, rule: 'noDue', action: `Pakai tanggal ${noun}`, title: 'Jatuh tempo kosong', text: `Umur tagihan dihitung dari jatuh tempo. Tanggal ${noun} dipakai sebagai gantinya.`, items: active.filter((i) => i.missingDue && !i.bare && i.open > 0).map((i) => row(i)) });
  add({ id: 'email', level: 'warn', kind: 'kontak', rule: 'noEmail', action: 'Izinkan kosong', title: 'Kontak tanpa email', text: 'Email wajib di form Kontak. Khusus migrasi boleh kosong dan diberi tanda "Perlu dilengkapi".', items: rowsOf(p, 'kontak').filter((c) => !c.v.email).map((c) => ({ label: c.v.name, sub: c.v.address, n: c.n })) });
  stockChecks(p, add);
  if (p.kind === 'saldo' && !p.doneAt) {
    const published = openingOf(appData()?.journals ?? []);
    add({ id: 'sudahSaldo', level: 'block', kind: 'saldo', rule: 'replace', action: 'Ganti dengan data ini', title: 'Saldo Awal sudah diisi', text: 'Isi menu Saldo Awal sekarang akan diganti dengan data ini, bukan ditambah.', items: isPublished(published) ? [{ label: published.number, sub: `per ${formatDate(published.date)}` }] : [] });
    add({ id: 'tutupBuku', level: 'block', kind: 'saldo', title: 'Tanggal pindah sudah tutup buku', text: 'Batalkan migrasi ini, lalu buat lagi dengan tanggal pindah yang belum tutup buku.', items: dateError(p.cutoff) ? [{ label: dateError(p.cutoff) }] : [] });
  }
  if (p.kind === 'jurnal' && !p.doneAt)
    add({ id: 'tanpaSaldo', level: 'block', kind: 'jurnal', rule: 'noOpening', action: 'Tetap pindahkan', title: 'Saldo Awal belum ada', text: 'Masukkan Saldo Awal lebih dulu, supaya jurnal lama tidak dihitung lagi. Tanpa itu, jurnal ini langsung mengubah saldo akun dan bisa dobel dengan faktur, stok, dan aset lama.', items: p.opening || isPublished(openingOf(appData()?.journals ?? [])) ? [] : [{ label: 'Saldo Awal' }] });
  return list.filter((c) => c.kind === p.kind);
}
export const openBlocks = (p) => checksOf(p).filter((c) => c.level === 'block' && !c.applied);

// Angka jumlah, bukan persen, supaya yang gagal tidak tersamar.
export function resultOf(p) {
  if (p.kind === 'akun') {
    const made = questionsOf(p, 'akun').filter((q) => q.chosen === NEW).length;
    return { ok: made, linked: kindState(p).questions.length - made, archived: 0, skipped: 0, repeated: p.repeats.length };
  }
  if (p.kind === 'stok') {
    const lines = stockLines(p);
    const ok = lines.filter((l) => !l.skipped).length;
    return { ok, archived: 0, skipped: lines.length - ok, repeated: p.repeats.length };
  }
  if (!isInvoice(p.kind)) return { ok: rowsOf(p, p.kind).length, archived: 0, skipped: 0, repeated: p.repeats.reduce((t, r) => t + r.count, 0) };
  const invoices = finalInvoices(p);
  const good = invoices.filter((i) => !i.skipped);
  return { ok: good.filter((i) => i.open).length, archived: good.filter((i) => !i.open).length, skipped: invoices.length - good.length, ...(p.kind === 'biaya' && { paid: p.paid }), repeated: p.repeats.length };
}

// ---- Rekonsiliasi: saldo aplikasi lama dibanding hasil di ProApps ----
// Saldo yang rinciannya berupa faktur, per jenis di tabel saldo.
export const OWED = {
  piutang: { from: ['faktur'], label: 'Piutang Usaha', doc: 'Faktur penjualan', report: 'Laporan Piutang Pelanggan' },
  hutang: { from: ['pembelian', 'biaya'], label: 'Hutang Usaha', doc: 'Faktur pembelian', report: 'Laporan Hutang Supplier' },
};
const othersIn = (p, file) => {
  const ids = new Set(file.rows.map((r) => invoiceId('pembelian', r.v)));
  return (p.otherOwed ?? []).filter((i) => ids.has(invoiceId('pembelian', { number: i.number, customer: i.contact })));
};
export function documentDiffs(p, key = invoiceKind(p)) {
  const ours = new Map(invoicesOf(p, key).filter((i) => !i.skipped && !i.duplicate && i.open).map((i) => [invoiceId(key, { number: i.number, customer: i.contact }), i]));
  const file = p.data[key]?.banding;
  if (!file) return null;
  // Laporan hutang bisa ikut memuat biaya, jadi yang sudah ada di migrasi Biaya bukan perbedaan.
  for (const i of othersIn(p, file)) ours.set(invoiceId(key, { number: i.number, customer: i.contact }), i);
  const list = [];
  const seen = new Set();
  for (const r of file.rows) {
    const id = invoiceId(key, r.v);
    const mine = ours.get(id);
    seen.add(id);
    if (mine?.open === r.v.open || (!mine && !r.v.open)) continue;
    list.push({ number: r.v.number, customer: r.v.customer, date: r.v.date, mekari: r.v.open, proapps: mine?.open ?? 0, type: mine ? 'Nilai berbeda' : 'Hanya di aplikasi lama', at: `${file.name}, baris ${r.n}` });
  }
  for (const [id, i] of ours)
    if (!seen.has(id)) list.push({ number: i.number, customer: i.customer, date: i.date, mekari: 0, proapps: i.open, type: 'Hanya di ProApps', at: `${p.data[key].header.name}, baris ${i.n}` });
  return list;
}

// Yang dibandingkan hanya data yang sudah ada. Saldo tanpa faktur atau aset yang selesai dianggap sesuai,
// lalu dibandingkan saat faktur atau asetnya dimigrasi.
const COMPARED = { saldo: () => true, faktur: (g) => g.type === 'piutang', pembelian: (g) => g.type === 'hutang', biaya: (g) => g.type === 'hutang', aset: (g) => g.type === 'aset', stok: (g) => g.type === 'persediaan' };
export function reconcile(p) {
  if (!COMPARED[p.kind]) return [];
  const target = new Map(accountQuestions(p).map((q) => [keyOf(q.value), targetAccount(q)]));
  const groups = new Map();
  const assets = rowsOf(p, 'aset');
  // Stok dari migrasi ini dan migrasi stok sebelumnya, sampai tanggal yang sama.
  const stock = [...(p.kind === 'stok' ? stockLines(p).filter((l) => !l.skipped && !l.duplicate) : []), ...(p.otherStock ?? []).filter((l) => p.kind === 'saldo' || l.cutoff <= p.cutoff)];
  const bills = OWED.hutang.from.some((k) => p.data[k]);
  const groupOf = (a, net) => {
    if (RECEIVABLE_ACCOUNTS.includes(a.code) || (a.isNew && a.category === 'Akun Piutang')) return ['piutang', 'Piutang Usaha'];
    if ((payableAccounts.includes(a.code) || (a.isNew && a.category === 'Akun Hutang')) && (net || bills)) return bills ? ['hutang', 'Hutang Usaha'] : ['hutang', a.label, a.code];
    if (assets.length && a.category === 'Aktiva Tetap') return ['aset', 'Aktiva Tetap'];
    if (stock.length && a.category === 'Persediaan') return ['persediaan', 'Persediaan'];
    return ['saldo', a.label, a.code];
  };
  for (const r of rowsOf(p, 'saldo')) {
    const a = target.get(keyOf(r.v.code));
    if (!a) continue;
    const [type, label, key = type] = groupOf(a, r.v.debit - r.v.credit);
    const net = cents(type === 'hutang' ? r.v.credit - r.v.debit : r.v.debit - r.v.credit); // hutang ditulis sebagai angka positif
    const g = groups.get(key) ?? { key, type, label, mekari: 0, sources: [] };
    g.mekari = cents(g.mekari + net);
    g.sources.push({ label: `${r.v.code} · ${r.v.name}`, to: a.label, net, n: r.n });
    groups.set(key, g);
  }
  const owed = Object.fromEntries(Object.entries(OWED).filter(([, o]) => o.from.some((k) => p.data[k])).map(([type, { from, label }]) => {
    const compared = from.find((k) => p.data[k]?.banding);
    const file = p.data[compared]?.banding;
    const others = type !== 'hutang' ? [] : p.data.saldo ? p.otherOwed ?? [] : file ? othersIn(p, file) : [];
    const invoices = [...from.filter((k) => p.data[k]).flatMap((kind) => invoicesOf(p, kind).filter((i) => !i.skipped && !i.duplicate && i.open).map((i) => ({ ...i, kind }))), ...others];
    const docs = compared ? documentDiffs(p, compared) : null;
    if (docs && !p.data.saldo) groups.set(type, { key: type, type, label, mekari: sumOf(file.rows, 'open'), sources: [] });
    else if (invoices.length && p.data.saldo && !groups.has(type)) groups.set(type, { key: type, type, label, mekari: 0, sources: [] });
    return [type, { invoices, docs }];
  }));
  if (stock.length && p.data.saldo && !groups.has('persediaan')) groups.set('persediaan', { key: 'persediaan', type: 'persediaan', label: 'Persediaan', mekari: 0, sources: [] });
  return [...groups.values()].filter(COMPARED[p.kind]).map((g) => {
    let proapps = g.mekari;
    let basis = 'Saldo awal';
    const own = owed[g.type];
    if (OWED[g.type] && !own) basis = `${OWED[g.type].doc} belum dimigrasi`;
    else if (own) {
      const earlier = OWED[g.type].from.includes(p.kind) && p.data.saldo ? p.before.filter((r) => r.v.open) : [];
      proapps = cents([...own.invoices, ...earlier.map((r) => r.v)].reduce((t, i) => t + i.open, 0));
      const costs = own.invoices.filter((i) => i.kind === 'biaya').length + (p.kind === 'biaya' ? earlier.length : 0);
      const text = [[own.invoices.length + earlier.length - costs, 'faktur'], [costs, 'biaya']].filter(([n], i) => n || (!i && !costs)).map(([n, name]) => `${n.toLocaleString('id-ID')} ${name}`).join(' dan ');
      basis = `${text} belum lunas${earlier.length ? ', termasuk migrasi sebelumnya' : ''}`;
    } else if (g.type === 'aset') {
      const all = p.kind === 'aset' ? [...assets, ...p.before] : assets;
      proapps = sumOf(all, 'cost');
      basis = `${all.length} aset tetap`;
    } else if (g.type === 'persediaan') {
      proapps = cents(stock.reduce((t, l) => t + l.amount, 0));
      basis = `${stock.length.toLocaleString('id-ID')} barang di ${new Set(stock.map((l) => keyOf(l.warehouse.name))).size} gudang`;
    }
    const diff = cents(proapps - g.mekari);
    const count = own?.docs?.length ?? 0;
    const issue = diff ? 'Ada selisih' : count ? `Total cocok, ${count} faktur berbeda` : null;
    // Penjelasan hanya berlaku untuk angka yang sama; begitu selisihnya berubah, harus dijelaskan lagi.
    const sign = `${g.mekari}|${proapps}|${count}`;
    const note = p.notes[g.key]?.sign === sign ? p.notes[g.key] : null;
    // Hutang yang kurang sering kali ada di jenis data satunya, jadi itu disebut lebih dulu.
    const absent = g.type === 'hutang' && own && p.data.saldo && diff < 0 ? OWED.hutang.from.find((k) => !own.invoices.some((i) => i.kind === k) && k !== p.kind) : null;
    return { ...g, proapps, basis, diff, issue, note, sign, absent, ok: !issue || !!note };
  }).sort((a, b) => Number(!!b.issue) - Number(!!a.issue));
}
export const unexplained = (p) => reconcile(p).filter((r) => !r.ok);

// ---- Status migrasi ----
/** Yang masih harus dibereskan Finance sebelum bisa diajukan. */
export function issuesOf(p) {
  const { errors, open, count: rows } = kindState(p);
  const count = (n, text) => n > 0 && `${n.toLocaleString('id-ID')} ${text}`;
  return [
    !rows && p.repeats.length > 0 && 'Semua datanya sudah ada di Jurnal ProApps',
    p.kind === 'biaya' && !p.repeats.length && !resultOf(p).ok && 'Tidak ada biaya belum lunas yang bisa dipindah',
    p.kind === 'stok' && rows > 0 && !resultOf(p).ok && 'Tidak ada stok yang bisa dipindah',
    count(errors.length, 'baris tidak terbaca'),
    count(openBlocks(p).length, 'masalah perlu diputuskan'),
    count(open.length, 'nama perlu dipasangkan'),
    count(unexplained(p).length, 'saldo berbeda'),
  ].filter(Boolean);
}
export const issuesFor = (list, m) => issuesOf(viewOf(list, m));
export const EDITABLE = ['cocok', 'siap', 'perbaikan'];
export function statusOf(list, m) {
  if (m.canceledAt) return 'batal';
  if (m.doneAt) return 'selesai';
  if (m.gates.ajukan) return m.gates.cfo ? 'bm' : 'cfo';
  if (m.returned) return 'perbaikan';
  return issuesFor(list, m).length ? 'cocok' : 'siap';
}
/**
 * Keadaan satu jenis data untuk halaman urutan. `ada` hanya untuk data yang memang boleh dilewati kalau sudah
 * diisi di ProApps; faktur atau jurnal baru di ProApps tidak berarti yang lama sudah dipindah.
 */
export function progressOf(list, key) {
  const all = alive(list, key);
  const running = all.filter((m) => !m.doneAt).at(-1);
  if (running) return { status: 'proses', count: all.length, open: running };
  if (all.length) return { status: 'selesai', count: all.length, open: kindOf(key).once ? all.at(-1) : null };
  const app = appData();
  const count = key === 'akun' ? accounts.length : key === 'saldo' ? Number(!!app && isPublished(openingOf(app.journals))) : masterRows(key).length;
  return { status: count ? 'ada' : 'belum', count: key === 'saldo' ? 0 : count, open: null };
}
export const chosenText = (q) => q.options().find((o) => o.value === q.chosen)?.label ?? '';

// Tampilan ProApps untuk pratinjau: tiap baris membawa isi file asal dan hasilnya berdampingan.
const rp = (n) => (n === null || n === undefined ? '' : n);
export function previewOf(p) {
  const key = p.kind;
  const kind = kindOf(key);
  if (isInvoice(key) && p.data[key]?.header) {
    const bill = isBill(key);
    const cost = key === 'biaya';
    const party = PARTY[key];
    const number = cost ? 'Nomor Biaya' : 'Nomor Faktur';
    const invoices = finalInvoices(p);
    const merged = invoices.some((i) => i.sources);
    return invoices.map((i) => ({
      n: i.n, file: i.file, id: i.number, sources: i.sources, src: i.sources ? [] : [['Nomor Transaksi', i.src.number], [bill ? party : 'Nama Panggilan', i.src.customer], ['Tanggal', i.src.date], ...(bill ? [['Jatuh Tempo', i.src.due]] : []), ...(cost ? [['Akun Biaya', i.account]] : []), ['Total', i.src.total], ['Sisa Tagihan', i.src.open], ['Status', i.src.status]],
      out: { [number]: i.number, [party]: i.customer, 'Tanggal Transaksi': i.date, 'Jatuh Tempo': i.due, ...(cost && { 'Akun Biaya': i.account }), Total: rp(i.total), 'Sudah Dibayar': cents((i.total ?? 0) - (i.open ?? 0)), 'Sisa Tagihan': rp(i.open), ...(bill && { Asal: 'Dari aplikasi lama' }), ...(merged && { 'Nomor Lama': (i.sources ?? [i]).map((x) => x.number).join(', ') }) },
      items: bill ? undefined : i.items, bad: i.error?.join('. ') || (i.unresolved ? `${party} belum dipilih` : ''),
      fate: i.skipped ? 'Tidak dipindah' : i.sources ? `Gabungan ${i.sources.length} faktur` : i.open > 0 ? 'Bisa dibayar' : 'Masuk arsip',
    }));
  }
  if (key === 'stok')
    return stockLines(p).map((l) => ({
      n: l.n, file: l.file, id: l.id, src: kind.parts[0].fields.filter((f) => l.src[f.key] !== undefined).map((f) => [f.label, l.src[f.key]]),
      out: { Produk: `${l.product.name}${l.product.isNew ? ' (baru)' : ''}`, Gudang: `${l.warehouse.name}${l.warehouse.isNew ? ' (baru)' : ''}`, Tanggal: p.cutoff, Jumlah: rp(l.qty), Satuan: l.unit, 'Harga per Satuan': l.cost, Nilai: l.amount },
      bad: l.error?.join('. ') || (l.skipped ? '' : l.warehouse.open ? 'Gudang belum dipilih' : l.product.open ? 'Produk belum dipilih' : l.why || (l.duplicate ? 'Tertulis dua kali' : l.cost > 0 ? '' : 'Harga tidak ada')),
      fate: l.skipped ? (l.qty ? 'Tidak dipindah' : 'Stok kosong') : undefined,
    }));
  const part = kind.parts.find((x) => p.data[key]?.[x.id]);
  if (!part) return [];
  const questions = new Map(questionsOf(p, key).map((q) => [keyOf(q.value), q]));
  return rowsOf(p, key, part.id).map((r) => {
    const q = questions.get(keyOf(r.v.code));
    const out = Object.fromEntries(part.fields.flatMap((f) => (f.type === 'qty' ? [['Qty', r.v.qty], ['Satuan', r.v.unit]] : [[f.label, r.v[f.key] ?? '']])));
    if (q) {
      const a = targetAccount(q);
      out['Nomor Akun'] = a?.code ?? '';
      out['Nama Akun'] = a?.name ?? 'Belum dipilih';
      if (out['Kategori Akun'] !== undefined) out['Kategori Akun'] = a?.category ?? '';
    }
    return { n: r.n, id: r.v[part.key], src: part.fields.filter((f) => r.s[f.key] !== undefined).map((f) => [f.from[0], r.s[f.key]]), out, bad: r.e?.join('. ') || (q?.open ? 'Akun belum dipilih' : ''), fate: key === 'akun' && q?.chosen && q.chosen !== NEW ? 'Sudah ada' : undefined };
  });
}
