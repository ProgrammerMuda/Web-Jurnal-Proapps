import { taxLabel } from './itemTaxes.js';
// Susun dokumen Biaya (pengeluaran operasional tanpa PO) menjadi PDF satu halaman: penerima,
// baris tagihan dengan akun bebannya, pajak, nilai dibayar, dan tanda tangan. Pengajuan dan
// verifikasi Building Manager yang dibubuhkan di web tercetak sebagai QR tanda tangan
// elektronik. Kerangkanya dipakai bersama dokumen pembelian lain (docPdf.js).
import { buildPdf, line, roundRect, saveBlob, text, wrap } from '@/lib/pdf.js';
import { terbilang } from '@/lib/terbilang.js';
import { C, docHeader, M, metaStrip, pageFooter, panels, RIGHT, rp, signatures, stampColumn, tableHead } from './docPdf.js';
import { personTitle } from './data.js';
import { EXPENSE_ACCOUNTS, expenseLineName, lineGross } from './expenses.js';
import { bankLine, formatDate } from './utils.js';

const COL = { no: M, desc: M + 26, account: 300, amount: RIGHT };

// t = invTotals(exp): { dpp, ppn, pph, total }.
export function expensePdfBlob(exp, { vendor, t } = {}) {
  let c = '';
  const kepala = docHeader({ title: 'PENGAJUAN BIAYA', number: exp.number, subtitle: 'Biaya operasional' });
  c += kepala.c;
  let y = kepala.y - 18;

  const pita = metaStrip(
    [
      { label: 'TANGGAL TAGIHAN', value: formatDate(exp.date) },
      { label: 'NO. TAGIHAN', value: exp.vendorNo || '-', muted: !exp.vendorNo },
      exp.paidDirect
        ? { label: 'DIBAYAR', value: formatDate(exp.paidDirect.date), sub: exp.paidDirect.source }
        : { label: 'JATUH TEMPO', value: exp.dueDate ? formatDate(exp.dueDate) : '-' },
      { label: 'DEPARTEMEN', value: exp.dept || '-', muted: !exp.dept },
    ],
    y,
  );
  c += pita.c;
  y = pita.y - 18;

  const pnl = panels(
    [
      {
        label: 'PENERIMA',
        title: vendor?.name ?? '-',
        rows: [['Rekening', bankLine(vendor) || ''], ['NPWP', vendor?.npwp ?? '']],
      },
      {
        label: 'KEPERLUAN',
        title: exp.note || `${exp.lines.length} baris tagihan`,
        rows: [['No. faktur pajak', exp.taxNo ?? '']],
      },
    ],
    y,
  );
  c += pnl.c;
  y = pnl.y - 26;

  const head = tableHead(
    [
      { label: 'NO', x: COL.no },
      { label: 'URAIAN', x: COL.desc },
      { label: 'AKUN BEBAN', x: COL.account },
      { label: 'JUMLAH', x: COL.amount, align: 'right' },
    ],
    y,
  );
  c += head.c;
  y = head.y;
  exp.lines.forEach((l, i) => {
    const akun = EXPENSE_ACCOUNTS.find((a) => a.value === l.account)?.label ?? l.account ?? '-';
    const akunRows = wrap(akun, COL.amount - COL.account - 80, 8.5);
    c += text(String(i + 1), COL.no, y, { size: 9.5, color: C.label });
    c += text(expenseLineName(l), COL.desc, y, { size: 9.5, bold: true, color: C.ink });
    if (l.desc && l.desc !== expenseLineName(l)) {
      wrap(l.desc, COL.account - COL.desc - 16, 8).slice(0, 2).forEach((row, n) => {
        c += text(row, COL.desc, y - 11 - n * 10, { size: 8, color: C.label });
      });
    }
    akunRows.forEach((row, n) => { c += text(row, COL.account, y - n * 11, { size: 8.5, color: C.ink }); });
    c += text(rp(lineGross(l)), COL.amount, y, { size: 9.5, bold: true, align: 'right', color: C.ink });
    const tinggi = Math.max(akunRows.length * 11, l.desc && l.desc !== expenseLineName(l) ? 21 : 0);
    y -= tinggi + 8;
    c += line(M, RIGHT, y, C.border);
    y -= 20;
  });

  // Ringkasan pajak & nilai dibayar.
  const kananX = 330;
  const rows = [
    ['DPP (masuk beban)', rp(t.dpp)],
    ...(t.taxRows ? t.taxRows.map(tax => [taxLabel(tax), (tax.effect === 'deduct' ? '-' : '') + rp(tax.amount)]) : [['PPN masukan', rp(t.ppn)]]),
    ...(!t.taxRows && t.pph > 0 ? [[`PPh ${exp.pphPct}% dipotong`, `-${rp(t.pph)}`]] : []),
  ];
  let ry = y + 6;
  rows.forEach(([k, v]) => {
    c += text(k, kananX + 16, ry, { size: 9, color: C.label });
    c += text(v, RIGHT, ry, { size: 9, align: 'right', color: C.ink });
    ry -= 16;
  });
  c += roundRect(kananX, ry - 24, RIGHT - kananX, 32, 6, C.primary);
  c += text('Dibayar ke penerima', kananX + 16, ry - 12, { size: 10, bold: true, color: C.onPrimary });
  c += text(rp(t.total), RIGHT - 16, ry - 12, { size: 12, bold: true, align: 'right', color: C.onPrimary });
  c += text('TERBILANG', M, y + 6, { size: 7, bold: true, color: C.label });
  wrap(terbilang(t.total), kananX - M - 20, 9.5).forEach((row, n) => {
    c += text(row, M, y - 9 - n * 13, { size: 9.5, italic: true, color: C.ink });
  });
  y = ry - 24;

  // --- tanda tangan ---
  c += signatures(expenseSignatures(exp), { y: Math.max(172, Math.min(196, y - 10)), doc: exp.number });
  c += pageFooter(exp.number);
  return buildPdf(c, { title: `Biaya ${exp.number}` });
}

export function expenseSignatures(exp) {
  // Pengajuan terakhir (bukan pengajuan pembatalan) dan verifikasi Building Manager.
  const log = [...(exp.log ?? [])].reverse();
  const ajukan = log.find((e) => e.action === 'ajukan' && e.note !== 'Pembatalan diajukan' && !e.reason);
  const verif = exp.stage === 'dibukukan' ? log.find((e) => e.action === 'verifikasi') : null;
  const [pengaju, jabatan] = String(exp.createdBy ?? '').split(' · ');
  return [
    stampColumn('DIAJUKAN OLEH', ajukan && { verb: 'Diajukan', by: ajukan.by, at: ajukan.at }, { name: pengaju ?? '', role: jabatan ?? '' }),
    stampColumn('DIVERIFIKASI OLEH', verif && { verb: 'Diverifikasi', by: verif.by, at: verif.at }, { name: '', role: personTitle('bm') }),
  ];
}

export function downloadExpense(exp, meta) {
  saveBlob(expensePdfBlob(exp, meta), `${exp.number.replace(/\//g, '-')}.pdf`);
}
