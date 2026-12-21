import { saveBlob } from '@/lib/pdf.js';
import { downloadXlsx } from '@/lib/xlsx.js';
import { downloadCsv, toCustomer } from '../Kontak/utils.js';
import { documentListModel } from '../Pembelian/purchaseDocs.js';
import { purchaseListPdf } from '../Pembelian/purchaseListPdf.js';
import { toCsv, toXlsx } from '../Pembelian/purchaseSheet.js';
import { ORDER_STATUS, orderStatus } from './orders.js';
import { QUOTE_STATUS, quoteBadge } from './quotes.js';
import { accountLabelOf, cashReceived, withheld } from './payments.js';
import { badgeOf, computeTotals, STATUS } from './utils.js';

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
  payment: { title: 'Pembayaran Masuk', headline: 'MASUK KAS' },
};

function listColumns(kind, contactsById) {
  const customer = ['PELANGGAN', 32, (d) => toCustomer(contactsById[d.customerId])?.name || '-'];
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

export function salesListModel({ kind, documents: docs, contactsById }) {
  const { title, headline } = lists[kind];
  const columns = listColumns(kind, contactsById);
  const rows = docs.map((doc) => {
    const amounts = kind === 'payment' ? null : computeTotals(doc);
    return columns.map(([, , get]) => get(doc, amounts));
  });
  // Baris batal tetap terlihat untuk audit, tetapi tidak menambah total.
  const included = rows.filter((_, i) => {
    const doc = docs[i];
    if (kind === 'order') return orderStatus(doc) !== 'cancelled';
    if (kind === 'quote') return quoteBadge(doc) !== 'cancelled';
    return !doc.cancelledAt;
  });
  const totals = columns.map(([, , , fmt], i) => fmt === 'rp' ? included.reduce((sum, row) => sum + row[i], 0) : '');
  const foot = [[included.length === rows.length ? 'Total' : 'Total tanpa pembatalan', ...totals.slice(1)]];
  const headAt = columns.findIndex(([label]) => label === headline);
  const model = documentListModel({ title, docs, columns, rows, foot, headAt, headTitle: 'TOTAL ' + headline, totals });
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
