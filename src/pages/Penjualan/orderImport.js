// Impor Excel untuk Pesanan Penjualan. Kolom dan aturan yang sama dengan faktur ada di saleImport.js.
import { exampleDate } from '@/lib/today.js';
import { defaultWarehouseId, warehouseOptions } from '@/pages/Gudang/data.js';
import { formatAddress } from '@/pages/Kontak/utils.js';
import { keyOf } from '@/lib/importSheet.js';
import { lockedMessage, periodLocked } from './data.js';
import { initialOrder } from './orders.js';
import { refField, saleImport, termField, termOf, termsField } from './saleImport.js';

export function orderImport({ orders, contacts, warehouses, companySettings }) {
  const stores = warehouseOptions(warehouses);
  const main = defaultWarehouseId(warehouses);
  return saleImport({
    word: 'pesanan',
    code: 'SO',
    title: 'Impor Pesanan',
    file: 'template-impor-pesanan-penjualan.xlsx',
    noun: 'Pesanan Penjualan',
    sheet: 'Template Pesanan',
    idPrefix: 'so',
    taken: new Set(orders.map((o) => keyOf(o.number))),
    contacts,
    companySettings,
    dateLabel: 'Tanggal Pesanan',
    dateRule: 'Tanggal di periode yang sudah ditutup ditolak.',
    general: (once) => [
      { key: 'due', label: 'Target Selesai', hint: 'DD/MM/YYYY', width: 24, required: true, date: true, rule: `Tidak boleh sebelum Tanggal Pesanan. ${once}`, example: exampleDate(14) },
      termField('Kosong berarti memakai termin pelanggan.', once),
      { key: 'warehouse', label: 'Gudang Asal', width: 32, byCode: true, options: stores.map((w) => w.label), ref: { sheet: 'Referensi Gudang', label: 'Gudang Asal' }, unknown: 'tidak ada di lembar Referensi Gudang', rule: `Gudang tempat barang dikeluarkan. Kosong berarti gudang utama. ${once}`, example: stores[0]?.label },
      refField(once),
      { key: 'address', label: 'Alamat / Catatan Pengiriman', width: 36, max: 500, rule: `Kosong berarti memakai alamat penagihan di Kontak. ${once}`, example: 'Jl. TB Simatupang No. 21' },
    ],
    extras: (once) => [termsField(once)],
    status: ['Menunggu Konfirmasi', 'Draf'],
    statusRule: 'Kosong berarti Menunggu Konfirmasi.',
    verify({ s, errors }) {
      if (periodLocked(s.date)) errors.push(lockedMessage(s.date));
      if (s.date && s.due && s.due < s.date) errors.push('Target Selesai tidak boleh sebelum Tanggal Pesanan');
    },
    detail: (s, customer, common) => ({
      ...initialOrder(),
      ...common,
      items: common.items.map((it) => ({ ...it, invoicedQty: 0 })),
      dueDate: s.due,
      term: termOf(s, customer),
      warehouseId: stores.find((w) => w.label === s.warehouse)?.value ?? main,
      billingAddress: s.address || formatAddress(customer.billing),
      terms: s.terms,
    }),
  });
}
