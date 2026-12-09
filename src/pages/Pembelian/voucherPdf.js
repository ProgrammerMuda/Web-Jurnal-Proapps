import { buildPdf, framedRect, image, line, rect, roundRect, saveBlob, text, textWidth, wrap } from '@/lib/pdf.js';
import { COMPANY, companyInitials } from '@/lib/company.js';
import { approvalStamp, C, qrBlock, rp, stampColumn, stampPayload } from './docPdf.js';
import { personTitle } from './data.js';
import { bankOf, formatDate, pvPaid } from './utils.js';
import { paymentPdfRows } from './paymentPdfRows.js';

const PAGE = { w: 841.89, h: 595.28 };
const M = 42;
const RIGHT = PAGE.w - M;
const W = RIGHT - M;
const COL = { no: M + 10, contact: M + 42, bank: M + 194, cost: M + 342, invoice: M + 536, amount: RIGHT - 10 };
const LIMIT = { contact: 138, bank: 135, cost: 180, invoice: 120, amount: 98 };

function linesWithin(value, width, size) {
  return wrap(value || '-', width, size).flatMap((row) => {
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

function pageHead(voucher, prs, continuation) {
  let content = '';
  const top = PAGE.h - 38;
  if (COMPANY.logo) {
    content += image('Logo', M, top - 40, 40).c;
    content += text(COMPANY.name, RIGHT, top - 10, { size: 11, bold: true, align: 'right', color: C.primary });
    content += text(COMPANY.address, RIGHT, top - 23, { size: 8, align: 'right', color: C.label });
    content += text('Bukti pembayaran vendor', RIGHT, top - 34, { size: 8, align: 'right', color: C.label });
  } else {
    content += roundRect(M, top - 36, 36, 36, 6, C.primary);
    content += text(companyInitials(), M + 18, top - 23, { size: 12, bold: true, align: 'center', color: C.onPrimary });
    content += text(COMPANY.name, M + 49, top - 11, { size: 12, bold: true, color: C.ink });
    content += text(COMPANY.address, M + 49, top - 24, { size: 8, color: C.label });
    content += text('Bukti pembayaran vendor', M + 49, top - 35, { size: 8, color: C.label });
  }
  content += line(M, RIGHT, top - 54, C.border);
  content += text('PAYMENT VOUCHER', M, top - 80, { size: 16, bold: true, color: C.primary });
  content += text(voucher.number, M, top - 98, { size: 10.5, bold: true, color: C.ink });
  content += rect(M, top - 113, W, 1.6, C.primary);
  let y = top - 132;
  if (!continuation) {
    const schedules = [...new Set(prs.map((pr) => pr.scheduledPayDate).filter(Boolean))];
    const scheduled = voucher.scheduledPayDate || (schedules.length === 1 ? schedules[0] : null);
    const cells = [
      ['TANGGAL PV', formatDate(voucher.issuedAt?.slice(0, 10) ?? voucher.date)],
      ['JADWAL BAYAR', scheduled ? formatDate(scheduled) : schedules.length > 1 ? 'Lihat PR terkait' : 'Belum dicatat'],
      ['PAYMENT REQUEST', prs.length === 1 ? prs[0].number : `${prs.length} PR terkait`],
      ['STATUS', pvPaid(voucher) ? 'Dibayar' : 'Belum dibayar'],
    ];
    const cellW = W / cells.length;
    content += framedRect(M, y - 50, W, 50, { r: 5, border: C.border, fill: C.panelSoft });
    cells.forEach(([label, value], index) => {
      const x = M + index * cellW;
      if (index) content += rect(x, y - 41, 0.6, 32, C.border);
      content += text(label, x + 13, y - 18, { size: 7.5, bold: true, color: C.label });
      content += text(linesWithin(value, cellW - 26, 10)[0], x + 13, y - 35, { size: 10, bold: true, color: C.ink });
    });
    y -= 77;
  } else if (continuation === 'summary') {
    content += text('Ringkasan pembayaran', M, y, { size: 10, bold: true, color: C.label });
    y -= 25;
  }
  return { content, y };
}

function tableHead(y) {
  let content = roundRect(M, y - 34, W, 34, 4, C.panel);
  const options = { size: 8, bold: true, color: C.label };
  content += text('NO', COL.no, y - 21, options);
  content += text('KONTAK', COL.contact, y - 21, options);
  content += text('NO. REKENING', COL.bank, y - 21, options);
  content += text('BIAYA', COL.cost, y - 21, options);
  content += text('FAKTUR', COL.invoice, y - 21, options);
  content += text('NOMINAL', COL.amount, y - 21, { ...options, align: 'right' });
  return { content, y: y - 52 };
}

function footer(number, page, count) {
  return line(M, RIGHT, 40, C.border)
    + text('Jurnal Accounting', M, 27, { size: 7.5, color: C.muted })
    + text(`${number} - Halaman ${page} dari ${count}`, RIGHT, 27, { size: 7.5, align: 'right', color: C.muted });
}

function signatureSection(voucher, y) {
  const issuedAt = voucher.issuedAt ?? voucher.date;
  const issued = voucher.issuedBy && issuedAt
    ? { verb: 'Diterbitkan', by: voucher.issuedBy, at: issuedAt }
    : null;
  const columns = [
    stampColumn('DITERBITKAN', issued, { name: 'Belum tercatat', role: personTitle('finance') }),
    stampColumn('DISETUJUI 1', approvalStamp(voucher, 'cfo'), { name: 'Belum tercatat', role: personTitle('cfo') }),
    stampColumn('DISETUJUI 2', approvalStamp(voucher, 'bm'), { name: 'Belum tercatat', role: personTitle('bm') }),
  ];
  const gap = 20;
  const width = (W - gap * 2) / columns.length;
  let content = text('Tanda tangan dokumen', M, y, { size: 11, bold: true, color: C.ink });
  const signY = y - 26;
  columns.forEach((column, index) => {
    const x = M + index * (width + gap);
    content += text(column.label, x, signY, { size: 8, bold: true, color: C.label });
    if (column.stamp) {
      content += qrBlock(stampPayload(column.stamp, voucher.number), x, signY - 51, 42);
      content += text(column.stamp.verb, x + 50, signY - 19, { size: 7.5, bold: true, color: C.okInk });
      content += text('secara elektronik', x + 50, signY - 29, { size: 7.5, color: C.label });
    }
    content += line(x, x + width - 10, signY - 54, C.rule);
    content += text(linesWithin(column.name || '-', width - 10, 9.5)[0], x, signY - 69, { size: 9.5, bold: true, color: C.ink });
    content += text(linesWithin(column.role || '-', width - 10, 8)[0], x, signY - 82, { size: 8, color: C.label });
    const at = column.stamp?.at;
    content += text(at ? formatDate(at.slice(0, 10)) : 'Tanggal belum tercatat', x, signY - 95, { size: 8, color: C.label });
  });
  return content;
}

export function voucherPdfBlob(voucher, { prsById = {}, invoicesById = {}, vendorsById = {}, posById = {}, sourceLabel } = {}) {
  const prs = (voucher.prIds ?? []).map((id) => prsById[id]).filter(Boolean);
  const rows = prs.flatMap((pr) => paymentPdfRows(pr, invoicesById, vendorsById, { vendorId: voucher.vendorId, posById }));
  const vendor = vendorsById[voucher.vendorId];
  const bank = bankOf(vendor);
  const pages = [];
  let content = '';
  let y = 0;
  const newPage = (continuation = false) => {
    if (content) pages.push(content);
    ({ content, y } = pageHead(voucher, prs, continuation));
  };
  const startTable = (continued = false) => {
    content += text(continued ? 'Rincian pembayaran (lanjutan)' : 'Rincian pembayaran', M, y, { size: 11, bold: true, color: C.ink });
    y -= 18;
    const head = tableHead(y);
    content += head.content;
    y = head.y;
  };

  newPage();
  startTable();
  if (!rows.length) content += text('Tidak ada rincian biaya atau faktur yang terkait.', COL.contact, y, { size: 9, color: C.label });
  rows.forEach((row, index) => {
    const contact = linesWithin(row.contact, LIMIT.contact, 9);
    const account = linesWithin(row.bank, LIMIT.bank, 9);
    const bankName = row.bankName ? linesWithin(row.bankName, LIMIT.bank, 8) : [];
    const cost = linesWithin(row.cost, LIMIT.cost, 9);
    const invoice = linesWithin(row.invoice, LIMIT.invoice, 9);
    const amount = linesWithin(rp(row.amount), LIMIT.amount, 9);
    const lineCount = Math.max(contact.length, account.length + bankName.length, cost.length, invoice.length, amount.length);
    const height = Math.max(50, lineCount * 14 + 22);
    if (y - height < 62) {
      newPage('table');
      startTable(true);
    }
    content += text(String(index + 1), COL.no, y, { size: 9, color: C.label });
    contact.forEach((part, i) => { content += text(part, COL.contact, y - i * 14, { size: 9, bold: i === 0, color: C.ink }); });
    account.forEach((part, i) => { content += text(part, COL.bank, y - i * 14, { size: 9, color: C.ink }); });
    bankName.forEach((part, i) => { content += text(part, COL.bank, y - (account.length + i) * 14, { size: 8, color: C.label }); });
    cost.forEach((part, i) => { content += text(part, COL.cost, y - i * 14, { size: 9, color: C.ink }); });
    invoice.forEach((part, i) => { content += text(part, COL.invoice, y - i * 14, { size: 9, color: C.ink }); });
    amount.forEach((part, i) => { content += text(part, COL.amount, y - i * 14, { size: 9, bold: true, align: 'right', color: C.ink }); });
    y -= height;
    content += line(M, RIGHT, y + 18, C.border);
  });

  newPage('summary');
  const fee = Math.max(0, Number(voucher.adminFee) || 0);
  const paid = pvPaid(voucher);
  const leftW = 302;
  const gap = 16;
  const rightX = M + leftW + gap;
  const rightW = W - leftW - gap;
  const top = y;
  content += roundRect(M, top - 152, leftW, 152, 6, C.primary);
  content += text('TOTAL UNTUK PENERIMA', M + 18, top - 24, { size: 8, bold: true, color: '#cbdcf6' });
  content += text(rp(voucher.amount), M + 18, top - 60, { size: 20, bold: true, color: C.onPrimary });
  content += rect(M + 18, top - 78, leftW - 36, 0.7, '#5274a8');
  content += text('Biaya admin bank', M + 18, top - 100, { size: 8, color: '#cbdcf6' });
  content += text(rp(fee), M + leftW - 18, top - 100, { size: 9, align: 'right', color: C.onPrimary });
  content += text(paid ? 'TOTAL KELUAR DARI REKENING' : 'TOTAL SAAT DIBAYAR', M + 18, top - 120, { size: 8, bold: true, color: '#cbdcf6' });
  content += text(rp(voucher.amount + fee), M + leftW - 18, top - 139, { size: 13, bold: true, align: 'right', color: C.onPrimary });

  content += framedRect(rightX, top - 152, rightW, 152, { r: 6, border: C.border, fill: C.panelSoft });
  const detail = [
    ['Dibayarkan dari', sourceLabel || voucher.source || 'Belum dicatat'],
    ['Dibayarkan kepada', vendor?.name || 'Penerima tidak ditemukan'],
    ['Rekening tujuan', [bank?.bank, bank?.number].filter(Boolean).join(' · ') || 'Belum dicatat'],
    ['No. referensi transfer', voucher.payRef || 'Belum dicatat'],
  ];
  detail.forEach(([label, value], index) => {
    const rowY = top - 18 - index * 34;
    content += text(label, rightX + 16, rowY, { size: 8, color: C.label });
    content += text(linesWithin(value, rightW - 32, 9)[0], rightX + 16, rowY - 13, { size: 9, bold: true, color: C.ink });
  });

  content += signatureSection(voucher, top - 184);

  pages.push(content);
  return buildPdf(pages.map((page, index) => page + footer(voucher.number, index + 1, pages.length)), { title: `Payment Voucher ${voucher.number}`, page: PAGE });
}

export function downloadVoucher(voucher, meta) {
  saveBlob(voucherPdfBlob(voucher, meta), `${voucher.number.replace(/\//g, '-')}.pdf`);
}
