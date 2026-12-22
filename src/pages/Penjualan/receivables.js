// Piutang usaha: satu sumber angka untuk halaman Piutang, Ringkasan Penjualan, dan Ringkasan
// beranda. Piutang tidak disimpan — ia diturunkan dari faktur (sisa tagihan) supaya tidak ada
// dua sumber kebenaran. Umur dihitung dari tanggal jatuh tempo ke TODAY.
import { fromAccounts, parentCodes } from '@/pages/DaftarAkun/accounts.js';
import { accountBalances, accountFamily, buildLedger } from '@/pages/LaporanKeuangan/ledger.js';
import { TODAY } from './data.js';
import { PIUTANG_UMUM } from './journal.js';
import { orderStatus, orderValueSplit } from './orders.js';
import { customerCredit } from './returns.js';
import { addDays, computeTotals, rupiahShort, statusOf } from './utils.js';

import { BUCKETS, bucketOf, daysLate } from '@/lib/aging.js';
export { BUCKETS, bucketOf, daysLate };

// Faktur yang masih menagih: sudah terbit, tidak batal, dan sisanya di atas nol (keputusan #3).
// Faktur yang diretur sebagai kredit tetap ikut bila sisanya belum tertutup.
export const isOpenSale = (sale) =>
  !['draft', 'cancelled'].includes(statusOf(sale)) && computeTotals(sale).balance > 0;

// Satu baris per faktur terbuka, lengkap dengan angka yang dipakai tabel dan kartu.
export function openSales(sales) {
  return sales.filter(isOpenSale).map((sale) => {
    const t = computeTotals(sale);
    const late = daysLate(sale.dueDate);
    return {
      sale,
      id: sale.id,
      customerId: sale.customerId,
      total: t.billed,
      paid: t.paid,
      balance: t.balance,
      late,
      bucket: bucketOf(late).key,
      future: sale.date > TODAY,
    };
  });
}

const sumBy = (list, f) => list.reduce((n, x) => n + f(x), 0);

// Saringan umur untuk kartu, legend, dan band filter.
export const AGE_FILTERS = [
  { value: 'all', label: 'Semua umur', match: () => true },
  { value: 'overdue', label: 'Lewat jatuh tempo', match: (r) => r.late > 0 },
  { value: 'soon', label: 'Jatuh tempo ≤ 7 hari', match: (r) => r.late <= 0 && r.sale.dueDate <= addDays(TODAY, 7) },
  // Faktur bertanggal setelah hari ini belum masuk umur (sama dengan laporan Umur Piutang).
  ...BUCKETS.map((b) => ({ value: b.key, label: b.label, match: (r) => r.bucket === b.key && !r.future })),
];

// Catatan kartu umur: faktur bertanggal ke depan dihitung di total piutang, tetapi belum punya umur.
export const futureNote = (rows) => {
  const f = rows.filter((r) => r.future);
  return f.length ? `${f.length} faktur bertanggal setelah hari ini (${rupiahShort(sumBy(f, (r) => r.balance))}) belum masuk umur.` : null;
};

// Ringkasan angka kartu: total, lewat jatuh tempo, jatuh tempo 7 hari, dan umur per kelompok.
export function receivableSummary(rows) {
  const total = sumBy(rows, (r) => r.balance);
  const late = rows.filter((r) => r.late > 0);
  const soon = rows.filter(AGE_FILTERS.find((f) => f.value === 'soon').match);
  const buckets = BUCKETS.map((b) => {
    const isi = rows.filter((r) => r.bucket === b.key);
    return { ...b, value: sumBy(isi, (r) => r.balance), count: isi.length };
  });
  return {
    total,
    count: rows.length,
    customers: new Set(rows.map((r) => r.customerId)).size,
    late: { value: sumBy(late, (r) => r.balance), count: late.length, oldest: Math.max(0, ...late.map((r) => r.late)) },
    soon: { value: sumBy(soon, (r) => r.balance), count: soon.length },
    future: rows.filter((r) => r.future),
    buckets,
  };
}

// Rekap per pelanggan: total, per kelompok umur, jumlah faktur, dan kredit yang tersedia.
export function byCustomer(rows, returns = []) {
  const map = new Map();
  rows.forEach((r) => {
    const c = map.get(r.customerId) ?? {
      customerId: r.customerId,
      count: 0,
      lateCount: 0,
      total: 0,
      oldest: 0,
      buckets: Object.fromEntries(BUCKETS.map((b) => [b.key, 0])),
      rows: [],
    };
    c.count += 1;
    c.total += r.balance;
    c.buckets[r.bucket] += r.balance;
    if (r.late > 0) c.lateCount += 1;
    c.oldest = Math.max(c.oldest, r.late);
    c.rows.push(r);
    map.set(r.customerId, c);
  });
  return [...map.values()]
    .map((c) => ({ ...c, credit: customerCredit(returns, c.customerId) }))
    .sort((a, b) => b.total - a.total);
}

// Total kredit pelanggan yang belum terpakai (akun 2-30008). Tidak mengurangi piutang (#5).
export const creditTotal = (returns, customerIds) =>
  sumBy(customerIds, (id) => customerCredit(returns, id));

// Pesanan pelanggan yang belum difakturkan penuh: tagihan yang akan datang, bukan piutang.
export function upcomingOrders(orders, customerId) {
  const list = orders.filter(
    (o) => o.customerId === customerId && ['sent', 'confirmed', 'partial'].includes(orderStatus(o)),
  );
  return { count: list.length, value: sumBy(list, (o) => orderValueSplit(o).remaining) };
}

// Akun piutang di buku besar: keluarga 1-10100 ditambah akun cadangan PIUTANG_UMUM. Hanya akun
// daun yang dijumlahkan, karena saldo akun induk sudah berisi saldo turunannya.
const isLeaf = (code) => !parentCodes.has(code);
export const RECEIVABLE_ACCOUNTS = fromAccounts(() => [...new Set([...accountFamily('1-10100'), PIUTANG_UMUM])].filter(isLeaf));

// Sisa satu faktur per tanggal asOf, memakai aturan yang sama dengan buku besar: hanya faktur,
// pembayaran, retur, dan pembatalan bertanggal <= asOf yang dihitung.
const dayOf = (iso) => (iso ? iso.slice(0, 10) : null);
export function balanceAsOf(sale, asOf = TODAY) {
  return saleAsOf(sale, asOf)?.balance ?? 0;
}

function saleAsOf(sale, asOf) {
  if (sale.draft || (sale.opening?.date ?? sale.date) > asOf || (sale.cancelledAt && dayOf(sale.cancelledAt) <= asOf)) return null;
  const { total } = computeTotals(sale);
  const dibayar = (sale.opening?.paid ?? 0) + sumBy(
    (sale.payments ?? []).filter((p) => p.date <= asOf && !(dayOf(p.cancelledAt) && dayOf(p.cancelledAt) <= asOf)),
    (p) => p.amount,
  );
  const dipotong = sumBy(
    (sale.returns ?? []).filter((r) => r.date <= asOf),
    (r) => r.deducted ?? (r.settlement === 'deduct' ? r.amount : 0),
  );
  return { total: total - dipotong, paid: dibayar, balance: total - dibayar - dipotong };
}

export function salesAgingRows(sales, asOf = TODAY) {
  return sales.flatMap((sale) => {
    const amounts = saleAsOf(sale, asOf);
    if (!amounts?.balance) return [];
    const late = daysLate(sale.dueDate, asOf);
    return [{ sale, id: sale.id, customerId: sale.customerId, ...amounts, late, bucket: bucketOf(late).key }];
  });
}

// Cek ke buku besar per tanggal. Total per faktur (hari ini, termasuk transaksi bertanggal ke
// depan) dikurangi pos rekonsiliasi = sisa faktur per asOf, yang harus sama dengan saldo akun piutang.
export function glCheck(data, rows, asOf = TODAY) {
  const saldo = accountBalances(buildLedger(data), asOf);
  const ledger = sumBy(RECEIVABLE_ACCOUNTS, (code) => saldo[code] ?? 0);
  const perFaktur = sumBy(rows, (r) => r.balance);
  const perTanggal = sumBy(data.sales, (s) => balanceAsOf(s, asOf));
  // Dokumen yang membuat kedua angka berbeda: faktur, pembayaran, retur, atau pembatalan
  // bertanggal setelah asOf.
  const masaDepan = data.sales.filter((s) => !s.draft && Math.round(balanceAsOf(s, asOf)) !== Math.round(s.cancelledAt ? 0 : computeTotals(s).balance));
  return {
    perFaktur,
    future: { count: masaDepan.length, value: perFaktur - perTanggal },
    perTanggal,
    ledger,
    diff: Math.round(perTanggal - ledger),
  };
}
