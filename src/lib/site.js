// Site yang sedang dibuka. "Demo Site" berisi data contoh, "Site Baru" mulai dari kosong. Data tiap site
// disimpan terpisah di browser, jadi berpindah site tidak mengubah isi site lainnya.
// Bagan akun, pajak, syarat dan metode pembayaran, serta penomoran adalah bawaan aplikasi, jadi ada di keduanya.
const KEY = 'proapps.site.v1';
export const SITES = [{ value: 'demo', label: 'Demo Site' }, { value: 'baru', label: 'Site Baru' }];

const read = () => {
  try {
    const saved = localStorage.getItem(KEY);
    return SITES.some((s) => s.value === saved) ? saved : 'demo';
  } catch {
    return 'demo';
  }
};
// Dibaca sekali saat halaman dimuat: tab yang sudah terbuka tetap di site-nya sampai dimuat ulang.
export const SITE = read();
export const siteName = SITES.find((s) => s.value === SITE).label;
export const isNewSite = SITE === 'baru';
/** Kunci penyimpanan milik site ini. Demo Site memakai kunci lama supaya datanya tidak hilang. */
export const siteKey = (key) => (isNewSite ? `${key}@${SITE}` : key);
/** Data contoh hanya ada di Demo Site. */
export const demoOnly = (list) => (isNewSite ? [] : list);

export function openSite(value) {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    return;
  }
  // Tetap di menu yang sama, tapi bukan di rincian dokumennya karena dokumen itu milik site lain.
  window.location.hash = window.location.hash.slice(1).split('/')[0];
  window.location.reload();
}
