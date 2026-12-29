// Retur yang mendasari PR refund perlu tetap tersedia setelah halaman dimuat ulang.
import { siteKey } from '@/lib/site.js';

const key = siteKey('proapps.penjualan.kredit.v1');
export function loadCreditSales() {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(data?.sales) && Array.isArray(data?.salesReturns)) return data;
  } catch {
    /* gunakan data awal */
  }
  return null;
}
export function saveCreditSales(sales, salesReturns) {
  try {
    if (salesReturns.length || sales.some((s) => s.opening) || loadCreditSales())
      localStorage.setItem(key, JSON.stringify({ sales, salesReturns }));
  } catch {
    /* penyimpanan browser dibatasi */
  }
}
