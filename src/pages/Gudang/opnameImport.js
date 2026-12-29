// Impor Excel untuk hasil hitung satu Stok Opname yang sedang berjalan. Template sudah berisi
// produk di daftar hitungnya, jadi petugas cukup mengisi jumlah. Saldo buku sengaja tidak pernah
// ditulis di file, dan peran yang menghitung tidak mendapat kolom alasan maupun angka selisih:
// aturannya sama dengan lembar hitung cetak dan halaman detail (blind count).
import { checkCells, importTemplate, keyOf, uniqueChecker } from '@/lib/importSheet.js';
import { SheetError } from '@/lib/readSheet.js';
import { unitName } from '@/pages/Produk/catalog.js';
import { diffQty, foundLine, OPNAME_REASON, patchLine, reasonFitsDiff, reasonOptions } from './opname.js';
import { getAverageCost } from './stock.js';

const HITUNG = 'HASIL HITUNG';
const SELISIH = 'SELISIH';
const DOKUMEN = 'DOKUMEN';
const FOUND_ROWS = 20;

const number = new Intl.NumberFormat('id-ID');
const REASONS = Object.entries(OPNAME_REASON).map(([value, r]) => ({ value, label: r.label }));
const DIR = { loss: 'Stok kurang', gain: 'Stok lebih', both: 'Stok kurang atau lebih' };

// Nama produk yang kembar dibedakan dengan SKU-nya.
export function productLabels(products) {
  const count = new Map();
  for (const p of products) count.set(keyOf(p.name), (count.get(keyOf(p.name)) ?? 0) + 1);
  return new Map(products.map((p) => [count.get(keyOf(p.name)) > 1 ? `${p.name} · ${p.sku || p.id}` : p.name, p]));
}

/** Spesifikasi ImportModal. build() mengembalikan seluruh baris opname yang sudah diperbarui. */
export function opnameImport({ opname, products, units, moves, blind }) {
  const lines = opname.lines ?? [];
  const lineOf = new Map(lines.map((l) => [l.productId, l]));
  // Produk yang sudah tidak dilacak tetap bisa diisi selama masih ada di daftar hitung.
  const labels = productLabels(products.filter((p) => p.tracked || lineOf.has(p.id)));
  const labelOf = new Map([...labels].map(([label, p]) => [p.id, label]));
  const unitOf = (p) => unitName(units, p?.baseUnitId ?? p?.buyUnitId) ?? '';
  const catalog = [...labels.values()];

  const fields = [
    {
      key: 'product', label: 'Produk', group: HITUNG, width: 40, required: true, options: [...labels.keys()],
      ref: { sheet: 'Referensi Produk', label: 'Produk', extra: [{ label: 'SKU', values: catalog.map((p) => p.sku ?? '') }, { label: 'Satuan', values: catalog.map(unitOf) }] },
      unknown: 'tidak ada di lembar Referensi Produk',
      rule: 'Sudah terisi semua produk di daftar hitung. Barang lain yang ditemukan di rak ditambahkan di baris kosong di bawahnya.', example: labelOf.get(lines[0]?.productId) ?? labels.keys().next().value,
    },
    { key: 'unit', label: 'Satuan', group: HITUNG, width: 16, rule: 'Sudah terisi. Jumlah selalu dihitung dalam satuan ini.', example: unitOf(products.find((p) => p.id === lines[0]?.productId) ?? catalog[0]) },
    { key: 'qty', label: 'Jumlah Hitung', group: HITUNG, width: 20, money: true, numFmt: 'General', rule: 'Hasil hitungan fisik, tanpa pemisah ribuan. Tulis 0 bila barangnya memang tidak ada. Kosong berarti belum dihitung.', example: '25' },
    ...(blind
      ? []
      : [
          { key: 'reason', label: 'Alasan Selisih', group: SELISIH, width: 24, options: REASONS.map((r) => r.label), ref: { sheet: 'Referensi Alasan', label: 'Alasan Selisih', extra: { label: 'Dipakai untuk', values: REASONS.map((r) => DIR[OPNAME_REASON[r.value].dir]) } }, unknown: 'tidak ada di lembar Referensi Alasan', rule: 'Hanya bila jumlahnya berbeda dengan saldo buku. Boleh dikosongkan dulu, lalu dipilih di halaman opname.', example: 'Rusak' },
          { key: 'note', label: 'Catatan', group: SELISIH, width: 36, max: 255, rule: 'Wajib bila alasannya Lainnya.', example: 'Kemasan sobek terkena air' },
        ]),
    { key: 'doc', label: 'No. Opname', group: DOKUMEN, width: 24, options: [opname.number], unknown: `berbeda dengan opname yang sedang dibuka, yaitu ${opname.number}`, rule: 'Sudah terisi, supaya file tidak tertukar dengan opname lain. Boleh kosong untuk barang yang ditambahkan.', example: opname.number },
  ];
  const row = (values) => fields.map((f) => values[f.key] ?? '');
  const reasonKey = (label) => REASONS.find((r) => r.label === label)?.value ?? null;

  const next = (values) => {
    const p = labels.get(values.product);
    const line = lineOf.get(p.id) ?? foundLine(p.id, getAverageCost(moves, p.id, opname.date));
    // Alasan yang kosong di file tidak menghapus alasan yang sudah dipilih di halaman.
    const reason = reasonKey(values.reason);
    return patchLine(line, { countedQty: values.qty, needsRecount: false, ...(reason && { reason }), ...(values.note && { note: values.note }) });
  };

  return {
    noun: 'produk',
    title: 'Impor Hasil Hitung',
    subtitle: `Isi jumlah hitung ${opname.number} sekaligus dari file Excel`,
    hint: 'Unduh template berisi daftar produknya, isi jumlahnya, lalu unggah di bawah.',
    verb: ['Masukkan', 'dimasukkan'],
    file: `template-hasil-hitung-${opname.number.replaceAll('/', '-')}.xlsx`,
    fields,
    template: () =>
      importTemplate({
        noun: 'HASIL HITUNG STOK OPNAME',
        title: 'Template hasil hitung stok opname',
        sheet: 'Template Hasil Hitung',
        intro: `${opname.number}. Isi Jumlah Hitung sesuai barang yang ada di rak. Tulis 0 bila barangnya tidak ada, kosongkan bila belum dihitung.`,
        fields,
        prefill: [
          ...lines.map((l) =>
            row({
              product: labelOf.get(l.productId), unit: unitOf(products.find((p) => p.id === l.productId)),
              qty: l.needsRecount ? '' : l.countedQty, reason: diffQty(l) ? OPNAME_REASON[l.reason]?.label : '', note: l.note, doc: opname.number,
            }),
          ),
          ...Array.from({ length: FOUND_ROWS }, () => row({})),
        ],
        howTo: 'Lembar Template Hasil Hitung sudah berisi produk di daftar hitung beserta jumlah yang sudah diisi di halaman. Gunakan nilai, bukan rumus Excel. Contoh di bawah tidak ikut diimpor.',
        result: 'Jumlah di file menggantikan jumlah yang sudah diisi di halaman. Produk yang kosong tidak berubah. Stok baru berubah setelah opname disetujui, jadi file yang sama aman diunggah ulang.',
        notes: [
          ['Barang ditemukan di rak', 'Barang yang tidak ada di daftar ditulis di baris kosong paling bawah: pilih Produk, lalu isi Jumlah Hitung.'],
          ['Saldo buku', 'Tidak ditulis di file ini supaya hitungannya jujur.'],
        ],
        examples: [
          ['Produk di daftar', '25', 'Barang di rak ada 25'],
          ['Produk di daftar', '0', 'Sudah dicari dan barangnya tidak ada'],
          ['Produk di daftar', '(kosong)', 'Belum dihitung, jadi tidak berubah'],
        ],
      }),
    check(rows) {
      const unique = uniqueChecker('Produk', [], '');
      const items = rows
        .map(({ n, cells }) => {
          const { values, errors } = checkCells(cells, fields);
          const p = labels.get(values.product);
          const line = p && lineOf.get(p.id);
          const empty = cells.qty === '';
          // Baris bawaan yang kosong tidak dihitung kembar dengan produk yang ditulis di baris lain.
          const twice = !empty && unique(values.product, n);
          if (twice) errors.push(twice);
          if (p && values.unit && keyOf(values.unit) !== keyOf(unitOf(p))) errors.push(`Satuan ${values.product} adalah ${unitOf(p)}, bukan ${values.unit}`);
          if (p && !line && empty) errors.push('Jumlah Hitung wajib diisi untuk barang yang ditambahkan');
          if (p && !line && values.qty === 0) errors.push('Tidak ada di daftar hitung, jadi jumlahnya harus lebih dari 0');
          if (!blind && p && values.qty != null) {
            const diff = values.qty - (line?.bookQty ?? 0);
            const reason = reasonKey(values.reason);
            if (reason && !diff) errors.push('Alasan Selisih dikosongkan, karena jumlahnya sama dengan saldo buku');
            else if (reason && !reasonFitsDiff(reason, diff))
              errors.push(`Alasan ${values.reason} tidak cocok untuk stok ${diff > 0 ? 'lebih' : 'kurang'}. Pilih ${reasonOptions(diff).map((r) => r.label).join(', ')}`);
            if (reason === 'lainnya' && diff && !values.note && !line?.note) errors.push('Catatan wajib diisi bila alasannya Lainnya');
            Object.assign(values, { diff });
          }
          return { n, values: { ...values, found: !!p && !line, before: line?.countedQty, unit: unitOf(p) }, errors, empty };
        })
        // Yang belum dihitung memang dibiarkan kosong di template, jadi tidak perlu ditampilkan.
        .filter((r) => r.errors.length || !r.empty);
      if (!items.length) throw new SheetError('Belum ada Jumlah Hitung yang diisi.');
      return items;
    },
    build(items) {
      const made = new Map(items.map(({ values }) => [labels.get(values.product).id, next(values)]));
      return [...lines.map((l) => made.get(l.productId) ?? l), ...[...made.values()].filter((l) => !lineOf.has(l.productId))];
    },
    columns: [
      { label: 'Produk', strong: true, render: (v) => v.product, sub: (v) => v.found && 'Ditemukan di rak, tidak ada di daftar hitung' },
      {
        label: 'Jumlah hitung', right: true, nowrap: true,
        render: (v) => v.qty != null && `${number.format(v.qty)} ${v.unit}`,
        sub: (v) => v.before != null && v.before !== v.qty && `Sebelumnya ${number.format(v.before)}`,
      },
      ...(blind
        ? []
        : [
            { label: 'Selisih', right: true, nowrap: true, render: (v) => v.diff != null && (v.diff > 0 ? `+${number.format(v.diff)}` : number.format(v.diff)) },
            { label: 'Alasan', render: (v) => v.reason, sub: (v) => v.note },
          ]),
    ],
  };
}
