// Aturan impor Excel untuk Produk & Jasa, Kategori Produk, dan Satuan.
// Kolom dan syaratnya mengikuti form tambah satu per satu (ProductForm dan MasterList).
import { checkCells, importTemplate, uniqueChecker } from '@/lib/importSheet.js';
import { rupiah } from '@/pages/Penjualan/utils.js';
import { buyTaxOptions, emptyProduct, generateSku, KIND, saleTaxOptions } from './catalog.js';
import { expenseOptions, inventoryOptions, receivableOptions, revenueOptions } from './productAccounts.js';

const YA_TIDAK = ['Ya', 'Tidak'];
const labels = (options) => options.map((o) => o.label);
const valueOf = (options, label) => options.find((o) => o.label === label)?.value ?? null;

// Beberapa ratus data dibuat dalam milidetik yang sama, jadi id dan SKU diberi urutan / dicek ulang.
const freshId = (id, taken) => {
  let next = id;
  for (let i = 2; taken.has(next); i++) next = `${id}-${i}`;
  taken.add(next);
  return next;
};
const freshSku = (taken) => {
  let sku = generateSku();
  while (taken.has(sku.toLowerCase())) sku = generateSku();
  taken.add(sku.toLowerCase());
  return sku;
};

// ---------------------------------------------------------------------------
// Kategori & satuan
// ---------------------------------------------------------------------------

function masterImport({ noun, label, title, heading, sheet, file, examples, entries, where, idOf }) {
  const fields = [
    { key: 'name', label, group: heading, width: 40, required: true, max: 100, rule: 'Maksimal 100 karakter. Harus unik di aplikasi dan di file; huruf besar dan kecil dianggap sama.', example: examples[0][0] },
    { key: 'description', label: 'Deskripsi', group: 'KETERANGAN', width: 60, max: 255, rule: 'Keterangan singkat supaya tim paham kegunaannya.', example: examples[0][1] },
  ];
  return {
    noun,
    title: `Impor ${title}`,
    file,
    fields,
    template: () =>
      importTemplate({
        noun: heading,
        title: `Template impor ${noun}`,
        sheet,
        intro: `Isi mulai baris 6. Kolom (*) wajib. Satu baris = satu ${noun} baru. Lihat lembar petunjuk untuk aturan tiap kolom.`,
        fields,
        notes: [],
        examples: examples.map(([name, description]) => [name, description, `${title} baru`]),
      }),
    check(rows) {
      const unique = uniqueChecker(label, entries.map((e) => e.name), where);
      return rows.map(({ n, cells }) => {
        const { values, errors } = checkCells(cells, fields);
        const dup = unique(values.name, n);
        if (dup) errors.push(dup);
        return { n, values, errors };
      });
    },
    build(items) {
      const taken = new Set(entries.map((e) => e.id));
      const createdAt = new Date().toISOString();
      return items.map(({ values }) => ({ id: freshId(idOf(values.name), taken), ...values, createdAt }));
    },
    columns: [
      { label: 'Nama', render: (v) => v.name, strong: true },
      { label: 'Deskripsi', render: (v) => v.description || '—' },
    ],
  };
}

export const categoryImport = (entries) =>
  masterImport({
    noun: 'kategori',
    label: 'Nama Kategori',
    heading: 'KATEGORI PRODUK',
    title: 'Kategori Produk',
    sheet: 'Template Kategori',
    file: 'template-impor-kategori-produk.xlsx',
    examples: [['Material Teknik', 'Material plumbing, elektrikal, dan sipil'], ['Home Service', 'Pekerjaan perbaikan di dalam unit']],
    entries,
    where: 'daftar kategori',
    idOf: (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'kategori',
  });

export const unitImport = (entries) =>
  masterImport({
    noun: 'satuan',
    label: 'Nama Satuan',
    heading: 'SATUAN',
    title: 'Satuan',
    sheet: 'Template Satuan',
    file: 'template-impor-satuan.xlsx',
    examples: [['roll', 'Satu gulungan'], ['m2', 'Meter persegi']],
    entries,
    where: 'daftar satuan',
    // id satuan = namanya, karena dokumen Pembelian menyimpan satuan sebagai teks.
    idOf: (name) => name,
  });

// ---------------------------------------------------------------------------
// Produk & jasa
// ---------------------------------------------------------------------------

const INFO = 'INFORMASI PRODUK';
const JUAL = 'PENJUALAN';
const BELI = 'PEMBELIAN';
const STOK = 'PERSEDIAAN';

const productFields = (categories, units) => {
  const described = (list) => ({ label: 'Deskripsi', values: list.map((x) => x.description ?? '') });
  const accountRef = (label) => ({ sheet: 'Referensi Akun', label });
  const taxRef = (label) => ({ sheet: 'Referensi Pajak', label });
  const unit = { ref: { sheet: 'Referensi Satuan', label: 'Nama Satuan', extra: described(units) }, options: units.map((u) => u.name), unknown: 'belum ada di menu Satuan', width: 16, example: 'pcs' };
  const account = { byCode: true, unknown: 'tidak ada di pilihan akun', width: 40 };
  return [
    { key: 'name', label: 'Nama Produk', group: INFO, width: 34, required: true, max: 255, rule: 'Maksimal 255 karakter. Harus unik di katalog dan di file; huruf besar dan kecil dianggap sama.', example: 'Lampu LED 12 W' },
    { key: 'sku', label: 'SKU', group: INFO, width: 22, max: 100, rule: 'Harus unik. Kosongkan supaya dibuat otomatis.', example: 'LED-12W' },
    { key: 'category', label: 'Kategori', group: INFO, width: 24, required: true, ref: { sheet: 'Referensi Kategori', label: 'Nama Kategori', extra: described(categories) }, options: categories.map((c) => c.name), unknown: 'belum ada di menu Kategori Produk', rule: 'Pilih dari daftar. Tambahkan kategori baru lebih dulu di menu Kategori Produk.', example: 'Material Teknik' },
    { key: 'kind', label: 'Jenis', hint: 'Barang/Jasa', group: INFO, width: 18, required: true, options: Object.values(KIND), rule: 'Barang atau Jasa.', example: 'Barang' },
    { key: 'description', label: 'Deskripsi', group: INFO, width: 36, max: 500, rule: 'Keterangan yang ikut terisi di baris dokumen.', example: 'Lampu LED bulb 12 watt putih' },
    { key: 'externalCode', label: 'Kode Eksternal', group: INFO, width: 18, max: 100, rule: 'Kode dari sistem lain.', example: 'BRG-0012' },

    { key: 'sellable', label: 'Dijual', hint: 'Ya/Tidak', group: JUAL, width: 18, options: YA_TIDAK, rule: 'Ya bila dijual ke pelanggan. Kosong berarti Tidak. Dijual atau Dibeli harus ada yang Ya.', example: 'Ya' },
    { key: 'salePrice', label: 'Harga Jual', group: JUAL, width: 18, money: true, rule: 'Wajib lebih dari 0 bila Dijual = Ya. Angka tanpa Rp dan pemisah ribuan.', example: '45000' },
    { ...unit, key: 'saleUnit', label: 'Satuan Jual', group: JUAL, rule: 'Wajib bila Dijual = Ya.' },
    { key: 'saleTax', label: 'Pajak Penjualan', group: JUAL, ref: taxRef('Pajak Penjualan'), width: 18, options: labels(saleTaxOptions), rule: 'Kosong berarti tanpa pajak.', example: 'PPN 11%' },
    { ...account, key: 'saleAccount', label: 'Akun Penjualan', group: JUAL, ref: accountRef('Akun Penjualan'), options: labels(revenueOptions), rule: 'Wajib bila Dijual = Ya. Akun bersaldo normal kredit.', example: revenueOptions.find((o) => o.value === '4-20005')?.label },
    { ...account, key: 'arAccount', label: 'Akun Piutang', group: JUAL, ref: accountRef('Akun Piutang'), options: labels(receivableOptions), rule: 'Wajib bila Dijual = Ya. Akun bersaldo normal debit.', example: receivableOptions.find((o) => o.value === '1-10108')?.label },

    { key: 'purchasable', label: 'Dibeli', hint: 'Ya/Tidak', group: BELI, width: 20, options: YA_TIDAK, rule: 'Ya bila dibeli dari vendor. Kosong berarti Tidak.', example: 'Ya' },
    { key: 'buyPrice', label: 'Harga Beli', group: BELI, width: 18, money: true, rule: 'Harga acuan. Kosong berarti 0, misalnya untuk tagihan rutin.', example: '30000' },
    { ...unit, key: 'buyUnit', label: 'Satuan Beli', group: BELI, rule: 'Wajib bila Dibeli = Ya.' },
    { key: 'buyTax', label: 'Pajak Pembelian', group: BELI, ref: taxRef('Pajak Pembelian'), width: 18, options: labels(buyTaxOptions), rule: 'Kosong berarti tanpa pajak.', example: 'PPN 11%' },
    { ...account, key: 'buyAccount', label: 'Akun Pembelian', group: BELI, ref: accountRef('Akun Pembelian'), options: labels(expenseOptions), rule: 'Wajib bila Dibeli = Ya. Akun beban, atau aset tetap untuk peralatan.', example: expenseOptions.find((o) => o.value === '6-30009')?.label },

    { key: 'tracked', label: 'Lacak Stok', hint: 'Ya/Tidak', group: STOK, width: 19, options: YA_TIDAK, rule: 'Kosong berarti Ya untuk Barang dan Tidak untuk Jasa. Jasa tidak bisa dilacak stoknya.', example: 'Ya' },
    { ...unit, key: 'baseUnit', label: 'Satuan Dasar', group: STOK, rule: 'Satuan saat stok dicatat di gudang. Kosong berarti mengikuti Satuan Beli, lalu Satuan Jual.' },
    { ...account, key: 'inventoryAccount', label: 'Akun Persediaan', group: STOK, ref: accountRef('Akun Persediaan'), options: labels(inventoryOptions), rule: 'Wajib bila stok dilacak.', example: inventoryOptions[0]?.label },
  ];
};

// Kolom tiap blok. Blok yang mati tetapi kolomnya terisi hampir pasti salah isi, jadi ditolak
// daripada nilainya hilang diam-diam.
const BLOCKS = {
  sellable: { keys: ['salePrice', 'saleUnit', 'saleTax', 'saleAccount', 'arAccount'], required: ['saleUnit', 'saleAccount', 'arAccount'] },
  purchasable: { keys: ['buyPrice', 'buyUnit', 'buyTax', 'buyAccount'], required: ['buyUnit', 'buyAccount'] },
  tracked: { keys: ['baseUnit', 'inventoryAccount'], required: ['inventoryAccount'] },
};

export function productImport({ products, categories, units }) {
  const fields = productFields(categories, units);
  const labelOf = Object.fromEntries(fields.map((f) => [f.key, f.label]));

  const checkRow = (cells) => {
    const { values: v, errors } = checkCells(cells, fields);
    const blank = (k) => cells[k] === '';
    const on = {
      sellable: v.sellable === 'Ya',
      purchasable: v.purchasable === 'Ya',
      tracked: blank('tracked') ? v.kind === KIND.barang : v.tracked === 'Ya',
    };
    // Blok hanya dinilai bila sakelarnya sendiri terbaca, supaya satu salah ketik tidak
    // memunculkan banyak pesan turunan.
    const known = (k) => blank(k) || v[k] !== '';
    for (const [k, block] of Object.entries(BLOCKS)) {
      if (!known(k)) continue;
      if (on[k]) block.required.filter(blank).forEach((f) => errors.push(`${labelOf[f]} wajib diisi karena ${k === 'tracked' && blank(k) ? 'stok Barang dilacak' : `${labelOf[k]} = Ya`}`));
      else if (k !== 'tracked' || v.kind) {
        const filled = block.keys.filter((f) => !blank(f) && cells[f] !== 0);
        if (filled.length) errors.push(`${filled.map((f) => labelOf[f]).join(', ')} terisi padahal ${labelOf[k]} tidak Ya`);
      }
    }
    if (on.sellable && (blank('salePrice') || v.salePrice === 0)) errors.push('Harga Jual harus lebih dari 0');
    if (v.kind === KIND.jasa && on.tracked) errors.push('Jasa tidak bisa dilacak stoknya');
    if (known('sellable') && known('purchasable') && !on.sellable && !on.purchasable)
      errors.push('Isi Ya di Dijual, Dibeli, atau keduanya');
    if (on.purchasable && blank('buyPrice')) v.buyPrice = 0;
    return { values: { ...v, ...on }, errors };
  };

  return {
    noun: 'produk',
    title: 'Impor Produk & Jasa',
    file: 'template-impor-produk-jasa.xlsx',
    fields,
    template: () =>
      importTemplate({
        noun: 'PRODUK & JASA',
        title: 'Template impor produk & jasa',
        sheet: 'Template Produk',
        intro:
          'Isi mulai baris 6. Kolom (*) wajib. Satu baris = satu produk atau jasa baru. Lihat lembar petunjuk dan lembar referensi. Stok awal diisi di Mutasi Stok.',
        fields,
        notes: [
          ['Stok awal', 'Jumlah stok awal tidak diimpor di sini. Setelah produknya tersimpan, buka Mutasi Stok, lalu pilih Tambah mutasi dan Impor stok awal.'],
          ['Pilihan lama', 'Unduh ulang template setelah menambah kategori, satuan, atau akun supaya pilihannya ikut baru.'],
        ],
        examples: [
          ['Lampu LED 12 W | Barang', 'Dijual Ya | 45000 | pcs | PPN 11% dan Dibeli Ya | 30000 | pcs | PPN 11%, Lacak Stok Ya', 'Barang dijual, dibeli, dan distok'],
          ['Jasa cat dinding | Jasa', 'Dijual Ya | 150000 | m2 | tanpa pajak, kolom PEMBELIAN dan PERSEDIAAN dikosongkan', 'Jasa yang hanya dijual'],
          ['Tagihan genset | Jasa', 'Dibeli Ya | harga kosong | bulan, kolom PENJUALAN dan PERSEDIAAN dikosongkan', 'Tagihan rutin dari vendor'],
        ],
      }),
    check(rows) {
      const uniqueName = uniqueChecker('Nama Produk', products.map((p) => p.name), 'katalog');
      const uniqueSku = uniqueChecker('SKU', products.map((p) => p.sku), 'katalog');
      return rows.map(({ n, cells }) => {
        const { values, errors } = checkRow(cells);
        errors.push(...[uniqueName(values.name, n), uniqueSku(values.sku, n)].filter(Boolean));
        return { n, values, errors };
      });
    },
    build(items) {
      const now = new Date();
      const at = now.toISOString();
      const ids = new Set(products.map((p) => p.id));
      const skus = new Set([...products.map((p) => p.sku), ...items.map((i) => i.values.sku)].map((s) => s.toLowerCase()));
      const unitId = (name) => units.find((u) => u.name === name)?.id ?? null;
      return items.map(({ values: v }, i) => {
        const buyUnitId = unitId(v.buyUnit);
        const saleUnitId = unitId(v.saleUnit);
        return {
          ...emptyProduct(),
          id: freshId(`p${now.getTime()}-${i + 1}`, ids),
          sku: v.sku || freshSku(skus),
          name: v.name,
          description: v.description,
          externalCode: v.externalCode,
          categoryId: categories.find((c) => c.name === v.category).id,
          kind: v.kind === KIND.barang ? 'barang' : 'jasa',
          sellable: v.sellable,
          salePrice: v.salePrice ?? 0,
          saleUnitId,
          saleTax: valueOf(saleTaxOptions, v.saleTax),
          saleAccount: valueOf(revenueOptions, v.saleAccount),
          ...(v.sellable && { arAccount: valueOf(receivableOptions, v.arAccount) }),
          purchasable: v.purchasable,
          buyPrice: v.buyPrice ?? 0,
          buyUnitId,
          buyTax: valueOf(buyTaxOptions, v.buyTax),
          buyAccount: valueOf(expenseOptions, v.buyAccount),
          tracked: v.tracked,
          baseUnitId: v.tracked ? (unitId(v.baseUnit) ?? buyUnitId ?? saleUnitId) : null,
          inventoryAccount: valueOf(inventoryOptions, v.inventoryAccount),
          createdAt: at,
          updatedAt: at,
        };
      });
    },
    columns: [
      { label: 'Produk', render: (v) => v.name, sub: (v) => v.sku || 'SKU dibuat otomatis', strong: true },
      { label: 'Kategori', render: (v) => v.category || '—', sub: (v) => v.kind },
      { label: 'Harga Jual', right: true, render: (v) => (v.sellable && v.salePrice != null ? rupiah(v.salePrice) : '—'), sub: (v) => v.sellable && v.saleUnit && `/ ${v.saleUnit}` },
      { label: 'Harga Beli', right: true, render: (v) => (v.purchasable && v.buyPrice != null ? rupiah(v.buyPrice) : '—'), sub: (v) => v.purchasable && v.buyUnit && `/ ${v.buyUnit}` },
      { label: 'Stok', nowrap: true, render: (v) => (v.tracked ? 'Dilacak' : 'Tidak dilacak') },
    ],
  };
}
