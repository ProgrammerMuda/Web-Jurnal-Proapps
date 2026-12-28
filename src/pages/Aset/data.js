// Aturan & data contoh modul Aset Tetap.
//
// Siklus satu aset:
//   1. Dicatat (dari Pembelian, input manual, atau saldo awal). Belum masuk pembukuan.
//   2. Diaktifkan Accounting: empat akun + cara penyusutan. Jurnal perolehan dibuat, kecuali
//      aset dari Pembelian (nilainya sudah dijurnal lewat faktur).
//   3. Disusutkan otomatis tiap akhir bulan sampai nilai bukunya habis.
//   4. Keluar dari pembukuan lewat Berita Acara (BA) yang disetujui Chief Finance lalu Building Manager.
//
// BA adalah catatan data di aplikasi (jenis, tanggal, nilai, akun): itulah yang dipakai untuk
// persetujuan dan jurnal. Dokumennya boleh dibuat dari aplikasi atau berupa BA klien yang
// sudah ditandatangani lalu diunggah.
import { accounts, fromAccounts, parentCodes } from '@/pages/DaftarAkun/accounts.js';
import { everyDay, TODAY } from '@/lib/today.js';
import { CLOSED_BEFORE } from '@/pages/Penjualan/data.js';

export { TODAY, CLOSED_BEFORE };

export const accountsByCode = fromAccounts(() => Object.fromEntries(accounts.map((a) => [a.code, a])));
const isLeaf = (code) => !parentCodes.has(code);
export const accountName = (code) => accountsByCode[code]?.name ?? code ?? '—';
export const accountLabel = (code) => (code ? `${code} · ${accountName(code)}` : '—');
const option = (a) => ({ value: a.code, label: `${a.code} · ${a.name}` });
const leafOf = (cat) => accounts.filter((a) => a.category === cat && isLeaf(a.code));

// --- Pilihan akun ---------------------------------------------------------------------------------
// Tiap kolom hanya menawarkan akun yang masuk akal untuk perannya. Aturan yang sama juga dicek
// saat menyimpan (validateAccounts), supaya data impor atau sinkron tidak bisa melewatinya.
export const ASSET_ACCOUNTS = fromAccounts(() => leafOf('Aktiva Tetap').map(option));
export const ACCUM_ACCOUNTS = fromAccounts(() => leafOf('Depresiasi & Amortisasi').map(option));
export const DEP_EXPENSE_ACCOUNTS = fromAccounts(() => accounts.filter((a) => a.code.startsWith('6-500') && isLeaf(a.code)).map(option));
const CASH = fromAccounts(() => leafOf('Kas & Bank').filter((a) => a.code !== '1-10099'));
const PAYABLE = fromAccounts(() => leafOf('Akun Hutang').filter((a) => a.code !== '2-10150'));
export const OPENING_EQUITY = '3-10000';
// Akun lawan perolehan: dibayar tunai/bank atau masih terhutang. Ekuitas Saldo Awal hanya
// untuk aset yang dicatat sebagai saldo awal.
export const offsetAccounts = (source) => (source === 'saldo_awal'
  ? [option(accountsByCode[OPENING_EQUITY])]
  : [{ group: 'Kas & Bank', items: CASH.map(option) }, { group: 'Hutang', items: PAYABLE.map(option) }]);
// Uang yang diterima dari pelepasan: kas, bank, atau piutang.
export const RECEIPT_ACCOUNTS = fromAccounts(() => [
  { group: 'Kas & Bank', items: CASH.map(option) },
  { group: 'Piutang', items: leafOf('Akun Piutang').filter((a) => !/Cadangan/.test(a.name)).map(option) },
]);
export const GAIN_LOSS_ACCOUNT = '8-10005';
export const DONATION_ACCOUNT = '6-20000';
// Akun laba/rugi pelepasan bisa diganti per berita acara (mis. rugi kehilangan dicatat ke akun
// sendiri), tapi hanya ke pendapatan/beban lain-lain. Akun pajak tidak ditawarkan.
export const RESULT_ACCOUNTS = fromAccounts(() => [
  { group: 'Beban Lainnya', items: leafOf('Beban Lainnya').filter((a) => a.code.startsWith('8-1')).map(option) },
  { group: 'Pendapatan Lainnya', items: leafOf('Pendapatan Lainnya').map(option) },
]);
// Nilai buku aset yang dihibahkan jadi beban: beban operasional atau beban lain-lain.
export const DONATION_ACCOUNTS = fromAccounts(() => [
  { group: 'Beban', items: leafOf('Beban').filter((a) => !a.code.startsWith('6-500')).map(option) },
  { group: 'Beban Lainnya', items: leafOf('Beban Lainnya').filter((a) => a.code.startsWith('8-1')).map(option) },
]);
// Akun hasil pelepasan untuk satu BA: pilihan di BA bila ada, kalau tidak akun bawaan.
export const resultAccountOf = (ba) => ba?.resultAccount || (ba?.type === 'hibah' ? DONATION_ACCOUNT : GAIN_LOSS_ACCOUNT);

// Akumulasi harus pasangan akun asetnya: 1-2000X ↔ 1-2010X.
export const pairedAccum = (assetCode) => (assetCode?.startsWith('1-200') ? assetCode.replace(/^1-200/, '1-201') : null);
// Beban penyusutan bawaan per akun aset. Kendaraan dan media promosi belum punya akun beban
// sendiri di Daftar Akun, jadi dipilih manual.
const EXPENSE_FOR = {
  '1-20001': '6-50000',
  '1-20003': '6-50001',
  '1-20004': '6-50002',
  '1-20007': '6-50003',
  '1-20006': '6-50004',
  '1-20005': '6-50005',
  '1-20009': '6-50006',
};
export const defaultExpense = (assetCode) => EXPENSE_FOR[assetCode] ?? null;

// Kategori membawa akun aset dan masa manfaat bawaan (kelompok harta pajak).
export const CATEGORIES = [
  { value: 'kantor', label: 'Peralatan kantor & IT', asset: '1-20004', life: 4 },
  { value: 'mesin', label: 'Mesin & genset', asset: '1-20003', life: 8 },
  { value: 'engineering', label: 'Peralatan engineering', asset: '1-20005', life: 4 },
  { value: 'safety', label: 'Peralatan safety', asset: '1-20006', life: 4 },
  { value: 'taman', label: 'Peralatan taman', asset: '1-20007', life: 4 },
  { value: 'kendaraan', label: 'Kendaraan', asset: '1-20002', life: 8 },
  { value: 'bangunan', label: 'Building improvement', asset: '1-20001', life: 10 },
  { value: 'software', label: 'Software', asset: '1-20009', life: 4 },
  { value: 'promosi', label: 'Media promosi', asset: '1-20008', life: 4 },
];
export const categoryOf = (v) => CATEGORIES.find((c) => c.value === v);

export const LIFE_HINT = 'Kelompok 1: 4 tahun · Kelompok 2: 8 tahun · Bangunan non-permanen: 10 tahun';

export const SOURCES = {
  manual: { label: 'Dicatat manual', hint: 'Jurnal perolehan dibuat saat diaktifkan' },
  pembelian: { label: 'Dari Pembelian', hint: 'Nilainya sudah dijurnal lewat faktur, jadi tidak ada jurnal perolehan lagi' },
  saldo_awal: { label: 'Saldo awal', hint: 'Aset lama yang baru dicatat; akumulasi sebelumnya ikut dicatat' },
};

export const METHODS = [
  { value: 'garis_lurus', label: 'Garis lurus' },
  { value: 'saldo_menurun', label: 'Saldo menurun ganda' },
  { value: 'tidak', label: 'Tidak disusutkan' },
];
export const methodLabel = (v) => METHODS.find((m) => m.value === v)?.label ?? '—';

export function validateAccounts(acc = {}, source) {
  const e = {};
  if (!acc.asset) e.asset = 'Pilih akun aset';
  else if (accountsByCode[acc.asset]?.category !== 'Aktiva Tetap' || !isLeaf(acc.asset)) e.asset = 'Harus akun Aktiva Tetap';
  if (source !== 'pembelian') {
    const allowed = source === 'saldo_awal' ? [OPENING_EQUITY] : [...CASH, ...PAYABLE].map((a) => a.code);
    if (!acc.offset) e.offset = 'Pilih akun lawan';
    else if (!allowed.includes(acc.offset)) e.offset = source === 'saldo_awal' ? 'Saldo awal memakai Ekuitas Saldo Awal' : 'Harus akun kas, bank, atau hutang';
  }
  if (!acc.accum) e.accum = 'Pilih akun akumulasi';
  else if (acc.asset && acc.accum !== pairedAccum(acc.asset)) e.accum = `Pasangan ${accountName(acc.asset)} adalah ${accountLabel(pairedAccum(acc.asset))}`;
  if (!acc.expense) e.expense = 'Pilih akun beban penyusutan';
  else if (!acc.expense.startsWith('6-500')) e.expense = 'Harus akun Biaya Penyusutan / Amortisasi';
  return e;
}

// --- Bulan --------------------------------------------------------------------------------------
export const ym = (iso) => iso.slice(0, 7);
export function addYm(m, n) {
  const [y, mo] = m.split('-').map(Number);
  const t = y * 12 + (mo - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
export const ymDiff = (a, b) => {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
};
export const monthEnd = (m) => {
  const [y, mo] = m.split('-').map(Number);
  return `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0')}`;
};
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export const monthLabel = (m) => `${BULAN[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
export const monthShort = (m) => `${BULAN[Number(m.slice(5, 7)) - 1].slice(0, 3)} ${m.slice(0, 4)}`;

// Penyusutan dibukukan otomatis tiap akhir bulan: bulan terakhir yang sudah lewat.
export let LAST_RUN;
everyDay(() => {
  LAST_RUN = addYm(ym(TODAY), -1);
});
// Tanggal pertama yang belum ditutup. Jurnal tidak pernah ditulis ke periode yang sudah ditutup.
export const FIRST_OPEN = CLOSED_BEFORE;
// Konvensi: dibeli sampai tanggal 15 disusutkan mulai bulan itu, setelahnya mulai bulan depan.
export const defaultStart = (acqDate) => (acqDate ? (Number(acqDate.slice(8, 10)) <= 15 ? ym(acqDate) : addYm(ym(acqDate), 1)) : null);

// --- Peran -----------------------------------------------------------------------------------
// Peran memakai pengalih "Lihat sebagai" yang sama dengan Pembelian.
export const CAN_REGISTER = ['accounting'];
export const CAN_ACTIVATE = ['accounting'];
export const CAN_SUBMIT_BA = ['accounting', 'gudang', 'bm'];
// Penyetuju berita acara, berurutan. Rantainya sendiri ada di permissions.js (assetBa).
export const BA_APPROVERS = ['cfo', 'bm'];
export const can = (list, role) => role === 'superadmin' || list.includes(role);

// --- Berita acara --------------------------------------------------------------------------------
// proceeds: 'required' wajib ada uang masuk, 'optional' boleh (rongsokan, klaim asuransi),
// 'none' tidak ada uang masuk.
export const BA_TYPES = {
  jual: { label: 'Dijual', title: 'PENJUALAN', desc: 'Aset dijual dan ada uang yang diterima.', journal: true, proceeds: 'required', proceedsLabel: 'Harga jual' },
  hibah: { label: 'Dihibahkan', title: 'HIBAH', desc: 'Diserahkan ke pihak lain tanpa bayaran. Nilai bukunya jadi beban sumbangan.', journal: true, proceeds: 'none' },
  musnah: { label: 'Dimusnahkan', title: 'PEMUSNAHAN', desc: 'Dibuang atau dihancurkan karena tidak terpakai lagi.', journal: true, proceeds: 'optional', proceedsLabel: 'Hasil jual rongsokan' },
  rusak: { label: 'Rusak berat', title: 'KERUSAKAN', desc: 'Tidak bisa diperbaiki. Rusak ringan diperbaiki lewat work order, bukan berita acara.', journal: true, proceeds: 'optional', proceedsLabel: 'Hasil jual rongsokan' },
  hilang: { label: 'Hilang / dicuri', title: 'KEHILANGAN', desc: 'Tidak ditemukan lagi. Lampirkan laporan kehilangan.', journal: true, proceeds: 'optional', proceedsLabel: 'Klaim asuransi', evidenceRequired: true },
  mutasi: { label: 'Pindah lokasi / PIC', title: 'SERAH TERIMA', desc: 'Pindah ruangan atau penanggung jawab. Tidak ada jurnal; aset tetap aktif.', journal: false, proceeds: 'none' },
};
export const isDisposal = (type) => BA_TYPES[type]?.journal;

export const BA_STATUS = {
  diajukan: { label: 'Menunggu persetujuan', color: 'orange', pending: true },
  disetujui: { label: 'Disetujui', color: 'green' },
  ditolak: { label: 'Ditolak', color: 'red' },
  dibatalkan: { label: 'Dibatalkan', color: 'gray' },
};

export const ASSET_STATUS = {
  menunggu: { label: 'Menunggu aktivasi', color: 'orange' },
  aktif: { label: 'Aktif', color: 'green' },
  lunas: { label: 'Habis disusutkan', color: 'blue' },
  dilepas: { label: 'Dilepas', color: 'gray' },
};

// Sumber dokumen BA: ProApps menyusun PDF dari data, atau pengguna mengunggah BA klien.
export const DOC_MODES = [
  { value: 'sistem', label: 'Buat dari ProApps', hint: 'PDF disusun dari data ini. Pengaju menandatangani saat mengajukan; Chief Finance dan Building Manager menandatangani pada giliran persetujuan masing-masing.' },
  { value: 'unggah', label: 'Pakai dokumen sendiri', hint: 'Unggah BA perusahaan yang sudah ditandatangani pengaju, Chief Finance, dan Building Manager. Penyetuju memverifikasi berkas ini di aplikasi; datanya tetap diisi di sini untuk jurnal.' },
];
export const DOC_MODE_SETTING = [
  { value: 'keduanya', label: 'Pengaju boleh memilih' },
  { value: 'sistem', label: 'Selalu dibuat dari ProApps' },
  { value: 'unggah', label: 'Selalu unggah dokumen sendiri' },
];
export const EXTRA_SIGNERS = [
  { value: 'saksi', label: 'Saksi' },
  { value: 'mengetahui', label: 'Mengetahui (Building Manager)' },
];
export const defaultBaSettings = { docMode: 'keduanya', signers: ['saksi'] };

export function nextBaNumber(bas, date) {
  const prefix = `BA/ASET/${date.slice(0, 4)}/${date.slice(5, 7)}/`;
  const used = bas.filter((b) => b.number.startsWith(prefix)).map((b) => Number(b.number.slice(prefix.length)) || 0);
  return `${prefix}${String(Math.max(0, ...used) + 1).padStart(4, '0')}`;
}

// --- Data contoh -----------------------------------------------------------------------------
const log = (action, role, by, at, extra = {}) => ({ action, role, by, at, ...extra });

export const assetsSeed = [
  {
    id: 'ast-printer',
    code: 'AST/KTR/0001',
    name: 'Printer Laser HP M404dn',
    category: 'kantor',
    source: 'manual',
    acqDate: '2026-03-10',
    cost: 4_800_000,
    location: 'Tower A · Lt. 3 · Ruang Admin',
    pic: 'Maya Sari',
    brand: 'HP',
    model: 'LaserJet Pro M404dn',
    serial: 'VNB3K12345',
    condition: 'Baru',
    vendorName: 'PT Teknologi Nusantara',
    accounts: { asset: '1-20004', offset: '1-10003', accum: '1-20104', expense: '6-50002' },
    dep: { method: 'garis_lurus', life: 4, residual: 0, start: '2026-03' },
    activatedAt: '2026-03-10',
    activatedBy: 'Maya Sari · Staff Accounting',
    createdBy: 'Maya Sari · Staff Accounting',
  },
  {
    id: 'ast-genset',
    code: 'AST/MSN/0001',
    name: 'Genset Cummins 40 kVA',
    category: 'mesin',
    source: 'manual',
    acqDate: '2026-09-12',
    cost: 540_000_000,
    location: 'Tower C · Basement · Ruang Genset',
    pic: 'Rudi Hermawan',
    brand: 'Cummins',
    model: 'C40D5',
    serial: 'SN1816267',
    condition: 'Baru',
    vendorName: 'PT Geruite',
    note: 'Kapasitas 40 kVA, garansi 1 tahun.',
    accounts: { asset: '1-20003', offset: '1-10003', accum: '1-20103', expense: '6-50001' },
    dep: { method: 'garis_lurus', life: 8, residual: 0, start: '2026-09' },
    activatedAt: '2026-09-12',
    activatedBy: 'Maya Sari · Staff Accounting',
    createdBy: 'Maya Sari · Staff Accounting',
  },
  {
    id: 'ast-ac',
    code: 'AST/ENG/0001',
    name: 'AC Split Gree 1 PK',
    category: 'engineering',
    source: 'manual',
    acqDate: '2026-04-02',
    cost: 4_500_000,
    location: 'Tower B · Lt. 1 · Lobby',
    pic: 'Rudi Hermawan',
    brand: 'Gree',
    model: 'GWC-09',
    condition: 'Baru',
    vendorName: 'PT Gree Indonesia',
    accounts: { asset: '1-20005', offset: '1-10003', accum: '1-20105', expense: '6-50005' },
    dep: { method: 'garis_lurus', life: 4, residual: 0, start: '2026-04' },
    activatedAt: '2026-04-02',
    activatedBy: 'Maya Sari · Staff Accounting',
    createdBy: 'Maya Sari · Staff Accounting',
  },
  {
    id: 'ast-laptop',
    code: 'AST/KTR/0002',
    name: 'Laptop Dell Inspiron 15',
    category: 'kantor',
    source: 'saldo_awal',
    acqDate: '2024-04-15',
    cost: 15_000_000,
    location: 'Tower A · Lt. 3 · Ruang Keuangan',
    pic: 'Dewi Lestari',
    brand: 'Dell',
    model: 'Inspiron 15 3520',
    condition: 'Baru',
    note: 'Dicatat sebagai saldo awal saat mulai memakai aplikasi.',
    accounts: { asset: '1-20004', offset: '3-10000', accum: '1-20104', expense: '6-50002' },
    dep: { method: 'garis_lurus', life: 4, residual: 0, start: '2024-04', prior: 6_562_500, recordDate: '2026-01-01' },
    activatedAt: '2026-01-01',
    activatedBy: 'Maya Sari · Staff Accounting',
    createdBy: 'Maya Sari · Staff Accounting',
  },
  {
    id: 'ast-macbook',
    code: 'AST/KTR/0003',
    name: 'MacBook Pro M1 2021',
    category: 'kantor',
    source: 'saldo_awal',
    acqDate: '2021-02-01',
    cost: 15_000_000,
    location: 'Tower A · Lt. 3 · Ruang IT',
    pic: 'Admin Sistem',
    brand: 'Apple',
    model: 'MacBook Pro 13 M1',
    condition: 'Baru',
    note: 'Masih dipakai walau nilai bukunya sudah habis.',
    accounts: { asset: '1-20004', offset: '3-10000', accum: '1-20104', expense: '6-50002' },
    dep: { method: 'garis_lurus', life: 4, residual: 0, start: '2021-02', prior: 15_000_000, recordDate: '2026-01-01' },
    activatedAt: '2026-01-01',
    activatedBy: 'Maya Sari · Staff Accounting',
    createdBy: 'Maya Sari · Staff Accounting',
  },
  {
    id: 'ast-aclobby',
    code: 'AST/ENG/0002',
    name: 'AC Cassette Lobby',
    category: 'engineering',
    source: 'manual',
    acqDate: '2025-10-01',
    cost: 3_000_000,
    location: 'Tower A · Lobby',
    pic: 'Rudi Hermawan',
    brand: 'Daikin',
    condition: 'Bekas',
    accounts: { asset: '1-20005', offset: '1-10003', accum: '1-20105', expense: '6-50005' },
    dep: { method: 'garis_lurus', life: 4, residual: 0, start: '2025-10' },
    activatedAt: '2025-10-01',
    activatedBy: 'Maya Sari · Staff Accounting',
    createdBy: 'Maya Sari · Staff Accounting',
  },
  {
    id: 'ast-kursi',
    code: 'AST/KTR/0004',
    name: 'Kursi Kantor Ergonomis (12 unit)',
    category: 'kantor',
    source: 'pembelian',
    sourceRef: 'Faktur pembelian kursi kantor',
    acqDate: '2026-10-20',
    cost: 18_000_000,
    location: 'Tower A · Lt. 5 · Ruang Rapat',
    pic: 'Budi Hartono',
    condition: 'Baru',
    vendorName: 'CV Mebel Jaya',
    accounts: null,
    dep: null,
    createdBy: 'Rudi Hermawan · Kepala Gudang',
  },
];

export const basSeed = [
  {
    id: 'ba-aclobby',
    number: 'BA/ASET/2026/08/0001',
    assetId: 'ast-aclobby',
    type: 'musnah',
    eventDate: '2026-08-17',
    story: 'Kompresor AC terbakar saat pemeliharaan rutin. Teknisi vendor menyatakan tidak ekonomis diperbaiki. Unit dibongkar dan dibuang lewat vendor limbah.',
    proceeds: 0,
    docMode: 'sistem',
    evidence: [],
    status: 'disetujui',
    createdBy: 'Rudi Hermawan · Kepala Gudang',
    createdRole: 'gudang',
    createdAt: '2026-08-17',
    approvals: {
      cfo: { by: 'Hendra Wijaya · Chief Finance', role: 'cfo', at: '2026-08-18T10:12' },
      bm: { by: 'Budi Hartono · Building Manager', role: 'bm', at: '2026-08-18T14:30' },
    },
    approvedAt: '2026-08-18',
    journalDate: '2026-08-17',
    cutoff: '2026-07',
    log: [
      log('ajukan', 'gudang', 'Rudi Hermawan · Kepala Gudang', '2026-08-17T15:40'),
      log('setuju', 'cfo', 'Hendra Wijaya · Chief Finance', '2026-08-18T10:12', { step: 'cfo' }),
    ],
  },
  {
    id: 'ba-ac-rusak',
    number: 'BA/ASET/2026/11/0001',
    assetId: 'ast-ac',
    type: 'rusak',
    eventDate: '2026-11-02',
    story: 'Unit indoor bocor dan PCB terbakar setelah korsleting listrik di lobby. Vendor menyatakan tidak bisa diperbaiki. Unit masih di gudang engineering.',
    proceeds: 250_000,
    receiptAccount: '1-10001',
    docMode: 'unggah',
    clientNo: 'BA-ENG/11/2026/007',
    docFiles: ['ba-eng-ac-split-gree.pdf'],
    evidence: [],
    status: 'diajukan',
    createdBy: 'Rudi Hermawan · Kepala Gudang',
    createdRole: 'gudang',
    createdAt: '2026-11-03',
    log: [log('ajukan', 'gudang', 'Rudi Hermawan · Kepala Gudang', '2026-11-03T09:05')],
  },
];

// Kode aset per kategori: AST/KTR/0001, AST/MSN/0001, dst.
const CODE_PREFIX = { kantor: 'KTR', mesin: 'MSN', engineering: 'ENG', safety: 'SFT', taman: 'TMN', kendaraan: 'KND', bangunan: 'BGN', software: 'SWR', promosi: 'PRM' };
export function nextAssetCode(assets, category) {
  const prefix = `AST/${CODE_PREFIX[category] ?? 'LAIN'}/`;
  const used = assets.filter((a) => a.code?.startsWith(prefix)).map((a) => Number(a.code.slice(prefix.length)) || 0);
  return `${prefix}${String(Math.max(0, ...used) + 1).padStart(4, '0')}`;
}
