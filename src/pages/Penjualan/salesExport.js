import { saveBlob } from '@/lib/pdf.js';
import { salesPdfBlob } from './salesItemPdf.js';
import { exportDate } from '../Pembelian/utils.js';
import { ORDER_STATUS, orderStatus } from './orders.js';
import { QUOTE_STATUS, quoteBadge } from './quotes.js';
import { downloadXlsx } from '@/lib/xlsx.js';
import { downloadCsv } from '@/pages/Kontak/utils.js';
import { toCsv, toXlsx } from '../Pembelian/purchaseSheet.js';
import { paymentTerms, products } from './data.js';
import { DOC } from './docTypes.js';
import { withholdingType } from './journal.js';
import { accountLabelOf, cashReceived, withheld } from './payments.js';
import { availableCredit, creditPart, deductPart, netUnitPrice, reasonLabel, RETURN_STATUS, returnStatus, settlementLabel } from './returns.js';
import { badgeOf, computeTotals, formatDate, lineAmount, STATUS, taxLabel } from './utils.js';

const itemName = (item) => products.find((p) => p.id === item.productId)?.name || item.description || '-';
const taxes = (rows) => rows.map((t) => [t.label, t.effect === 'add' ? t.amount : -t.amount]);
const note = (name, value) => value ? [{ type: 'note', text: name + '\n' + value }] : [];
const totals = (right, title, amount) => ({ type: 'totals', left: [], right, band: [title, amount] });
const column = (label, span, fmt) => ({ label, span, fmt });
const items = (rows, isReturn = false) => ({
  type: 'table', head: 'fill',
  cols: [
    column('NO', 1), { ...column('BARANG ATAU JASA', 8), subLabel: 'DESKRIPSI' },
    column('JUMLAH', 2, 'qty'), column(isReturn ? 'HARGA NETO' : 'HARGA SATUAN', 5, 'rp'),
    column('PAJAK', 3), column('JUMLAH HARGA', 5, 'rp'),
  ],
  rows,
});
function itemRow(item, index, qty, price, amount) {
  const name = itemName(item);
  return [index + 1, { v: name, sub: item.description !== name ? item.description : '' }, qty, price, taxLabel(item.tax) || 'Tanpa pajak', amount];
}
const customerPanel = (customer, rows = []) => ({
  label: 'PELANGGAN', title: customer?.name || '-', rows: [['Email', customer?.email], ...rows],
});
function documentModel(title, number, subtitle, cells, panels, blocks) {
  return {
    title, number, subtitle, sheet: title, orientation: 'landscape', exportedAt: exportDate(),
    blocks: [{ type: 'strip', cells }, { type: 'panels', panels }, ...blocks],
  };
}

function salesModel(sale, customer, doc, status) {
  const t = computeTotals(sale);
  const term = paymentTerms.find((p) => p.value === sale.term)?.label;
  const subtitle = { quote: 'Penawaran kepada pelanggan', order: 'Pesanan pelanggan', invoice: 'Tagihan pelanggan' };
  const breakdown = [
    ['Subtotal', t.subtotal],
    ...(t.discount ? [['Diskon', -t.discount]] : []),
    ...taxes(t.taxRows),
    ...(t.withholding ? [['Potongan (PPh)', -t.withholding]] : []),
  ];
  if (doc.pdf.showBalance) {
    breakdown.push([doc.pdf.totalLabel, t.total]);
    if (t.returned) breakdown.push(['Potongan retur', -t.returned]);
    if (t.paid) breakdown.push(['Sudah dibayar', -t.paid]);
    if (sale.cancelledAt) breakdown.push(['Pembatalan', -Math.max(0, t.billed - t.paid)]);
  }
  return documentModel(doc.pdf.heading, sale.number, subtitle[doc.kind], [
    { label: (doc.pdfDateLabel || 'Tanggal faktur').toUpperCase(), value: formatDate(sale.date) },
    { label: (doc.pdfDueLabel || 'Jatuh tempo').toUpperCase(), value: formatDate(sale.dueDate) },
    ...(term ? [{ label: 'TERMIN PEMBAYARAN', value: term }] : []),
    { label: 'STATUS', value: status },
  ], [customerPanel(customer, [['Unit / Tower', sale.unit], ['No. faktur pajak', sale.taxInvoiceNumber]])], [
    ...note('Referensi pelanggan', sale.ref),
    ...note(doc.fields.billing, doc.fields.billing && sale.billingAddress),
    items(sale.items.map((item, i) => itemRow(item, i, item.qty, item.price, lineAmount(item)))),
    totals(breakdown, doc.pdf.showBalance ? 'Sisa tagihan' : doc.pdf.totalLabel, doc.pdf.showBalance ? t.balance : t.total),
    ...(sale.taxInclusive ? [{ type: 'note', tone: 'hint', text: 'Harga satuan sudah termasuk pajak.' }] : []),
    ...note(doc.fields.terms, doc.fields.terms && sale.terms),
    ...note('Pesan', sale.message),
  ]);
}

function paymentModel(p, customer) {
  const status = p.cancelledAt ? 'DIBATALKAN' : p.fromCredit ? 'KREDIT DIGUNAKAN' : 'DITERIMA';
  const number = p.number || p.saleNumber + ' / ' + (p.index + 1);
  const amount = withheld(p);
  return documentModel('PEMBAYARAN MASUK', number, 'Pembayaran pelanggan', [
    { label: 'TANGGAL PEMBAYARAN', value: formatDate(p.date) },
    { label: 'FAKTUR', value: p.saleNumber },
    { label: 'STATUS', value: status },
  ], [
    customerPanel(customer),
    { label: 'CARA PEMBAYARAN', title: p.fromCredit ? 'Kredit pelanggan' : p.method || '-',
      rows: [['Setor ke akun', p.fromCredit ? 'Tanpa setoran kas' : accountLabelOf(p.account)]] },
  ], [
    ...note('Tag', p.tags?.join(', ')), ...note('Bukti', p.proofs?.join(', ')),
    totals([
      ['Jumlah pembayaran', p.amount],
      ...(amount ? [[withholdingType(p.withholdingType)?.label || 'Potongan pajak', -amount]] : []),
      ...(p.cancelledAt ? [['Pembatalan', -p.amount]] : p.fromCredit ? [['Dari kredit pelanggan', -p.amount]] : []),
    ], 'Kas masuk', cashReceived(p)),
    ...note('Catatan', p.memo), ...note('Alasan pembatalan', p.cancelReason),
  ]);
}

function returnModel(ret, customer, sale) {
  const status = returnStatus(ret);
  const credit = creditPart(ret);
  const deduction = deductPart(ret);
  const lines = ret.lines.map((line, i) => {
    const item = sale?.items?.[line.index];
    if (!item) return [i + 1, 'Item sumber tidak tersedia', line.qty, '', '', ''];
    const price = netUnitPrice(sale, item);
    return itemRow(item, i, line.qty, price, Math.round(price * line.qty));
  });
  const settlement = deduction && credit ? 'Potong tagihan dan kredit pelanggan' : settlementLabel(ret.settlement);
  const applied = status === 'issued' || status === 'completed';
  return documentModel('RETUR PENJUALAN', ret.number, 'Retur pelanggan', [
    { label: 'TANGGAL', value: formatDate(ret.date) },
    { label: 'STATUS', value: RETURN_STATUS[status].label },
    { label: 'FAKTUR SUMBER', value: ret.invoiceNumber || sale?.number || '-' },
  ], [customerPanel(customer), { label: 'PENYELESAIAN', title: settlement, rows: [] }], [
    ...note('Alasan retur', reasonLabel(ret.reason)),
    items(lines, true),
    totals([
      ['Subtotal retur', ret.subtotal],
      ...(ret.taxRows?.length ? taxes(ret.taxRows) : ret.tax ? [['Koreksi pajak', ret.tax]] : []),
    ], 'Total retur', ret.total),
    ...(applied ? [{ type: 'totals', title: 'RINCIAN PENYELESAIAN', left: [], right: [
      ['Potongan tagihan', deduction], ['Kredit pelanggan', credit],
      ...(credit ? [['Kredit digunakan', ret.creditUsed || 0], ['Refund diajukan', ret.refundPending || 0],
        ['Refund dibayar', ret.refunded || 0], ['Kredit tersedia', availableCredit(ret)]] : []),
    ] }] : []),
    ...note('Catatan', ret.note), ...note('Alasan penolakan', ret.rejectionReason), ...note('Alasan pembatalan', ret.cancelReason),
  ]);
}

export function salesDocument({ kind, record, customer, status, sale }) {
  if (kind === 'payment') return paymentModel(record, customer);
  if (kind === 'return') return returnModel(record, customer, sale);
  if (kind === 'quote') status ??= QUOTE_STATUS[quoteBadge(record)].label;
  if (kind === 'order') status ??= ORDER_STATUS[orderStatus(record)].label;
  return salesModel(record, customer, DOC[kind], status ?? STATUS[badgeOf(record)].label);
}

export function exportSalesDocument(props, format) {
  const model = salesDocument(props);
  const filename = model.number.replace(/[\\/:*?"<>|\s]+/g, '-');
  if (format === 'pdf') saveBlob(salesPdfBlob(model), filename + '.pdf');
  else if (format === 'csv') downloadCsv(filename + '.csv', toCsv(model));
  else downloadXlsx(filename + '.xlsx', toXlsx(model));
}
