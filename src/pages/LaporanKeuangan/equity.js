// Laporan Perubahan Ekuitas: dari buku besar yang sama dengan Neraca dan Laba Rugi.
//
// Bentuk utamanya matriks (PSAK 201 par. 106 / SAK EP 6.3): kolom = komponen ekuitas, baris =
// penyebab perubahan, dari saldo awal ke saldo akhir. Komponennya:
//   - setiap akun Ekuitas selain saldo laba (mis. 3-10000 Ekuitas Saldo Awal), satu kolom per akun;
//   - Saldo laba dicadangkan (3-10001 Dana Cadangan);
//   - Saldo laba belum dicadangkan (3-10002 Laba Ditahan + laba rugi yang belum ditutup).
// Saldo akhirnya selalu dicocokkan dengan Neraca, dan baris laba dengan Laba Rugi.
import { accountsByCode, balanceSheet, incomeStatement, LABA_DITAHAN, PL_CATS } from './ledger.js';

export const CADANGAN = '3-10001';
export const SALDO_AWAL = '3-10000';
export const LABA = 'laba';

const isEquity = (code) => accountsByCode[code]?.category === 'Ekuitas';
const isPL = (code) => PL_CATS.includes(accountsByCode[code]?.category);
const compOf = (code) => (code === LABA_DITAHAN ? LABA : code);
const add = (o, k, v) => { o[k] = (o[k] ?? 0) + v; };
export const dayBefore = (d) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
};
const sumVals = (o) => Object.values(o).reduce((n, v) => n + v, 0);

// Saldo tiap komponen per tanggal (kredit − debit; laba rugi kumulatif masuk komponen laba).
export function equityPosition(ledger, asOf) {
  const out = {};
  for (const e of ledger) {
    if (!e.date || e.date > asOf) continue;
    for (const l of e.lines) {
      if (isEquity(l.code)) add(out, compOf(l.code), l.credit - l.debit);
      else if (isPL(l.code)) add(out, LABA, l.credit - l.debit);
    }
  }
  return out;
}

// Asal saldo awal menurut modul jurnalnya.
const OPENING_LABEL = {
  'Jurnal Umum': 'Saldo awal kas & bank',
  'Kas & Bank': 'Saldo awal kas & bank',
  'Aset Tetap': 'Saldo awal aset tetap',
  Gudang: 'Saldo awal persediaan',
};

// Nomor jurnal ringkas: #17008–#17010 bila berurutan, selainnya dipisah koma.
export function refText(entries) {
  const nos = [...new Set(entries.map((e) => e.no))].sort((a, b) => a - b);
  if (!nos.length) return '';
  const runs = [];
  nos.forEach((n) => {
    const r = runs[runs.length - 1];
    if (r && n === r[1] + 1) r[1] = n;
    else runs.push([n, n]);
  });
  return runs.map(([a, b]) => (a === b ? `#${a}` : `#${a}–#${b}`)).join(', ');
}

// Jenis perubahan per jurnal ekuitas:
//   internal : semua barisnya akun ekuitas (pemindahan antarkomponen): reklasifikasi Ekuitas Saldo
//              Awal, pembentukan cadangan, atau pemindahan lain;
//   opening  : menyentuh Ekuitas Saldo Awal bersama akun lain (jurnal saldo awal / migrasi), per modul;
//   closing  : hanya laba rugi + Laba Ditahan (jurnal penutup): tidak mengubah komponen apa pun;
//   owner    : selebihnya: kredit = setoran modal, debit = prive / dividen.
function kindOf(e) {
  const eq = e.lines.filter((l) => isEquity(l.code));
  if (!eq.length) return null;
  if (e.lines.every((l) => isEquity(l.code))) return 'internal';
  if (e.opening || eq.some((l) => l.code === SALDO_AWAL)) return 'opening';
  if (e.lines.every((l) => isEquity(l.code) ? l.code === LABA_DITAHAN : isPL(l.code))) return 'closing';
  return 'owner';
}

// Satu blok matriks untuk rentang [from, to].
export function equityBlock(ledger, from, to) {
  const before = dayBefore(from);
  const opening = equityPosition(ledger, before);
  const profit = {};
  const openingRows = new Map();
  const owner = { in: { vals: {}, refs: [] }, out: { vals: {}, refs: [] } };
  // Laba rugi yang ditutup jurnal penutup: Laba Rugi menghitungnya (jadi nol), laporan ini tidak.
  let closedPL = 0;
  const internal = { reklas: { vals: {}, refs: [] }, cadangan: { vals: {}, refs: [] }, lain: { vals: {}, refs: [] } };

  for (const e of ledger) {
    if (!e.date || e.date < from || e.date > to) continue;
    const kind = kindOf(e);
    if (kind === 'closing') {
      e.lines.forEach((l) => { if (isPL(l.code)) closedPL += l.credit - l.debit; });
      continue;
    }
    for (const l of e.lines) if (isPL(l.code)) add(profit, LABA, l.credit - l.debit);
    if (!kind) continue;
    const eqLines = e.lines.filter((l) => isEquity(l.code));
    if (kind === 'opening') {
      const label = OPENING_LABEL[e.module] ?? `Saldo awal ${e.module.toLowerCase()}`;
      const row = openingRows.get(label) ?? { vals: {}, refs: [] };
      eqLines.forEach((l) => add(row.vals, compOf(l.code), l.credit - l.debit));
      row.refs.push(e);
      openingRows.set(label, row);
    } else if (kind === 'internal') {
      const bucket = eqLines.some((l) => l.code === SALDO_AWAL) ? internal.reklas
        : eqLines.some((l) => l.code === CADANGAN) ? internal.cadangan : internal.lain;
      eqLines.forEach((l) => add(bucket.vals, compOf(l.code), l.credit - l.debit));
      bucket.refs.push(e);
    } else {
      const net = {};
      eqLines.forEach((l) => add(net, compOf(l.code), l.credit - l.debit));
      Object.entries(net).forEach(([k, v]) => add((v >= 0 ? owner.in : owner.out).vals, k, v));
      if (sumVals(net) >= 0) owner.in.refs.push(e);
      else owner.out.refs.push(e);
    }
  }

  const rows = [
    ...[...openingRows.entries()].map(([label, r]) => ({ key: `open-${label}`, kind: 'opening', label, ...r })),
    ...(internal.reklas.refs.length ? [{ key: 'reklas', kind: 'internal', label: 'Reklasifikasi saldo awal', ...internal.reklas }] : []),
    { key: 'laba', kind: 'laba', label: Math.round(profit[LABA] ?? 0) < 0 ? 'Rugi periode berjalan' : 'Laba periode berjalan', vals: profit, refs: [] },
    { key: 'setoran', kind: 'owner', label: 'Setoran modal', ...owner.in },
    { key: 'prive', kind: 'owner', label: 'Prive / dividen', ...owner.out },
    { key: 'cadangan', kind: 'internal', label: 'Pembentukan cadangan', ...internal.cadangan },
    ...(internal.lain.refs.length ? [{ key: 'lain', kind: 'internal', label: 'Pemindahan antarkomponen ekuitas', ...internal.lain }] : []),
  ].map((r) => ({ ...r, total: sumVals(r.vals), empty: !Object.values(r.vals).some((v) => Math.round(v) !== 0) }));

  const closing = { ...opening };
  rows.forEach((r) => Object.entries(r.vals).forEach(([k, v]) => add(closing, k, v)));

  // Pemeriksaan silang: dihitung lewat fungsi Neraca dan Laba Rugi, bukan dari angka di atas.
  const bsOpen = balanceSheet(ledger, before).totals.ekuitas;
  const bsClose = balanceSheet(ledger, to).totals.ekuitas;
  const pl = incomeStatement(ledger, from, to).totals.labaBersih - closedPL;
  const total = { opening: sumVals(opening), closing: sumVals(closing) };
  const near = (a, b) => Math.round(a) === Math.round(b);
  return {
    from,
    to,
    before,
    opening,
    closing,
    rows,
    total,
    profit: profit[LABA] ?? 0,
    ownerNet: rows.filter((r) => r.kind === 'owner').reduce((n, r) => n + r.total, 0),
    openingAdj: rows.filter((r) => r.kind === 'opening').reduce((n, r) => n + r.total, 0),
    checks: [
      { key: 'neraca', label: `Saldo akhir = total ekuitas di Neraca per ${to}`, ok: near(total.closing, bsClose), expected: bsClose, actual: total.closing },
      { key: 'laba', label: 'Laba (rugi) = Laba Rugi periode yang sama', ok: near(profit[LABA] ?? 0, pl), expected: pl, actual: profit[LABA] ?? 0 },
      { key: 'awal', label: `Saldo awal = total ekuitas di Neraca per ${before}`, ok: near(total.opening, bsOpen), expected: bsOpen, actual: total.opening },
    ],
  };
}

// Kolom komponen yang dipakai blok-blok (akun ekuitas lain hanya bila ada angkanya).
export function equityColumns(blocks) {
  const used = new Set();
  blocks.forEach((b) => [b.opening, b.closing, ...b.rows.map((r) => r.vals)].forEach((o) => Object.entries(o).forEach(([k, v]) => { if (Math.round(v) !== 0) used.add(k); })));
  const others = [...used].filter((k) => k !== LABA && k !== CADANGAN).sort();
  return [
    ...others.map((code) => ({ key: code, code, label: accountsByCode[code]?.name ?? code, group: null })),
    { key: CADANGAN, code: CADANGAN, label: 'Dicadangkan', group: 'Saldo laba' },
    { key: LABA, code: `${LABA_DITAHAN} + berjalan`, label: 'Belum dicadangkan', group: 'Saldo laba' },
  ];
}

// Rincian per akun ekuitas (lampiran): saldo awal, debit, kredit, saldo akhir. Laba rugi yang belum
// ditutup tampil sebagai baris turunan dengan mutasi bersihnya.
export function equityAccounts(ledger, from, to) {
  const map = new Map();
  let plOpen = 0;
  let plMove = 0;
  for (const e of ledger) {
    if (!e.date || e.date > to) continue;
    const inRange = e.date >= from;
    for (const l of e.lines) {
      if (isPL(l.code)) {
        if (inRange) plMove += l.credit - l.debit;
        else plOpen += l.credit - l.debit;
        continue;
      }
      if (!isEquity(l.code)) continue;
      const r = map.get(l.code) ?? { code: l.code, name: accountsByCode[l.code].name, opening: 0, debit: 0, credit: 0 };
      if (inRange) { r.debit += l.debit; r.credit += l.credit; } else r.opening += l.credit - l.debit;
      map.set(l.code, r);
    }
  }
  [SALDO_AWAL, CADANGAN, LABA_DITAHAN].forEach((code) => {
    if (!map.has(code)) map.set(code, { code, name: accountsByCode[code]?.name ?? code, opening: 0, debit: 0, credit: 0 });
  });
  const rows = [...map.values()].sort((a, b) => a.code.localeCompare(b.code)).map((r) => ({ ...r, closing: r.opening + r.credit - r.debit }));
  rows.push({ code: null, name: 'Laba rugi belum ditutup', derived: true, opening: plOpen, debit: plMove < 0 ? -plMove : 0, credit: plMove > 0 ? plMove : 0, closing: plOpen + plMove });
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  return { rows, total: { opening: sum('opening'), debit: sum('debit'), credit: sum('credit'), closing: sum('closing') } };
}

// Ringkas: baris tetap, satu kolom per periode.
export const summaryRows = (b) => [
  { key: 'awal', label: 'Ekuitas awal', v: b.total.opening, strong: true },
  { key: 'adj', label: 'Penyesuaian saldo awal', v: b.openingAdj },
  { key: 'laba', label: 'Laba (rugi) periode berjalan', v: b.profit },
  { key: 'in', label: 'Setoran modal', v: b.rows.find((r) => r.key === 'setoran').total },
  { key: 'out', label: 'Prive / dividen', v: b.rows.find((r) => r.key === 'prive').total },
  { key: 'akhir', label: 'Ekuitas akhir', v: b.total.closing, strong: true, grand: true },
];
