import StatCards from '@/components/StatCards.jsx';
import { CheckCircle, ClipboardText, Clock, Invoice, ShoppingCart, Truck, Wallet, Warning } from '@/components/Icon.jsx';
import { hidesPrices } from './permissions.js';
import { fppbjStatus, invStatus, invTotals, purchaseInvoices, poStatus, prCancelledPo, receiptStatus, rupiah, sum } from './utils.js';

const card = (label, value, hint, icon, color) => ({ label, value, hint, icon, color });
const count = (statuses, key) => statuses.filter((status) => status === key).length;

// Kartu mengikuti periode daftarnya; status tiap dokumen tetap dihitung dari semua data.
function metrics(tab, pb, { has, range, label }) {
  const di = range ? ` · ${label}` : '';
  switch (tab) {
    case 'fppbj': {
      const statuses = pb.fppbj.filter(has).map((f) => fppbjStatus(f, pb.calc));
      return [
        card('Total permintaan', statuses.length, `Dokumen permintaan${di}`, ClipboardText, 'blue'),
        card('Menunggu verifikasi', count(statuses, 'diajukan'), 'Sudah diajukan oleh peminta', Clock, 'orange'),
        card('Menunggu pengadaan', count(statuses, 'diverifikasi'), 'Terverifikasi, belum masuk pengadaan', ShoppingCart, 'cyan'),
        card('Dalam pengadaan', count(statuses, 'dalam_pengadaan'), 'Pengadaan sedang diproses', ShoppingCart, 'blue'),
      ];
    }
    case 'orders': {
      const statuses = pb.pos.filter(has).map((p) => poStatus(p, pb.calc));
      return [
        card('Total pesanan', statuses.length, `PO barang dan SPK jasa${di}`, ShoppingCart, 'blue'),
        card('Menunggu penerimaan', count(statuses, 'menunggu'), 'Menunggu barang atau hasil pekerjaan', Truck, 'blue'),
        card('Diterima sebagian', count(statuses, 'sebagian'), 'Sebagian barang atau jasa sudah diterima', ClipboardText, 'orange'),
        card('Selesai', count(statuses, 'selesai'), 'Pesanan dengan status selesai', CheckCircle, 'green'),
      ];
    }
    case 'receipts': {
      const statuses = pb.receipts.filter(has).map((r) => receiptStatus(r, pb.invoices));
      return [
        card('Total penerimaan', statuses.length, `Dokumen FPB dan BAPP${di}`, Truck, 'blue'),
        card('Menunggu persetujuan', count(statuses, 'draf'), 'Penerimaan menunggu tanda tangan', Clock, 'orange'),
        card('Belum difaktur', count(statuses, 'belum_difaktur'), 'Masih ada item yang belum ditagih', Invoice, 'cyan'),
        card('Sudah difaktur', count(statuses, 'sudah_difaktur'), 'Penerimaan selesai ditagih', CheckCircle, 'green'),
      ];
    }
    case 'bills': {
      const bills = purchaseInvoices(pb.invoices).filter(has).map((invoice) => {
        const totals = invTotals(invoice, pb.calc);
        return { balance: totals.balance, status: invStatus(invoice, totals) };
      });
      const open = bills.filter((bill) => bill.balance > 0);
      const overdue = open.filter((bill) => bill.status === 'tempo');
      return [
        card('Total tagihan', bills.length, `Faktur vendor${di}`, Invoice, 'blue'),
        card('Belum lunas', open.length, 'Faktur dengan sisa hutang', Clock, 'orange'),
        card('Lewat jatuh tempo', overdue.length, 'Faktur lewat tempo dengan sisa hutang', Warning, 'red'),
        ...(hidesPrices(pb.role) ? [] : [
          card('Sisa hutang', rupiah(sum(open, (bill) => bill.balance)), `Saldo faktur belum lunas${di}`, Wallet, 'indigo'),
        ]),
      ];
    }
    case 'payments': {
      const prs = pb.prs.filter(has);
      const active = prs.filter((pr) => !prCancelledPo(pr, pb.calc)).map((pr) => pr.status);
      return [
        card('Total permintaan bayar', prs.length, `DP dan pelunasan${di}`, Wallet, 'blue'),
        card('Menunggu persetujuan', count(active, 'diajukan'), 'Permintaan menunggu tanda tangan', Clock, 'orange'),
        card('Menunggu voucher', count(active, 'disetujui'), 'Disetujui, menunggu Payment Voucher', ClipboardText, 'cyan'),
        card('Menunggu pembayaran', count(active, 'diproses'), 'Permintaan yang sedang diproses Finance', Wallet, 'indigo'),
      ];
    }
    default:
      return [];
  }
}

export default function ListStats({ tab, pb, period }) {
  const items = metrics(tab, pb, period);
  return items.length ? <StatCards items={items} /> : null;
}
