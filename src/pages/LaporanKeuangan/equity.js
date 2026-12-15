// Laporan Perubahan Ekuitas: dari buku besar yang sama dengan Neraca dan Laba Rugi.
//
// Bentuk utamanya matriks (PSAK 201 par. 106 / SAK EP 6.3): kolom = komponen ekuitas, baris =
// penyebab perubahan, dari saldo awal ke saldo akhir. Komponennya:
//   - setiap akun Ekuitas selain saldo laba (mis. 3-10000 Ekuitas Saldo Awal), satu kolom per akun;
//   - Saldo laba dicadangkan (3-10001 Dana Cadangan);
//   - Saldo laba belum dicadangkan (3-10002 Laba Ditahan + laba rugi yang belum ditutup).
// Saldo akhirnya selalu dicocokkan dengan Neraca, dan baris laba dengan Laba Rugi.
import {
  accountsByCode,
  balanceSheet,
  incomeStatement,
  isProfitClosing,
  LABA_DITAHAN,
  PL_CATS,
} from './ledger.js';

export const CADANGAN = '3-10001';
export const SALDO_AWAL = '3-10000';
export const LABA = 'laba';

const isEquity = (code) => accountsByCode[code]?.category === 'Ekuitas';
const isPL = (code) => PL_CATS.includes(accountsByCode[code]?.category);
const compOf = (code) => (code === LABA_DITAHAN ? LABA : code);
const add = (o, k, v) => {
  o[k] = (o[k] ?? 0) + v;
};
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

const netCode = (lines, code) =>
  lines.reduce((v, l) => (l.code === code ? v + l.credit - l.debit : v), 0);

// Pisahkan pasangan laba ditahan dan cadangan sebelum mengelompokkan sisa jurnal.
function reserveMove(e) {
  if (e.opening || e.lines.some((l) => l.code === SALDO_AWAL)) return 0;
  const reserve = netCode(e.lines, CADANGAN);
  if (isProfitClosing(e)) return reserve;
  const retained = netCode(e.lines, LABA_DITAHAN);
  return reserve * retained < 0
    ? Math.sign(reserve) * Math.min(Math.abs(reserve), Math.abs(retained))
    : 0;
}

function equityParts(e) {
  const eq = e.lines.filter((l) => isEquity(l.code));
  if (!eq.length) return [];
  const internal = eq.length === e.lines.length;
  if (e.opening || eq.some((l) => l.code === SALDO_AWAL))
    return [[internal ? 'reklas' : 'opening', eq]];
  const move = reserveMove(e);
  const parts = [];
  const remaining = eq.map((l) => ({ ...l }));
  if (move) {
    const pair = [];
    for (const code of [CADANGAN, LABA_DITAHAN]) {
      const side = (code === CADANGAN) === move > 0 ? 'credit' : 'debit';
      let left = Math.abs(move);
      for (const l of remaining) {
        if (l.code !== code || !l[side] || !left) continue;
        const amount = Math.min(left, l[side]);
        pair.push({ ...l, debit: 0, credit: 0, [side]: amount });
        left -= amount;
        l[side] -= amount;
      }
      // Penutupan langsung ke cadangan mengalihkan laba berjalan dalam matriks.
      if (left)
        pair.push({ code, debit: 0, credit: 0, [side]: left, memo: 'Alokasi dari laba berjalan' });
    }
    parts.push([move > 0 ? 'cadangan' : 'release', pair]);
  }
  if (isProfitClosing(e)) return parts;
  const groups = new Map();
  for (const l of remaining) {
    if (!l.debit && !l.credit) continue;
    const memo = [l.memo, e.title].join(' ');
    const correction = /koreksi|pembetulan|penyesuaian/i.test(memo);
    const owner =
      l.code === '3-10003'
        ? !(correction && eq.every((line) => line.code === l.code))
        : e.equityAction
          ? e.equityAction === 'owner'
          : !correction && /\b(prive|dividen|deviden|penarikan modal)\b/i.test(memo);
    const key = internal ? 'lain' : owner ? (l.credit ? 'in' : 'out') : 'adjustment';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(l);
  }
  return [...parts, ...groups];
}

// Satu blok matriks untuk rentang [from, to].
export function equityBlock(ledger, from, to) {
  const before = dayBefore(from);
  const opening = equityPosition(ledger, before);
  const profit = {};
  const openingRows = new Map();
  const adjustment = { vals: {}, refs: [] };
  const release = { vals: {}, refs: [] };
  const owner = { in: { vals: {}, refs: [] }, out: { vals: {}, refs: [] } };
  const internal = {
    reklas: { vals: {}, refs: [] },
    cadangan: { vals: {}, refs: [] },
    lain: { vals: {}, refs: [] },
  };

  for (const e of ledger) {
    if (!e.date || e.date < from || e.date > to) continue;
    if (!isProfitClosing(e)) {
      for (const l of e.lines) if (isPL(l.code)) add(profit, LABA, l.credit - l.debit);
    }
    for (const [kind, lines] of equityParts(e)) {
      let bucket = internal[kind] ?? owner[kind] ?? (kind === 'release' ? release : adjustment);
      if (kind === 'opening') {
        const label =
          OPENING_LABEL[e.module] ?? `Saldo awal ${(e.module || 'lainnya').toLowerCase()}`;
        bucket = openingRows.get(label) ?? { vals: {}, refs: [] };
        openingRows.set(label, bucket);
      }
      for (const l of lines) add(bucket.vals, compOf(l.code), l.credit - l.debit);
      bucket.refs.push(isProfitClosing(e) ? e : { ...e, lines });
    }
  }

  const rows = [
    ...[...openingRows.entries()].map(([label, r]) => ({
      key: `open-${label}`,
      kind: 'opening',
      label,
      ...r,
    })),
    ...(internal.reklas.refs.length
      ? [{ key: 'reklas', kind: 'internal', label: 'Reklasifikasi saldo awal', ...internal.reklas }]
      : []),
    {
      key: 'laba',
      kind: 'laba',
      label: (profit[LABA] ?? 0) < 0 ? 'Rugi periode berjalan' : 'Laba periode berjalan',
      vals: profit,
      refs: [],
    },
    { key: 'setoran', kind: 'owner', label: 'Setoran modal', ...owner.in },
    { key: 'prive', kind: 'owner', label: 'Prive / dividen', ...owner.out },
    { key: 'cadangan', kind: 'internal', label: 'Pembentukan cadangan', ...internal.cadangan },
    { key: 'release', kind: 'internal', label: 'Penggunaan cadangan', ...release },
    { key: 'other', kind: 'adjustment', label: 'Penyesuaian lain', ...adjustment },
    ...(internal.lain.refs.length
      ? [
          {
            key: 'lain',
            kind: 'internal',
            label: 'Pemindahan antarkomponen ekuitas',
            ...internal.lain,
          },
        ]
      : []),
  ].map((r) => ({
    ...r,
    total: sumVals(r.vals),
    empty: !Object.values(r.vals).some((v) => Math.round(v * 100) !== 0),
  }));

  const closing = { ...opening };
  rows.forEach((r) => Object.entries(r.vals).forEach(([k, v]) => add(closing, k, v)));

  // Pemeriksaan silang: dihitung lewat fungsi Neraca dan Laba Rugi, bukan dari angka di atas.
  const bsOpen = balanceSheet(ledger, before).totals.ekuitas;
  const bsClose = balanceSheet(ledger, to).totals.ekuitas;
  const pl = incomeStatement(ledger, from, to).totals.labaBersih;
  const total = { opening: sumVals(opening), closing: sumVals(closing) };
  const near = (a, b) => Math.round(a * 100) === Math.round(b * 100);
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
      {
        key: 'neraca',
        label: `Saldo akhir = total ekuitas di Neraca per ${to}`,
        ok: near(total.closing, bsClose),
        expected: bsClose,
        actual: total.closing,
      },
      {
        key: 'laba',
        label: 'Laba (rugi) = Laba Rugi periode yang sama',
        ok: near(profit[LABA] ?? 0, pl),
        expected: pl,
        actual: profit[LABA] ?? 0,
      },
      {
        key: 'awal',
        label: `Saldo awal = total ekuitas di Neraca per ${before}`,
        ok: near(total.opening, bsOpen),
        expected: bsOpen,
        actual: total.opening,
      },
    ],
  };
}

// Kolom komponen yang dipakai blok-blok (akun ekuitas lain hanya bila ada angkanya).
export function equityColumns(blocks) {
  const used = new Set();
  blocks.forEach((b) =>
    [b.opening, b.closing, ...b.rows.map((r) => r.vals)].forEach((o) =>
      Object.entries(o).forEach(([k, v]) => {
        if (Math.round(v * 100) !== 0) used.add(k);
      }),
    ),
  );
  const others = [...used].filter((k) => k !== LABA && k !== CADANGAN).sort();
  return [
    ...others.map((code) => ({ key: code, code, label: accountsByCode[code]?.name ?? code })),
    { key: CADANGAN, code: CADANGAN, label: 'Dicadangkan' },
    { key: LABA, code: `${LABA_DITAHAN} + berjalan`, label: 'Belum dicadangkan' },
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
      const r = map.get(l.code) ?? {
        code: l.code,
        name: accountsByCode[l.code].name,
        opening: 0,
        debit: 0,
        credit: 0,
      };
      if (inRange) {
        r.debit += l.debit;
        r.credit += l.credit;
      } else r.opening += l.credit - l.debit;
      map.set(l.code, r);
    }
  }
  [SALDO_AWAL, CADANGAN, LABA_DITAHAN].forEach((code) => {
    if (!map.has(code))
      map.set(code, {
        code,
        name: accountsByCode[code]?.name ?? code,
        opening: 0,
        debit: 0,
        credit: 0,
      });
  });
  const rows = [...map.values()]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((r) => ({ ...r, closing: r.opening + r.credit - r.debit }));
  rows.push({
    code: null,
    name: 'Laba rugi belum ditutup',
    derived: true,
    opening: plOpen,
    debit: plMove < 0 ? -plMove : 0,
    credit: plMove > 0 ? plMove : 0,
    closing: plOpen + plMove,
  });
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  return {
    rows,
    total: {
      opening: sum('opening'),
      debit: sum('debit'),
      credit: sum('credit'),
      closing: sum('closing'),
    },
  };
}

// Cadangan sudah termasuk dalam ekuitas awal. Perpindahan internal tidak
// menambah ekuitas atau mengurangi total aset neto.
export function summaryRows(b) {
  const line = (key, label) => {
    const row = b.rows.find((r) => r.key === key);
    return { ...row, label, v: row.total };
  };
  const openings = b.rows.filter((r) => r.kind === 'opening');
  const refs = openings.flatMap((r) => r.refs);
  return [
    { key: 'awal', label: 'Ekuitas awal periode', v: b.total.opening, strong: true },
    { key: 'reserve', label: 'Dana cadangan dalam saldo awal', v: b.opening[CADANGAN] ?? 0 },
    line('setoran', 'Setoran modal tambahan'),
    line('laba', 'Laba (rugi) periode berjalan'),
    line('prive', 'Prive / dividen'),
    { key: 'opening', label: 'Penyesuaian saldo awal', refs, total: b.openingAdj, v: b.openingAdj },
    line('other', 'Penyesuaian lain'),
    { key: 'akhir', label: 'Ekuitas akhir periode', v: b.total.closing, strong: true, grand: true },
  ];
}

export const fundColumns = [
  { key: 'operating', label: 'Tanpa pembatasan', code: 'Operasional / IPL' },
  { key: 'restricted', label: 'Dengan pembatasan', code: 'Sinking fund / cadangan' },
];

// Keterangan khusus pada baris mengalahkan keterangan umum jurnal.
function fundHint(text = '') {
  const value = (text ?? '').replace(/[-_–—]+/g, ' ').replace(/\s+/g, ' ').trim();
  const tag = /\b(non\s*|(?:bukan|tanpa|tidak|selain)\s+(?:(?:untuk|dari|termasuk|rekening)\s+)*)?(?:sinking\s*fund|dana cadangan|sf)\b/i.exec(value);
  if (tag) return !tag[1];
  if (/\b(?:operasional|tanpa pembatasan|tidak terikat)\b/i.test(value)) return false;
  return null;
}

export function isRestrictedIncomeLine(e, l) {
  if (l.code === '4-20012') return true;
  if (!['7-10001', '8-10003'].includes(l.code)) return false;
  return fundHint(l.memo) ?? fundHint(e.memo) ?? fundHint(e.title) ?? false;
}

function restrictedIncome(e) {
  return e.lines.reduce((value, l) =>
    isRestrictedIncomeLine(e, l) ? value + l.credit - l.debit : value, 0);
}

// Pertahankan pendapatan terikat lintas periode, termasuk setelah jurnal penutup.
// Saldo 2-20000 tetap kewajiban sampai diakui sebagai pendapatan.
export function netAssetBlock(ledger, b) {
  let prior = b.opening[CADANGAN] ?? 0;
  let earned = 0;
  // Saldo yang sudah ditutup dan yang sudah dipindahkan dilacak terpisah
  // agar pembalikan mengembalikan hak pindah tanpa mengurangi dana terikat.
  let closed = 0;
  let moved = 0;
  const offsets = { cadangan: 0, release: 0 };
  const reviewRefs = [];
  const history = ledger
    .filter((e) => e.date && e.date <= b.to)
    .sort((a, b) => a.date.localeCompare(b.date) || a.no - b.no);
  for (const e of history) {
    const closing = isProfitClosing(e);
    const income = restrictedIncome(e);
    if (closing) closed -= income;
    else if (e.date < b.from) prior += income;
    else earned += income;

    const move = reserveMove(e);
    if (!move) continue;
    const memo = [e.title, ...e.lines.map((l) => l.memo)].join(' ');
    const available = Math.max(0, closed - moved);
    let action = e.equityAction;
    if (closing) action = income < 0 && move > 0 ? 'direct' : 'allocation';
    if (!action) {
      if (/operasional|alokasi baru/i.test(memo)) action = 'allocation';
      else if (move < 0 && /pembalikan|batalkan|reversal|kembali/i.test(memo)) action = 'reverse';
      else if (
        move > 0 &&
        fundHint(memo) &&
        /transfer|pindah|hasil|pendapatan|iuran|penerimaan/i.test(memo)
      )
        action = 'transfer';
      else if (/penggunaan|pencairan/i.test(memo)) action = 'release';
      else if ((move > 0 && available) || (move < 0 && moved)) reviewRefs.push(e);
    }
    let offset = 0;
    if (action === 'direct') offset = Math.min(move, -income);
    if (action === 'transfer' && move > 0) offset = Math.min(move, available);
    if (action === 'reverse' && move < 0) offset = -Math.min(-move, moved);
    if (['transfer', 'reverse'].includes(action) && Math.abs(offset - move) >= 0.005)
      reviewRefs.push(e);
    moved += offset;
    if (e.date < b.from) prior -= offset;
    else offsets[move > 0 ? 'cadangan' : 'release'] += offset;
  }
  const split = (total, restricted) => ({ operating: total - restricted, restricted });
  const row = (key, label, entries, restricted, kind) => {
    const total = entries.reduce((n, r) => n + r.total, 0);
    const vals = split(total, restricted);
    return {
      key,
      label,
      kind,
      vals,
      total,
      refs: entries.flatMap((r) => r.refs),
      empty: !Object.values(vals).some((v) => Math.round(v * 100) !== 0),
    };
  };
  const find = (key) => b.rows.find((r) => r.key === key);
  const movement = (key, label) => {
    const r = find(key);
    return row(key, label, [r], (r.vals[CADANGAN] ?? 0) - offsets[key], 'internal');
  };
  const rows = [
    row('laba', 'Surplus (defisit) periode berjalan', [find('laba')], earned, 'laba'),
    movement('cadangan', 'Alokasi ke sinking fund'),
    movement('release', 'Penggunaan sinking fund'),
  ];
  // Saat pratinjau memakai buku PT, tampilkan mutasi pemilik secara eksplisit
  // agar tetap bisa direkonsiliasi tanpa memasukkannya ke surplus.
  for (const r of b.rows.filter((r) => r.kind === 'owner' && r.refs.length)) {
    rows.push(
      row(
        r.key,
        r.key === 'setoran' ? 'Tinjau setoran modal' : 'Tinjau prive / dividen',
        [r],
        r.vals[CADANGAN] ?? 0,
        'review',
      ),
    );
  }
  for (const r of b.rows) {
    if (r.kind === 'owner' || ['laba', 'cadangan', 'release'].includes(r.key) || !r.refs.length)
      continue;
    rows.push(row(r.key, r.label, [r], r.vals[CADANGAN] ?? 0, r.kind));
  }
  const change = row(
    'change',
    'Kenaikan (penurunan) aset neto',
    rows,
    rows.reduce((n, r) => n + r.vals.restricted, 0),
    'subtotal',
  );
  change.refs = [];
  const closing = {
    operating: b.total.opening - prior + change.vals.operating,
    restricted: prior + change.vals.restricted,
  };
  const actual = sumVals(closing);
  const checks = b.checks.map((c) =>
    c.key === 'neraca'
      ? { ...c, actual, ok: Math.round(actual * 100) === Math.round(c.expected * 100) }
      : c,
  );
  return {
    ...b,
    reviewRefs,
    checks,
    total: { ...b.total, closing: actual },
    opening: split(b.total.opening, prior),
    closing,
    rows: [...rows, change],
  };
}

export function fundReviewText(blocks) {
  const entries = blocks.flatMap(({ block }) => block.reviewRefs ?? []);
  return entries.length
    ? `Tinjau klasifikasi dana pada jurnal ${refText(entries)}. Saldo per jenis dana masih sementara.`
    : '';
}
