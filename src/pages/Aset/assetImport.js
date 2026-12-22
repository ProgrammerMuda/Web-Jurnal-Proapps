// Aturan impor Excel untuk Aset Tetap. Kolom dan syaratnya mengikuti AsetForm, ditambah Jenis
// Pencatatan: aset lama yang sudah dipakai sebelum aplikasi dicatat sebagai saldo awal bersama
// akumulasi penyusutannya.
import { checkCells, importTemplate, keyOf, uniqueChecker } from '@/lib/importSheet.js';
import { uid } from '@/pages/Pembelian/utils.js';
import { formatDate, rupiah } from '@/pages/Penjualan/utils.js';
import { assetState } from './calc.js';
import {
  accountLabel,
  addYm,
  CATEGORIES,
  categoryOf,
  defaultExpense,
  defaultStart,
  DEP_EXPENSE_ACCOUNTS,
  FIRST_OPEN,
  LIFE_HINT,
  METHODS,
  monthLabel,
  nextAssetCode,
  offsetAccounts,
  OPENING_EQUITY,
  pairedAccum,
  TODAY,
  validateAccounts,
  ym,
  ymDiff,
} from './data.js';
import { vendorOptions, vendorPatch } from './vendor.js';

const YA_TIDAK = ['Ya', 'Tidak'];
const BARU = 'Perolehan baru';
const LAMA = 'Saldo awal';
const IDENTITAS = 'IDENTITAS ASET';
const SPEK = 'SPESIFIKASI';
const LOKASI = 'LOKASI & VENDOR';
const SUSUT = 'AKUN & PENYUSUTAN';
const AWAL = 'KHUSUS SALDO AWAL';
const labels = (options) => options.map((o) => o.label);
const valueOf = (options, label) => options.find((o) => o.label === label)?.value ?? null;
const NONE = labels(METHODS.filter((m) => m.value === 'tidak'))[0];
const MAX_LIFE = 40;

const assetFields = (vendors) => {
  const offsets = offsetAccounts('manual');
  return [
    { key: 'name', label: 'Nama Aset', group: IDENTITAS, width: 34, required: true, max: 255, rule: 'Satu baris = satu aset. Aset yang dijual atau dibuang satu per satu sebaiknya ditulis terpisah.', example: 'Genset Cummins 40 kVA' },
    { key: 'source', label: 'Jenis Pencatatan', group: IDENTITAS, width: 20, required: true, options: [BARU, LAMA], rule: `${LAMA}: aset lama yang sudah dipakai sebelum memakai aplikasi, lawannya Ekuitas Saldo Awal. ${BARU}: aset yang baru dibeli, lawannya kas, bank, atau hutang. Aset dari faktur pembelian masuk otomatis, tidak perlu diimpor.`, example: LAMA },
    { key: 'category', label: 'Kategori', group: IDENTITAS, width: 26, required: true, options: labels(CATEGORIES), ref: { sheet: 'Referensi Kategori', label: 'Kategori', extra: [{ label: 'Akun aset', values: CATEGORIES.map((c) => accountLabel(c.asset)) }, { label: 'Masa manfaat bawaan (tahun)', values: CATEGORIES.map((c) => c.life) }] }, rule: 'Menentukan akun aset, akun akumulasi penyusutan, dan kode aset.', example: 'Mesin & genset' },
    { key: 'acqDate', label: 'Tanggal Perolehan', group: IDENTITAS, width: 20, required: true, date: true, from: '1950', rule: 'DD/MM/YYYY. Tidak boleh lewat dari hari ini.', example: '12/09/2021' },
    { key: 'cost', label: 'Nilai Perolehan', group: IDENTITAS, width: 20, required: true, money: true, rule: 'Harga beli ditambah ongkos kirim dan pasang. Rupiah bulat, tanpa Rp dan pemisah ribuan.', example: '540000000' },

    { key: 'condition', label: 'Kondisi', hint: 'Baru/Bekas', group: SPEK, width: 20, options: ['Baru', 'Bekas'], rule: 'Kondisi saat diperoleh. Kosong berarti Baru.', example: 'Baru' },
    { key: 'brand', label: 'Merek', group: SPEK, width: 18, max: 100, rule: 'Merek aset.', example: 'Cummins' },
    { key: 'model', label: 'Tipe / Model', group: SPEK, width: 20, max: 100, rule: 'Tipe atau model.', example: 'C40D5' },
    { key: 'serial', label: 'Nomor Seri', group: SPEK, width: 22, max: 100, rule: 'Harus unik di aplikasi dan di file.', example: 'SN1816267' },
    { key: 'warrantyUntil', label: 'Garansi Sampai', group: SPEK, width: 18, date: true, from: '1950', rule: 'DD/MM/YYYY.', example: '12/09/2027' },

    { key: 'location', label: 'Lokasi', group: LOKASI, width: 34, required: true, max: 255, rule: 'Tempat aset berada.', example: 'Tower C · Basement · Ruang Genset' },
    { key: 'pic', label: 'Penanggung Jawab', group: LOKASI, width: 24, max: 100, rule: 'Nama PIC.', example: 'Rudi Hermawan' },
    { key: 'vendor', label: 'Vendor', group: LOKASI, width: 30, options: labels(vendors), unknown: 'tidak ada di Kontak pemasok atau vendor pembelian', ref: { sheet: 'Referensi Vendor', label: 'Vendor' }, rule: 'Pilih dari daftar. Tambahkan vendor baru lebih dulu di menu Kontak.', example: vendors[0]?.label },
    { key: 'tag', label: 'Tag', group: LOKASI, width: 24, max: 255, rule: 'Beberapa tag dipisah koma.', example: 'Kritikal, Listrik' },
    { key: 'note', label: 'Catatan', group: LOKASI, width: 34, max: 500, rule: 'Keterangan tambahan.', example: 'Kapasitas 40 kVA' },

    { key: 'activate', label: 'Aktifkan', hint: 'Ya/Tidak', group: SUSUT, width: 18, options: YA_TIDAK, rule: 'Kosong berarti Ya: jurnal perolehan dan penyusutannya langsung dibuat. Bila Tidak, aset menunggu diaktifkan Accounting dan kolom di kanannya dikosongkan.', example: 'Ya' },
    { key: 'offset', label: 'Dibayar Dari / Terhutang Ke', group: SUSUT, width: 38, options: offsets.flatMap((g) => labels(g.items)), byCode: true, unknown: 'bukan akun kas, bank, atau hutang', ref: { sheet: 'Referensi Akun Bayar', label: 'Akun', extra: { label: 'Kelompok', values: offsets.flatMap((g) => g.items.map(() => g.group)) } }, rule: `Wajib untuk ${BARU}. Kosongkan untuk ${LAMA}. Boleh diisi kodenya saja.`, example: offsets[0].items[0]?.label },
    { key: 'expense', label: 'Beban Penyusutan', group: SUSUT, width: 38, options: labels(DEP_EXPENSE_ACCOUNTS), byCode: true, unknown: 'bukan akun beban penyusutan', ref: { sheet: 'Referensi Akun Beban', label: 'Akun' }, rule: `Kosong berarti mengikuti kategori. Wajib untuk ${CATEGORIES.filter((c) => !defaultExpense(c.asset)).map((c) => c.label).join(' dan ')}, karena belum punya akun beban bawaan.`, example: DEP_EXPENSE_ACCOUNTS[0]?.label },
    { key: 'method', label: 'Metode Penyusutan', group: SUSUT, width: 26, options: labels(METHODS), rule: `Kosong berarti ${METHODS[0].label}. Pilih ${NONE} untuk tanah atau aset dalam pembangunan.`, example: METHODS[0].label },
    { key: 'life', label: 'Masa Manfaat', hint: 'tahun', group: SUSUT, width: 18, money: true, numFmt: '0', rule: `Bilangan bulat 1 sampai ${MAX_LIFE}. Kosong berarti mengikuti kategori. ${LIFE_HINT}.`, example: '8' },
    { key: 'residual', label: 'Nilai Sisa', group: SUSUT, width: 18, money: true, rule: 'Harus lebih kecil dari Nilai Perolehan. Kosong berarti 0.', example: '0' },
    { key: 'start', label: 'Mulai Disusutkan', hint: 'MM/YYYY', group: SUSUT, width: 24, rule: 'Kosong berarti otomatis: dibeli sampai tanggal 15 mulai bulan itu, setelahnya mulai bulan berikutnya. Bila diisi, paling cepat 1 bulan sebelum dan paling lambat 2 bulan setelah bulan perolehan.', example: '09/2021' },

    { key: 'prior', label: 'Akumulasi Penyusutan', group: AWAL, width: 24, money: true, rule: `Jumlah yang sudah disusutkan sampai akhir bulan sebelum Tanggal Dicatat, dari daftar aset atau laporan keuangan lama. Wajib untuk ${LAMA} yang sudah mulai disusutkan. Isi 0 bila memang belum pernah: penyusutan yang tertinggal dibukukan sekaligus sebagai beban.`, example: '340000000' },
    { key: 'recordDate', label: 'Tanggal Dicatat', group: AWAL, width: 20, date: true, rule: `DD/MM/YYYY, dari ${formatDate(FIRST_OPEN)} sampai hari ini. Penyusutan di aplikasi mulai bulan ini. Kosong berarti hari ini.`, example: formatDmy(TODAY) },
  ];
};

function formatDmy(iso) {
  return iso.split('-').reverse().join('/');
}
const startOf = (text) => {
  const m = text.match(/^(\d{1,2})[/-](\d{4})$/);
  return m && Number(m[1]) >= 1 && Number(m[1]) <= 12 ? `${m[2]}-${m[1].padStart(2, '0')}` : null;
};
const tagsOf = (text) => text.split(',').map((t) => t.trim()).filter((t, i, all) => t && all.findIndex((x) => keyOf(x) === keyOf(t)) === i).join(', ');
const twinKey = (a) => [keyOf(a.name), a.acqDate, a.cost, keyOf(a.location)].join('|');

/** Aset dari satu baris, tanpa id, kode, dan jejak pembuatnya. */
function toAsset(v, vendors, contacts, purchaseVendors) {
  const saldo = v.source === LAMA;
  const cat = categoryOf(valueOf(CATEGORIES, v.category));
  const method = valueOf(METHODS, v.method) ?? METHODS[0].value;
  const active = v.activate !== 'Tidak';
  return {
    name: v.name,
    category: cat?.value ?? null,
    source: saldo ? 'saldo_awal' : 'manual',
    acqDate: v.acqDate,
    cost: v.cost ?? 0,
    location: v.location,
    pic: v.pic,
    brand: v.brand,
    model: v.model,
    serial: v.serial,
    condition: v.condition || 'Baru',
    warrantyUntil: v.warrantyUntil,
    tag: tagsOf(v.tag),
    note: v.note,
    files: [],
    ...vendorPatch(valueOf(vendors, v.vendor), contacts, purchaseVendors),
    accounts: active && cat
      ? {
          asset: cat.asset,
          offset: saldo ? OPENING_EQUITY : valueOf(offsetAccounts('manual').flatMap((g) => g.items), v.offset),
          accum: pairedAccum(cat.asset),
          expense: valueOf(DEP_EXPENSE_ACCOUNTS, v.expense) ?? defaultExpense(cat.asset),
        }
      : null,
    dep: active && cat
      ? {
          method,
          life: v.life ?? cat.life,
          residual: v.residual ?? 0,
          start: startOf(v.start) ?? defaultStart(v.acqDate),
          prior: saldo ? (v.prior ?? 0) : 0,
          recordDate: saldo ? v.recordDate || TODAY : undefined,
        }
      : null,
    ...(active && { activatedAt: TODAY }),
  };
}

export function assetImport({ assets, contacts, purchaseVendors, by }) {
  // Nama yang sama di Kontak dan vendor pembelian ditulis sekali; Kontak didahulukan, seperti di form.
  const vendors = [...new Map(vendorOptions(contacts, purchaseVendors).flatMap((g) => g.items).reverse().map((o) => [keyOf(o.label), o])).values()].reverse();
  const fields = assetFields(vendors);
  const labelOf = Object.fromEntries(fields.map((f) => [f.key, f.label]));
  const convert = (v) => toAsset(v, vendors, contacts, purchaseVendors);

  const checkRow = (cells) => {
    const { values: v, errors } = checkCells(cells, fields);
    const filled = (k) => cells[k] !== '';
    const known = (k) => !filled(k) || v[k] !== '';
    // Terisi padahal tidak dipakai hampir pasti salah isi: ditolak daripada hilang diam-diam.
    const unused = (keys, why) => {
      const extra = keys.filter((k) => filled(k) && cells[k] !== 0);
      if (extra.length) errors.push(`${extra.map((k) => labelOf[k]).join(', ')} harus kosong karena ${why}`);
    };
    for (const k of ['cost', 'residual', 'prior'])
      if (v[k] != null && !Number.isInteger(v[k])) errors.push(`${labelOf[k]} harus rupiah bulat`);
    if (v.cost === 0) errors.push('Nilai Perolehan harus lebih dari 0');
    if (v.acqDate > TODAY) errors.push('Tanggal Perolehan tidak boleh lewat dari hari ini');
    if (v.life != null && (!Number.isInteger(v.life) || v.life < 1 || v.life > MAX_LIFE)) errors.push(`Masa Manfaat harus bilangan bulat 1 sampai ${MAX_LIFE}`);
    const start = startOf(v.start);
    if (v.start && !start) errors.push(`Mulai Disusutkan "${v.start}" tidak dikenali. Tulis MM/YYYY, misalnya 09/2021`);
    else if (start && v.acqDate && (ymDiff(ym(v.acqDate), start) < -1 || ymDiff(ym(v.acqDate), start) > 2))
      errors.push(`Mulai Disusutkan harus antara ${monthLabel(addYm(ym(v.acqDate), -1))} dan ${monthLabel(addYm(ym(v.acqDate), 2))}`);

    if (!v.source || !known('activate')) return { values: v, errors };
    const saldo = v.source === LAMA;
    if (v.activate === 'Tidak') {
      unused(['offset', 'expense', 'method', 'life', 'residual', 'start', 'prior', 'recordDate'], 'Aktifkan = Tidak');
      return { values: v, errors };
    }
    if (saldo) unused(['offset'], `${LAMA} memakai Ekuitas Saldo Awal`);
    else unused(['prior', 'recordDate'], `Jenis Pencatatan ${BARU}`);
    const none = v.method === NONE;
    if (none) unused(['life', 'residual', 'start', 'prior'], `Metode Penyusutan ${NONE}`);

    const a = convert(v);
    if (a.category) {
      const acc = validateAccounts(a.accounts, a.source);
      if (!saldo && acc.offset && !filled('offset')) errors.push(`${labelOf.offset} wajib diisi untuk ${BARU}`);
      if (acc.expense && !filled('expense')) errors.push(`${labelOf.expense} wajib diisi untuk kategori ${v.category}`);
      if (acc.asset || acc.accum) errors.push(acc.asset ?? acc.accum);
    }
    if (v.cost && v.residual >= v.cost) errors.push('Nilai Sisa harus lebih kecil dari Nilai Perolehan');
    if (!saldo || !v.acqDate || !known('recordDate')) return { values: v, errors };

    const { recordDate } = a.dep ?? {};
    if (!recordDate) return { values: v, errors };
    if (recordDate < FIRST_OPEN) errors.push(`Tanggal Dicatat: periode sebelum ${formatDate(FIRST_OPEN)} sudah ditutup`);
    else if (recordDate > TODAY) errors.push('Tanggal Dicatat tidak boleh lewat dari hari ini');
    else if (recordDate < v.acqDate) errors.push('Tanggal Dicatat tidak boleh sebelum Tanggal Perolehan');
    else if (!none && v.cost) {
      const max = v.cost - (v.residual ?? 0);
      const elapsed = ymDiff(a.dep.start, ym(recordDate));
      if (elapsed > 0 && !filled('prior')) errors.push(`Akumulasi Penyusutan wajib diisi karena sudah disusutkan sejak ${monthLabel(a.dep.start)}. Isi 0 bila belum pernah`);
      else if (v.prior > max) errors.push(`Akumulasi Penyusutan maksimal ${rupiah(max)}`);
      else if (elapsed <= 0 && v.prior > 0) errors.push(`Akumulasi Penyusutan harus kosong karena baru mulai disusutkan ${monthLabel(a.dep.start)}`);
      // Tanpa sisa bulan, selisihnya tidak akan pernah disusutkan lagi.
      else if (v.prior > 0 && v.prior < max && elapsed >= a.dep.life * 12) errors.push(`Masa manfaatnya sudah habis, jadi Akumulasi Penyusutan harus ${rupiah(max)}. Perpanjang Masa Manfaat bila masih disusutkan`);
    }
    return { values: v, errors };
  };

  return {
    noun: 'aset',
    title: 'Impor Aset Tetap',
    file: 'template-impor-aset-tetap.xlsx',
    fields,
    template: () =>
      importTemplate({
        noun: 'ASET TETAP',
        title: 'Template impor aset tetap',
        sheet: 'Template Aset',
        intro: 'Isi mulai baris 6. Kolom (*) wajib. Satu baris = satu aset. Aset lama memakai Jenis Pencatatan Saldo awal dan kolom KHUSUS SALDO AWAL. Lihat lembar petunjuk dan referensi.',
        fields,
        notes: [
          ['Menu Saldo Awal', 'Nilai aset dan akumulasi yang diimpor di sini langsung masuk pembukuan. Jangan isi lagi akun Aktiva Tetap dan Akumulasi Penyusutan yang sama di menu Saldo Awal.'],
          ['Kode aset', 'Dibuat otomatis menurut kategori, misalnya AST/MSN/0002.'],
          ['Foto dan dokumen', 'Ditambahkan setelah impor dari halaman detail aset.'],
        ],
        examples: [
          ['Genset (aset lama)', `${LAMA} | Mesin & genset | 12/09/2021 | 540000000 | Akumulasi Penyusutan 340000000`, 'Penyusutan dilanjutkan dari nilai bukunya'],
          ['Laptop (baru dibeli)', `${BARU} | Peralatan kantor & IT | 05/10/2026 | 15000000 | Dibayar Dari 1-10003`, 'Jurnal perolehan mengurangi bank'],
          ['Tanah', `Metode Penyusutan ${NONE}, kolom Masa Manfaat dan Nilai Sisa dikosongkan`, 'Tidak ada penyusutan'],
        ],
      }),
    check(rows) {
      const unique = uniqueChecker('Nomor Seri', assets.map((a) => a.serial), 'daftar aset');
      return rows.map(({ n, cells }) => {
        const { values, errors } = checkRow(cells);
        const dup = unique(values.serial, n);
        if (dup) errors.push(dup);
        return { n, values, errors };
      });
    },
    build(items) {
      // Urutan kode dihitung sekali per kategori, bukan per baris.
      const next = {};
      return items.map(({ values }, i) => {
        const a = convert(values);
        const code = next[a.category] ?? nextAssetCode(assets, a.category);
        next[a.category] = code.replace(/\d+$/, (d) => String(Number(d) + 1).padStart(d.length, '0'));
        return { ...a, id: `${uid('ast')}-${i + 1}`, code, createdBy: by, createdAt: TODAY, ...(a.activatedAt && { activatedBy: by }) };
      });
    },
    columns: [
      { label: 'Aset', strong: true, render: (v) => v.name, sub: (v) => v.category },
      { label: 'Pencatatan', nowrap: true, render: (v) => v.source, sub: (v) => (v.activate === 'Tidak' ? 'Menunggu aktivasi' : 'Langsung aktif') },
      { label: 'Diperoleh', nowrap: true, render: (v) => v.acqDate && formatDate(v.acqDate), sub: (v) => v.location },
      { label: 'Nilai perolehan', right: true, render: (v) => v.cost != null && rupiah(v.cost), sub: (v) => v.prior > 0 && `Akumulasi ${rupiah(v.prior)}` },
    ],
  };
}

/** Akibat impor pada pembukuan, dan hal yang perlu dicek pengguna sebelum menyimpan. */
export function importEffect(records, assets, openingLines = []) {
  const active = records.filter((a) => a.activatedAt);
  const known = new Set(assets.map(twinKey));
  const codes = new Set(active.filter((a) => a.source === 'saldo_awal').flatMap((a) => [a.accounts.asset, a.accounts.accum]));
  const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
  // Penyusutan yang dibukukan saat ini juga karena bulannya sudah lewat.
  const caught = active.map((a) => sum(assetState(a).posted, (r) => r.amount)).filter(Boolean);
  return {
    cost: sum(active, (a) => a.cost),
    prior: sum(active, (a) => a.dep.prior),
    paid: sum(active.filter((a) => a.source === 'manual'), (a) => a.cost),
    late: { count: caught.length, amount: sum(caught, (n) => n) },
    waiting: records.length - active.length,
    twins: records.filter((a) => known.has(twinKey(a))).length,
    clash: [...new Set(openingLines.map((l) => l.code))].filter((c) => codes.has(c)).map(accountLabel),
  };
}
