import { buildPdf, framedRect, image, line, rect, roundRect, saveBlob, text, textWidth, wrap } from '@/lib/pdf.js';
import { COMPANY, companyInitials } from '@/lib/company.js';
import { approvalStamp, C, logStamp, qrBlock, rp, stampColumn, stampPayload } from './docPdf.js';
import { personName, personTitle } from './data.js';
import { exportDate, formatDate } from './utils.js';
import { expenseDocument, paymentPdfRows } from './paymentPdfRows.js';

// Enam kolom dibaca di kertas A4 mendatar agar nomor rekening dan uraian tidak berdesakan.
const PAGE = { w: 841.89, h: 595.28 };
const M = 42;
const RIGHT = PAGE.w - M;
const W = RIGHT - M;
const COL = { no: M + 10, contact: M + 42, bank: M + 194, cost: M + 342, invoice: M + 536, amount: RIGHT - 10 };
const LIMIT = { contact: 138, bank: 135, cost: 180, invoice: 120, amount: 98 };

function linesWithin(value, width, size) {
  const rows = wrap(value || '-', width, size);
  return rows.flatMap((row) => {
    if (textWidth(row, size) <= width) return [row];
    const parts = [];
    let part = '';
    for (const char of row) {
      if (part && textWidth(part + char, size) > width) {
        parts.push(part);
        part = char;
      } else part += char;
    }
    if (part) parts.push(part);
    return parts;
  });
}

const money = (value) => value == null ? 'Tidak tersedia' : rp(value);
function pageHead(pr, poLabel, paymentType, continuation) {
  let c = '';
  const top = PAGE.h - 38;
  if (COMPANY.logo) {
    c += image('Logo', M, top - 40, 40).c;
    c += text(COMPANY.name, RIGHT, top - 10, { size: 11, bold: true, align: 'right', color: C.primary });
    c += text(COMPANY.address, RIGHT, top - 23, { size: 8, align: 'right', color: C.label });
    c += text('Permintaan pembayaran vendor', RIGHT, top - 34, { size: 8, align: 'right', color: C.label });
  } else {
    c += roundRect(M, top - 36, 36, 36, 6, C.primary);
    c += text(companyInitials(), M + 18, top - 23, { size: 12, bold: true, align: 'center', color: C.onPrimary });
    c += text(COMPANY.name, M + 49, top - 11, { size: 12, bold: true, color: C.ink });
    c += text(COMPANY.address, M + 49, top - 24, { size: 8, color: C.label });
    c += text('Permintaan pembayaran vendor', M + 49, top - 35, { size: 8, color: C.label });
  }
  c += line(M, RIGHT, top - 54, C.border);
  c += text('PAYMENT REQUEST', M, top - 80, { size: 16, bold: true, color: C.primary });
  c += text(pr.number, M, top - 98, { size: 10.5, bold: true, color: C.ink });
  c += rect(M, top - 113, W, 1.6, C.primary);
  let y = top - 132;
  if (!continuation) {
    const items = [
      ['JENIS PEMBAYARAN', paymentType],
      ['TANGGAL PENGAJUAN', formatDate(pr.date)],
      ['JADWAL BAYAR', pr.scheduledPayDate ? formatDate(pr.scheduledPayDate) : 'Belum dicatat'],
      ['PESANAN', poLabel],
    ];
    const cellW = W / items.length;
    c += framedRect(M, y - 50, W, 50, { r: 5, border: C.border, fill: C.panelSoft });
    items.forEach(([label, value], index) => {
      const x = M + index * cellW;
      if (index) c += rect(x, y - 41, 0.6, 32, C.border);
      c += text(label, x + 13, y - 18, { size: 7.5, bold: true, color: C.label });
      c += text(linesWithin(value, cellW - 26, 10)[0], x + 13, y - 35, { size: 10, bold: true, color: C.ink });
    });
    y -= 77;
  } else if (continuation === 'summary') {
    c += text('Ringkasan dana', M, y, { size: 10, bold: true, color: C.label });
    y -= 25;
  }
  return { c, y };
}

function tableHead(y) {
  let c = roundRect(M, y - 34, W, 34, 4, C.panel);
  const options = { size: 8, bold: true, color: C.label };
  c += text('NO', COL.no, y - 21, options);
  c += text('KONTAK', COL.contact, y - 21, options);
  c += text('NO. REKENING', COL.bank, y - 21, options);
  c += text('BIAYA', COL.cost, y - 21, options);
  c += text('FAKTUR', COL.invoice, y - 21, options);
  c += text('NOMINAL', COL.amount, y - 21, { ...options, align: 'right' });
  return { c, y: y - 52 };
}

function pageFoot(number, page, count) {
  let c = line(M, RIGHT, 40, C.border);
  c += text(`Dicetak ${formatDate(exportDate())} dari Jurnal Accounting`, M, 27, { size: 7.5, color: C.muted });
  c += text(`${number} - Halaman ${page} dari ${count}`, RIGHT, 27, { size: 7.5, align: 'right', color: C.muted });
  return c;
}

function approvalSection(pr, y) {
  const submitted = logStamp(pr.log, 'ajukan', 'Diajukan');
  const rejected = pr.status === 'ditolak';
  const columns = [
    stampColumn('DIAJUKAN OLEH', submitted, { name: personName('accounting'), role: personTitle('accounting') }),
    ...['cfo', 'bm'].map((role) => stampColumn('DISETUJUI OLEH', rejected ? null : approvalStamp(pr, role), { name: '', role: personTitle(role) })),
  ];
  let c = text('Tanda tangan dokumen', M, y, { size: 11, bold: true, color: C.ink });
  const signY = y - 25;
  const gap = 20;
  const width = (W - gap * 2) / 3;
  columns.forEach((column, index) => {
    const x = M + index * (width + gap);
    c += text(column.label, x, signY, { size: 8, bold: true, color: C.label });
    if (column.stamp) {
      c += qrBlock(stampPayload(column.stamp, pr.number), x, signY - 52, 42);
      c += text(column.stamp.verb, x + 50, signY - 19, { size: 7.5, bold: true, color: C.okInk });
      c += text('secara elektronik', x + 50, signY - 29, { size: 7.5, color: C.label });
      c += text(formatDate(column.stamp.at?.slice(0, 10)), x + 50, signY - 42, { size: 8, color: C.ink });
    } else {
      c += text('Belum ditandatangani', x, signY - 31, { size: 8, italic: true, color: C.muted });
    }
    c += line(x, x + width - 10, signY - 55, C.rule);
    c += text(column.name || '', x, signY - 69, { size: 9.5, bold: true, color: C.ink });
    c += text(column.role || '', x, signY - 82, { size: 8, color: C.label });
    const at = column.stamp?.at;
    if (at) c += text(`Tgl: ${formatDate(at.slice(0, 10))}${at.length > 10 ? `, ${at.slice(11, 16)} WIB` : ''}`, x, signY - 94, { size: 8, color: C.label });
  });
  return c;
}

export function prPdfBlob(pr, { invoicesById = {}, vendorsById = {}, posById = {}, sourceLabel, sourceBalance, transferAmount = 0, transferSourceBalance, transferRef } = {}) {
  const rows = paymentPdfRows(pr, invoicesById, vendorsById, { posById });
  const documents = (pr.invoiceIds ?? []).map((id) => invoicesById[id]).filter(Boolean);
  const hasExpense = documents.some(expenseDocument);
  const hasInvoice = documents.some((document) => !expenseDocument(document));
  const paymentType = pr.kind === 'refund' ? 'Refund kredit pelanggan' : pr.kind === 'dp' ? 'Uang muka' : hasExpense && hasInvoice ? 'Biaya dan faktur' : hasExpense ? 'Pembayaran biaya' : 'Pelunasan faktur';
  const orders = [...new Set(documents.map((document) => posById[document.poId]?.number).filter(Boolean))];
  const poLabel = orders.length === 1 ? orders[0] : orders.length > 1 ? 'Beberapa pesanan' : posById[pr.poId]?.number ?? 'Tanpa pesanan';
  const pages = [];
  let c = '';
  let y = 0;
  const newPage = (continuation = false) => {
    if (c) pages.push(c);
    const head = pageHead(pr, poLabel, paymentType, continuation);
    c = head.c;
    y = head.y;
  };
  const startTable = (continued = false) => {
    c += text(continued ? 'Rincian pembayaran (lanjutan)' : 'Rincian pembayaran', M, y, { size: 11, bold: true, color: C.ink });
    y -= 18;
    const head = tableHead(y);
    c += head.c;
    y = head.y;
  };

  newPage();
  startTable();
  rows.forEach((row, index) => {
    const contact = linesWithin(row.contact, LIMIT.contact, 9);
    const bank = linesWithin(row.bank, LIMIT.bank, 9);
    const bankName = row.bankName ? linesWithin(row.bankName, LIMIT.bank, 8) : [];
    const cost = linesWithin(row.cost, LIMIT.cost, 9);
    const invoice = linesWithin(row.invoice, LIMIT.invoice, 9);
    const amount = linesWithin(rp(row.amount), LIMIT.amount, 9);
    const lines = Math.max(contact.length, bank.length + bankName.length, cost.length, invoice.length, amount.length);
    const height = Math.max(50, lines * 14 + 22);
    if (y - height < 62) {
      newPage('table');
      startTable(true);
    }
    c += text(String(index + 1), COL.no, y, { size: 9, color: C.label });
    contact.forEach((part, i) => { c += text(part, COL.contact, y - i * 14, { size: 9, bold: i === 0, color: C.ink }); });
    bank.forEach((part, i) => { c += text(part, COL.bank, y - i * 14, { size: 9, color: C.ink }); });
    bankName.forEach((part, i) => { c += text(part, COL.bank, y - (bank.length + i) * 14, { size: 8, color: C.label }); });
    cost.forEach((part, i) => { c += text(part, COL.cost, y - i * 14, { size: 9, color: C.ink }); });
    invoice.forEach((part, i) => { c += text(part, COL.invoice, y - i * 14, { size: 9, color: C.ink }); });
    amount.forEach((part, i) => { c += text(part, COL.amount, y - i * 14, { size: 9, bold: true, align: 'right', color: C.ink }); });
    y -= height;
    c += line(M, RIGHT, y + 18, C.border);
  });

  const hasTransfer = transferAmount > 0;
  const balanceBeforeTransfer = sourceBalance == null ? null : sourceBalance - transferAmount;
  const balanceAfterPayment = sourceBalance == null ? null : sourceBalance - pr.amount;
  const summaryHeight = 143;
  newPage('summary');
  const gap = 14;
  const totalW = 276;
  const inW = hasTransfer ? 214 : 0;
  const outW = W - totalW - gap - (hasTransfer ? inW + gap : 0);
  const inX = M + totalW + gap;
  const outX = inX + (hasTransfer ? inW + gap : 0);

  c += roundRect(M, y - summaryHeight, totalW, summaryHeight, 6, C.primary);
  c += text('TOTAL PEMBAYARAN', M + 18, y - 24, { size: 8, bold: true, color: '#cbdcf6' });
  c += text(rp(pr.amount), M + 18, y - 60, { size: 20, bold: true, color: C.onPrimary });
  c += rect(M + 18, y - 79, totalW - 36, 0.7, '#5274a8');
  c += text('Dibayarkan dari', M + 18, y - 101, { size: 8, color: '#cbdcf6' });
  c += text(linesWithin(sourceLabel || pr.source || 'Rekening belum dicatat', totalW - 36, 10)[0], M + 18, y - 120, { size: 10, bold: true, color: C.onPrimary });

  if (hasTransfer) {
    c += framedRect(inX, y - summaryHeight, inW, summaryHeight, { r: 6, border: C.border, fill: C.panelSoft });
    c += text('REKENING IN', inX + 16, y - 24, { size: 10, bold: true, color: C.ink });
    c += text('Pemindahan saldo rekening in', inX + 16, y - 45, { size: 9, bold: true, color: C.label });
    c += text(rp(transferAmount), inX + 16, y - 64, { size: 14, bold: true, color: C.ink });
    c += rect(inX + 16, y - 79, inW - 32, 0.7, C.border);
    c += text('Balance saldo rekening in', inX + 16, y - 100, { size: 9, bold: true, color: C.label });
    c += text(money(transferSourceBalance), inX + 16, y - 120, { size: 14, bold: true, color: C.primary });
    if (transferRef) c += text(transferRef, inX + inW - 16, y - 24, { size: 7.5, align: 'right', color: C.label });
  }

  c += framedRect(outX, y - summaryHeight, outW, summaryHeight, { r: 6, border: C.border, fill: '#ffffff' });
  c += text('REKENING OUT', outX + 16, y - 24, { size: 10, bold: true, color: C.ink });
  c += text(hasTransfer ? 'Saldo rekening out sebelum transfer' : 'Saldo rekening out', outX + 16, y - 45, { size: 9, bold: true, color: C.label });
  c += text(money(balanceBeforeTransfer), outX + 16, y - 64, { size: 14, bold: true, color: C.ink });
  c += rect(outX + 16, y - 79, outW - 32, 0.7, C.border);
  c += text('Balance saldo rekening out', outX + 16, y - 100, { size: 9, bold: true, color: C.label });
  c += text(money(balanceAfterPayment), outX + 16, y - 122, { size: 14, bold: true, color: C.primary });
  c += text('Setelah pembayaran', outX + 16, y - 136, { size: 7.5, color: C.label });

  c += approvalSection(pr, y - summaryHeight - 34);

  pages.push(c);
  return buildPdf(pages.map((content, index) => content + pageFoot(pr.number, index + 1, pages.length)), { title: `Payment Request ${pr.number}`, page: PAGE });
}

export function downloadPr(pr, meta) {
  saveBlob(prPdfBlob(pr, meta), `${pr.number.replace(/\//g, '-')}.pdf`);
}
