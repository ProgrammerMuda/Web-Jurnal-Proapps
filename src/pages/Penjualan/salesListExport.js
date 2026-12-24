import { saveBlob } from '@/lib/pdf.js';
import { downloadXlsx } from '@/lib/xlsx.js';
import { downloadCsv, toCustomer } from '../Kontak/utils.js';
import { documentListModel } from '../Pembelian/purchaseDocs.js';
import { purchaseListPdf } from '../Pembelian/purchaseListPdf.js';
import { toCsv, toXlsx } from '../Pembelian/purchaseSheet.js';
import { ORDER_STATUS, orderStatus } from './orders.js';
import { creditPart, deductPart, reasonLabel, RETURN_STATUS, returnStatus, settlementLabel } from './returns.js';
import { QUOTE_STATUS, quoteBadge } from './quotes.js';
import { accountLabelOf, cashReceived, withheld } from './payments.js';
import { BUCKETS } from '@/lib/aging.js';
import { TODAY } from './data.js';
import { badgeOf, computeTotals, formatDate, formatDateTime, lastSend, rupiah, STATUS } from './utils.js';

const date = (label, key = 'date') => [label, 19, (d) => d[key]?.slice(0, 10) ?? '', 'date'];
const money = (label, get) => [label, 23, get, 'rp'];
const lists = {
  invoice: {
    title: 'Faktur Penjualan', due: 'JATUH TEMPO', headline: 'SISA TAGIHAN',
    status: (d) => STATUS[badgeOf(d)].label,
  },
  order: {
    title: 'Pesanan Penjualan', due: 'TARGET SELESAI', headline: 'NILAI PESANAN',
    status: (d) => ORDER_STATUS[orderStatus(d)].label,
  },
  quote: {
    title: 'Penawaran', due: 'BERLAKU SAMPAI', headline: 'NILAI PENAWARAN',
    status: (d) => QUOTE_STATUS[quoteBadge(d)].label,
  },
  return: { title: 'Retur Penjualan', headline: 'NILAI RETUR' },
  payment: { title: 'Pembayaran Masuk', headline: 'MASUK KAS' },
};

function listColumns(kind, contactsById) {
  const customer = ['PELANGGAN', 32, (d) => toCustomer(contactsById[d.customerId])?.name || '-'];
  if (kind === 'return') return [
    ['NO. RETUR', 28, (r) => r.number],
    ['FAKTUR SUMBER', 34, (r) => r.invoiceNumber || '-'],
    customer,
    date('TANGGAL'),
    ['ALASAN RETUR', 34, (r) => reasonLabel(r.reason) || '-'],
    ['PENYELESAIAN', 36, (r) => deductPart(r) > 0 && creditPart(r) > 0
      ? `Potong tagihan ${rupiah(deductPart(r))} + kredit pelanggan ${rupiah(creditPart(r))}`
      : settlementLabel(r.settlement) || '-'],
    money('NILAI RETUR', (r) => r.total ?? 0),
    ['STATUS', 26, (r) => RETURN_STATUS[returnStatus(r)].label],
  ];
  if (kind === 'payment') return [
    ['FAKTUR', 28, (p) => p.saleNumber],
    date('TANGGAL'),
    customer,
    ['CARA BAYAR / AKUN', 38, (p) => p.fromCredit ? 'Kredit pelanggan' : [p.method, accountLabelOf(p.account)].join(' · ')],
    ['TAG & BUKTI', 27, (p) => [...(p.tags ?? []), ...(p.proofs ?? [])].join(', ') || '-'],
    money('DIBAYAR', (p) => p.amount),
    money('POTONGAN PPh', withheld),
    money('MASUK KAS', cashReceived),
    ['STATUS', 26, (p) => p.cancelledAt ? 'DIBATALKAN' : 'TERCATAT'],
  ];
  const { due, status, headline } = lists[kind];
  const number = { invoice: 'NO. TRANSAKSI', order: 'NO. PESANAN', quote: 'NO. PENAWARAN' };
  return [
    [number[kind], 28, (d) => d.number],
    customer,
    date('TANGGAL'),
    date(due, 'dueDate'),
    ...(kind === 'invoice' ? [
      money('DISKON', (_, t) => t.discount),
      money('TOTAL FAKTUR', (_, t) => t.total),
      money('TERBAYAR', (_, t) => t.paid),
      money('POTONGAN RETUR', (_, t) => t.returned),
      money('SISA TAGIHAN', (_, t) => t.balance),
    ] : [money(headline, (_, t) => t.total)]),
    ['STATUS', 25, status],
  ];
}

function receivableList(docs, contactsById, byCustomer) {
  const customer = ['PELANGGAN', 32, r => toCustomer(contactsById[r.customerId])?.name ?? 'Pelanggan'];
  const columns = byCustomer ? [
    customer,
    ['FAKTUR', 12, r => r.count, 'qty'],
    ...BUCKETS.map(b => money(b.label.toUpperCase(), r => r.buckets[b.key])),
    money('TOTAL', r => r.total),
    money('KREDIT', r => r.credit),
  ] : [
    ['NO. FAKTUR', 28, r => r.sale.number],
    customer,
    ['TANGGAL', 18, r => r.sale.date, 'date'],
    ['JATUH TEMPO', 18, r => r.sale.dueDate, 'date'],
    ['TELAT (HARI)', 19, r => Math.max(0, r.late), 'qty'],
    ['KELOMPOK UMUR', 27, r => r.future ? 'Belum masuk umur' : BUCKETS.find(b => b.key === r.bucket)?.label],
    money('TOTAL', r => r.total),
    money('DIBAYAR', r => r.paid),
    money('SISA', r => r.balance),
    ['TERAKHIR DIKIRIM', 30, r => {
      const send = lastSend(r.sale);
      return send ? formatDateTime(send.at) + (send.kind === 'reminder' ? ' · Pengingat' : ' · Faktur') : 'Belum pernah';
    }],
  ];
  const rows = docs.map(doc => columns.map(([, , get]) => get(doc)));
  const totals = columns.map(([label, , , fmt], i) => fmt === 'rp' || label === 'FAKTUR'
    ? rows.reduce((sum, row) => sum + row[i], 0) : '');
  const headAt = columns.findIndex(([label]) => label === (byCustomer ? 'TOTAL' : 'SISA'));
  const model = documentListModel({
    title: byCustomer ? 'Piutang Usaha per Pelanggan' : 'Piutang Usaha per Faktur',
    docs, columns, rows, foot: [['Total', ...totals.slice(1)]], headAt, headTitle: 'TOTAL PIUTANG', totals,
  });
  const unit = byCustomer ? 'pelanggan' : 'faktur';
  model.number = `${docs.length} ${unit} sesuai filter`;
  const strip = model.blocks[0].cells;
  strip[0] = { label: 'JUMLAH ' + unit.toUpperCase(), value: `${docs.length} ${unit}` };
  strip[1] = { label: 'POSISI PIUTANG', value: 'Per ' + formatDate(TODAY) };
  return { ...model, section: 'Penjualan', moneyWidth: byCustomer ? 82 : 78 };
}

export function salesListModel({ kind, documents: docs, contactsById }) {
  if (kind === 'receivableCustomer' || kind === 'receivableInvoice') {
    return receivableList(docs, contactsById, kind === 'receivableCustomer');
  }
  const { title, headline } = lists[kind];
  const columns = listColumns(kind, contactsById);
  const rows = docs.map((doc) => {
    const amounts = kind === 'payment' || kind === 'return' ? null : computeTotals(doc);
    return columns.map(([, , get]) => get(doc, amounts));
  });
  // Baris batal tetap terlihat untuk audit, tetapi tidak menambah total.
  const included = rows.filter((_, i) => {
    const doc = docs[i];
    if (kind === 'return') return ['issued', 'completed'].includes(returnStatus(doc));
    if (kind === 'order') return orderStatus(doc) !== 'cancelled';
    if (kind === 'quote') return quoteBadge(doc) !== 'cancelled';
    return !doc.cancelledAt;
  });
  const totals = columns.map(([, , , fmt], i) => fmt === 'rp' ? included.reduce((sum, row) => sum + row[i], 0) : '');
  const label = kind === 'return' ? 'Total terbit dan selesai'
    : included.length === rows.length ? 'Total' : 'Total tanpa pembatalan';
  const foot = [[label, ...totals.slice(1)]];
  const headAt = columns.findIndex(([label]) => label === headline);
  const model = documentListModel({ title, docs, columns, rows, foot, headAt, headTitle: kind === 'return' ? 'TOTAL TERBIT DAN SELESAI' : 'TOTAL ' + headline, totals });
  return { ...model, section: 'Penjualan', moneyWidth: kind === 'invoice' ? 68 : 86 };
}

export function exportSalesList(props, format) {
  if (!props.documents.length) return;
  const model = salesListModel(props);
  const filename = model.filename + '.' + format;
  if (format === 'pdf') saveBlob(purchaseListPdf(model), filename);
  else if (format === 'csv') downloadCsv(filename, toCsv(model));
  else downloadXlsx(filename, toXlsx(model));
}
