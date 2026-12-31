import { saveBlob } from '@/lib/pdf.js';
import { downloadXlsx } from '@/lib/xlsx.js';
import { purchaseDetailPdf } from '../Pembelian/purchaseDetailPdf.js';
import { purchaseListPdf } from '../Pembelian/purchaseListPdf.js';
import { toXlsx } from '../Pembelian/purchaseSheet.js';
import { exportDate } from '../Pembelian/utils.js';
import { addDays, formatDate, rupiah } from '../Penjualan/utils.js';

const title = 'Jurnal Transaksi';
const filename = (id) => 'Jurnal-Transaksi-' + String(id).replace(/[^\w.-]+/g, '-');
const amount = (label, span = 1) => ({ label, span, fmt: 'rp' });
const sum = (rows, key) => Math.round(rows.reduce((s, r) => s + (r[key] || 0), 0) * 100) / 100;

export function accountJournalModel({ acc, range, rows, book, query, tagText }) {
  const [from, to] = range;
  const filtered = !!query.trim();
  const exportedAt = exportDate();
  const lines = rows.map(r => r.line);
  const data = rows.map(({ entry, line, saldo }) => [
    entry.date.slice(0, 10), ['#' + entry.no, line.memo].filter(Boolean).join('\n'),
    [entry.module, entry.title, entry.ref].filter(Boolean).join(' · '),
    line.debit || 0, line.credit || 0, saldo,
  ]);
  // Pencarian hanya menyaring baris. Saldo tetap berasal dari buku besar lengkap.
  if (!filtered) data.unshift([addDays(from, -1), 'Saldo awal', '', '', '', book.opening]);
  const total = filtered
    ? ['', 'Total hasil pencarian', tagText ? 'Saldo mengikuti jurnal bertag ini' : 'Saldo mengikuti buku besar', sum(lines, 'debit'), sum(lines, 'credit'), '']
    : [to, 'Saldo akhir', '', book.debit, book.credit, book.closing];
  return {
    title: title.toUpperCase(), sheet: title, section: 'Daftar Akun', exportedAt, filterText: tagText,
    number: acc.code + ' · ' + acc.name, footerRight: title + ' ' + acc.code,
    filename: filename([acc.code, from, to].join('-')), orientation: 'landscape',
    widths: [17, 39, 46, 24, 24, 24], numberWidth: 76, moneyWidth: 100,
    blocks: [
      { type: 'strip', cells: [
        { label: 'JUMLAH BARIS', value: rows.length + ' baris' },
        { label: 'PERIODE', value: range.map(formatDate).join(' - ') },
        ...(tagText ? [{ label: 'TAG', value: tagText.replace(/^Tag: /, '') }] : []),
        { label: 'DIEKSPOR PADA', value: formatDate(exportedAt) },
      ] },
      { type: 'table', head: 'fill', cols: [
        { label: 'TANGGAL', fmt: 'date' }, { label: 'TRANSAKSI' }, { label: 'SUMBER' },
        amount('DEBIT'), amount('KREDIT'), amount('SALDO'),
      ], rows: data, foot: [total] },
    ],
  };
}

export function journalDetailModel({ no, day, subtitle, typeLabel, rows, note, notes, badges }) {
  const debit = sum(rows, 'debit');
  const credit = sum(rows, 'credit');
  const number = no ? '#' + no : subtitle || 'Belum bernomor';
  const comments = [...new Set(notes.filter(Boolean))];
  return {
    title: title.toUpperCase(), sheet: title, subtitle: 'Rincian pos jurnal', number,
    filename: filename(no || subtitle || day), exportedAt: exportDate(),
    blocks: [
      { type: 'strip', cells: [
        { label: 'TANGGAL TRANSAKSI', value: formatDate(day) },
        { label: 'DOKUMEN SUMBER', value: subtitle || '-' },
        { label: 'JENIS TRANSAKSI', value: typeLabel || '-', sub: badges.map(b => b.label).join(' · ') },
        { label: 'SELISIH', value: debit === credit ? 'Seimbang' : rupiah(Math.abs(debit - credit)) },
      ] },
      { type: 'table', cols: [
        { label: 'KODE', span: 3 }, { label: 'NAMA AKUN', span: 6 }, { label: 'KETERANGAN', span: 5 },
        amount('DEBIT', 5), amount('KREDIT', 5),
      ], rows: rows.map(l => [l.code || '-', l.name, l.memo || note || '-', l.debit || 0, l.credit || 0]),
      foot: [['', 'Total', '', debit, credit]] },
      ...comments.map(text => ({ type: 'note', tone: 'info', text })),
    ],
  };
}

export function downloadJournal(format, props) {
  const list = !!props.acc;
  const model = list ? accountJournalModel(props) : journalDetailModel(props);
  const name = model.filename + '.' + format;
  if (format === 'xlsx') downloadXlsx(name, toXlsx(model));
  else saveBlob(list ? purchaseListPdf(model) : purchaseDetailPdf(model), name);
}
