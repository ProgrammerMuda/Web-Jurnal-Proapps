import { BUCKETS } from '@/lib/aging.js';
import { COMPANY } from '@/lib/company.js';
import { csvValue } from '@/lib/csv.js';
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
const rp = (v) => (round2(v) ? 'Rp ' + num(v) : 'Rp 0,00');
const check = (r) =>
  r.tagText ? r.tagText + '. Total per tag tidak dicocokkan dengan buku besar.' :
  'Saldo ' + r.accountLabel + ' di buku besar per ' + formatDate(r.asOf) + ' ' + rp(r.book) + (r.diff ? '  |  Selisih ' + rp(r.diff) : '  |  Cocok');
// ---------------------------------------------------------------------------------------------
// Excel dan CSV mengikuti susunan PDF di bawah (agingPdf): halaman pertama berisi ringkasan per
// pelanggan/vendor dan cek ke buku besar, halaman berikutnya rincian faktur per pihak dengan
// subtotal. Excel memecahnya jadi dua lembar (Ringkasan, Rincian), masing-masing dengan kop yang
// sama seperti tiap halaman PDF; CSV menumpuknya berurutan. Keduanya dibangun dari layout() yang
// sama, jadi isinya tidak bisa saling menyimpang. Logo tidak ikut: kop Excel berupa teks
// (lihat reportXlsx.js).
// ---------------------------------------------------------------------------------------------
const hex = (c) => c.replace('#', '').toUpperCase();
const K = {
  primary: hex(R.primary),
  ink: hex(R.ink),
  panel: hex(R.panel),
  negative: hex(R.negative),
};
const FMT = {
  amount: '#,##0.00_);(#,##0.00);"-"_)',
  days: '0_)',
  date: 'd mmm yyyy_)',
  share: '0%_)',
  share1: '0.0%_)',
  text: '@_)', // teks rata kanan diberi sisa kanan yang sama dengan angka
};
const COLS = 7;
const ROW = 20;
const HEAD = 22;
const round2 = (v) => Math.round((v ?? 0) * 100) / 100;
const lateOf = (r) => Math.max(0, r.late);
// 'YYYY-MM-DD' jadi nomor seri tanggal Excel, supaya kolomnya bisa diurutkan dan disaring.
const serial = (iso) => {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 864e5) + 25569;
};

function layout(report) {
  const notes = [check(report)];
  if (report.retention != null) notes.push('Hutang retensi (di luar umur): ' + rp(report.retention));
  const totals = matrix(report.rows);
  return {
    period: 'Per ' + formatDate(report.asOf) + ' (Dinyatakan dalam Rupiah)' + (report.tagText && ' · ' + report.tagText),
    summaryHead: [report.partyLabel, ...BUCKETS.map((b) => b.label), 'Total'],
    detailHead: [
      'No. faktur',
      'Tanggal',
      'Jatuh tempo',
      'Hari terlambat',
      'Tagihan neto',
      'Dibayar',
      'Sisa faktur',
    ],
    parties: groupsOf(report.rows),
    totals,
    percentages: totals.map((v) => percent(v, totals.at(-1))),
    notes,
  };
}

// Lebar kolom menyesuaikan isi supaya nama panjang dan angka besar tidak terpotong.
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
function widths(report, m) {
  const longest = (list) => list.reduce((n, s) => Math.max(n, String(s ?? '').length), 0);
  const amounts = [
    ...m.totals,
    ...m.parties.flatMap((g) => [...g.values, ...g.rows.flatMap((r) => [r.total, r.paid, r.balance])]),
  ];
  const amount = clamp(longest(amounts.map(num)) + 4, 16, 26);
  const party = clamp(longest(m.parties.map((g) => g.name)) + 6, 34, 64);
  const invoice = clamp(longest(report.rows.map((r) => r.number)) + 6, 24, 48);
  return {
    summary: [party, Math.max(amount, 20), amount, amount, amount, amount, amount],
    detail: [invoice, 16, 16, 17, amount, amount, amount],
  };
}

const band = (n, s) => Array.from({ length: n }, () => ({ s }));
const label = (v, s = {}) => ({ v, s: { color: K.ink, indent: 1, ...s } });
// Angka rupiah: nol jadi "-", negatif dalam kurung dan merah, sama dengan num() di PDF.
const money = (v, s = {}) => {
  const n = round2(v);
  return {
    v: n,
    s: { ...s, color: n < 0 ? K.negative : (s.color ?? K.ink), numFmt: FMT.amount, align: 'right' },
  };
};
// Persen dari total sebagai bilangan sungguhan berformat persen (62,6%; 100%); "-" bila totalnya nol.
const share = (v, total, s) => {
  const base = { ...s, color: K.ink, align: 'right' };
  if (!total) return { v: '-', s: { ...base, numFmt: FMT.text } };
  const ratio = v / total;
  const whole = Number.isInteger(Math.round(ratio * 1000) / 10);
  return { v: ratio, s: { ...base, numFmt: whole ? FMT.share : FMT.share1 } };
};
const dateCell = (iso, s) =>
  iso ? { v: serial(iso), s: { ...s, numFmt: FMT.date, align: 'right' } } : { s };
// Kepala tabel: latar abu, huruf biru tebal, kolom pertama rata kiri dan sisanya rata kanan.
const headRow = (labels) => ({
  height: HEAD,
  cells: labels.map((v, i) => ({
    v,
    s: {
      fill: K.panel,
      bold: true,
      color: K.primary,
      indent: 1,
      ...(i ? { align: 'right', numFmt: FMT.text } : {}),
    },
  })),
});
const strong = { bold: true, fill: K.panel };
// Gabungkan sel baris terakhir dari kolom A sampai `to`, supaya teks panjang tampil utuh.
const span = (merges, rows, to = 'G') => merges.push(`A${rows.length}:${to}${rows.length}`);

// Halaman 1 PDF: ringkasan per pelanggan/vendor, Total, % dari total, panel cek, dan catatan.
function summarySheet(report, m, columns) {
  const kop = reportHeadRows({ title: report.title, period: m.period, ncol: COLS });
  const rows = [...kop.rows, headRow(m.summaryHead)];
  const merges = [...kop.merges];
  const frozen = rows.length;
  m.parties.forEach((g) => {
    // Nama yang lebih panjang dari kolomnya turun ke baris berikutnya, bukan terpotong.
    const lines = Math.ceil(g.name.length / Math.max(1, columns[0] - 4));
    rows.push({
      height: lines > 1 ? lines * 13 + 7 : ROW,
      cells: [label(g.name, lines > 1 ? { wrap: true } : {}), ...g.values.map((v) => money(v))],
    });
  });
  rows.push({ height: HEAD, cells: [label('Total', strong), ...m.totals.map((v) => money(v, strong))] });
  rows.push({
    height: HEAD,
    cells: [label('% dari total', strong), ...m.totals.map((v) => share(v, m.totals.at(-1), strong))],
  });
  // Panel cek ke buku besar: latar abu, huruf biru tebal (merah bila ada selisih), seperti PDF.
  const panel = { fill: K.panel, bold: true, color: report.diff ? K.negative : K.primary, indent: 1 };
  rows.push({ height: HEAD, cells: [{ v: m.notes[0], s: panel }, ...band(COLS - 1, panel)] });
  span(merges, rows);
  m.notes.slice(1).forEach((line, i) => {
    if (!i) rows.push({ height: 8, cells: [] });
    rows.push({ height: ROW, cells: [label(line)] });
    span(merges, rows);
  });
  return {
    sheet: 'Ringkasan',
    columns: columns.map((width) => ({ width })),
    rows,
    merges,
    freezeRows: frozen,
    landscape: true,
    fit: true,
  };
}

// Halaman 2 dst. PDF: rincian faktur per pihak, judul pihak, baris faktur, lalu subtotal.
function detailSheet(report, m, columns) {
  const kop = reportHeadRows({ title: report.title, period: m.period, ncol: COLS });
  const rows = [...kop.rows, headRow(m.detailHead)];
  const merges = [...kop.merges];
  const frozen = rows.length;
  m.parties.forEach((g) => {
    rows.push({ height: ROW, cells: [label(g.name, strong), ...band(COLS - 1, strong)] });
    span(merges, rows);
    g.rows.forEach((r) => {
      const lines = Math.ceil(r.number.length / (columns[0] - 4));
      rows.push({
        height: Math.max(ROW, lines * 13 + 7),
        cells: [
          label(r.number, { wrap: true }),
          dateCell(r.date, { color: K.ink }),
          dateCell(r.due, { color: K.ink }),
          { v: lateOf(r), s: { color: K.ink, numFmt: FMT.days, align: 'right' } },
          money(r.total),
          money(r.paid),
          money(r.balance),
        ],
      });
    });
    rows.push({
      height: ROW,
      cells: [label('Subtotal ' + g.name, strong), ...band(COLS - 2, strong), money(g.values.at(-1), strong)],
    });
    span(merges, rows, 'F');
  });
  return {
    sheet: 'Rincian',
    columns: columns.map((width) => ({ width })),
    rows,
    merges,
    freezeRows: frozen,
    landscape: true,
    fit: true,
  };
}

export function agingExcel(report) {
  const m = layout(report);
  const w = widths(report, m);
  downloadXlsx(file(report) + '.xlsx', {
    ...summarySheet(report, m, w.summary),
    title: report.title,
    extraSheets: [detailSheet(report, m, w.detail)],
  });
}

// CSV: blok yang sama dengan PDF ditumpuk berurutan (kop, ringkasan, cek, rincian). Angka polos
// tanpa pemisah ribuan dan tanggal ISO, supaya mudah diolah ulang; PDF dan Excel memakai tanggal
// Indonesia. Nomor berawalan nol dan awalan rumus diamankan oleh csvValue.
export function agingCsv(report) {
  const m = layout(report);
  const safe = (rows) => rows.map((row) => row.map(csvValue));
  downloadCsv(file(report) + '.csv', [
    ...safe([
      [COMPANY.name],
      [COMPANY.address + ' · Laporan keuangan'],
      [report.title.toUpperCase()],
      [m.period],
      [],
      m.summaryHead,
      ...m.parties.map((g) => [g.name, ...g.values]),
      ['Total', ...m.totals],
    ]),
    // Persen disusun di sini, bukan isian pengguna: tidak perlu diapostrof (mis. -2,5%).
    ['% dari total', ...m.percentages],
    ...safe([
      [],
      ...m.notes.map((line) => [line]),
      [],
      m.detailHead,
      ...m.parties.flatMap((g) => [
        [g.name],
        ...g.rows.map((r) => [r.number, r.date, r.due, lateOf(r), r.total, r.paid, r.balance]),
        ['Subtotal ' + g.name, '', '', '', '', '', g.values.at(-1)],
      ]),
    ]),
  ]);
}

export function agingPdf(report) {
  const pages = [];
  const page = LANDSCAPE;
  const m = layout(report);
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
    const head = reportHead({ title: report.title, period: m.period, page });
    content = head.c;
    y = head.y;
    row(headings, true, true);
  }
  headings = m.summaryHead;
  widths = [195, 110, 90, 90, 90, 90, page.w - 2 * MARGIN - 665];
  newPage();
  m.parties.forEach((g) => row([g.name, ...g.values]));
  row(['Total', ...m.totals], true);
  row(['% dari total', ...m.percentages], true);
  if (y < BOTTOM + 48) newPage();
  content += rect(MARGIN, y - 6, page.w - 2 * MARGIN, 20, R.panel);
  content += text(m.notes[0], MARGIN + 5, y, {
    size: 9,
    bold: true,
    color: report.diff ? R.negative : R.primary,
  });
  m.notes.slice(1).forEach((note, i) => {
    content += text(note, MARGIN + 5, y - 22 * (i + 1), { size: 9 });
  });
  headings = m.detailHead;
  widths = [165, 91, 91, 77, 110, 110, page.w - 2 * MARGIN - 644];
  newPage();
  for (const g of m.parties) {
    if (y < BOTTOM + 55) newPage();
    row([g.name], true);
    for (const r of g.rows) {
      if (y < BOTTOM + 42) {
        newPage();
        row([g.name + ' (lanjutan)'], true);
      }
      row([r.number, formatDate(r.date), formatDate(r.due), String(lateOf(r)), r.total, r.paid, r.balance]);
    }
    row(['Subtotal ' + g.name, '', '', '', '', '', g.values.at(-1)], true);
  }
  pages.push(content);
  return buildPdf(
    pages.map((c, i) => c + reportFooter(report.title, i + 1, pages.length, page)),
    { title: report.title, page },
  );
}
export const downloadAgingPdf = (r) => saveBlob(agingPdf(r), file(r) + '.pdf');
