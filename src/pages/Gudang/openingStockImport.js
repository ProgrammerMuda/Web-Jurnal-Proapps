// Impor Excel Stok Awal. Satu baris = satu produk di satu gudang; baris dengan gudang dan tanggal
// yang sama menjadi satu dokumen. Aturannya sama dengan form (lihat openingStock.js).
import { checkCells, importTemplate, keyOf } from '@/lib/importSheet.js';
import { formatDate } from '@/pages/Pembelian/utils.js';
import { rupiah } from '@/pages/Penjualan/utils.js';
import { unitName } from '@/pages/Produk/catalog.js';
import { frozenMessage } from './opname.js';
import { productLabels } from './opnameImport.js';
import { openingConflict, openingDateError } from './openingStock.js';

const number = new Intl.NumberFormat('id-ID');
const dmy = (iso) => iso.split('-').reverse().join('/');

/** Spesifikasi ImportModal. build() mengembalikan isi dokumen tanpa id, nomor, dan status. */
export function openingStockImport(data, defaultDate) {
  const products = productLabels(data.products.filter((p) => p.tracked));
  const catalog = [...products.values()];
  const active = data.warehouses.filter((w) => w.status === 'active');
  const sameName = (w) => active.filter((x) => keyOf(x.name) === keyOf(w.name)).length > 1;
  const warehouses = new Map(active.map((w) => [sameName(w) ? `${w.name} · ${w.code}` : w.name, w]));
  const unitOf = (p) => unitName(data.units, p?.baseUnitId ?? p?.buyUnitId) ?? '';

  const fields = [
    { key: 'date', label: 'Tanggal', group: 'GUDANG', width: 18, required: true, date: true, rule: 'DD/MM/YYYY. Tanggal jumlah barang ini berlaku. Harus sebelum transaksi pertama barang itu di gudangnya.', example: dmy(defaultDate) },
    {
      key: 'warehouse', label: 'Gudang', group: 'GUDANG', width: 30, required: true, options: [...warehouses.keys()],
      ref: { sheet: 'Referensi Gudang', label: 'Gudang', extra: { label: 'Kode', values: active.map((w) => w.code) } },
      unknown: 'tidak ada di lembar Referensi Gudang, atau sudah nonaktif', rule: 'Pilih gudang aktif dari daftar.', example: warehouses.keys().next().value,
    },
    {
      key: 'product', label: 'Produk', group: 'BARANG', width: 40, required: true, options: [...products.keys()],
      ref: { sheet: 'Referensi Produk', label: 'Produk', extra: [{ label: 'SKU', values: catalog.map((p) => p.sku ?? '') }, { label: 'Satuan', values: catalog.map(unitOf) }] },
      unknown: 'tidak ada di lembar Referensi Produk, atau stoknya tidak dilacak', rule: 'Pilih produk yang stoknya dilacak. Satu produk hanya satu baris per gudang.', example: products.keys().next().value,
    },
    { key: 'qty', label: 'Jumlah', group: 'BARANG', width: 16, required: true, money: true, numFmt: 'General', rule: 'Jumlah barang yang ada, dalam satuan di lembar Referensi Produk. Lebih dari 0, tanpa pemisah ribuan.', example: '25' },
    { key: 'unitCost', label: 'Harga per Satuan', group: 'BARANG', width: 22, required: true, money: true, rule: 'Harga perolehan satu satuan, tanpa Rp dan pemisah ribuan. Lebih dari 0.', example: '56000' },
  ];

  return {
    noun: 'baris',
    title: 'Impor Stok Awal',
    subtitle: 'Isi barang yang sudah ada di gudang sekaligus dari file Excel',
    verb: ['Ajukan', 'diajukan'],
    file: 'template-impor-stok-awal.xlsx',
    fields,
    template: () =>
      importTemplate({
        noun: 'STOK AWAL',
        title: 'Template impor stok awal',
        sheet: 'Template Stok Awal',
        intro: 'Isi mulai baris 6. Kolom (*) wajib. Satu baris = satu produk di satu gudang. Lihat lembar petunjuk, referensi gudang, dan referensi produk.',
        fields,
        notes: [
          ['Dokumen', 'Baris dengan gudang dan tanggal yang sama digabung menjadi satu dokumen stok awal.'],
          ['Persetujuan', 'Stok baru bertambah setelah dokumennya disetujui Building Manager.'],
          ['Saldo Awal', 'Akun persediaan tidak perlu diisi lagi di menu Saldo Awal, supaya nilainya tidak dobel.'],
        ],
        examples: [
          [`${dmy(defaultDate)} | ${fields[1].example ?? 'Gudang'}`, `${fields[2].example ?? 'Produk'} | 25 | 56000`, 'Dokumen pertama'],
          [`${dmy(defaultDate)} | Gudang lain`, `${fields[2].example ?? 'Produk'} | 10 | 56000`, 'Gudang berbeda, jadi dokumen kedua'],
        ],
      }),
    check(rows) {
      const seen = new Map();
      return rows.map(({ n, cells }) => {
        const { values, errors } = checkCells(cells, fields);
        const p = products.get(values.product);
        const w = warehouses.get(values.warehouse);
        if (values.qty === 0) errors.push('Jumlah harus lebih dari 0');
        if (values.unitCost === 0) errors.push('Harga per Satuan harus lebih dari 0');
        const badDate = values.date && openingDateError(values.date, data.today);
        if (badDate) errors.push(badDate);
        const frozen = w && frozenMessage(data.opnames, w.id, w.name);
        if (frozen) errors.push(frozen);
        if (p && w) {
          const key = `${w.id}|${p.id}`;
          if (seen.has(key)) errors.push(`${values.product} di ${values.warehouse} sama dengan baris ${seen.get(key)}`);
          else seen.set(key, n);
          const conflict = values.date && !badDate && openingConflict({ productId: p.id, warehouseId: w.id, date: values.date }, data);
          if (conflict) errors.push(conflict);
        }
        return { n, values: { ...values, unit: unitOf(p) }, errors };
      });
    },
    build(items) {
      const docs = new Map();
      for (const { values: v } of items) {
        const warehouseId = warehouses.get(v.warehouse).id;
        const key = `${warehouseId}|${v.date}`;
        if (!docs.has(key)) docs.set(key, { date: v.date, warehouseId, lines: [], notes: '' });
        docs.get(key).lines.push({ productId: products.get(v.product).id, qty: v.qty, unitCost: v.unitCost });
      }
      return [...docs.values()];
    },
    columns: [
      { label: 'Gudang', render: (v) => v.warehouse, sub: (v) => v.date && formatDate(v.date) },
      { label: 'Produk', strong: true, render: (v) => v.product },
      { label: 'Jumlah', right: true, nowrap: true, render: (v) => v.qty != null && `${number.format(v.qty)} ${v.unit}` },
      { label: 'Harga per satuan', right: true, nowrap: true, render: (v) => v.unitCost != null && rupiah(v.unitCost) },
    ],
  };
}
