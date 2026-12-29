// Penomoran Dokumen (menu Pengaturan). Format aktif menggantikan pola nomor bawaan jenis dokumennya:
// prefix + nomor urut 5 digit + suffix. Penghitungnya terus naik, tidak mengulang tiap bulan.
// Jenis tanpa format aktif tetap memakai pola bawaan di modulnya masing-masing.
export const DOC_TYPES = [
  { group: 'Umum', items: [
    { value: 'invoice', label: 'Faktur penjualan', hint: 'PRO/INV/' },
    { value: 'journal', label: 'Transaksi jurnal', hint: 'JU/' },
  ] },
  { group: 'Penjualan', items: [
    { value: 'quote', label: 'Penawaran penjualan', hint: 'PNW/' },
    { value: 'order', label: 'Pesanan penjualan', hint: 'SO/' },
    { value: 'salesReturn', label: 'Retur penjualan', hint: 'PRO/RTR/' },
  ] },
  { group: 'Pembelian', items: [
    { value: 'FPPBJ', label: 'Permintaan pembelian (FPPBJ)', hint: 'FPPBJ/' },
    { value: 'PO', label: 'Purchase order (PO)', hint: 'PO/' },
    { value: 'SPK', label: 'Surat perintah kerja (SPK)', hint: 'SPK/' },
    { value: 'FPB', label: 'Penerimaan barang (FPB)', hint: 'FPB/' },
    { value: 'BAPP', label: 'Berita acara penerimaan jasa (BAPP)', hint: 'BAPP/' },
    { value: 'FKT', label: 'Faktur vendor', hint: 'FKT/' },
    { value: 'PR', label: 'Payment request', hint: 'PR/' },
    { value: 'PV', label: 'Payment voucher (PV)', hint: 'PV/' },
    { value: 'RTR', label: 'Retur pembelian', hint: 'RTR/' },
  ] },
  { group: 'Stok dan gudang', items: [
    { value: 'stockOpening', label: 'Stok awal', hint: 'SA/' },
    { value: 'stockTransfer', label: 'Perpindahan stok', hint: 'PDH/' },
    { value: 'stockOpname', label: 'Stok opname', hint: 'SO/' },
  ] },
];
export const docType = (value) => DOC_TYPES.flatMap((g) => g.items).find((t) => t.value === value);

// Pembuat nomor adalah fungsi biasa di banyak modul, jadi format aktifnya disalin ke sini oleh
// store setiap kali pengaturan berubah (sama seperti syncLegacyViews di Produk).
let active = new Map();
export const syncNumberFormats = (formats = []) => {
  active = new Map(formats.filter((f) => f.active).map((f) => [f.type, f]));
};

export const previewNumber = ({ prefix, suffix = '' }, n) => `${prefix}${String(n).padStart(5, '0')}${suffix}`;

/** Nomor berikutnya untuk satu format: melanjutkan nomor tertinggi yang sudah dipakai. */
export function nextFromFormat(format, docs = []) {
  const { prefix, suffix = '', start } = format;
  const used = docs.reduce((max, d) => {
    const no = d.number ?? d.no ?? '';
    if (!no.startsWith(prefix) || !no.endsWith(suffix)) return max;
    const middle = no.slice(prefix.length, no.length - suffix.length);
    return /^\d{5,}$/.test(middle) ? Math.max(max, Number(middle)) : max;
  }, 0);
  return previewNumber(format, Math.max(start, used + 1));
}

/** Null bila jenis ini tidak punya format aktif, sehingga pemanggil memakai pola bawaannya. */
export const customNumber = (type, docs) => (active.has(type) ? nextFromFormat(active.get(type), docs) : null);
