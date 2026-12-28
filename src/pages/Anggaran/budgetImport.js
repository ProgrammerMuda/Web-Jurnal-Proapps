// Impor Excel untuk isian anggaran: satu baris = satu akun, dua belas kolom bulan. Hasilnya masuk
// ke grid Editor, belum tersimpan, jadi tetap melewati Simpan draf dan persetujuan seperti biasa.
import { checkCells, importTemplate, uniqueChecker } from '@/lib/importSheet.js';
import { SheetError } from '@/lib/readSheet.js';
import { MAX_AMOUNT } from '@/pages/DaftarAkun/journalRules.js';
import { PL_SECTIONS } from '@/pages/LaporanKeuangan/ledger.js';
import { rupiah } from '@/pages/Penjualan/utils.js';
import { budgetableAccounts, MONTHS, RARELY_BUDGETED, sectionOf, spreadEven, sum } from './budget.js';

const labelOf = (a) => `${a.code} · ${a.name}`;
const codeOf = (label) => label.split(' · ')[0];
const M = MONTHS.map((_, i) => `m${i}`);

/** Spesifikasi ImportModal. `lines` = isian yang sedang tampil, ikut ditulis di template. */
export function budgetImport({ year, lines }) {
  // Urut seperti laporan laba rugi. Akun yang jarang dianggarkan tetap bisa dipilih dari referensi.
  const order = (a) => PL_SECTIONS.findIndex((s) => s.key === sectionOf(a.code)?.key);
  const accounts = [...budgetableAccounts].sort((a, b) => order(a) - order(b) || a.code.localeCompare(b.code));
  const listed = accounts.filter((a) => lines[a.code] || !RARELY_BUDGETED.has(a.code));

  const fields = [
    {
      key: 'account', label: 'Akun', group: 'AKUN', width: 50, required: true, byCode: true, options: accounts.map(labelOf),
      ref: { sheet: 'Referensi Akun', label: 'Akun', extra: { label: 'Kelompok', values: accounts.map((a) => sectionOf(a.code)?.label ?? '') } },
      unknown: 'tidak ada di lembar Referensi Akun, atau merupakan akun induk',
      rule: 'Sudah terisi akun laba rugi yang biasa dianggarkan. Akun lain bisa dipilih dari lembar Referensi Akun. Satu akun hanya boleh muncul satu kali.', example: accounts[0] && labelOf(accounts[0]),
    },
    ...MONTHS.map((label, i) => ({
      key: M[i], label, group: 'ANGGARAN PER BULAN', width: 18, money: true,
      rule: 'Angka tanpa Rp dan pemisah ribuan, dibulatkan ke rupiah. Beban juga ditulis sebagai angka positif. Kosong berarti Rp 0 untuk bulan itu.', example: '10000000',
    })),
    { key: 'year', label: 'Setahun', group: 'ATAU SETAHUN', width: 20, money: true, rule: 'Isi ini saja bila anggarannya sama tiap bulan; dibagi rata ke 12 bulan. Kosongkan bila kolom bulan sudah diisi.', example: '120000000' },
  ];

  const monthsOf = (v) => (M.some((k) => v[k] != null) ? M.map((k) => Math.round(v[k] ?? 0)) : spreadEven(v.year));

  return {
    noun: 'akun',
    title: `Impor Anggaran ${year}`,
    subtitle: 'Isi anggaran banyak akun sekaligus dari file Excel',
    hint: 'Unduh template berisi daftar akun, isi angkanya, lalu unggah di bawah.',
    verb: ['Masukkan', 'dimasukkan ke halaman'],
    file: `template-impor-anggaran-${year}.xlsx`,
    fields,
    template: () =>
      importTemplate({
        noun: `ANGGARAN ${year}`,
        title: 'Template impor anggaran',
        sheet: 'Template Anggaran',
        intro: 'Isi kolom bulan, atau kolom Setahun saja untuk dibagi rata. Akun yang tidak dianggarkan dibiarkan kosong.',
        fields,
        prefill: listed.map((a) => [labelOf(a), ...(lines[a.code]?.map((v) => Math.round(v)) ?? M.map(() => '')), '']),
        howTo: 'Lembar Template Anggaran sudah berisi daftar akun beserta angka yang sedang tampil di halaman. Ubah angkanya saja. Gunakan nilai, bukan rumus Excel. Contoh di bawah tidak ikut diimpor.',
        result: 'Angka di file menggantikan isian akun yang sama di halaman. Akun yang kosong atau tidak ada di file tidak berubah. Anggaran baru tersimpan setelah Anda menekan Simpan draf atau Ajukan persetujuan, jadi file yang sama aman diunggah ulang.',
        notes: [['Menghapus akun', 'Akun yang tidak jadi dianggarkan dihapus di halaman anggaran, bukan dengan mengosongkan barisnya di file.']],
        examples: [
          ['Angka berbeda tiap bulan', 'Januari 10000000 | Februari 12000000 | dan seterusnya', 'Setahun dikosongkan'],
          ['Angka sama tiap bulan', 'Setahun 120000000', 'Kolom bulan dikosongkan; tiap bulan menjadi 10000000'],
        ],
      }),
    check(rows) {
      const unique = uniqueChecker('Akun', [], '');
      const items = rows
        .map(({ n, cells }) => {
          const { values, errors } = checkCells(cells, fields);
          const filled = M.filter((k) => cells[k] !== '');
          const empty = !filled.length && cells.year === '';
          // Baris bawaan yang kosong tidak dihitung kembar dengan akun yang ditulis di baris lain.
          const twice = !empty && unique(values.account, n);
          if (twice) errors.push(twice);
          if (!errors.length && !empty) {
            const total = sum(monthsOf(values));
            if (filled.length && values.year != null && Math.round(values.year) !== total) errors.push(`Setahun ${rupiah(values.year)} berbeda dengan jumlah bulannya, yaitu ${rupiah(total)}. Isi salah satu saja`);
            if (total > MAX_AMOUNT) errors.push(`Anggaran setahun paling besar ${rupiah(MAX_AMOUNT)} per akun`);
            const code = codeOf(values.account);
            Object.assign(values, { total, before: lines[code] && sum(lines[code]), section: sectionOf(code)?.label, spread: filled.length ? `${filled.length} bulan diisi` : 'Dibagi rata ke 12 bulan' });
          }
          return { n, values, errors, empty };
        })
        // Akun yang tidak dianggarkan memang dibiarkan kosong di template, jadi tidak perlu ditampilkan.
        .filter((r) => r.errors.length || !r.empty);
      if (!items.length) throw new SheetError('Belum ada akun yang diisi angkanya.');
      return items;
    },
    build: (items) => Object.fromEntries(items.map(({ values }) => [codeOf(values.account), monthsOf(values)])),
    columns: [
      { label: 'Akun', strong: true, render: (v) => v.account, sub: (v) => v.section },
      { label: 'Pengisian', render: (v) => v.spread },
      { label: 'Anggaran setahun', right: true, nowrap: true, strong: true, render: (v) => v.total != null && rupiah(v.total), sub: (v) => v.before != null && v.before !== v.total && `Sebelumnya ${rupiah(v.before)}` },
    ],
  };
}
