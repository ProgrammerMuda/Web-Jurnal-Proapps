import { checkCells, importTemplate, keyOf, uniqueChecker } from '@/lib/importSheet.js';
import { accountCategories, accounts } from './accounts.js';
import { activeTaxes, categories, CODE, MAX_LEVEL, parentBlocker, toAccount } from './accountRules.js';

function accountFields(taxes) {
  const active = activeTaxes(taxes);
  const info = (label, at) => ({ label, values: accountCategories.map((name) => categories[name][at]) });
  return [
    {
      key: 'category', label: 'Kategori Akun', group: 'IDENTITAS AKUN', width: 30, required: true, options: accountCategories,
      ref: { sheet: 'Referensi Kategori', label: 'Nama Kategori', extra: [info('Kode Kategori', 0), info('Saldo Normal', 2), info('Awalan Nomor Akun', 1)] },
      rule: 'Pilih nama kategori sesuai form tambah akun. Kategori menentukan awalan nomor dan saldo normal akun, lihat lembar Referensi Kategori.', example: 'Kas & Bank',
    },
    { key: 'code', label: 'Nomor Akun', group: 'IDENTITAS AKUN', width: 24, required: true, rule: 'Format X-XXXXX (huruf boleh sesudah tanda hubung) atau kode lama 4–50 digit tanpa spasi. Awalan mengikuti kategori. Nomor harus unik di site dan file.', example: '1-19001' },
    { key: 'name', label: 'Nama Akun', max: 255, group: 'IDENTITAS AKUN', width: 40, required: true, rule: 'Maksimal 255 karakter. Harus unik di site dan file; huruf besar dan kecil dianggap sama.', example: 'Kas Proyek' },
    { key: 'contra', label: 'Akun Kontra', hint: 'Ya/Tidak', group: 'KONTRA & PAJAK', width: 20, options: ['Ya', 'Tidak'], rule: 'Pilih Ya untuk membalik saldo normal kategori. Kosong berarti Tidak.', example: 'Tidak' },
    {
      key: 'tax', label: 'Pajak Default', unknown: 'tidak aktif di Parameter Pajak', group: 'KONTRA & PAJAK', width: 30, options: active,
      ref: { sheet: 'Referensi Pajak', label: 'Pajak Default' },
      locked: 'Belum ada pajak aktif. Kosongkan kolom ini.',
      rule: active.length
        ? 'Pilih pajak aktif dari Parameter Pajak. Kosongkan jika tidak ada pajak atau akun ini merupakan induk.'
        : 'Belum ada pajak aktif. Kosongkan kolom ini atau aktifkan pajak di Parameter Pajak dan unduh ulang template.',
      example: active[0],
    },
    { key: 'description', label: 'Deskripsi', max: 500, group: 'KETERANGAN & HIERARKI', width: 40, rule: 'Maksimal 500 karakter. Jelaskan kegunaan akun bila diperlukan.', example: 'Kas operasional proyek' },
    { key: 'parent', label: 'Nomor Akun Induk', group: 'KETERANGAN & HIERARKI', width: 26, rule: 'Untuk subakun, isi nomor induk yang sudah ada di site atau di file ini. Kosongkan untuk akun tanpa induk.', example: '1-19000' },
  ];
}

const template = (fields) =>
  importTemplate({
    noun: 'AKUN',
    title: 'Template impor akun',
    sheet: 'Template Akun',
    intro: 'Isi mulai baris 6. Kolom (*) wajib. Satu baris = satu akun baru. Lihat lembar petunjuk dan referensi kategori. Saldo awal diisi melalui menu Saldo Awal.',
    fields,
    notes: [
      ['Hierarki', 'Induk dan subakun harus satu kategori. Maksimal 5 tingkat tanpa siklus. Induk tidak boleh diarsip, memiliki transaksi, atau dipakai di pengaturan maupun dokumen.'],
      ['Saldo awal', 'Saldo awal tidak diimpor di sini. Gunakan menu Saldo Awal.'],
      ['Pilihan pajak', 'Unduh ulang template setelah mengubah Parameter Pajak supaya pilihannya ikut baru.'],
    ],
    examples: [
      ['1-19000 | Kas dan Bank Proyek', 'Kas & Bank | Tidak | tanpa pajak | tanpa induk', 'Akun induk'],
      ['1-19001 | Kas Proyek', 'Kas & Bank | Tidak | tanpa pajak | induk 1-19000', 'Subakun'],
      ['1-59001 | Akumulasi Penyusutan Proyek', 'Aktiva Tetap | Ya | tanpa pajak | tanpa induk', 'Akun kontra'],
    ],
  });

/** Spesifikasi ImportModal untuk Daftar Akun. `data` = isi useData(). */
export function accountImport(data) {
  const fields = accountFields(data.companySettings.taxes);
  const site = new Map(accounts.map((a) => [keyOf(a.code), a]));
  const blockOf = parentBlocker(data);

  return {
    noun: 'akun',
    title: 'Impor Akun',
    file: 'template-impor-akun.xlsx',
    fields,
    template: () => template(fields),
    check(rows) {
      const uniqueCode = uniqueChecker('Nomor Akun', accounts.map((a) => a.code), 'Daftar Akun');
      const uniqueName = uniqueChecker('Nama Akun', accounts.map((a) => a.name), 'Daftar Akun');
      const items = rows.map(({ n, cells }) => {
        const { values, errors } = checkCells(cells, fields);
        // Excel menyimpan angka sampai 15 digit; sisanya sudah berubah jadi nol sebelum dibaca.
        if (typeof cells.code === 'number' && cells.code >= 1e15) errors.push('Nomor Akun terlalu panjang untuk sel angka. Ubah format selnya menjadi Teks lalu ketik ulang');
        else if (values.code && !CODE.test(values.code)) errors.push(`Nomor Akun "${values.code}" harus berformat X-XXXXX atau 4–50 digit`);
        else if (values.code && values.category && values.code[0] !== categories[values.category][1])
          errors.push(`Nomor Akun untuk ${values.category} harus diawali ${categories[values.category][1]}`);
        errors.push(...[uniqueCode(values.code, n), uniqueName(values.name, n)].filter(Boolean));
        return { n, values, errors };
      });

      const inFile = new Map();
      items.forEach((it) => {
        const k = keyOf(it.values.code);
        if (k && !inFile.has(k)) inFile.set(k, it);
      });
      const asParent = new Set(items.map((it) => keyOf(it.values.parent)));
      // Tingkat akun: 1 untuk akun tanpa induk; Infinity bila rantai induknya berputar.
      const levelOf = (it) => {
        const seen = new Set();
        let level = 1;
        for (let k = keyOf(it.values.parent); k; level += 1) {
          if (seen.has(k)) return Infinity;
          seen.add(k);
          k = keyOf(site.has(k) ? site.get(k).parent : inFile.get(k)?.values.parent);
        }
        return level;
      };
      items.forEach((it) => {
        const { values: v, errors } = it;
        if (v.tax && v.code && asParent.has(keyOf(v.code))) errors.push('Pajak Default harus kosong karena akun ini menjadi induk');
        const k = keyOf(v.parent);
        if (!k) return;
        const acc = site.get(k);
        const up = acc ?? inFile.get(k)?.values;
        if (k === keyOf(v.code)) errors.push('Nomor Akun Induk sama dengan nomor akunnya sendiri');
        else if (!up) errors.push(`Nomor Akun Induk "${v.parent}" tidak ada di Daftar Akun maupun di file`);
        else {
          if (v.category && up.category && up.category !== v.category) errors.push(`Kategori harus sama dengan induknya (${up.category})`);
          const block = acc && blockOf(acc);
          if (block) errors.push(`Akun ${acc.code} tidak bisa menjadi induk karena ${block}`);
          const level = levelOf(it);
          if (level === Infinity) errors.push('Rantai Nomor Akun Induk berputar kembali ke akun yang sama');
          else if (level > MAX_LEVEL) errors.push(`Hierarki maksimal ${MAX_LEVEL} tingkat, akun ini di tingkat ${level}`);
        }
        v.level = levelOf(it);
      });
      return items;
    },
    build(items) {
      const codes = new Map(items.map(({ values }) => [keyOf(values.code), values.code]));
      return items
        .map(({ values: v }) => {
          const parent = v.parent ? (site.get(keyOf(v.parent))?.code ?? codes.get(keyOf(v.parent))) : null;
          return { level: v.level ?? 1, record: toAccount({ ...v, contra: v.contra === 'Ya', parent }) };
        })
        .sort((a, b) => a.level - b.level)
        .map((x) => x.record);
    },
    columns: [
      { label: 'Akun', render: (v) => v.name, sub: (v) => v.code, strong: true },
      { label: 'Kategori', render: (v) => v.category, sub: (v) => v.contra === 'Ya' && 'Akun kontra' },
      { label: 'Induk', render: (v) => v.parent },
      { label: 'Pajak', render: (v) => v.tax },
    ],
  };
}
