// Nota retur pembelian: barang yang dikembalikan ke vendor beserta nilainya. Kerangkanya
// dipakai bersama dokumen pembelian lain, lihat docPdf.js.
import { COMPANY } from '@/lib/company.js';
import { buildPdf, line, roundRect, saveBlob, text, wrap } from '@/lib/pdf.js';
import { C, creatorStamp, docHeader, M, metaStrip, pageFooter, panels, RIGHT, rp, signatures, stampColumn, tableHead } from './docPdf.js';
import { formatDate, poDocLabel, returnLines, returnTotals, SETTLEMENT_LABEL, vendorEmail } from './utils.js';

const COL = { no: M, desc: M + 26, qty: 300, price: 385, tax: 400, total: RIGHT };
const HEAD = [
  { label: 'NO', x: COL.no },
  { label: 'BARANG', x: COL.desc },
  { label: 'QTY', x: COL.qty, align: 'right' },
  { label: 'HARGA SATUAN', x: COL.price, align: 'right' },
  { label: 'PAJAK', x: COL.tax },
  { label: 'JUMLAH', x: COL.total, align: 'right' },
];
const BOTTOM = 90;
const SIGN = 215; // ruang blok tanda tangan di halaman terakhir

export function returnPdfBlob(ret, pb) {
  const invoice = pb.invoicesById[ret.invoiceId];
  const po = pb.posById[invoice?.poId];
  const vendor = pb.vendorsById[ret.vendorId ?? invoice?.vendorId];
  const t = returnTotals(ret, invoice);
  const head = docHeader({ title: 'RETUR PEMBELIAN', number: ret.number, subtitle: `NPWP ${COMPANY.npwp} - Telp ${COMPANY.phone}` });
  const pages = [];
  let c = head.c;
  let y = head.y - 18;
  const nextPage = () => { pages.push(c); c = head.c; y = head.y - 30; };
  const startTable = () => { const h = tableHead(HEAD, y); c += h.c; y = h.y; };

  const strip = metaStrip([
    { label: 'TANGGAL RETUR', value: formatDate(ret.date) },
    { label: 'FAKTUR ASAL', value: invoice?.number ?? 'Tidak ada', muted: !invoice },
    { label: 'NO. INVOICE VENDOR', value: invoice?.vendorNo || 'Tidak ada', muted: !invoice?.vendorNo },
    { label: po ? `NO. ${poDocLabel(po).toUpperCase()}` : 'NO. PESANAN', value: po?.number ?? 'Tidak ada', muted: !po },
  ], y);
  c += strip.c;
  const info = panels([
    { label: 'VENDOR', title: vendor?.name ?? '-', rows: [['PIC', vendor?.pic], ['Email', vendorEmail(vendor)], ['Telepon', vendor?.phone]] },
    {
      label: 'PENYELESAIAN',
      title: SETTLEMENT_LABEL[ret.settlement],
      rows: [['Alasan', ret.reason], ['Refund', ret.refund && `${formatDate(ret.refund.date)}, ${ret.refund.ref}`]],
    },
  ], strip.y - 18);
  c += info.c;
  y = info.y - 30;

  startTable();
  returnLines(ret, pb).forEach((l, i) => {
    const desc = wrap(l.desc, 170, 9.5);
    const height = desc.length * 12 + (l.receipt ? 11 : 0) + 22;
    if (i && y - height < BOTTOM) { nextPage(); startTable(); }
    const cell = { size: 9.5, align: 'right', color: C.ink };
    c += text(String(i + 1), COL.no, y, { size: 9.5, color: C.label });
    c += text(`${l.qty} ${l.unit}`.trim(), COL.qty, y, cell);
    c += text(rp(l.price), COL.price, y, cell);
    c += text(l.taxText, COL.tax, y, { size: 8.5, color: C.label });
    c += text(rp(l.dpp), COL.total, y, { ...cell, bold: true });
    desc.forEach((row, n) => { c += text(row, COL.desc, y - n * 12, { size: 9.5, bold: true, color: C.ink }); });
    y -= (desc.length - 1) * 12;
    if (l.receipt) { y -= 11; c += text(`Dari ${l.receipt.number}`, COL.desc, y, { size: 8, color: C.label }); }
    y -= 14;
    c += line(M, RIGHT, y, C.border);
    y -= 20;
  });

  const rows = [
    ['Subtotal retur', t.dpp],
    ...(t.ppn > 0 ? [['Koreksi PPN', t.ppn]] : []),
    ...(t.freight > 0 ? [['Ongkir dikembalikan', t.freight]] : []),
  ];
  if (y - rows.length * 16 - 40 < SIGN) nextPage();
  const left = 330;
  rows.forEach(([label, value]) => {
    c += text(label, left + 14, y, { size: 9, color: C.label });
    c += text(rp(value), RIGHT - 14, y, { size: 9.5, align: 'right', color: C.ink });
    y -= 16;
  });
  c += roundRect(left, y - 22, RIGHT - left, 30, 6, C.primary);
  c += text('Total retur', left + 14, y - 10, { size: 9.5, bold: true, color: C.onPrimary });
  c += text(rp(t.total), RIGHT - 14, y - 10, { size: 11.5, bold: true, align: 'right', color: C.onPrimary });

  const [name, role] = (ret.createdBy ?? '').split(' · ');
  c += signatures([
    stampColumn('DICATAT OLEH', creatorStamp(ret), { name, role }),
    { label: 'DITERIMA VENDOR', name: '', role: vendor?.name ?? '' },
  ], { doc: ret.number });
  pages.push(c);
  return buildPdf(pages.map((page, i) => page + pageFooter(ret.number, i + 1, pages.length)), { title: `Retur Pembelian ${ret.number}` });
}

export function downloadReturn(ret, pb) {
  saveBlob(returnPdfBlob(ret, pb), `${ret.number.replace(/\//g, '-')}.pdf`);
}
