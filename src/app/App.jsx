import { useToday } from '@/lib/today.js';
import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { lazy, Suspense, useEffect, useState } from 'react';
import { theme } from '@/theme/theme.js';
import { IconProvider } from '@/components/Icon.jsx';
import AppLayout from '@/components/layout/AppLayout.jsx';
import UpdateWatcher from '@/components/UpdateWatcher.jsx';
import { DataProvider } from '@/lib/store.jsx';
import Ringkasan from '@/pages/Ringkasan/Ringkasan.jsx';
import LaporanKeuangan from '@/pages/LaporanKeuangan/LaporanKeuangan.jsx';
import Anggaran from '@/pages/Anggaran/Anggaran.jsx';
import DaftarAkun from '@/pages/DaftarAkun/DaftarAkun.jsx';
import Penjualan from '@/pages/Penjualan/Penjualan.jsx';
import Pembelian from '@/pages/Pembelian/Pembelian.jsx';
import { formatHash, pembelianNavKey, pembelianTitle } from '@/pages/Pembelian/routes.js';
import {
  formatHash as formatPenjualanHash,
  penjualanNavKey,
  penjualanTitle,
} from '@/pages/Penjualan/routes.js';
import Produk from '@/pages/Produk/Produk.jsx';
import {
  formatHash as formatProdukHash,
  produkNavKey,
  produkTitle,
} from '@/pages/Produk/routes.js';
import Gudang from '@/pages/Gudang/Gudang.jsx';
import {
  formatHash as formatGudangHash,
  gudangNavKey,
  gudangTitle,
} from '@/pages/Gudang/routes.js';
import Aset from '@/pages/Aset/Aset.jsx';
import { asetNavKey, asetTitle, formatHash as formatAsetHash } from '@/pages/Aset/routes.js';
import Kontak from '@/pages/Kontak/Kontak.jsx';
import KasBank from '@/pages/KasBank/KasBank.jsx';
import SyaratPembayaran from '@/pages/Pengaturan/SyaratPembayaran.jsx';
import MetodePembayaran from '@/pages/Pengaturan/MetodePembayaran.jsx';
import PenomoranDokumen from '@/pages/Pengaturan/PenomoranDokumen.jsx';
import TagTransaksi from '@/pages/Pengaturan/TagTransaksi.jsx';
import ParameterPajak from '@/pages/Pengaturan/ParameterPajak.jsx';
import PajakBiaya from '@/pages/Pengaturan/PajakBiaya.jsx';
import PemetaanArusKas from '@/pages/Pengaturan/PemetaanArusKas.jsx';
import AkunOpname from '@/pages/Pengaturan/AkunOpname.jsx';
import Migrasi from '@/pages/Migrasi/Migrasi.jsx';
import ArsipMekari from '@/pages/Migrasi/Arsip.jsx';
import SaldoAwal from '@/pages/SaldoAwal/SaldoAwal.jsx';
import PublicInvoice from '@/pages/Penjualan/PublicInvoice.jsx';

const Tim = lazy(() => import('@/pages/Tim/Tim.jsx'));

// Registry halaman prototype (belum memakai router; navigasi lewat state).
const pages = {
  ringkasan: { section: 'Utama', title: 'Ringkasan', Component: Ringkasan },
  laporan: { section: 'Utama', title: 'Laporan Keuangan', Component: LaporanKeuangan },
  anggaran: { section: 'Utama', title: 'Perencanaan Anggaran', Component: Anggaran },
  'kas-bank': { section: 'Transaksi', title: 'Kas & Bank', Component: KasBank },
  penjualan: { section: 'Transaksi', title: 'Penjualan', Component: Penjualan },
  pembelian: { section: 'Transaksi', title: 'Pembelian', Component: Pembelian },
  produk: { section: 'Operasional', title: 'Produk & Jasa', Component: Produk },
  gudang: { section: 'Operasional', title: 'Gudang', Component: Gudang },
  'daftar-akun': { section: 'Master Data', title: 'Daftar Akun', Component: DaftarAkun },
  'saldo-awal': { section: 'Master Data', title: 'Saldo Awal', Component: SaldoAwal },
  aset: { section: 'Master Data', title: 'Aset Tetap', Component: Aset },
  kontak: { section: 'Master Data', title: 'Kontak', Component: Kontak },
  'syarat-pembayaran': { section: 'Pengaturan', title: 'Syarat Pembayaran', Component: SyaratPembayaran },
  'parameter-pajak': { section: 'Transaksi & Dokumen', title: 'Parameter Pajak', Component: ParameterPajak },
  'metode-pembayaran': { section: 'Transaksi & Dokumen', title: 'Metode Pembayaran', Component: MetodePembayaran },
  'penomoran-dokumen': { section: 'Transaksi & Dokumen', title: 'Penomoran Dokumen', Component: PenomoranDokumen },
  'tag-transaksi': { section: 'Transaksi & Dokumen', title: 'Tag Transaksi', Component: TagTransaksi },
  'pajak-biaya': { section: 'Pengaturan', title: 'Biaya Perolehan', Component: PajakBiaya },
  'pemetaan-arus-kas': { section: 'Pengaturan', title: 'Pemetaan Arus Kas', Component: PemetaanArusKas },
  'akun-opname': { section: 'Pengaturan', title: 'Akun Selisih Opname', Component: AkunOpname },
  migrasi: { section: 'Pengaturan', title: 'Migrasi Data', Component: Migrasi },
  'arsip-mekari': { section: 'Pengaturan', title: 'Arsip Data Lama', Component: ArsipMekari },
};

export default function App() {
  // params: data opsional untuk halaman tujuan (mis. { saleId } untuk membuka rincian faktur).
  const pageFromHash = () => {
    const key = window.location.hash.slice(1).split('/')[0];
    return pages[key] ? key : 'ringkasan';
  };
  const [nav, setNav] = useState(() => ({ page: pageFromHash(), params: null, seq: 0 }));
  // Halaman yang terbuka digambar ulang saat hari berganti; isian yang sedang diketik tetap ada.
  useToday();
  const [hash, setHash] = useState(() => window.location.hash);

  // Tombol back/forward browser: ikuti segmen pertama hash.
  useEffect(() => {
    const onHash = () => {
      setHash(window.location.hash);
      setNav((n) => (pageFromHash() === n.page ? n : { page: pageFromHash(), params: null, seq: n.seq + 1 }));
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  // #invoice/<id>: faktur yang dibagikan ke pelanggan. Dibuka tanpa sidebar dan tanpa
  // menu aplikasi, karena yang membukanya bukan pengguna aplikasi ini.
  const publicInvoiceId = hash.startsWith('#invoice/') ? hash.slice('#invoice/'.length) : null;
  if (hash === '#tim' || new URLSearchParams(window.location.search).get('ruang') === 'tim') return <Suspense fallback={null}><Tim hash={hash} /></Suspense>;
  if (publicInvoiceId) {
    return (
      <MantineProvider theme={theme} defaultColorScheme="light">
        <IconProvider>
          <DataProvider>
            <PublicInvoice id={publicInvoiceId} />
          </DataProvider>
        </IconProvider>
      </MantineProvider>
    );
  }

  const { section, title: pageTitle, Component } = pages[nav.page];
  // Pembelian dan Penjualan punya submenu sidebar; menu & judul header mengikuti rute di hash.
  const isPembelian = nav.page === 'pembelian';
  const isPenjualan = nav.page === 'penjualan';
  const isProduk = nav.page === 'produk';
  const isGudang = nav.page === 'gudang';
  const isAset = nav.page === 'aset';
  const activeKey = isPembelian
    ? pembelianNavKey(hash)
    : isPenjualan
      ? penjualanNavKey(hash)
      : isProduk
        ? produkNavKey(hash)
        : isGudang
          ? gudangNavKey(hash)
          : isAset
            ? asetNavKey(hash)
            : nav.page === 'kas-bank'
              ? (hash.startsWith('#kas-bank/kecil') ? 'kas-bank:kecil' : 'kas-bank:akun')
              : nav.page;
  const title = isPembelian
    ? pembelianTitle(hash)
    : isPenjualan
      ? penjualanTitle(hash)
      : isProduk
        ? produkTitle(hash)
        : isGudang
          ? gudangTitle(hash)
          : isAset
            ? asetTitle(hash)
          : nav.page === 'kas-bank' && hash.startsWith('#kas-bank/transfer/new')
            ? 'Transfer Uang'
            : hash.startsWith('#daftar-akun/transaksi-baru')
              ? 'Tambah Transaksi Jurnal'
            : pageTitle;

  // Menu yang belum punya halaman diabaikan.
  const navigate = (key, params = null) => {
    if (key.startsWith('pembelian:')) {
      window.location.hash = formatHash({ name: 'tab', tab: key.split(':')[1] });
      window.scrollTo({ top: 0 });
      return;
    }
    if (key.startsWith('penjualan:')) {
      window.location.hash = formatPenjualanHash({ name: 'tab', tab: key.split(':')[1] });
      window.scrollTo({ top: 0 });
      return;
    }
    if (key.startsWith('produk:')) {
      window.location.hash = formatProdukHash({ name: 'tab', tab: key.split(':')[1] });
      // Pindah antar tab Persediaan tidak lewat setNav: halaman Produk sendiri yang
      // mendengarkan hashchange. Tapi dari halaman lain, halamannya harus dipasang dulu.
      if (pageFromHash() === 'produk' && nav.page === 'produk') return;
      setNav((n) => ({ page: 'produk', params: null, seq: n.seq + 1 }));
      window.scrollTo({ top: 0 });
      return;
    }
    if (key.startsWith('gudang:')) {
      window.location.hash = formatGudangHash({ name: 'tab', tab: key.split(':')[1] });
      if (pageFromHash() === 'gudang' && nav.page === 'gudang') return;
      setNav((n) => ({ page: 'gudang', params: null, seq: n.seq + 1 }));
      window.scrollTo({ top: 0 });
      return;
    }
    if (key === 'aset' || key.startsWith('aset:')) {
      window.location.hash = formatAsetHash({ name: 'tab', tab: key === 'aset:ba' ? 'ba' : 'aktif' });
      if (pageFromHash() === 'aset' && nav.page === 'aset') return;
      setNav((n) => ({ page: 'aset', params: null, seq: n.seq + 1 }));
      window.scrollTo({ top: 0 });
      return;
    }
    if (key.startsWith('kas-bank:')) {
      window.location.hash = key === 'kas-bank:kecil' ? 'kas-bank/kecil' : 'kas-bank';
      window.scrollTo({ top: 0 });
      if (pageFromHash() === 'kas-bank' && nav.page === 'kas-bank') return;
      setNav((n) => ({ page: 'kas-bank', params: null, seq: n.seq + 1 }));
      return;
    }
    // Dari dalam satu proyek, menu Migrasi Data kembali ke daftar proyek.
    if (key === 'migrasi') window.location.hash = 'migrasi';
    if (!pages[key]) return;
    if (pageFromHash() !== key) window.location.hash = key;
    setNav((n) => ({ page: key, params, seq: n.seq + 1 }));
    window.scrollTo({ top: 0 });
  };

  return (
    <MantineProvider theme={theme} defaultColorScheme="light">
      <IconProvider>
        <Notifications position="top-right" limit={3} />
        <UpdateWatcher />
        <DataProvider>
          <AppLayout title={title} section={section} activeKey={activeKey} onNavigate={navigate}>
            {/* key: halaman dipasang ulang setiap navigasi agar params dipakai sebagai state awal */}
            <Component key={nav.seq} params={nav.params} onNavigate={navigate} />
          </AppLayout>
        </DataProvider>
      </IconProvider>
    </MantineProvider>
  );
}
