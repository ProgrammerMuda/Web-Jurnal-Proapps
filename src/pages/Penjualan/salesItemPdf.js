import { buildPdf, line, roundRect, text, textWidth, wrap } from '@/lib/pdf.js';
import { C, docHeader, M, metaStrip, pageFooter, panels, RIGHT, tableHead, W } from '../Pembelian/docPdf.js';
import { rupiah } from './utils.js';

const columns = [
  { label: 'NO', x: M },
  { label: 'BARANG ATAU JASA', x: M + 26 },
  { label: 'JUMLAH', x: 311, align: 'right' },
  { label: 'HARGA SATUAN', x: 423, align: 'right' },
  { label: 'JUMLAH HARGA', x: RIGHT, align: 'right' },
];
const right = { align: 'right', color: C.ink, size: 9.5 };
const bottom = 90;
// Batas lebar huruf Helvetica tebal agar kode produk tanpa spasi tetap di kolom item.
function itemWidth(value, size) {
  let width = 0;
  for (const ch of value) {
    if ('W@%m'.includes(ch)) width += 1;
    else if ('Mw'.includes(ch)) width += 0.84;
    else if (/[A-Z]/.test(ch)) width += 0.78;
    else if (/[a-z]/.test(ch)) width += 0.62;
    else if (/[0-9 ]/.test(ch)) width += textWidth(ch, 1);
    else width += 0.78;
  }
  return width * size;
}

function amountText(value, x, y, width, style = right) {
  const label = value === '' ? '-' : rupiah(value);
  const size = Math.min(style.size, width / textWidth(label, 1));
  return text(label, x, y, { ...style, size });
}

// Satu model untuk PDF, Excel, dan CSV. Pembayaran tidak mempunyai tabel item.
export function salesPdfBlob({ title, number, subtitle, blocks, exportedAt }) {
  const [strip, infoBlock, ...body] = blocks;
  const table = body.find(b => b.type === 'table');
  const summary = body.find(b => b.band);
  const settlement = body.find(b => b.type === 'totals' && !b.band);
  const inclusive = body.some(b => b.tone === 'hint');
  const total = summary.band;
  const items = table?.rows.map(([, item, qty, price, taxText, amount]) => ({
    name: item.v || item, description: item.sub, qty, price, taxText, amount,
  })) ?? [];
  const header = docHeader({ title, number, subtitle });
  const pages = [];
  let c = header.c;
  let y = header.y - 18;
  function nextPage() {
    pages.push(c);
    c = header.c;
    y = header.y - 26;
  }

  const dates = metaStrip(strip.cells, y);
  c += dates.c;
  const info = panels(infoBlock.panels, dates.y - 16);
  c += info.c;
  y = info.y - 24;

  function note(label, value) {
    if (!value) return;
    const rows = String(value).split('\n').flatMap(p => wrap(p, W, 9));
    if (!rows.length) return;
    if (y < bottom + 16) nextPage();
    c += text(label.toUpperCase(), M, y, { size: 7.5, bold: true, color: C.label });
    y -= 16;
    for (const row of rows) {
      if (y < bottom) nextPage();
      c += text(row, M, y, { size: 9, color: C.ink });
      y -= 12;
    }
    y -= 13;
  }
  function drawNotes(blocks) {
    for (const block of blocks) {
      if (block.type !== 'note' || block.tone === 'hint') continue;
      const [label, ...lines] = block.text.split('\n');
      note(label, lines.join('\n'));
    }
  }
  drawNotes(body.slice(0, body.indexOf(table ?? summary)));
  const priceLabel = table?.cols[3].label;

  function startTable() {
    const head = tableHead(priceLabel ? columns.map((col, i) => i === 3 ? { ...col, label: priceLabel } : col) : columns, y);
    c += head.c;
    y = head.y;
  }
  if (table) {
    if (y < bottom + 60) nextPage();
    startTable();
  }
  items.forEach((item, i) => {
    const name = item.name;
    const itemSpace = columns[2].x - columns[1].x - Math.max(48, textWidth(item.qty, right.size) + 12);
    const title = wrap(name, itemSpace, 9.5, itemWidth);
    const desc = item.description && item.description !== name ? wrap(item.description, itemSpace, 8.5, itemWidth) : [];
    const rows = [...title, ...desc];
    const taxes = item.taxText ? wrap(item.taxText, 100, 8, itemWidth) : [];
    const count = Math.max(1 + taxes.length, rows.length);
    if (y - count * 12 < bottom && i) {
      nextPage();
      startTable();
    }
    c += text(String(i + 1), M, y, { size: 9.5, color: C.label });
    c += text(String(item.qty), columns[2].x, y, right);
    c += amountText(item.price, columns[3].x, y, 102);
    c += amountText(item.amount, RIGHT, y, 110, { ...right, bold: true });
    for (let n = 0; n < count; n++) {
      if (y < bottom) {
        nextPage();
        startTable();
      }
      if (rows[n]) c += text(rows[n], columns[1].x, y, n < title.length
        ? { size: 9.5, bold: true, color: C.ink }
        : { size: 8.5, color: C.label });
      if (taxes[n - 1]) c += text(taxes[n - 1], columns[3].x, y, { ...right, size: 8, color: C.label });
      y -= 12;
    }
    c += line(M, RIGHT, y + 2, C.border);
    y -= 16;
  });

  const totals = summary.right.map(([label, value]) => [wrap(label, 118, 9), rupiah(value)]);
  const x = RIGHT - 278;
  const reserve = inclusive ? 56 : 38;
  if (y - totals.reduce((h, [lines]) => h + lines.length * 12 + 4, reserve) < bottom) nextPage();
  for (const [labels, value] of totals) {
    if (y - labels.length * 12 - reserve < bottom) nextPage();
    c += text(value, RIGHT - 16, y, { ...right, size: 9 });
    for (const label of labels) {
      c += text(label, x + 16, y, { size: 9, color: C.label });
      y -= 12;
    }
    y -= 4;
  }
  c += roundRect(x, y - 26, RIGHT - x, 32, 6, C.primary);
  c += text(total[0], x + 16, y - 14, { size: 10, bold: true, color: C.onPrimary });
  c += amountText(total[1], RIGHT - 16, y - 14, 146, { ...right, size: 12, bold: true, color: C.onPrimary });
  y -= 42;
  if (inclusive) {
    c += text('Harga satuan sudah termasuk pajak.', RIGHT, y, { ...right, size: 8, color: C.label });
    y -= 18;
  }
  if (settlement?.right.length) {
    const height = 40 + settlement.right.length * 16;
    if (y - height < bottom) nextPage();
    c += roundRect(M, y - height, W, height, 8, C.panel);
    c += text(settlement.title, M + 16, y - 20, { size: 7.5, bold: true, color: C.label });
    y -= 40;
    for (const [label, amount] of settlement.right) {
      c += text(label, M + 16, y, { size: 9, color: C.label });
      c += text(rupiah(amount), RIGHT - 16, y, right);
      y -= 16;
    }
    y -= 22;
  }
  drawNotes(body.slice(body.indexOf(summary) + 1));
  pages.push(c);
  return buildPdf(pages.map((body, i) => body + pageFooter(number, i + 1, pages.length, exportedAt)),
    { title: title + ' ' + number });
}
