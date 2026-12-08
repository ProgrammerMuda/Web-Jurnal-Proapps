// Jurnal yang dicatat langsung oleh pengguna, bukan hasil dokumen modul lain:
// - kind 'umum'      : Transaksi Jurnal manual (Daftar Akun → Buat Transaksi Jurnal)
// - kind 'terima'    : Kas & Bank → Terima uang
// - kind 'kirim'     : Kas & Bank → Kirim uang
// - kind 'transfer'  : Kas & Bank → Transfer dana antar rekening sendiri
// - kind 'saldo-awal': saldo awal akun saat mulai memakai aplikasi
// Semuanya masuk buku besar (LaporanKeuangan/ledger.js) sehingga ikut di Neraca, Laba Rugi,
// Arus Kas, Buku Besar, dan saldo Daftar Akun.
import { accounts } from '@/pages/DaftarAkun/accounts.js';

export const JOURNAL_KIND = {
  umum: { label: 'Transaksi jurnal', prefix: 'JU', module: 'Jurnal Umum' },
  terima: { label: 'Terima uang', prefix: 'BKM', module: 'Kas & Bank' },
  kirim: { label: 'Kirim uang', prefix: 'BKK', module: 'Kas & Bank' },
  transfer: { label: 'Transfer dana', prefix: 'TRF', module: 'Kas & Bank' },
  'saldo-awal': { label: 'Saldo awal', prefix: 'SA', module: 'Jurnal Umum' },
};

// Rekening kas & bank yang bisa dipakai bertransaksi: akun induk "Kas dan Setara Kas" dan
// akun penampung (ayat silang) tidak dipakai langsung.
export const cashAccounts = accounts.filter(
  (a) => a.category === 'Kas & Bank' && a.parent !== null && !/ayat silang/i.test(a.name),
);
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
];
