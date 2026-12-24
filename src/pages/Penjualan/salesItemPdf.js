import { buildPdf, line, roundRect, text, wrap } from '@/lib/pdf.js';
import { C, docHeader, M, metaStrip, pageFooter, panels, RIGHT, tableHead, W } from '../Pembelian/docPdf.js';
import { formatDate, lineAmount, rupiah, taxLabel } from './utils.js';

const columns = [
  { label: 'NO', x: M },
  { label: 'BARANG ATAU JASA', x: M + 26 },
  { label: 'JUMLAH', x: 311, align: 'right' },
  { label: 'HARGA SATUAN', x: 423, align: 'right' },
  { label: 'JUMLAH HARGA', x: RIGHT, align: 'right' },
];
const right = { align: 'right', color: C.ink, size: 9.5 };
const bottom = 90;

export function offerOrderPdf(sale, { customer, doc, term, t, productName }) {
  return itemPdf({
    title: doc.pdf.heading, number: sale.number,
    subtitle: doc.kind === 'quote' ? 'Penawaran kepada pelanggan' : 'Pesanan pelanggan',
    cells: [
      { label: doc.pdfDateLabel.toUpperCase(), value: formatDate(sale.date) },
      { label: doc.pdfDueLabel.toUpperCase(), value: formatDate(sale.dueDate) },
      ...(term ? [{ label: 'TERMIN PEMBAYARAN', value: term }] : []),
    ],
    details: [{
      label: 'PELANGGAN', title: customer?.name || '-',
      rows: [['Email', customer?.email], ['Unit / Tower', sale.unit], ['No. faktur pajak', sale.taxInvoiceNumber]],
    }],
    before: [['Referensi pelanggan', sale.ref], [doc.fields.billing, doc.fields.billing && sale.billingAddress]],
    items: sale.items.map(item => ({
      ...item, name: productName(item), amount: lineAmount(item), taxText: item.tax && taxLabel(item.tax),
    })),
    breakdown: [
      ['Subtotal', rupiah(t.subtotal)],
      ...(t.discount > 0 ? [['Diskon', '-' + rupiah(t.discount)]] : []),
      ...t.taxRows.map(tax => [tax.label, (tax.effect === 'add' ? '+' : '-') + rupiah(tax.amount)]),
      ...(t.withholding > 0 ? [['Potongan (PPh)', '-' + rupiah(t.withholding)]] : []),
    ],
    total: [doc.pdf.totalLabel, t.total], inclusive: sale.taxInclusive,
    notes: [[doc.fields.terms, sale.terms], ['Pesan', sale.message]],
  });
}

// Retur memakai baris dan nilai yang sama dengan ekspor Excel dan CSV.
export function returnPdfBlob({ title, number, blocks }) {
  const [strip, info, table, summary, ...rest] = blocks;
  const [customer, detail] = info.panels;
  const [invoice, reason, settlement] = detail.rows;
  const applied = rest.find(block => block.type === 'totals');
  return itemPdf({
    title, number, subtitle: 'Retur pelanggan',
    cells: [...strip.cells, { label: invoice[0].toUpperCase(), value: invoice[1] || '-' }],
    details: [customer, { label: settlement[0].toUpperCase(), title: settlement[1] }],
    before: [reason],
    priceLabel: 'HARGA NETO',
    items: table.rows.map(([, item, qty, price, taxText, amount]) => ({
      name: item.v || item, description: item.sub, qty, price, taxText, amount,
    })),
    breakdown: summary.right.map(([label, value]) => [label, rupiah(value)]),
    total: summary.band,
    settlement: applied?.right,
    notes: rest.filter(block => block.type === 'note').map(block => {
      const [label, ...lines] = block.text.split('\n');
      return [label, lines.join('\n')];
    }),
  });
}

function itemPdf({ title, number, subtitle, cells, details, before, items, priceLabel, breakdown, total, inclusive, settlement, notes }) {
  const header = docHeader({ title, number, subtitle });
  const pages = [];
  let c = header.c;
  let y = header.y - 18;
  function nextPage() {
    pages.push(c);
    c = header.c;
    y = header.y - 26;
  }

  const dates = metaStrip(cells, y);
  c += dates.c;
  const info = panels(details, dates.y - 16);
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
  before.forEach(([label, value]) => note(label, value));

  function startTable() {
    const head = tableHead(priceLabel ? columns.map((col, i) => i === 3 ? { ...col, label: priceLabel } : col) : columns, y);
    c += head.c;
    y = head.y;
  }
  if (y < bottom + 60) nextPage();
  startTable();
  items.forEach((item, i) => {
    const name = item.name;
    const title = wrap(name, 177, 9.5);
    const desc = item.description && item.description !== name ? wrap(item.description, 184, 8.5) : [];
    const rows = [...title, ...desc];
    const taxes = item.tax ? wrap(taxLabel(item.tax), 102, 8) : [];
    const count = Math.max(1 + taxes.length, rows.length);
    if (y - count * 12 < bottom && i) {
      nextPage();
      startTable();
    }
    c += text(String(i + 1), M, y, { size: 9.5, color: C.label });
    c += text(String(item.qty), columns[2].x, y, right);
    c += text(item.price === '' ? '-' : rupiah(item.price), columns[3].x, y, right);
    c += text(item.amount === '' ? '-' : rupiah(item.amount), RIGHT, y, { ...right, bold: true });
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

  const totals = breakdown.map(([label, value]) => [wrap(label, 132, 9), value]);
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
  c += text(rupiah(total[1]), RIGHT - 16, y - 14, { ...right, size: 12, bold: true, color: C.onPrimary });
  y -= 42;
  if (inclusive) {
    c += text('Harga satuan sudah termasuk pajak.', RIGHT, y, { ...right, size: 8, color: C.label });
    y -= 18;
  }
  if (settlement?.length) {
    const height = 40 + settlement.length * 16;
    if (y - height < bottom) nextPage();
    c += roundRect(M, y - height, W, height, 8, C.panel);
    c += text('RINCIAN PENYELESAIAN', M + 16, y - 20, { size: 7.5, bold: true, color: C.label });
    y -= 40;
    for (const [label, amount] of settlement) {
      c += text(label, M + 16, y, { size: 9, color: C.label });
      c += text(rupiah(amount), RIGHT - 16, y, right);
      y -= 16;
    }
    y -= 22;
  }
  notes.forEach(([label, value]) => note(label, value));
  pages.push(c);
  return buildPdf(pages.map((body, i) => body + pageFooter(number, i + 1, pages.length)),
    { title: title + ' ' + number });
}
