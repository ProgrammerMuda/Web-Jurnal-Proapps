// Rute menu Aset Tetap (disimpan di hash):
// #aset                       daftar aset (tab aktif)
// #aset/tab/<tab>             tab daftar: aktif | menunggu | lunas | dilepas | ba
// #aset/new                   catat aset baru
// #aset/item/<id>             detail aset
// #aset/item/<id>/aktifkan    aktifkan aset (atur akun & penyusutan)
// #aset/ba/new?aset=<id>      ajukan berita acara
// #aset/ba/<id>               detail berita acara
export const asetTabs = [
  { value: 'aktif', label: 'Aktif' },
  { value: 'menunggu', label: 'Menunggu aktivasi' },
  { value: 'lunas', label: 'Habis disusutkan' },
  { value: 'dilepas', label: 'Dilepas' },
  { value: 'ba', label: 'Berita acara' },
];
const tabKeys = asetTabs.map((t) => t.value);

export function parseHash(h) {
  const [path, query = ''] = h.replace(/^#/, '').split('?');
  const [, a, b, c] = path.split('/');
  const q = new URLSearchParams(query);
  if (a === 'new') return { tab: 'aktif', view: { name: 'new' } };
  if (a === 'item' && b && c === 'ubah') return { tab: 'aktif', view: { name: 'edit', id: b } };
  if (a === 'item' && b && c === 'aktifkan') return { tab: 'menunggu', view: { name: 'activate', id: b } };
  if (a === 'item' && b) return { tab: 'aktif', view: { name: 'detail', id: b } };
  if (a === 'ba' && b === 'new') return { tab: 'ba', view: { name: 'ba-new', assetId: q.get('aset'), kind: q.get('jenis') === 'mutasi' ? 'mutasi' : 'lepas' } };
  if (a === 'ba' && b) return { tab: 'ba', view: { name: 'ba', id: b } };
  if (a === 'tab' && tabKeys.includes(b)) return { tab: b, view: { name: 'home' } };
  return { tab: 'aktif', view: { name: 'home' } };
}

export function formatHash(v) {
  switch (v.name) {
    case 'tab':
      return v.tab === 'aktif' ? '#aset' : `#aset/tab/${v.tab}`;
    case 'new':
      return '#aset/new';
    case 'detail':
      return `#aset/item/${v.id}`;
    case 'edit':
      return `#aset/item/${v.id}/ubah`;
    case 'activate':
      return `#aset/item/${v.id}/aktifkan`;
    case 'ba-new': {
      const q = new URLSearchParams();
      if (v.assetId) q.set('aset', v.assetId);
      if (v.kind === 'mutasi') q.set('jenis', 'mutasi');
      return `#aset/ba/new${q.size ? `?${q}` : ''}`;
    }
    case 'ba':
      return `#aset/ba/${v.id}`;
    default:
      return '#aset';
  }
}

// Sidebar hanya punya satu menu Aset Tetap; semua tab dan halaman detail menyalakan menu itu.
export const asetNavKey = () => 'aset';
export function asetTitle(hash) {
  const { view, tab } = parseHash(hash);
  if (view.name === 'new') return 'Catat Aset';
  if (view.name === 'activate') return 'Aktifkan Aset';
  if (view.name === 'detail') return 'Detail Aset';
  if (view.name === 'ba-new') return view.kind === 'mutasi' ? 'Pindah Lokasi / PIC' : 'Ajukan Pelepasan Aset';
  if (view.name === 'edit') return 'Ubah Aset';
  if (view.name === 'ba') return 'Berita Acara Aset';
  return tab === 'ba' ? 'Berita Acara Aset' : 'Aset Tetap';
}
