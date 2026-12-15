// Data dummy untuk prototype halaman Pusat Laporan Keuangan.

export const categories = [
  { value: 'all', label: 'Semua Laporan', icon: 'all' },
  { value: 'keuangan', label: 'Laporan Keuangan', icon: 'keuangan' },
  { value: 'buku', label: 'Buku & Jurnal', icon: 'buku' },
  { value: 'anggaran', label: 'Anggaran & Analisis', icon: 'anggaran' },
];

// Urutan kartu mengikuti urutan baku laporan keuangan (PSAK 201): Neraca, Laba Rugi, Perubahan
// Ekuitas, Arus Kas; lalu Neraca Saldo dan laporan pendukung (umur piutang/hutang), buku & jurnal,
// kemudian anggaran & analisis. Laporan baru disisipkan di kelompoknya, bukan di awal daftar.
export const reports = [
  {
    key: 'neraca',
    title: 'Neraca',
    subtitle: 'Balance Sheet',
    description:
      'Lihat aset, liabilitas, dan ekuitas perusahaan pada tanggal laporan.',
    category: 'keuangan',
    icon: 'scales',
  },
  {
    key: 'laba-rugi',
    title: 'Laba Rugi',
    subtitle: 'Income Statement / Profit & Loss',
    description:
      'Lihat pendapatan, beban langsung, beban operasional, dan pajak hingga laba atau rugi bersih periode ini.',
    category: 'keuangan',
    icon: 'chart',
  },
  {
    key: 'perubahan-ekuitas',
    title: 'Laporan Perubahan Modal',
    subtitle: 'Statement of Changes in Equity',
    description:
      'Telusuri perubahan ekuitas dari saldo awal, setoran modal, laba atau rugi, hingga pembagian dividen.',
    category: 'keuangan',
    icon: 'transfer',
  },
  {
    key: 'arus-kas',
    title: 'Arus Kas',
    subtitle: 'Cash Flow Statement',
    description:
      'Melacak seluruh aliran kas masuk dan keluar yang terbagi menjadi aktivitas operasi, investasi, dan pendanaan perusahaan.',
    category: 'keuangan',
    icon: 'money',
  },
  {
    key: 'neraca-saldo',
    title: 'Neraca Saldo',
    subtitle: 'Trial Balance',
    description:
      'Memastikan keseimbangan total debit dan kredit dari seluruh akun sebelum proses penutupan buku dan laporan akhir.',
    category: 'keuangan',
    icon: 'table',
  },
  {
    key: 'umur-piutang',
    title: 'Umur Piutang',
    subtitle: 'Accounts Receivable Aging',
    description:
      'Sisa piutang per pelanggan dan faktur pada tanggal laporan, dikelompokkan menurut lama lewat jatuh tempo.',
    category: 'keuangan',
    icon: 'receivable',
  },
  {
    key: 'umur-hutang',
    title: 'Umur Hutang',
    subtitle: 'Accounts Payable Aging',
    description:
      'Sisa hutang per vendor dan faktur pada tanggal laporan, dikelompokkan menurut lama lewat jatuh tempo.',
    category: 'keuangan',
    icon: 'payable',
  },
  {
    key: 'buku-besar',
    title: 'Buku Besar',
    subtitle: 'General Ledger',
    description:
      'Telusuri mutasi debit, kredit, dan pergerakan saldo berjalan setiap akun secara komprehensif dalam satu periode pembukuan.',
    category: 'buku',
    icon: 'book',
  },
  {
    key: 'jurnal-umum',
    title: 'Jurnal Umum',
    subtitle: 'Journal Entry Log',
    description:
      'Daftar kronologis dari seluruh pencatatan transaksi jurnal debit-kredit dengan referensi transaksi dan memo penjelasan.',
    category: 'buku',
    icon: 'trend',
  },
  {
    key: 'ringkasan-bisnis',
    title: 'Ringkasan Bisnis',
    subtitle: 'Business Executive Summary',
    description:
      'Ikhtisar ringkas metrik performa utama perusahaan dari penjualan, kas, hingga laba operasional untuk manajemen.',
    category: 'anggaran',
    icon: 'pie',
  },
  {
    key: 'laba-rugi-anggaran',
    title: 'Laba Rugi Anggaran',
    subtitle: 'Budget vs Actual Income Statement',
    description:
      'Membandingkan realisasi laba rugi dengan target anggaran belanja untuk melihat deviasi dan efisiensi pengeluaran.',
    category: 'anggaran',
    icon: 'budget',
  },
];

const nonprofitCards = {
  'laba-rugi': {
    title: 'Laporan Penghasilan Komprehensif',
    subtitle: 'Statement of Comprehensive Income',
    description: 'Bandingkan pendapatan dan beban untuk melihat surplus atau defisit dana dengan dan tanpa pembatasan.',
  },
  neraca: {
    title: 'Laporan Posisi Keuangan',
    subtitle: 'Statement of Financial Position',
    description: 'Lihat aset, liabilitas, serta aset neto dengan dan tanpa pembatasan pada tanggal laporan.',
  },
  'perubahan-ekuitas': {
    title: 'Laporan Perubahan Aset Neto',
    subtitle: 'Statement of Changes in Net Assets',
    description: 'Telusuri perubahan aset neto dari surplus atau defisit, alokasi dana, dan pelepasan pembatasan.',
  },
};

export const nonprofitReports = reports.map(report =>
  nonprofitCards[report.key] ? { ...report, ...nonprofitCards[report.key], alias: report.title } : report
);
