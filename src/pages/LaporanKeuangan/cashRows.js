const sum = (values) => values.reduce((n, v) => n + v, 0);
const ids = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const collections = [
  ['IPL', [7, 8, 101]],
  ['Listrik', [10, 11, 103]],
  ['Air', [12, 13, 102]],
  ['DC / sinking fund', [9]],
  ['Layanan dan penerimaan lainnya', [...ids(14, 26), 30, 31, 32, 104]],
  ['Deposit dan dana tenant', [27, 28, 29]],
];
const payments = [
  ['Utilitas', [33, 34]],
  ['Karyawan', ids(35, 39)],
  ['Pemasok', [...ids(40, 47), 70]],
  ['Beban operasional', [...ids(48, 62), 67, 68, 69]],
  ['Pajak', ids(63, 65)],
  ['Pengembalian dana', [66, 71]],
];

export function cashRows(cols, multi, indirect, hideZero) {
  const out = [];
  const make = (type, label, values, props = {}) => ({
    type,
    label,
    a: values[multi ? values.length - 1 : 0],
    b: multi ? null : values[1],
    vals: multi ? values : undefined,
    values,
    ...props,
  });
  const total = (label, fn, type = 'result') => out.push(make(type, label, cols.map(fn)));
  const heading = (label) => out.push({ type: 'section', label });
  function leaf(k, depth = 0, ind = false) {
    const parts = cols.map((c) => (ind ? c.indirect.items : c.items)[k]);
    if (hideZero && !parts.some((i) => i.amount !== 0)) return null;
    return make(
      'account',
      parts[0].label,
      parts.map((i) => i.amount),
      { key: String(k), depth, parts, ind, code: '' },
    );
  }
  function group(label, children, depth = 0) {
    const rows = children.filter(Boolean);
    if (!rows.length) return null;
    return make(
      'group',
      label,
      cols.map((_, j) => sum(rows.map((r) => r.values[j]))),
      { key: label, depth, children: rows },
    );
  }
  const leaves = (keys, depth = 0, ind = false) =>
    keys.map((k) => leaf(k, depth, ind)).filter(Boolean);
  function operating(label, groups) {
    return group(
      label,
      groups.map(([name, keys]) => {
        const rows = leaves(keys, 2);
        return rows.length === 1 ? { ...rows[0], depth: 1 } : group(name, rows, 1);
      }),
    );
  }
  heading('A. Arus kas dari aktivitas operasi');
  if (indirect) {
    out.push(
      leaf('laba', 0, true) ||
        make(
          'account',
          'Laba (rugi) sebelum pajak',
          cols.map(() => 0),
          { code: '' },
        ),
    );
    const adjustments = ['dep', 'amort', 'gain', 'noncash'];
    const capital = [
      'ar',
      'stock',
      'advance',
      'ap',
      'accrual',
      'deposit',
      'liability',
      'other',
      'settlement',
      'reclass',
      'unpaid',
      'invest',
    ];
    const subtotal = (keys) => (c) => sum(keys.map((k) => c.indirect.items[k].amount));
    const a = group('Penyesuaian nonkas dan reklasifikasi', leaves(adjustments, 1, true));
    if (a) out.push(a);
    total('Kas sebelum perubahan modal kerja', subtotal(['laba', ...adjustments]), 'total');
    const wc = group('Perubahan modal kerja', leaves(capital, 1, true));
    if (wc) out.push(wc);
    total('Kas yang dihasilkan operasi', subtotal(['laba', ...adjustments, ...capital]), 'total');
    out.push(...leaves(['tax', 'interest'], 0, true));
  } else {
    out.push(
      ...[
        operating('Penerimaan kas operasi', collections),
        operating('Pembayaran kas operasi', payments),
      ].filter(Boolean),
    );
  }
  total('Kas bersih dari aktivitas operasi', (c) =>
    indirect ? c.indirect.operasi : c.totals.operasi,
  );
  for (const [prefix, keys, i] of [
    ['B', ids(72, 82), 1],
    ['C', [86, 88, 90, 87, 89, 91], 2],
  ]) {
    const s = cols[0].sections[i];
    heading(prefix + '. ' + s.label);
    out.push(...leaves(keys));
    total(s.result, (c) => c.totals[s.key]);
  }
  if (cols.some((c) => c.items[92].rows.length || c.items[93].rows.length)) {
    heading('Aktivitas belum ditentukan');
    out.push(...leaves([92, 93]));
  }
  const net = (c) => c.totals.net + (indirect ? c.indirect.operasi - c.totals.operasi : 0);
  total('Kenaikan (penurunan) bersih kas dan setara kas', net);
  total('Kas dan setara kas awal periode', (c) => c.opening, 'total');
  out.push(...leaves([94]));
  total('Kas dan setara kas akhir periode', (c) => c.opening + net(c) + c.totals.fx, 'grand');
  return out;
}

export const flatten = (rows, closed = new Set()) =>
  rows.flatMap((r) =>
    r.children && !closed.has(r.key) ? [r, ...flatten(r.children, closed)] : [r],
  );
