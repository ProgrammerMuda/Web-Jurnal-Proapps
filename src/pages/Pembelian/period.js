// Periode daftar dokumen Pembelian, disimpan di alamat halaman supaya tidak kembali ke bawaan
// setelah membuka dokumen. Aturan periodenya bersama Penjualan (SalesPeriod.jsx).
import { periodQuery } from '@/pages/Penjualan/SalesPeriod.jsx';
import { formatHash, parseHash } from './routes.js';

const tabHash = (tab, period) => {
  const query = periodQuery(period);
  return query ? `#pembelian/tab/${tab}${query}` : formatHash({ name: 'tab', tab });
};

const lastHash = {};
export const PURCHASE_ROUTE = {
  parse: parseHash,
  hash: tabHash,
  remember: (tab, hash) => { lastHash[tab] = hash; },
};

const open = (hash) => {
  window.location.hash = hash;
  window.scrollTo({ top: 0 });
};
export const openTab = (tab, period) => open(tabHash(tab, period));
// Tombol "Kembali" di rincian dokumen: ke daftar dengan periode terakhirnya.
export const openLastTab = (tab) => open(lastHash[tab] ?? tabHash(tab));
// Untuk tautan yang isinya lintas periode.
export const openAllDates = (tab) => openTab(tab, { preset: 'all' });
