// Aturan impor Excel untuk master Gudang. Kolom dan syaratnya mengikuti form Tambah gudang
// (WarehouseForm), ditambah nama yang harus unik: kode boleh kosong, jadi tanpa itu file yang
// terunggah dua kali akan membuat gudang ganda.
import { checkCells, importTemplate, uniqueChecker } from '@/lib/importSheet.js';
import { emptyWarehouse, nextWarehouseCode, picOptions, validateWarehouse } from './data.js';

const IDENTITAS = 'IDENTITAS';
const LOKASI = 'LOKASI';
const KONTAK = 'KONTAK';
const LAIN = 'CATATAN & GUDANG UTAMA';

const fields = [
  { key: 'code', label: 'Kode Gudang', group: IDENTITAS, width: 20, rule: 'Maksimal 20 karakter: huruf, angka, dan tanda hubung. Harus unik. Kosongkan supaya dibuat otomatis (GDG-001, GDG-002, dan seterusnya).', example: 'GDG-010' },
  { key: 'name', label: 'Nama Gudang', group: IDENTITAS, width: 34, required: true, rule: 'Maksimal 100 karakter. Harus unik di aplikasi dan di file; huruf besar dan kecil dianggap sama.', example: 'Gudang Lt. 4' },
  { key: 'address', label: 'Alamat', group: LOKASI, width: 46, rule: 'Jalan, nomor, lantai, atau ruang.', example: 'Jl. Jenderal Sudirman Kav. 52-53, Lantai 4' },
  { key: 'city', label: 'Kota', group: LOKASI, width: 20, rule: 'Kota lokasi gudang.', example: 'Jakarta' },
  { key: 'postalCode', label: 'Kode Pos', group: LOKASI, width: 14, rule: 'Kode pos lokasi gudang.', example: '12190' },
  {
    key: 'pic', label: 'Penanggung Jawab', group: KONTAK, width: 28,
    options: picOptions.map((p) => p.label), unknown: 'tidak ada di daftar pengguna',
    ref: { sheet: 'Referensi Pengguna', label: 'Nama Pengguna', extra: { label: 'Jabatan', values: picOptions.map((p) => p.title ?? '') } },
    rule: 'Pilih pengguna dari daftar, lihat lembar Referensi Pengguna.', example: picOptions[0]?.label,
  },
  { key: 'phone', label: 'Telepon', group: KONTAK, width: 20, rule: 'Hanya angka, spasi, tanda tambah, dan tanda hubung.', example: '021-5150123' },
  { key: 'notes', label: 'Catatan', group: LAIN, width: 40, rule: 'Keterangan tambahan tentang gudang ini.', example: 'Gudang penyangga lantai 4' },
  { key: 'main', label: 'Gudang Utama', hint: 'Ya/Tidak', group: LAIN, width: 20, options: ['Ya', 'Tidak'], rule: 'Ya untuk paling banyak satu gudang. Gudang utama yang sekarang otomatis dilepas. Kosong berarti Tidak.', example: 'Tidak' },
];

/** Spesifikasi ImportModal. build() mengembalikan gudang tanpa id dan jejak waktu. */
export function warehouseImport(warehouses) {
  return {
    noun: 'gudang',
    title: 'Impor Gudang',
    file: 'template-impor-gudang.xlsx',
    fields,
    template: () =>
      importTemplate({
        noun: 'GUDANG',
        title: 'Template impor gudang',
        sheet: 'Template Gudang',
        intro: 'Isi mulai baris 6. Kolom (*) wajib. Satu baris = satu gudang baru. Lihat lembar petunjuk dan referensi pengguna. Stok tidak diisi di sini.',
        fields,
        notes: [
          ['Stok', 'Jumlah stok tidak diimpor di sini. Stok yang sudah ada dicatat di Mutasi Stok lewat Tambah mutasi, lalu Impor stok awal.'],
          ['Status', 'Gudang baru langsung berstatus Aktif.'],
        ],
        examples: [
          ['GDG-010 | Gudang Lt. 4', 'Jl. Jenderal Sudirman Kav. 52-53, Lantai 4 | Jakarta | 12190', 'Kode ditentukan sendiri'],
          ['(kode kosong) | Gudang Proyek', 'Jl. Raya Narogong No. 20 | Bekasi | 17116', 'Kode dibuat otomatis'],
        ],
      }),
    check(rows) {
      const uniqueCode = uniqueChecker('Kode Gudang', [], '');
      const uniqueName = uniqueChecker('Nama Gudang', warehouses.map((w) => w.name), 'daftar gudang');
      let main = null;
      return rows.map(({ n, cells }) => {
        const { values, errors } = checkCells(cells, fields);
        const form = validateWarehouse({ ...values, id: null }, warehouses);
        if (values.code && form.code) errors.push(form.code);
        if (values.name && form.name) errors.push(form.name);
        if (form.phone) errors.push(form.phone);
        errors.push(...[uniqueCode(values.code, n), uniqueName(values.name, n)].filter(Boolean));
        if (values.main === 'Ya') {
          if (main) errors.push(`Gudang Utama hanya boleh satu, sudah dipilih di baris ${main}`);
          else main = n;
        }
        return { n, values, errors };
      });
    },
    build(items) {
      const taken = [...warehouses, ...items.map(({ values }) => ({ code: values.code.toUpperCase() }))];
      return items.map(({ values: { pic, main, ...v } }) => {
        const code = v.code || nextWarehouseCode(taken);
        if (!v.code) taken.push({ code });
        return { ...emptyWarehouse(), ...v, code, picUserId: picOptions.find((p) => p.label === pic)?.value ?? null, isDefault: main === 'Ya' };
      });
    },
    columns: [
      { label: 'Gudang', render: (v) => v.name, sub: (v) => v.code || 'Kode dibuat otomatis', strong: true },
      { label: 'Lokasi', render: (v) => v.address, sub: (v) => [v.city, v.postalCode].filter(Boolean).join(' ') },
      { label: 'Penanggung jawab', render: (v) => v.pic, sub: (v) => v.phone },
      { label: 'Gudang utama', render: (v) => v.main === 'Ya' && 'Ya' },
    ],
  };
}
