import { cashAmount } from './cashFlow.js';
import { accountsByCode } from './ledger.js';

const sum = (values) => cashAmount(values.reduce((n, v) => n + v, 0));
const ids = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const operatingGroups = [
  ['Penerimaan dari pelanggan', [...ids(7, 8), ...ids(10, 24), 31, 101, 102, 103, 104]],
  ['Penerimaan DC / sinking fund', [9]],
  ['Penerimaan deposit dan dana tenant', [27, 28, 29]],
  ['Penerimaan operasi lainnya', [25, 26, 30, 32]],
  ['Pembayaran kepada pemasok', [...ids(40, 47), 70]],
  ['Pembayaran kepada karyawan', ids(35, 39)],
  ['Pembayaran beban operasional', [33, 34, ...ids(48, 62), 67, 68]],
  ['Pembayaran pajak', [63, 64, 65]],
  ['Pembayaran bunga', [69]],
  ['Pengembalian deposit', [66]],
  ['Pengembalian kepada pelanggan', [71]],
];

export function cashRows(cols, multi, indirect, hideZero, mode = 'Rekap') {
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
  // Both views use the same classified journal amounts. A source document
  // explains the type of payment, while the posting supplies its actual account.
  function position(keys, label, ind = false, required = false) {
    const key = String(keys[0]);
    const buckets = cols.map((c) => keys.map((k) => (ind ? c.indirect.items : c.items)[k]));
    const name = label || buckets[0][0].label;
    const parts = buckets.map((items) => ({
      amount: sum(items.map((i) => i.amount)),
      rows: items.flatMap((i) => i.rows.map((r) => ({ ...r, position: i.label }))),
    }));
    const values = parts.map((p) => p.amount);
    const codes = new Map();
    for (const [index, part] of parts.entries()) {
      for (const row of part.rows) {
        const code = row.code || '—';
        if (!codes.has(code))
          codes.set(
            code,
            cols.map(() => ({ amount: 0, rows: [] })),
          );
        const account = codes.get(code)[index];
        account.rows.push(row);
        account.amount = cashAmount(account.amount + row.amount);
      }
    }
    const visible = ([, accounts]) => !hideZero || accounts.some((a) => a.amount !== 0);
    const entries = [...codes].filter(visible);
    if (!required && hideZero && !entries.length && !values.some(Boolean)) return;
    const children =
      mode === 'Rinci' && entries.length
        ? entries
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([code, accounts]) =>
              make(
                'account',
                accountsByCode[code]?.name || 'Akun belum teridentifikasi',
                accounts.map((a) => a.amount),
                {
                  code,
                  key: key + '/' + code,
                  parts: accounts,
                  ind,
                  parent: name,
                },
              ),
            )
        : undefined;
    out.push(
      make(children ? 'group' : 'account', name, values, { key, parts, ind, children, code: '' }),
    );
  }
  heading('A. Arus kas dari aktivitas operasi');
  if (indirect) {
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
    position(['laba'], null, true, true);
    for (const k of adjustments) position([k], null, true);
    total('Kas sebelum perubahan modal kerja', subtotal(['laba', ...adjustments]), 'total');
    for (const k of capital) position([k], null, true);
    total('Kas yang dihasilkan operasi', subtotal(['laba', ...adjustments, ...capital]), 'total');
    for (const k of ['tax', 'interest']) position([k], null, true);
  } else {
    for (const [name, keys] of operatingGroups) position(keys, name);
  }
  total('Kas bersih dari aktivitas operasi', (c) =>
    indirect ? c.indirect.operasi : c.totals.operasi,
  );
  for (const [prefix, keys, i] of [
    ['B', [], 1],
    ['C', [86, 88, 90, 87, 89, 91], 2],
  ]) {
    const s = cols[0].sections[i];
    heading(prefix + '. ' + s.label);
    if (prefix === 'B') {
      position(ids(72, 79), 'Perolehan aset tetap');
      position([80, 82], 'Perolehan aset lainnya');
      position([81], 'Penjualan aset tetap');
    } else for (const k of keys) position([k]);
    total(s.result, (c) => c.totals[s.key]);
  }
  if (cols.some((c) => c.items[92].rows.length || c.items[93].rows.length)) {
    heading('Aktivitas belum ditentukan');
    position([92]);
    position([93]);
  }
  const net = (c) =>
    cashAmount(c.totals.net + (indirect ? c.indirect.operasi - c.totals.operasi : 0));
  total('Kenaikan (penurunan) bersih kas dan setara kas', net);
  total('Kas dan setara kas awal periode', (c) => c.opening, 'total');
  position([94]);
  total(
    'Kas dan setara kas akhir periode',
    (c) => cashAmount(c.opening + net(c) + c.totals.fx),
    'grand',
  );
  return out;
}

export const flatten = (rows, closed = new Set()) =>
  rows.flatMap((r) =>
    r.children && !closed.has(r.key) ? [r, ...flatten(r.children, closed)] : [r],
  );
