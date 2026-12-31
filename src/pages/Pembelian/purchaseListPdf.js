import { buildPdf, line, rect, text, textWidth, wrap } from '@/lib/pdf.js';
import { BOTTOM, LANDSCAPE, MARGIN, R, reportFooter, reportHead } from '../LaporanKeuangan/reportPdf.js';

const width = LANDSCAPE.w - MARGIN * 2;
const money = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const leading = 11;
const padding = 5;

// Nomor dokumen dan referensi vendor bisa panjang tanpa spasi.
function splitCell(value, available, size) {
  return wrap(value, available, size).flatMap((row) => {
    if (textWidth(row, size) <= available) return [row];
    const lines = [];
    let part = '';
    for (const char of row) {
      if (textWidth(part + char, size) > available) {
        lines.push(part);
        part = '';
      }
      part += char;
    }
    return [...lines, part];
  });
}

// Nomor dari vendor diberi kolom sendiri supaya tidak terpotong di tengah nomor.
const VENDOR_NO = { 'NO. INVOICE VENDOR': 96, 'NO. TAGIHAN': 84 };

export function purchaseListPdf(model) {
  const [strip, table] = model.blocks;
  const period = [strip.cells[1].value, model.filterText, model.number, table.foot.length && 'Dalam rupiah']
    .filter(Boolean)
    .join(' · ');
  // Sisakan ruang untuk tanggal, nomor referensi dan nominal sebelum membagi kolom teks.
  const fixed = table.cols.map(({ fmt }, i) => {
    if (i === 0) return model.numberWidth ?? 118;
    if (VENDOR_NO[table.cols[i].label]) return VENDOR_NO[table.cols[i].label];
    if (fmt === 'date') return 63;
    if (fmt === 'rp') return model.moneyWidth ?? 86;
    return 0;
  });
  const flexibleWidth = width - fixed.reduce((a, b) => a + b, 0);
  const totalWeight = model.widths.reduce((n, w, i) => (fixed[i] ? n : n + w), 0);
  let left = MARGIN;
  const columns = table.cols.map(({ fmt }, i) => {
    const w = fixed[i] || (flexibleWidth * model.widths[i]) / totalWeight;
    const numeric = fmt === 'rp' || fmt === 'qty';
    const x = numeric ? left + w - padding : left + padding;
    left += w;
    return { fmt, x, numeric, available: w - padding * 2 };
  });

  function layout(values, type) {
    const cells = values.map((value, i) => {
      const { fmt, available } = columns[i];
      const display =
        fmt === 'rp' && typeof value === 'number'
          ? money.format(value)
          : String(value ?? '').trim() || (type === 'total' ? '' : '-');
      const maxWidth = available * (type === 'row' && i !== 0 ? 0.96 : 0.91);
      // Nominal harus utuh, termasuk dua desimal di baris total yang dicetak tebal.
      if (fmt === 'rp' && typeof value === 'number') {
        return { size: Math.min(8.5, maxWidth / textWidth(display, 1)), lines: [display] };
      }
      const fit = maxWidth / textWidth(display, 1);
      const size = type === 'header' ? 7.5 : fmt === 'rp' ? Math.min(8.5, fit)
        : VENDOR_NO[table.cols[i].label] || (i === 0 && model.section === 'Penjualan')
          ? Math.max(7, Math.min(8.5, fit)) : 8.5;
      const lines = display.split('\n').flatMap((part) => splitCell(part, maxWidth, size));
      return { size, lines };
    });
    return { cells, type, count: Math.max(1, ...cells.map((cell) => cell.lines.length)) };
  }

  const pages = [];
  let content = '';
  let y;
  function draw({ cells, type, count }, offset = 0, length = count) {
    const height = length * leading + 2 * padding;
    const header = type === 'header';
    const total = type === 'total';
    if (header || total) content += rect(MARGIN, y - height, width, height, header ? '#1B4399' : '#EEF4FF');
    cells.forEach(({ size, lines }, i) => {
      const { x, numeric } = columns[i];
      lines.slice(offset, offset + length).forEach((s, j) => {
        content += text(s, x, y - padding - size - j * leading, {
          size,
          align: numeric ? 'right' : 'left',
          bold: header || total || i === 0,
          color: header ? R.onPrimary : total || i === 0 ? R.primary : R.ink,
        });
      });
    });
    y -= height;
    content += line(MARGIN, MARGIN + width, y, total ? R.primary : R.border);
  }

  const header = layout(
    table.cols.map((col) => col.label),
    'header',
  );
  function newPage() {
    if (content) pages.push(content);
    const head = reportHead({ title: model.title, period, page: LANDSCAPE, section: model.section ?? 'Pembelian' });
    content = head.c;
    y = head.y + 12;
    draw(header);
  }
  newPage();
  const pageTop = y;
  const totals = table.foot.map((values) => layout(values, 'total'));
  const height = (row) => row.count * leading + 2 * padding;
  const totalHeight = totals.reduce((n, row) => n + height(row), 0);
  table.rows.forEach((values, index) => {
    const row = layout(values, 'row');
    const reserve = index === table.rows.length - 1 ? totalHeight : 0;
    if (y < pageTop && y - height(row) - reserve < BOTTOM) newPage();
    // Uraian yang lebih panjang dari satu halaman tetap dicetak seluruhnya.
    let offset = 0;
    while (offset < row.count) {
      const capacity = Math.floor((y - BOTTOM - 2 * padding) / leading);
      const length = Math.min(capacity, row.count - offset);
      draw(row, offset, length);
      offset += length;
      if (offset < row.count) newPage();
    }
  });
  if (y - totalHeight < BOTTOM) newPage();
  totals.forEach((row) => draw(row));
  pages.push(content);
  return buildPdf(
    pages.map((body, i) => body + reportFooter(`${model.footerRight} · Diekspor ${strip.cells.at(-1).value}`, i + 1, pages.length, LANDSCAPE)),
    { title: model.title, page: LANDSCAPE },
  );
}
