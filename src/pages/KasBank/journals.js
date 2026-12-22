// Jurnal yang dicatat langsung oleh pengguna, bukan hasil dokumen modul lain:
// - kind 'umum'      : Transaksi Jurnal manual (Daftar Akun → Buat Transaksi Jurnal)
// - kind 'terima'    : Kas & Bank → Terima uang
// - kind 'kirim'     : Kas & Bank → Kirim uang
// - kind 'transfer'  : Kas & Bank → Transfer dana antar rekening sendiri
// - kind 'saldo-awal': saldo awal akun saat mulai memakai aplikasi
// Semuanya masuk buku besar (LaporanKeuangan/ledger.js) sehingga ikut di Neraca, Laba Rugi,
// Arus Kas, Buku Besar, dan saldo Daftar Akun.
import { customNumber } from '@/lib/documentNumber.js';
import { accounts, fromAccounts, isAdded, parentCodes } from '@/pages/DaftarAkun/accounts.js';

export const JOURNAL_KIND = {
  umum: { label: 'Transaksi jurnal', prefix: 'JU', module: 'Jurnal Umum' },
  terima: { label: 'Terima uang', prefix: 'BKM', module: 'Kas & Bank' },
  kirim: { label: 'Kirim uang', prefix: 'BKK', module: 'Kas & Bank' },
  transfer: { label: 'Transfer dana', prefix: 'TRF', module: 'Kas & Bank' },
  'saldo-awal': { label: 'Saldo awal', prefix: 'SA', module: 'Jurnal Umum' },
};

// Rekening kas & bank yang bisa dipakai bertransaksi: akun induk "Kas dan Setara Kas" dan
// akun penampung (ayat silang) tidak dipakai langsung. Akun tanpa induk hanya ikut bila buatan pengguna.
export const cashAccounts = fromAccounts(() => accounts.filter(
  (a) => a.category === 'Kas & Bank' && (a.parent !== null || isAdded(a.code)) && !parentCodes.has(a.code) && !/ayat silang/i.test(a.name),
));
export const isPettyCash = (a) => /kas kecil/i.test(a.name);

// Hanya jurnal transfer antar rekening yang menambah saldo rekening tujuan.
export function incomingTransferAmount(journal, account) {
  if (!account || journal?.kind !== 'transfer' || journal.voidedAt) return 0;
  const incoming = (journal.lines ?? []).reduce((sum, line) => sum + (line.code === account ? (Number(line.debit) || 0) - (Number(line.credit) || 0) : 0), 0);
  const hasSource = journal.lines?.some((line) => line.code !== account && Number(line.credit) > 0);
  return incoming > 0 && hasSource ? incoming : 0;
}

// Pilihan akun untuk Select Mantine, dikelompokkan per kategori.
export function accountSelectData(filter = () => true) {
  const groups = new Map();
  accounts.filter(filter).forEach((a) => {
    if (!groups.has(a.category)) groups.set(a.category, []);
    groups.get(a.category).push({ value: a.code, label: `${a.code} · ${a.name}` });
  });
  return [...groups].map(([group, items]) => ({ group, items }));
}

// Nomor dokumen: <PREFIX>/<tahun>/<bulan>/<urut 4 digit> per jenis per bulan.
export function nextJournalNumber(journals, kind, date) {
  const custom = kind === 'umum' && customNumber('journal', journals);
  if (custom) return custom;
  const prefix = `${JOURNAL_KIND[kind].prefix}/${date.slice(0, 4)}/${date.slice(5, 7)}/`;
  const used = journals.filter((j) => j.number?.startsWith(prefix)).map((j) => Number(j.number.slice(prefix.length)) || 0);
  return `${prefix}${String(Math.max(0, ...used) + 1).padStart(4, '0')}`;
}

// Saldo awal contoh: dicatat sehari sebelum transaksi contoh pertama (1 Okt 2025), supaya
// pembelian aset dan pembayaran vendor contoh tidak membuat rekening minus.
export const journalsSeed = [
  {
    id: 'sa-kas-2025',
    kind: 'saldo-awal',
    number: 'SA/2025/09/0001',
    date: '2025-09-30',
    memo: 'Saldo awal kas dan bank',
    createdAt: '2025-09-30T09:00:00',
    lines: [
      { code: '1-10001', debit: 5000000, credit: 0, memo: 'Kas Kecil Badan Pengelola' },
      { code: '1-10002', debit: 2000000, credit: 0, memo: 'Kas Kecil Kasir' },
      { code: '1-10003', debit: 750000000, credit: 0, memo: 'Bank Mandiri' },
      { code: '1-10004', debit: 120000000, credit: 0, memo: 'BCA' },
      { code: '3-10000', debit: 0, credit: 877000000, memo: 'Ekuitas saldo awal' },
    ],
  },
  // Contoh QA untuk mengisi aktivitas operasi, investasi, dan pendanaan pada Arus Kas lokal.
  // Nomor khusus QA tidak mengambil urutan nomor jurnal yang dibuat pengguna.
  {
    id: 'qa-aruskas-beban-2026-11',
    kind: 'umum',
    number: 'JU-QA/2026/11/0001',
    date: '2026-11-01',
    memo: 'Contoh QA Arus Kas · pembayaran sewa perangkat lunak',
    createdAt: '2026-11-01T09:00:00',
    lines: [
      { code: '6-60001', debit: 3600000, credit: 0, memo: 'Biaya sewa perangkat lunak' },
      { code: '1-10004', debit: 0, credit: 3600000, memo: 'Dibayar dari rekening BCA' },
    ],
  },
  {
    id: 'qa-aruskas-aset-2026-11',
    kind: 'umum',
    number: 'JU-QA/2026/11/0002',
    date: '2026-11-02',
    memo: 'Contoh QA Arus Kas · pembelian peralatan kantor',
    createdAt: '2026-11-02T10:00:00',
    lines: [
      { code: '1-20004', debit: 12500000, credit: 0, memo: 'Inventaris dan peralatan kantor' },
      { code: '1-10003', debit: 0, credit: 12500000, memo: 'Dibayar dari Bank Mandiri' },
    ],
  },
  {
    id: 'qa-aruskas-pendanaan-masuk-2026-11',
    kind: 'umum',
    number: 'JU-QA/2026/11/0003',
    date: '2026-11-03',
    memo: 'Contoh QA Arus Kas · penerimaan pembiayaan akuisisi',
    createdAt: '2026-11-03T11:00:00',
    lines: [
      { code: '1-10003', debit: 25000000, credit: 0, memo: 'Dana masuk ke Bank Mandiri' },
      { code: '2-60002', debit: 0, credit: 25000000, memo: 'Hutang akuisisi' },
    ],
  },
  {
    id: 'qa-aruskas-pendanaan-keluar-2026-11',
    kind: 'umum',
    number: 'JU-QA/2026/11/0004',
    date: '2026-11-04',
    memo: 'Contoh QA Arus Kas · cicilan pembiayaan akuisisi',
    createdAt: '2026-11-04T09:00:00',
    lines: [
      { code: '2-60002', debit: 5000000, credit: 0, memo: 'Pengurangan hutang akuisisi' },
      { code: '1-10003', debit: 0, credit: 5000000, memo: 'Dibayar dari Bank Mandiri' },
    ],
  },
  // Contoh QA untuk Laporan Perubahan Ekuitas: reklasifikasi saldo awal migrasi, setoran modal,
  // pembentukan cadangan, dan dividen. Urutannya mengikuti UU PT: cadangan dan dividen diputuskan
  // RUPS dan hanya dari saldo laba positif (saldo laba per Mei 2026 ± Rp 86 jt).
  {
    id: 'qa-ekuitas-reklas-2026-01',
    kind: 'umum',
    number: 'JU-QA/2026/01/0001',
    date: '2026-01-31',
    memo: 'Contoh QA Ekuitas · reklasifikasi Ekuitas Saldo Awal hasil migrasi',
    createdAt: '2026-01-31T16:00:00',
    lines: [
      { code: '3-10000', debit: 888652500, credit: 0, memo: 'Kosongkan Ekuitas Saldo Awal' },
      { code: '3-10003', debit: 0, credit: 800000000, memo: 'Modal disetor menurut akta' },
      { code: '3-10002', debit: 0, credit: 88652500, memo: 'Saldo laba sebelum migrasi' },
    ],
  },
  {
    id: 'qa-ekuitas-setoran-2026-03',
    kind: 'umum',
    number: 'JU-QA/2026/03/0001',
    date: '2026-03-02',
    memo: 'Contoh QA Ekuitas · setoran modal tambahan pemegang saham',
    createdAt: '2026-03-02T10:00:00',
    lines: [
      { code: '1-10003', debit: 150000000, credit: 0, memo: 'Dana masuk ke Bank Mandiri' },
      { code: '3-10003', debit: 0, credit: 150000000, memo: 'Penambahan modal disetor' },
    ],
  },
  {
    id: 'qa-ekuitas-cadangan-2026-05',
    kind: 'umum',
    number: 'JU-QA/2026/05/0001',
    date: '2026-05-20',
    memo: 'Contoh QA Ekuitas · pembentukan cadangan wajib (keputusan RUPS 20 Mei 2026)',
    createdAt: '2026-05-20T14:00:00',
    lines: [
      { code: '3-10002', debit: 10000000, credit: 0, memo: 'Dari saldo laba' },
      { code: '3-10001', debit: 0, credit: 10000000, memo: 'Dana cadangan' },
    ],
  },
  {
    id: 'qa-ekuitas-dividen-2026-06',
    kind: 'umum',
    number: 'JU-QA/2026/06/0001',
    date: '2026-06-15',
    memo: 'Contoh QA Ekuitas · dividen tunai (keputusan RUPS 20 Mei 2026)',
    createdAt: '2026-06-15T10:00:00',
    lines: [
      { code: '3-10002', debit: 25000000, credit: 0, memo: 'Dividen dari saldo laba' },
      { code: '1-10003', debit: 0, credit: 25000000, memo: 'Dibayar dari Bank Mandiri' },
    ],
  },
];

// Contoh untuk periode bawaan prototipe. Nomor dan ID tetap meskipun urutan berubah.
export const equityExamples = import.meta.env.DEV ? [
  ['00', '31', 'Penerimaan IPL Oktober', '1-10003', '4-10001', 65000000],
  ['01', '01', 'Saldo awal rekening operasional hasil migrasi', '1-10003', '3-10000', 12500000],
  ['02', '01', 'Setoran modal pemegang saham A', '1-10003', '3-10003', 40000000, 'owner'],
  ['03', '01', 'Penerimaan IPL November', '1-10003', '4-10001', 32500000],
  ['04', '02', 'Reklasifikasi saldo awal ke laba ditahan', '3-10000', '3-10002', 12500000],
  ['05', '02', 'Setoran modal pemegang saham B', '1-10003', '3-10003', 15000000, 'owner'],
  ['06', '02', 'Pembentukan cadangan dari saldo laba', '3-10002', '3-10001', 5000000, 'allocation'],
  ['07', '02', 'Koreksi saldo bank periode lalu', '1-10003', '3-10002', 1750000, 'equityCorrection'],
  ['08', '03', 'Dividen tunai pemegang saham A', '3-10002', '1-10003', 3000000, 'owner'],
  ['09', '03', 'Dividen tunai pemegang saham B', '3-10002', '1-10003', 2000000, 'owner'],
  ['10', '03', 'Pelepasan cadangan untuk perawatan gedung', '3-10001', '3-10002', 2250000, 'release'],
  ['11', '03', 'Jasa kebersihan gedung', '6-40001', '1-10003', 2250000],
  ['12', '04', 'Tambahan cadangan dari saldo laba', '3-10002', '3-10001', 1250000, 'allocation'],
  ['13', '04', 'Koreksi biaya bank periode lalu', '3-10002', '1-10003', 250000, 'equityCorrection'],
].map(([id, day, memo, debit, credit, amount, equityAction]) => {
  const month = id === '00' ? '10' : '11';
  return {
    id: `qa-ekuitas-2026-${month}-${id}`,
    kind: credit === '3-10000' ? 'saldo-awal' : 'umum',
    number: `EQ-QA/2026/${month}/00${id}`,
    date: `2026-${month}-${day}`,
    createdAt: `2026-${month}-${day}T10:${id}:00`,
    memo: `Contoh QA Ekuitas · ${memo}`,
    equityAction,
    lines: [
      { code: debit, debit: amount, credit: 0, memo },
      { code: credit, debit: 0, credit: amount, memo },
    ],
  };
}) : [];
