// Susun Payment Request menjadi PDF satu halaman: dasar pembayaran (uang muka atau faktur
// yang dilunasi), rekening tujuan, total, dan tanda tangan. Approval berjenjangnya (Chief
// Finance lalu Building Manager) tercetak sebagai QR tanda tangan elektronik bila sudah
// dibubuhkan di web. Kerangkanya dipakai bersama dokumen pembelian lain (docPdf.js).
import { buildPdf, line, roundRect, saveBlob, text, wrap } from '@/lib/pdf.js';
import { terbilang } from '@/lib/terbilang.js';
import {
  approvalStamp,
  C,
  docHeader,
  logStamp,
  M,
  metaStrip,
  pageFooter,
  panels,
  RIGHT,
  rp,
  signatures,
  stampColumn,
  tableHead,
} from './docPdf.js';
import { personName, personTitle } from './data.js';
import { bankLine, formatDate } from './utils.js';

const COL = { no: M, doc: M + 26, ref: 250, date: 360, amount: RIGHT };

// rows: [{ doc, ref, date, amount }] — satu baris per faktur yang dilunasi, atau satu baris
// uang muka. payees: [{ vendor, amount }] — rekening tujuan per vendor.
export function prPdfBlob(pr, { vendor, po, rows = [], payees = [] } = {}) {
  const isDp = pr.kind === 'dp';
  let c = '';

  const kepala = docHeader({ title: 'PAYMENT REQUEST', number: pr.number, subtitle: 'Permintaan pembayaran vendor' });
  c += kepala.c;
  let y = kepala.y - 18;

  const pita = metaStrip(
    [
      { label: 'JENIS PEMBAYARAN', value: isDp ? 'Uang muka' : 'Pelunasan faktur' },
      { label: 'TANGGAL PENGAJUAN', value: formatDate(pr.date) },
      {
        label: 'JADWAL BAYAR',
        value: pr.scheduledPayDate ? formatDate(pr.scheduledPayDate) : 'Belum dicatat',
        muted: !pr.scheduledPayDate,
      },
      { label: 'PESANAN', value: po?.number ?? 'Beberapa pesanan', muted: !po },
    ],
    y,
  );
  c += pita.c;
  y = pita.y - 18;

  const satuVendor = payees.length <= 1;
  const tujuan = payees[0]?.vendor ?? vendor;
  const pnl = panels(
    [
      {
        label: 'DIBAYARKAN KEPADA',
        title: satuVendor ? tujuan?.name ?? '-' : `${payees.length} vendor`,
        rows: satuVendor
          ? [['Rekening', bankLine(tujuan) || '-'], ['NPWP', tujuan?.npwp ?? '']]
          : payees.map((p) => [p.vendor?.name ?? '-', `${rp(p.amount)} - ${bankLine(p.vendor) || '-'}`]),
      },
      {
        label: 'DASAR PEMBAYARAN',
        title: isDp ? `Uang muka ${po?.number ?? ''}` : `${rows.length} faktur`,
        rows: [['Catatan', pr.note ?? '']],
      },
    ],
    y,
  );
  c += pnl.c;
  y = pnl.y - 26;

  const head = tableHead(
    [
      { label: 'NO', x: COL.no },
      { label: isDp ? 'URAIAN' : 'FAKTUR', x: COL.doc },
      { label: isDp ? 'PESANAN' : 'NO. INVOICE VENDOR', x: COL.ref },
      { label: 'TANGGAL', x: COL.date },
      { label: 'JUMLAH DIBAYAR', x: COL.amount, align: 'right' },
    ],
    y,
  );
  c += head.c;
  y = head.y;
  rows.forEach((r, i) => {
    c += text(String(i + 1), COL.no, y, { size: 9.5, color: C.label });
    c += text(r.doc, COL.doc, y, { size: 9.5, bold: true, color: C.ink });
    c += text(r.ref ?? '', COL.ref, y, { size: 9, color: C.ink });
    c += text(r.date ? formatDate(r.date) : '', COL.date, y, { size: 9, color: C.ink });
    c += text(rp(r.amount), COL.amount, y, { size: 9.5, bold: true, align: 'right', color: C.ink });
    y -= 14;
    c += line(M, RIGHT, y, C.border);
    y -= 20;
  });

  // Total + terbilang.
  const kananX = 330;
  c += roundRect(kananX, y - 18, RIGHT - kananX, 32, 6, C.primary);
  c += text('Total dibayar', kananX + 16, y - 6, { size: 10.5, bold: true, color: C.onPrimary });
  c += text(rp(pr.amount), RIGHT - 16, y - 6, { size: 12, bold: true, align: 'right', color: C.onPrimary });
  c += text('TERBILANG', M, y + 6, { size: 7, bold: true, color: C.label });
  wrap(terbilang(pr.amount), kananX - M - 20, 9.5).forEach((row, n) => {
    c += text(row, M, y - 9 - n * 13, { size: 9.5, italic: true, color: C.ink });
  });
  y -= 40;

  // --- tanda tangan ---
  const ditolak = pr.status === 'ditolak';
  const diajukan = logStamp(pr.log, 'ajukan', 'Diajukan');
  c += signatures(
    [
      stampColumn('DIAJUKAN OLEH', diajukan, { name: personName('accounting'), role: personTitle('accounting') }),
      ...['cfo', 'bm'].map((r) => stampColumn('DISETUJUI OLEH', ditolak ? null : approvalStamp(pr, r), { name: '', role: personTitle(r) })),
    ],
    { y: Math.max(172, Math.min(196, y - 10)), doc: pr.number },
  );
  c += pageFooter(pr.number);
  return buildPdf(c, { title: `Payment Request ${pr.number}` });
}

export function downloadPr(pr, meta) {
  saveBlob(prPdfBlob(pr, meta), `${pr.number.replace(/\//g, '-')}.pdf`);
}
