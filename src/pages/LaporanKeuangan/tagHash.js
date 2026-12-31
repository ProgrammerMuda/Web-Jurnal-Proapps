// Tag yang dipilih di laporan disimpan di alamat halaman (`&tag=IPL&tag=Sewa`), supaya ikut
// terbawa ke detail akun dan tetap terpasang saat kembali ke laporannya.
export const NO_TAG = '__tanpa_tag__';

const read = () => {
  const [path, query] = window.location.hash.split('?');
  return [path, new URLSearchParams(query ?? '')];
};

export const hashTags = () => read()[1].getAll('tag');

/** Tag halaman ini sebagai potongan alamat, untuk ditempel ke tautan rincian. */
export const tagQuery = () => hashTags().map((t) => `&tag=${encodeURIComponent(t)}`).join('');

export function saveHashTags(tags) {
  const [path, params] = read();
  params.delete('tag');
  tags.forEach((t) => params.append('tag', t));
  const query = params.toString();
  // replaceState: menyaring tidak menambah riwayat dan tidak memasang ulang halaman.
  window.history.replaceState(window.history.state, '', path + (query ? `?${query}` : ''));
}
