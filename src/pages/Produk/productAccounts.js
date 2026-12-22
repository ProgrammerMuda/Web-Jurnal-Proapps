// Pilihan akun untuk produk, dipakai form produk dan impor Excel supaya aturannya sama.
import { accounts, fromAccounts, parentCodes } from '@/pages/DaftarAkun/accounts.js';

// Hanya akun paling bawah (bukan induk) yang boleh dipetakan ke produk.
const leafAccounts = fromAccounts(() => accounts.filter((a) => !parentCodes.has(a.code)));
const optionsOf = (filter) =>
  fromAccounts(() => leafAccounts.filter(filter).map((a) => ({ value: a.code, label: `${a.code} · ${a.name}` })));

export const revenueOptions = optionsOf((a) => a.normal === 'kredit');
export const receivableOptions = optionsOf((a) => a.normal === 'debit');
export const expenseOptions = optionsOf((a) => ['Beban', 'Harga Pokok Penjualan', 'Beban Lainnya'].includes(a.category) || a.normal === 'debit');
export const inventoryOptions = optionsOf((a) => a.category === 'Persediaan');
