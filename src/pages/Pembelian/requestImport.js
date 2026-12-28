// Impor Excel untuk Permintaan Pembelian, dengan aturan yang sama seperti FppbjForm. Satu baris =
// satu barang atau jasa; baris dengan keperluan dan kedua tanggal yang sama = satu permintaan,
// karena nomor FPPBJ baru dibuat sistem saat disimpan. Hasilnya selalu draf.
import { exampleDate } from '@/lib/today.js';
import { checkCells, importTemplate, keyOf } from '@/lib/importSheet.js';
import { defaultWarehouseId, warehouseOptions } from '@/pages/Gudang/data.js';
import { personLabel, productCatalog, TODAY, units } from './data.js';
import { formatDate, nextNumber, uid } from './utils.js';

const INFO = 'INFORMASI PERMINTAAN';
const ITEM = 'BARANG ATAU JASA';
const MEMO = 'MEMO (OPSIONAL)';
const KINDS = { barang: 'Barang', jasa: 'Jasa' };
const SAME = ['purpose', 'date', 'neededBy'];
const PER_ROW = [...SAME, 'product', 'spec', 'qty', 'unit'];

const groupsOf = (items) => {
  const groups = new Map();
  for (const it of items) {
    if (SAME.some((k) => !it.values[k])) continue;
    const key = SAME.map((k) => keyOf(it.values[k])).join('|');
    groups.set(key, [...(groups.get(key) ?? []), it]);
  }
  return [...groups.values()];
};
// Isi permintaan untuk mengenali file yang terunggah dua kali.
const fingerprint = (d) =>
  JSON.stringify([d.date, d.neededBy, keyOf(d.purpose), d.items.map((i) => [keyOf(i.desc), keyOf(i.spec), i.qty, i.unit].join('|')).sort()]);

/** Spesifikasi ImportModal. build() mengembalikan permintaan draf yang siap ditambahkan. */
export function requestImport({ pb, warehouses }) {
  const catalog = [...productCatalog];
  const productOf = new Map(catalog.map((p) => [p.name, p]));
  const gudang = warehouseOptions(warehouses);
  const recorded = new Map(pb.fppbj.filter((d) => d.status !== 'dibatalkan').map((d) => [fingerprint(d), d.number]));
  const once = 'Cukup diisi di baris pertama permintaan.';

  const fields = [
    { key: 'purpose', label: 'Keperluan', group: INFO, width: 34, required: true, max: 150, rule: 'Isi di setiap baris. Baris dengan Keperluan, Tanggal Permintaan, dan Dibutuhkan Pada yang sama digabung menjadi satu permintaan.', example: 'Pengadaan ATK bulanan' },
    { key: 'date', label: 'Tanggal Permintaan', hint: 'DD/MM/YYYY', group: INFO, width: 24, required: true, date: true, rule: 'Isi di setiap baris. Tidak boleh setelah hari ini.', example: exampleDate() },
    { key: 'neededBy', label: 'Dibutuhkan Pada', hint: 'DD/MM/YYYY', group: INFO, width: 24, required: true, date: true, rule: 'Isi di setiap baris. Tidak boleh sebelum tanggal permintaan.', example: exampleDate(14) },
    { key: 'warehouse', label: 'Lokasi Kirim', group: INFO, width: 34, byCode: true, options: gudang.map((g) => g.label), ref: { sheet: 'Referensi Gudang', label: 'Lokasi Kirim' }, unknown: 'tidak ada di lembar Referensi Gudang', rule: `Gudang tujuan barang. Kosong berarti gudang utama. Kode gudangnya saja juga diterima. ${once}`, example: gudang[0]?.label },
    { key: 'note', label: 'Catatan', group: INFO, width: 36, max: 1000, lines: true, rule: once, example: 'Mohon diprioritaskan karena stok hampir habis' },

    { key: 'product', label: 'Barang / Jasa', group: ITEM, width: 34, required: true, options: catalog.map((p) => p.name), ref: { sheet: 'Referensi Barang Jasa', label: 'Barang / Jasa', extra: [{ label: 'Jenis', values: catalog.map((p) => KINDS[p.kind] ?? '') }, { label: 'Satuan Bawaan', values: catalog.map((p) => p.unit ?? '') }] }, unknown: 'tidak ada di lembar Referensi Barang Jasa', rule: 'Pilih dari lembar Referensi Barang Jasa. Satu baris untuk satu barang atau jasa. Harga tidak diisi, karena datang dari penawaran vendor.', example: catalog[0]?.name },
    { key: 'spec', label: 'Spesifikasi', group: ITEM, width: 34, max: 255, rule: 'Merek, ukuran, warna, atau keterangan lain.', example: 'Putih, 500 lembar per rim' },
    { key: 'qty', label: 'Qty', group: ITEM, width: 14, required: true, money: true, rule: 'Jumlah yang dibutuhkan, minimal 1.', example: '10' },
    { key: 'unit', label: 'Satuan', group: ITEM, width: 18, options: [...units], ref: { sheet: 'Referensi Satuan', label: 'Satuan' }, unknown: 'tidak ada di lembar Referensi Satuan', rule: 'Kosong berarti memakai satuan bawaan barang atau jasanya.', example: catalog[0]?.unit },

    { key: 'iomNo', label: 'Nomor Memo', group: MEMO, width: 24, max: 50, rule: `Internal Office Memo, bila ada. ${once}`, example: 'IOM/OPS/11/021' },
    { key: 'iomDate', label: 'Tanggal Memo', hint: 'DD/MM/YYYY', group: MEMO, width: 24, date: true, rule: `Tidak boleh setelah tanggal permintaan. ${once}`, example: exampleDate(-2) },
  ];
  const dates = `${exampleDate()} | ${exampleDate(14)}`;
  const shared = fields.filter((f) => !PER_ROW.includes(f.key));
  const sharedOf = (rows) => Object.fromEntries(shared.map(({ key }) => [key, rows.find((r) => r.values[key])?.values[key] ?? '']));

  const contentOf = (rows) => {
    const s = sharedOf(rows);
    const { date, neededBy, purpose } = rows[0].values;
    return {
      date,
      neededBy,
      warehouseId: gudang.find((g) => g.label === s.warehouse)?.value ?? defaultWarehouseId(warehouses),
      purpose,
      iom: { no: s.iomNo, date: s.iomDate, files: [] },
      note: s.note,
      items: rows.map(({ values: v }) => {
        const p = productOf.get(v.product);
        return { id: uid('it'), productId: p.id, desc: p.name, spec: v.spec, qty: v.qty, unit: v.unit || p.unit, kind: p.kind };
      }),
    };
  };

  function checkRequest(rows) {
    for (const { key, label } of shared) {
      const source = rows.find((r) => r.values[key]);
      for (const r of rows)
        if (r.values[key] && r.values[key] !== source.values[key]) r.errors.push(`${label} berbeda dengan baris ${source.n}, padahal satu permintaan. Samakan, atau bedakan Keperluannya`);
    }
    const seen = new Map();
    for (const { n, values: v, errors } of rows) {
      if (!v.product) continue;
      const key = [v.product, keyOf(v.spec)].join('|');
      if (seen.has(key)) errors.push(`${v.product} sudah ada di baris ${seen.get(key)} untuk permintaan yang sama. Gabungkan Qty-nya, atau bedakan Spesifikasinya`);
      else seen.set(key, n);
    }
    const memo = rows.find((r) => r.values.iomDate);
    if (memo && memo.values.iomDate > memo.values.date) memo.errors.push('Tanggal Memo tidak boleh setelah Tanggal Permintaan');
    if (rows.some((r) => r.errors.length)) return;
    const same = recorded.get(fingerprint(contentOf(rows)));
    if (same) rows[0].errors.push(`Permintaan yang sama sudah ada, yaitu ${same}`);
  }

  return {
    noun: 'permintaan',
    title: 'Impor Permintaan',
    subtitle: 'Buat permintaan pembelian dari file Excel. Hasilnya draf, lalu diajukan seperti biasa',
    file: 'template-impor-permintaan-pembelian.xlsx',
    fields,
    template: () =>
      importTemplate({
        noun: 'PERMINTAAN PEMBELIAN',
        title: 'Template impor permintaan pembelian',
        sheet: 'Template Permintaan',
        intro: 'Isi mulai baris 6. Kolom (*) wajib. Satu baris = satu barang atau jasa. Keperluan dan kedua tanggal yang sama = satu permintaan.',
        fields,
        notes: [
          ['Permintaan dengan banyak barang', 'Tulis satu barang per baris dan ulangi Keperluan, Tanggal Permintaan, dan Dibutuhkan Pada. Lokasi, catatan, dan memo cukup diisi di baris pertama.'],
          ['Status dan berkas memo', 'Semua permintaan masuk sebagai draf. Buka drafnya untuk melampirkan berkas memo, lalu ajukan.'],
          ['Barang yang belum terdaftar', 'Tambahkan dulu di menu Produk & Jasa dan tandai sebagai produk yang dibeli, lalu unduh ulang template.'],
        ],
        examples: [
          [`Pengadaan ATK bulanan | ${catalog[0]?.name ?? 'Barang A'}`, `${dates} | Qty 10`, 'Barang pertama'],
          [`Pengadaan ATK bulanan | ${catalog[1]?.name ?? 'Barang B'}`, `${dates} | Qty 5`, 'Keperluan dan tanggalnya sama, jadi masuk permintaan yang sama'],
          [`Perlengkapan rapat | ${catalog[4]?.name ?? 'Barang C'}`, `${dates} | Qty 4`, 'Keperluannya beda, jadi permintaan baru'],
        ],
      }),
    count: (items) => groupsOf(items).length,
    check(rows) {
      const items = rows.map(({ n, cells }) => {
        const { values, errors } = checkCells(cells, fields);
        if (values.qty !== null && values.qty < 1) errors.push('Qty minimal 1');
        values.kind = productOf.get(values.product)?.kind;
        values.unit ||= cells.unit === '' ? (productOf.get(values.product)?.unit ?? '') : '';
        if (values.date > TODAY) errors.push('Tanggal Permintaan tidak boleh setelah hari ini');
        if (values.date && values.neededBy && values.neededBy < values.date) errors.push('Dibutuhkan Pada tidak boleh sebelum Tanggal Permintaan');
        return { n, values, errors };
      });
      for (const group of groupsOf(items)) checkRequest(group);
      return items;
    },
    build(items) {
      const made = [];
      for (const rows of groupsOf(items))
        made.push({
          id: uid('fppbj'),
          number: nextNumber('FPPBJ', [...made, ...pb.fppbj]),
          ...contentOf(rows),
          route: null,
          single: { on: false, reason: '' },
          status: 'draft',
          submittedAt: null,
          returnNote: '',
          quotes: [],
          procurement: null,
          requester: personLabel(pb.role),
        });
      return made;
    },
    columns: [
      { label: 'Keperluan', render: (v) => v.purpose },
      { label: 'Tanggal', nowrap: true, render: (v) => v.date && formatDate(v.date), sub: (v) => v.neededBy && `Dibutuhkan ${formatDate(v.neededBy)}` },
      { label: 'Barang / jasa', strong: true, render: (v) => v.product, sub: (v) => [KINDS[v.kind], v.spec].filter(Boolean).join(' · ') },
      { label: 'Qty', right: true, nowrap: true, render: (v) => v.qty > 0 && `${v.qty.toLocaleString('id-ID')} ${v.unit}` },
    ],
  };
}
