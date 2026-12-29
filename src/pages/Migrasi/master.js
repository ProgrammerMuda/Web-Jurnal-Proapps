// Data master yang sudah ada di Jurnal ProApps, dalam bentuk baris yang sama dengan hasil baca file.
// Hanya dibaca di sini; yang memasukkan hasil migrasi adalah apply.js. Akun dibaca langsung dari pages/DaftarAkun/accounts.js.
import { contactTypes } from '@/pages/Kontak/data.js';
import { categoryName, unitName } from '@/pages/Produk/catalog.js';
import { computeTotals } from '@/pages/Penjualan/utils.js';
import { isExpense } from '@/pages/Pembelian/utils.js';

const billRows = (d, keep) => (d.pb?.invoices ?? []).filter((i) => !i.cancelled && i.vendorNo && keep(i)).map((i) => ({
  number: i.vendorNo, customer: i.migration?.party ?? i.recipientSnapshot?.name ?? d.pb.vendors?.find((v) => v.id === i.vendorId)?.name, date: i.date, ...(i.migration && { total: i.lines[0].price }),
}));

let data = null;
let rows = {};
/** Dipanggil halaman Migrasi dan Arsip sebelum menghitung apa pun. */
export function setMaster(next) {
  const same = data && ['contacts', 'products', 'productCategories', 'productUnits', 'warehouses', 'sales', 'pb', 'aset', 'journals'].every((k) => data[k] === next[k]);
  data = next;
  if (!same) rows = {};
}
/** Data ProApps terbaru, untuk memeriksa gudang dan transaksi stok. */
export const appData = () => data;
const READ = {
  kontak: (d) => d.contacts.filter((c) => !c.archived).map((c) => ({
    name: c.displayName, type: c.types.map((t) => contactTypes.find((x) => x.value === t)?.label ?? t).join(', '), company: c.company, email: c.email,
    phone: c.mobile || c.phone, address: [c.billing?.address, c.billing?.city, c.billing?.province, c.billing?.zip].filter(Boolean).join(', '), npwp: c.npwp,
  })),
  produk: (d) => d.products.filter((p) => !p.archived).map((p) => ({
    name: p.name, sku: p.sku, category: categoryName(d.productCategories, p.categoryId), unit: unitName(d.productUnits, p.saleUnitId ?? p.baseUnitId), price: p.sellable ? p.salePrice : null, sellable: p.sellable,
    id: p.id, tracked: p.migration && !p.tracked ? undefined : p.tracked, stockUnit: unitName(d.productUnits, p.baseUnitId),
  })),
  kategori: (d) => d.productCategories.map(({ name, description }) => ({ name, description })),
  satuan: (d) => d.productUnits.map(({ name, description }) => ({ name, description })),
  // Transaksi yang sudah ada, supaya tidak masuk dua kali. Hanya kolom yang pasti ada yang dibandingkan.
  faktur: (d) => (d.sales ?? []).filter((s) => !s.draft && !s.cancelledAt).flatMap((s) => {
    const name = d.contacts.find((c) => c.id === s.customerId)?.displayName;
    return (s.migration?.sources ?? [{ number: s.number, contact: s.migration?.party ?? name, date: s.date, total: computeTotals(s).total }]).map(({ number, contact, date, total }) => ({ number, customer: contact, date, total }));
  }),
  pembelian: (d) => billRows(d, (i) => !isExpense(i)),
  biaya: (d) => billRows(d, isExpense),
  aset: (d) => (d.aset?.assets ?? []).map((a) => ({ name: a.name, acquired: a.acqDate, cost: a.cost })),
  jurnal: (d) => (d.journals ?? []).filter((j) => j.migration && !j.voidedAt).map((j) => ({ group: j.migration.group, date: j.date })),
  gudang: (d) => d.warehouses.map(({ id, name, code, address }) => ({ id, name, code, address })),
};
/** Baris data ProApps untuk satu jenis data master; kosong untuk jenis lain. */
export function masterRows(kind) {
  if (!data || !READ[kind]) return [];
  rows[kind] ??= READ[kind](data).map((v) => ({ app: true, v, s: {} }));
  return rows[kind];
}
