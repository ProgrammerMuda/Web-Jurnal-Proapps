import { BUCKETS } from '@/lib/aging.js';
import { buildPdf, rect, text, textWidth, saveBlob } from '@/lib/pdf.js';
import { downloadXlsx } from '@/lib/xlsx.js';
import { downloadCsv } from '@/pages/Kontak/utils.js';
import { formatDate } from '@/pages/Penjualan/utils.js';
import { num } from './StatementParts.jsx';
import { reportHead, reportFooter, MARGIN, LANDSCAPE, BOTTOM, R } from './reportPdf.js';
import { reportHeadRows } from './reportXlsx.js';
import { groupsOf, matrix } from './aging.js';

const percent = (v, total) =>
  total ? ((v / total) * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%' : '-';
const file = (r) => 'umur-' + r.kind + '-' + r.asOf;
const detailHead = (r) => [
  r.partyLabel,
  'No. faktur',
  'Tanggal',
  'Jatuh tempo',
  'Hari terlambat',
  'Kelompok umur',
  'Tagihan neto',
  'Dibayar',
  'Sisa',
];
const details = (r) => [
  r.party,
  r.number,
  formatDate(r.date),
  formatDate(r.due),
  Math.max(0, r.late),
  BUCKETS.find((b) => b.key === r.bucket).label,
  r.total,
  r.paid,
  r.balance,
];
// CSV memakai tanggal ISO (mudah diolah ulang); PDF dan Excel memakai tanggal Indonesia.
export const agingCsv = (report) =>
  downloadCsv(file(report) + '.csv', [
    detailHead(report),
    ...report.rows.map((r) => {
      const d = details(r);
      d[2] = r.date;
      d[3] = r.due;
      return d;
    }),
  ]);
const rp = (v) => (Math.round(v) ? 'Rp ' + num(v) : 'Rp 0,00');
const check = (r) =>
  'Saldo ' + r.accountLabel + ' di buku besar per ' + formatDate(r.asOf) + ' ' + rp(r.book) + (r.diff ? '  |  Selisih ' + rp(r.diff) : '  |  Cocok');
function summary(report) {
  const totals = matrix(report.rows);
  return [
    [report.partyLabel, ...BUCKETS.map((b) => b.label), 'Total'],
    ...groupsOf(report.rows).map((g) => [g.name, ...g.values]),
    ['Total', ...totals],
    ['% dari total', ...totals.map((v) => percent(v, totals[5]))],
  ];
}
export function agingExcel(report) {
  const head = reportHeadRows({
    title: report.title,
    period: 'Per ' + formatDate(report.asOf),
    ncol: 9,
  });
  const rows = [...summary(report), [check(report)]];
  if (report.retention !== null) rows.push(['Hutang retensi (di luar umur)', report.retention]);
  if (report.unbilled !== null) rows.push(['Barang diterima belum ditagih (di luar umur)', report.unbilled]);
  rows.push([], detailHead(report));
  for (const g of groupsOf(report.rows))
    rows.push(...g.rows.map(details), [
      'Subtotal ' + g.name,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      g.values[5],
    ]);
  const amount = { numFmt: '#,##0.00;[Red](#,##0.00);"-"' };
  downloadXlsx(file(report) + '.xlsx', {
    sheet: report.title,
    title: report.title,
    merges: head.merges,
    columns: [38, 26, 21, 21, 20, 23, 23, 23, 23].map((width) => ({ width })),
    rows: [
      ...head.rows,
      ...rows.map((row) => ({
        cells: row.map((v, i) =>
          typeof v === 'number' && !(row.length === 9 && i === 4) ? { v, s: amount } : { v },
        ),
      })),
    ],
  });
}

export function agingPdf(report) {
  const pages = [];
  const page = LANDSCAPE;
  const period = 'Per ' + formatDate(report.asOf) + ' (Dinyatakan dalam Rupiah)';
  let content, y, headings, widths;
  function row(values, bold = false, header = false) {
    if (y < BOTTOM + 20) newPage();
    let x = MARGIN;
    if (bold) content += rect(x, y - 5, page.w - 2 * MARGIN, 19, R.panel);
    values.forEach((v, i) => {
      const numeric = typeof v === 'number';
      const s = numeric ? num(v) : String(v ?? '');
      const right = i > 0 && (headings.length === 7 || i >= 3);
      const size = Math.min(8.5, (widths[i] - 8) / Math.max(textWidth(s, 1), 0.01));
      content += text(s, x + (right ? widths[i] - 4 : 4), y, {
        size,
        bold,
        align: right ? 'right' : 'left',
        color: header ? R.primary : numeric && v < 0 ? R.negative : R.ink,
      });
      x += widths[i];
    });
    y -= 21;
  }
  function newPage() {
    if (content) pages.push(content);
    const head = reportHead({ title: report.title, period, page });
    content = head.c;
    y = head.y;
    row(headings, true, true);
  }
  const [head, ...body] = summary(report);
  headings = head;
  widths = [195, 110, 90, 90, 90, 90, page.w - 2 * MARGIN - 665];
  newPage();
  body.forEach((values, i) => row(values, i >= body.length - 2));
  if (y < BOTTOM + 48) newPage();
  content += rect(MARGIN, y - 6, page.w - 2 * MARGIN, 20, R.panel);
  content += text(check(report), MARGIN + 5, y, {
    size: 9,
    bold: true,
    color: report.diff ? R.negative : R.primary,
  });
  if (report.retention !== null)
    content += text(
      'Hutang retensi (di luar umur): ' + rp(report.retention),
      MARGIN + 5,
      y - 22,
      { size: 9 },
    );
  headings = [
    'No. faktur',
    'Tanggal',
    'Jatuh tempo',
    'Hari terlambat',
    'Tagihan neto',
    'Dibayar',
    'Sisa faktur',
  ];
  widths = [165, 91, 91, 77, 110, 110, page.w - 2 * MARGIN - 644];
  newPage();
  for (const g of groupsOf(report.rows)) {
    if (y < BOTTOM + 55) newPage();
    row([g.name], true);
    for (const r of g.rows) {
      if (y < BOTTOM + 42) {
        newPage();
        row([g.name + ' (lanjutan)'], true);
      }
      row([r.number, formatDate(r.date), formatDate(r.due), String(Math.max(0, r.late)), r.total, r.paid, r.balance]);
    }
    row(['Subtotal ' + g.name, '', '', '', '', '', g.values[5]], true);
  }
  pages.push(content);
  return buildPdf(
    pages.map((c, i) => c + reportFooter(report.title, i + 1, pages.length, page)),
    { title: report.title, page },
  );
}
export const downloadAgingPdf = (r) => saveBlob(agingPdf(r), file(r) + '.pdf');
