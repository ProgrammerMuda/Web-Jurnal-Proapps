import { accountsByCode, isCashAccount } from './ledger.js';
import { flatten } from './cashRows.js';
import { exportStatementCsv, exportStatementPdf, exportStatementXlsx } from './statementExport.js';
import { num, num0 } from './StatementParts.jsx';
import { COMPANY } from '@/lib/company.js';

export const bankName = (e, excludeMidtrans) =>
  [
    ...new Set(
      e.lines
        .filter((l) => isCashAccount(l.code) && !(excludeMidtrans && l.code === '1-10005'))
        .map((l) => accountsByCode[l.code]?.name || l.code),
    ),
  ].join(', ');
export const journalHead = [
  'Tanggal',
  'Jurnal',
  'Dokumen',
  'Kontak',
  'Kas atau bank',
  'Akun',
  'Keterangan',
  'Nilai',
];
export function journalValues({ entry: e, code, memo, amount, excludeMidtrans, position }) {
  return [
    e.date,
    '#' + e.no,
    e.ref || '',
    e.party || '',
    bankName(e, excludeMidtrans),
    code || '',
    [position, e.title, memo].filter(Boolean).join(' · '),
    amount,
  ];
}
function sheet(name, head, data) {
  return {
    sheet: name,
    freezeRows: 1,
    columns: head.map((h, i) => ({
      width: Math.max(
        18,
        Math.min(
          62,
          data.reduce((n, r) => Math.max(n, String(r[i] ?? '').length + 3), h.length + 3),
        ),
      ),
    })),
    rows: [head, ...data].map((r, j) => ({
      height: j ? 36 : 24,
      cells: r.map((v) => ({
        v,
        s: !j
          ? { bold: true, fill: '053079', color: 'FFFFFF' }
          : typeof v === 'number'
            ? { numFmt: '#,##0.00;[Red](#,##0.00);0.00' }
            : { wrap: true },
      })),
    })),
  };
}
export function exportCash({
  format,
  full,
  bank,
  checks,
  noncash,
  cols,
  rows,
  months,
  compare,
  labels,
  period,
  method,
  mode = 'Rekap',
  range,
}) {
  const multi = !!months;
  const periods = multi ? cols.slice(0, -1) : cols;
  const lines = flatten(rows);
  const headers = [
    mode === 'Rinci' ? 'Kode' : '',
    mode === 'Rinci' ? 'Nama akun' : 'Keterangan',
    ...labels,
    ...(compare ? ['Perubahan', '%'] : []),
  ];
  const extraSheets = [];
  function append(name, head, records) {
    if (format === 'xlsx') {
      extraSheets.push(
        sheet(
          name,
          head,
          records.map((x) => x.data),
        ),
      );
      return;
    }
    lines.push({ type: 'section', label: name });
    for (const { data, i } of records) {
      const amount = data.at(-1);
      const label = data
        .slice(0, -1)
        .filter((v) => v !== '' && v != null)
        .join(' · ');
      const vals = cols.map((_, index) => (index === i ? amount : null));
      lines.push({
        type: format === 'pdf' ? 'cash-detail' : 'account',
        label,
        code: '',
        vals: multi ? vals : compare ? [...vals, null, null] : undefined,
        a: vals[0],
        b: vals[1],
      });
    }
  }
  if (full) {
    for (const key of ['operasi', 'investasi', 'pendanaan', 'review']) {
      const records = periods.flatMap((c, i) =>
        Object.values(c.items)
          .filter((item) => item.section === key || (key === 'review' && item.section === 'kurs'))
          .flatMap((item) =>
            item.rows.map((row) => ({ i, data: [item.label, ...journalValues(row)] })),
          ),
      );
      if (key === 'review' && !records.length) continue;
      append(
        key === 'review' ? 'Klasifikasi dan kurs' : 'Rincian ' + key,
        ['Pos', ...journalHead],
        records,
      );
    }
    if (method === 'Tidak langsung')
      append(
        'Penyesuaian operasi',
        ['Pos', ...journalHead],
        periods.flatMap((c, i) =>
          Object.values(c.indirect.items).flatMap((item) =>
            item.rows.map((row) => ({ i, data: [item.label, ...journalValues(row)] })),
          ),
        ),
      );
  }
  const span = (c) => c.from + ' – ' + c.to;
  if (bank)
    append(
      'Saldo rekening',
      ['Periode', 'Akun', 'Rekening', 'Awal', 'Masuk', 'Keluar', 'Akhir'],
      periods.flatMap((c, i) =>
        c.accounts.flatMap((a) => {
          const start = [span(c), a.code, a.name];
          if (format === 'xlsx')
            return [{ i, data: [...start, a.opening, a.inflow, -a.outflow, a.closing] }];
          return [
            ['Awal', a.opening],
            ['Masuk', a.inflow],
            ['Keluar', -a.outflow],
            ['Akhir', a.closing],
          ].map(([k, v]) => ({ i, data: [a.name, k, v] }));
        }),
      ),
    );
  if (checks)
    append(
      'Rekonsiliasi',
      ['Periode', 'Pemeriksaan', 'Nilai'],
      cols.flatMap((c, i) => c.checks.map(([k, v]) => ({ i, data: [span(c), k, v] }))),
    );
  if (noncash)
    append(
      'Transaksi nonkas',
      ['Tanggal', 'Jurnal', 'Dokumen', 'Akun', 'Nilai'],
      periods.flatMap((c, i) =>
        c.nonCash.map(({ entry: e, lines, amount }) => ({
          i,
          data: [
            e.date,
            '#' + e.no,
            e.ref,
            [...new Set(lines.map((l) => l.code))].join(', '),
            amount,
          ],
        })),
      ),
    );
  const spec = {
    filename:
      'arus-kas-' +
      mode.toLowerCase() +
      '-' +
      method.toLowerCase().replace(' ', '-') +
      '-' +
      range.join('_') +
      '.' +
      format,
    title: 'Arus Kas · ' + method + ' · ' + mode,
    company: COMPANY.name,
    period,
    headers,
    pdfWidths:
      multi || mode === 'Rinci' ? undefined : compare ? [8, 214, 85, 85, 85, 38] : [8, 357, 150],
    compare,
    monthly: multi,
    lines,
    extraSheets,
    sheetName: 'Laporan Arus Kas',
    xlsxWidths: [12, 73, ...headers.slice(2).map(() => 22)],
    num: multi ? num0 : num,
    footnote: cols.some((c) => c.reviewCount)
      ? 'Ada transaksi yang perlu ditinjau. Lihat bagian aktivitas belum ditentukan.'
      : 'Angka dalam kurung mengurangi kas. Transfer internal dikecualikan dari aktivitas.',
  };
  return { pdf: exportStatementPdf, csv: exportStatementCsv, xlsx: exportStatementXlsx }[format](
    spec,
  );
}
