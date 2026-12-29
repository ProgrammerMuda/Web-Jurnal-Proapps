import { checkCells, importTemplate, uniqueChecker } from '@/lib/importSheet.js';
import { SheetError } from '@/lib/readSheet.js';
import { MAX_AMOUNT } from '@/pages/DaftarAkun/journalRules.js';
import { rupiah } from '@/pages/Penjualan/utils.js';

const labelOf = (a) => `${a.code} · ${a.name}`;

const openingFields = (accounts) => [
  {
    key: 'account', label: 'Nomor Akun', group: 'AKUN', width: 56, required: true, byCode: true,
    options: accounts.map(labelOf), ref: { sheet: 'Referensi Akun', label: 'Akun' },
    unknown: 'tidak ada di lembar Referensi Akun, atau merupakan akun induk',
    rule: 'Sudah terisi semua akun yang bisa punya saldo awal. Tidak perlu diubah. Satu akun hanya boleh muncul satu kali.', example: accounts[0] && labelOf(accounts[0]),
  },
  { key: 'debit', label: 'Debit', money: true, group: 'SALDO AWAL', width: 24, rule: 'Isi Debit atau Kredit saja, dengan angka tanpa Rp dan pemisah ribuan. Paling banyak 2 angka desimal. Kosongkan bila akunnya tidak punya saldo.', example: '5000000' },
  { key: 'credit', label: 'Kredit', money: true, group: 'SALDO AWAL', width: 24, rule: 'Isi Debit atau Kredit saja. Hutang, modal, dan akumulasi penyusutan biasanya di sisi kredit.', example: '5000000' },
];

const template = (fields, accounts, values) =>
  importTemplate({
    noun: 'SALDO AWAL',
    title: 'Template impor saldo awal',
    sheet: 'Template Saldo Awal',
    intro: 'Isi Debit atau Kredit untuk akun yang punya saldo. Akun yang dikosongkan dianggap Rp 0. Tanggal konversi diatur di halaman Saldo Awal.',
    fields,
    prefill: accounts.map((a) => [labelOf(a), values[a.code]?.debit || '', values[a.code]?.credit || '']),
    howTo: 'Lembar Template Saldo Awal sudah berisi semua akun beserta saldo yang sedang tampil di halaman. Ubah angkanya saja. Gunakan nilai, bukan rumus Excel. Contoh di bawah tidak ikut diimpor.',
    result: 'Angka di file menggantikan semua isian di halaman Saldo Awal. Pembukuan baru berubah setelah Anda menekan Publikasikan, jadi file yang sama aman diunggah ulang.',
    notes: [
      ['Selisih', 'Total debit dan kredit boleh belum sama. Selisihnya dicatat ke 3-10000 Ekuitas Saldo Awal saat dipublikasikan.'],
      ['Aset tetap dan stok', 'Yang saldo awalnya sudah dicatat di menu Aset Tetap atau Mutasi Stok tidak perlu diisi lagi di sini.'],
    ],
    examples: [
      ...[['1', 'Debit 750000000', 'Saldo aset di sisi debit'], ['2', 'Kredit 25000000', 'Saldo hutang di sisi kredit']].flatMap(([kelas, amount, note]) => {
        const account = accounts.find((a) => a.code.startsWith(kelas) && !a.contra);
        return account ? [[labelOf(account), amount, note]] : [];
      }),
    ],
  });

/** Spesifikasi ImportModal untuk Saldo Awal. `values` = isian yang sedang tampil, ikut ditulis di template. */
export function openingImport(accounts, values) {
  const fields = openingFields(accounts);
  return {
    noun: 'akun',
    title: 'Impor Saldo Awal',
    subtitle: 'Isi saldo banyak akun sekaligus dari file Excel',
    hint: 'Unduh template berisi semua akun, isi angkanya, lalu unggah di bawah.',
    verb: ['Masukkan', 'dimasukkan ke halaman'],
    file: 'template-impor-saldo-awal.xlsx',
    fields,
    template: () => template(fields, accounts, values),
    check(rows) {
      const unique = uniqueChecker('Nomor Akun', [], '');
      const items = rows
        .map(({ n, cells }) => {
          const { values: v, errors } = checkCells(cells, fields);
          const twice = unique(v.account, n);
          if (twice) errors.push(twice);
          if (v.debit && v.credit) errors.push('Isi salah satu saja, Debit atau Kredit');
          if (Math.max(v.debit, v.credit) > MAX_AMOUNT) errors.push(`Nominal paling besar ${rupiah(MAX_AMOUNT)} per akun`);
          return { n, values: v, errors };
        })
        // Akun tanpa saldo memang dibiarkan kosong di template, jadi tidak perlu ditampilkan.
        .filter((r) => r.errors.length || r.values.debit || r.values.credit);
      if (!items.length) throw new SheetError('Belum ada akun yang diisi Debit atau Kreditnya.');
      return items;
    },
    build: (items) =>
      Object.fromEntries(items.map(({ values: v }) => [v.account.split(' · ')[0], { debit: v.debit ?? 0, credit: v.credit ?? 0 }])),
    columns: [
      { label: 'Akun', render: (v) => v.account, strong: true },
      { label: 'Debit', right: true, render: (v) => v.debit > 0 && rupiah(v.debit) },
      { label: 'Kredit', right: true, render: (v) => v.credit > 0 && rupiah(v.credit) },
    ],
  };
}
