// Ekspor pemantauan anggaran memakai baris dan selisih yang sama dengan tabel per akun.
import { COMPANY } from '@/lib/company.js';
import { buildPdf, line, PAGE, rect, saveBlob, text, textWidth } from '@/lib/pdf.js';
import { downloadXlsx } from '@/lib/xlsx.js';
import { downloadCsv } from '@/pages/Kontak/utils.js';
import { TODAY } from '@/pages/Penjualan/data.js';
import { formatDate } from '@/pages/Penjualan/utils.js';
import { stateOf } from './ui.jsx';

const NAVY = '053079';
const BLUE = '1B4399';
const PALE = 'EEF4FF';
const TINT = 'D9E5FB';
const INK = '0F172A';
const MUTED = '64748B';
const RESULTS = {
  hpp: ['labaKotor', 'Laba kotor'],
  beban: ['labaOperasional', 'Laba operasional'],
  lainKeluar: ['labaSebelumPajak', 'Laba sebelum pajak'],
};
const HEADERS = ['Kode', 'Akun', 'Anggaran (Rp)', 'Realisasi (Rp)', 'Selisih (Rp)', 'Kondisi anggaran'];
const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const amount = (value) => {
  const rounded = Math.round(value ?? 0);
  return rounded === 0 ? '-' : `${rounded < 0 ? '-' : ''}${number.format(Math.abs(rounded))}`;
};
const difference = (value) => {
  const rounded = Math.round(value ?? 0);
  return rounded === 0 ? '-' : `${rounded > 0 ? '+' : '-'}${number.format(Math.abs(rounded))}`;
};
const filename = (year, cmp, ext) =>
  `anggaran-${year}-${String(cmp.range[0] + 1).padStart(2, '0')}-${String(cmp.range[1] + 1).padStart(2, '0')}.${ext}`;
const periodText = (budget, year, period) => `${budget.name || `Anggaran ${year}`} | ${period} | Revisi ${budget.revision}`;
const footnote = () => `Selisih positif berarti hasil lebih baik dari anggaran. Realisasi dari jurnal sampai ${formatDate(TODAY)}.`;

export function budgetExportRows(cmp) {
  const rows = [];
  cmp.sections.forEach((sec) => {
    const accounts = [...sec.rows, ...sec.extra];
    if (accounts.length) {
      rows.push({ type: 'section', label: sec.label });
      accounts.forEach((row) => rows.push({
        type: 'account',
        code: row.code,
        label: row.name,
        plan: row.plan,
        actual: row.actual,
        fav: row.fav,
        condition: stateOf(row).label,
      }));
      rows.push({ type: 'total', label: `Total ${sec.label.toLowerCase()}`, plan: sec.plan, actual: sec.actual, fav: sec.fav });
    }
    const result = RESULTS[sec.key];
    if (result) rows.push({
      type: 'result', label: result[1], plan: cmp.plan[result[0]], actual: cmp.actual[result[0]],
      fav: cmp.actual[result[0]] - cmp.plan[result[0]],
    });
  });
  rows.push({
    type: 'grand', label: 'Laba bersih', plan: cmp.plan.labaBersih, actual: cmp.actual.labaBersih,
    fav: cmp.actual.labaBersih - cmp.plan.labaBersih,
  });
  return rows;
}

export function exportBudgetCsv({ budget, cmp, year, period }) {
  const body = budgetExportRows(cmp).map((item) => item.type === 'section'
    ? ['', item.label]
    : [item.code ?? '', item.label, Math.round(item.plan ?? 0), Math.round(item.actual ?? 0),
      Math.round(item.fav ?? 0), item.condition ?? '']);
  downloadCsv(filename(year, cmp, 'csv'), [
    [COMPANY.name],
    ['Perencanaan Anggaran'],
    [periodText(budget, year, period)],
    [],
    HEADERS,
    ...body,
    [],
    [footnote()],
  ]);
}

export function exportBudgetXlsx({ budget, cmp, year, period }) {
  const count = HEADERS.length;
  const band = (fill, style = {}) => Array.from({ length: count }, () => ({ s: { fill, ...style } }));
  const rows = [];
  const title = band(NAVY);
  title[0] = { v: COMPANY.name, s: { fill: NAVY, color: 'FFFFFF', bold: true, size: 15 } };
  rows.push({ height: 30, cells: title });
  const subtitle = band(NAVY);
  subtitle[0] = { v: 'Perencanaan Anggaran', s: { fill: NAVY, color: 'FFFFFF', size: 12 } };
  rows.push({ height: 23, cells: subtitle });
  const meta = band(TINT);
  meta[0] = { v: periodText(budget, year, period), s: { fill: TINT, color: NAVY, italic: true } };
  rows.push({ height: 22, cells: meta });
  rows.push({ height: 9, cells: [] });
  rows.push({ height: 25, cells: HEADERS.map((label, i) => ({
    v: label, s: { fill: BLUE, color: 'FFFFFF', bold: true, align: i >= 2 ? 'right' : 'left' },
  })) });

  const merges = ['A1:F1', 'A2:F2', 'A3:F3'];
  const numFmt = '#,##0;[Red](#,##0);"-"';
  const diffFmt = '+#,##0;[Red]-#,##0;"-"';
  const numeric = (value, base, format = numFmt) => ({ v: Math.round(value ?? 0), s: { ...base, numFmt: format, align: 'right' } });
  const addRow = (item) => {
    if (item.type === 'section') {
      const style = { fill: TINT, color: NAVY, bold: true };
      rows.push({ height: 23, cells: [{ v: item.label, s: style }, ...Array.from({ length: count - 1 }, () => ({ s: style }))] });
      merges.push(`A${rows.length}:F${rows.length}`);
      return;
    }
    const grand = item.type === 'grand';
    const total = item.type === 'total' || item.type === 'result';
    const base = grand
      ? { fill: NAVY, color: 'FFFFFF', bold: true }
      : total ? { fill: PALE, color: NAVY, bold: true }
        : { color: INK, border: { bottom: 'thin' }, borderColor: 'E2E8F0' };
    rows.push({ height: item.type === 'account' ? 25 : 23, cells: [
      { v: item.code ?? item.label, s: item.type === 'account' ? { ...base, color: MUTED } : base },
      { v: item.type === 'account' ? item.label : '', s: { ...base, wrap: true } },
      numeric(item.plan, base),
      numeric(item.actual, base),
      numeric(item.fav, base, diffFmt),
      { v: item.condition ?? '', s: { ...base, align: 'right' } },
    ] });
    if (item.type !== 'account') merges.push(`A${rows.length}:B${rows.length}`);
  };
  budgetExportRows(cmp).forEach(addRow);
  rows.push({ height: 9, cells: [] });
  rows.push({ height: 27, cells: [{ v: `${footnote()} Diekspor ${formatDate(TODAY)}.`, s: { italic: true, color: MUTED, size: 9, wrap: true } }] });
  merges.push(`A${rows.length}:F${rows.length}`);

  downloadXlsx(filename(year, cmp, 'xlsx'), {
    sheet: 'Anggaran', title: `Perencanaan Anggaran ${year}`,
    columns: [13, 44, 21, 21, 21, 25].map((width) => ({ width })),
    rows, merges, freezeRows: 5,
  });
}

export function exportBudgetPdf({ budget, cmp, year, period }) {
  const page = { w: PAGE.h, h: PAGE.w };
  const margin = 32;
  const width = page.w - margin * 2;
  const widths = [56, 230, 103, 103, 103, 183];
  const xs = widths.reduce((acc, value) => [...acc, acc[acc.length - 1] + value], [margin]);
  const fit = (value, max, size = 8) => {
    let result = String(value ?? '');
    if (textWidth(result, size) <= max) return result;
    while (result.length > 1 && textWidth(`${result}...`, size) > max) result = result.slice(0, -1);
    return `${result}...`;
  };
  const pages = [];
  let content = '';
  let y = 0;
  const tableHead = () => {
    content += rect(margin, y - 7, width, 20, `#${BLUE}`);
    HEADERS.forEach((label, i) => {
      content += text(label, i >= 2 ? xs[i + 1] - 7 : xs[i] + 7, y,
        { size: 7.8, bold: true, color: '#ffffff', align: i >= 2 ? 'right' : 'left' });
    });
    y -= 25;
  };
  const newPage = (first = false) => {
    if (content) pages.push(content);
    content = '';
    if (first) {
      content += rect(0, page.h - 74, page.w, 74, `#${NAVY}`);
      content += text(COMPANY.name, margin, page.h - 35, { size: 16, bold: true, color: '#ffffff' });
      content += text('Perencanaan Anggaran', margin, page.h - 55, { size: 11, color: '#d9e5fb' });
      content += rect(0, page.h - 100, page.w, 26, `#${TINT}`);
      content += text(fit(periodText(budget, year, period), width - 14, 9), margin, page.h - 91,
        { size: 9, color: `#${NAVY}` });
      y = page.h - 121;
    } else {
      content += text(`${COMPANY.name} | Perencanaan Anggaran`, margin, page.h - 32,
        { size: 9, bold: true, color: `#${NAVY}` });
      content += text(fit(periodText(budget, year, period), 360, 8), page.w - margin, page.h - 32,
        { size: 8, color: `#${MUTED}`, align: 'right' });
      y = page.h - 53;
    }
    tableHead();
  };
  const ensure = (height) => { if (y - height < 57) newPage(); };
  newPage(true);
  budgetExportRows(cmp).forEach((item) => {
    if (item.type === 'section') {
      ensure(42);
      content += rect(margin, y - 7, width, 20, `#${TINT}`);
      content += text(item.label, margin + 7, y, { size: 8.5, bold: true, color: `#${NAVY}` });
      y -= 22;
      return;
    }
    const grand = item.type === 'grand';
    const total = item.type === 'total' || item.type === 'result';
    const height = grand || total ? 21 : 19;
    ensure(height + 3);
    if (grand || total) content += rect(margin, y - 7, width, height, grand ? `#${NAVY}` : `#${PALE}`);
    const color = grand ? '#ffffff' : total ? `#${NAVY}` : `#${INK}`;
    if (item.type === 'account') {
      content += text(item.code, xs[0] + 7, y, { size: 7.7, color: `#${MUTED}` });
      content += text(fit(item.label, widths[1] - 16), xs[1] + 7, y, { size: 8, color });
    } else content += text(fit(item.label, widths[0] + widths[1] - 16), margin + 7, y,
      { size: 8.3, bold: true, color });
    [item.plan, item.actual, item.fav].forEach((value, i) => {
      const label = i === 2 ? difference(value) : amount(value);
      content += text(label, xs[i + 3] - 7, y, {
        size: 8, bold: grand || total, align: 'right',
        color: !grand && i === 2 && value < 0 ? '#b91c1c' : color,
      });
    });
    if (item.condition) content += text(fit(item.condition, widths[5] - 14), xs[6] - 7, y, { size: 8, color, align: 'right' });
    if (item.type === 'account') content += line(margin, page.w - margin, y - 7, '#e2e8f0');
    y -= height + (item.type === 'result' ? 4 : 0);
  });
  pages.push(content);
  const finished = pages.map((body, index) => body
    + line(margin, page.w - margin, 44, `#${TINT}`)
    + text(footnote(), margin, 29, { size: 7.2, color: `#${MUTED}` })
    + text(`Halaman ${index + 1} dari ${pages.length}`, page.w - margin, 17,
      { size: 7.2, color: `#${MUTED}`, align: 'right' }));
  saveBlob(buildPdf(finished, { title: `Perencanaan Anggaran ${year}`, page }), filename(year, cmp, 'pdf'));
}
