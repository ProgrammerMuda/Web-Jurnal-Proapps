// Pilihan dropdown "Mau migrasi apa?". Kunci pilihan ini menentukan dua hal: kolom apa yang dicari
// di file Mekari (`from`) dan template Jurnal ProApps mana yang diisi (`label`, `template`).
//
// Nama kolom Mekari di `from` mengikuti dokumen rancangan dan artikel bantuan; belum dicocokkan
// dengan file ekspor asli. Kalau judul kolomnya ternyata berbeda, cukup tambahkan di `from`.
//
// Kolom: { key, label, from, type, required }
// once: hanya boleh dimigrasi sekali, karena kalau masuk dua kali saldonya dobel.
// same: kolom penanda data yang sama antar migrasi; bawaannya `key`.
//   type: text (bawaan) | money | date | count (jumlah barang) | qty ("1 Per Bulan" dipecah jadi jumlah dan satuan)
// across: laporan yang menulis tiap gudang sebagai kolom diubah dulu jadi satu baris per gudang.
// without: bagian ini tidak dipakai kalau filenya punya salah satu kolom itu.
// title: kata di nama lembar atau judul laporan yang menandai jenis file ini.

const text = (key, label, from, required) => ({ key, label, from, required });
const money = (key, label, from, required) => ({ key, label, from, required, type: 'money' });
const date = (key, label, from, required) => ({ key, label, from, required, type: 'date' });

const NUMBER = ['Nomor Transaksi', 'No. Transaksi', 'Nomor', 'No. Faktur', 'Nomor Faktur', 'Transaction No'];
const CUSTOMER = ['Nama Panggilan', 'Nama Pelanggan', 'Pelanggan', 'Kontak', 'Customer'];
const VENDOR = ['Nama Panggilan', 'Nama Supplier', 'Supplier', 'Nama Vendor', 'Vendor', 'Pemasok', 'Kontak'];
const DATE = ['Tanggal', 'Tanggal Transaksi', 'Date'];
const DUE = ['Tanggal Jatuh Tempo', 'Jatuh Tempo', 'Due Date'];
const TOTAL = ['Total', 'Jumlah Total', 'Total Transaksi'];
const WAREHOUSE = ['Gudang', 'Nama Gudang', 'Warehouse', 'Warehouse Name'];
const PRODUCT = ['Nama Produk', 'Produk', 'Nama Barang', 'Barang', 'Product Name'];
const SKU = ['Kode Produk', 'SKU', 'Kode / SKU', 'Kode Barang', 'Product Code'];
const UNIT = ['Satuan', 'Unit'];
const STOCK = ['Kuantitas', 'Jumlah', 'Qty', 'Stok', 'Jumlah Stok', 'Kuantitas Akhir', 'Saldo Akhir', 'Quantity'];
const COST = ['Harga Rata-rata', 'Harga Rata-rata Satuan', 'Biaya Rata-rata', 'Harga per Satuan', 'Harga Satuan', 'HPP', 'Average Cost'];
const VALUE = ['Nilai', 'Nilai Produk', 'Nilai Persediaan', 'Nilai Stok', 'Total Nilai', 'Value'];
const OPEN = ['Sisa Tagihan', 'Sisa Tagihan (dalam IDR)', 'Balance Due', 'Sisa Piutang', 'Sisa Hutang'];

export const KINDS = [
  {
    key: 'akun', label: 'Daftar Akun', group: 'Data master', noun: 'akun', needs: [],
    template: 'Template impor akun', title: /daftar akun|chart of account/i,
    parts: [{ id: 'main', label: 'Ekspor Daftar Akun', key: 'code', fields: [
      text('code', 'Nomor Akun', ['Kode Akun', 'Nomor Akun', 'Account Number'], true),
      text('name', 'Nama Akun', ['Nama Akun', 'Nama', 'Account Name'], true),
      text('category', 'Kategori Akun', ['Kategori', 'Kategori Akun', 'Tipe Akun'], true),
    ] }],
  },
  {
    key: 'kontak', label: 'Kontak', group: 'Data master', noun: 'kontak', needs: [],
    template: 'Template impor kontak', title: /kontak|contact/i,
    parts: [{ id: 'main', label: 'Ekspor Kontak', key: 'name', fields: [
      text('name', 'Nama Tampilan', ['Nama Panggilan', 'Nama Tampilan', 'Nama Kontak', 'Display Name'], true),
      text('type', 'Tipe Kontak', ['Tipe Kontak', 'Tipe', 'Contact Type'], true),
      text('company', 'Nama Perusahaan', ['Nama Perusahaan', 'Perusahaan', 'Company']),
      text('email', 'Email Utama', ['Email', 'Email Utama']),
      text('phone', 'No. Handphone', ['Handphone', 'No. Handphone', 'Telepon', 'Mobile']),
      text('address', 'Alamat Penagihan', ['Alamat Penagihan', 'Alamat', 'Billing Address']),
      text('npwp', 'NPWP', ['NPWP']),
    ] }],
  },
  {
    key: 'produk', label: 'Produk & Jasa', group: 'Data master', noun: 'produk', needs: [],
    template: 'Template impor produk', title: /^(?!.*(stok|persediaan|stock|inventory)).*(produk|product)/i,
    parts: [{ id: 'main', label: 'Ekspor Produk', key: 'name', fields: [
      text('name', 'Nama Produk', ['Nama Produk', 'Product Name'], true),
      text('sku', 'SKU', ['Kode Produk', 'SKU', 'Kode / SKU', 'Product Code']),
      text('category', 'Kategori', ['Kategori Produk', 'Kategori']),
      text('unit', 'Satuan Jual', ['Unit', 'Satuan'], true),
      money('price', 'Harga Jual', ['Harga Jual', 'Harga Jual Satuan', 'Sell Price']),
    ] }],
  },
  {
    key: 'kategori', label: 'Kategori Produk', group: 'Data master', noun: 'kategori', needs: [],
    template: 'Template impor kategori', title: /kategori produk/i,
    parts: [{ id: 'main', label: 'Ekspor Kategori Produk', key: 'name', fields: [
      text('name', 'Nama Kategori', ['Nama Kategori', 'Category Name'], true),
      text('description', 'Deskripsi', ['Deskripsi', 'Keterangan']),
    ] }],
  },
  {
    key: 'satuan', label: 'Satuan', group: 'Data master', noun: 'satuan', needs: [],
    template: 'Template impor satuan', title: /satuan|unit list/i,
    parts: [{ id: 'main', label: 'Ekspor Satuan', key: 'name', fields: [
      text('name', 'Nama Satuan', ['Nama Satuan', 'Nama Unit', 'Unit Name'], true),
      text('description', 'Deskripsi', ['Deskripsi', 'Keterangan']),
    ] }],
  },
  {
    key: 'gudang', label: 'Gudang', group: 'Data master', noun: 'gudang', needs: [],
    template: 'Template impor gudang', title: /^(?!.*(stok|persediaan|stock|inventory)).*(gudang|warehouse)/i,
    parts: [{ id: 'main', label: 'Ekspor Gudang', key: 'name', fields: [
      text('name', 'Nama Gudang', ['Nama Gudang', 'Warehouse Name'], true),
      text('code', 'Kode Gudang', ['Kode Gudang', 'Warehouse Code']),
      text('address', 'Alamat', ['Alamat', 'Alamat Gudang', 'Address']),
    ] }],
  },
  {
    key: 'saldo', label: 'Saldo Awal', group: 'Saldo & transaksi', noun: 'saldo akun', needs: ['akun'], once: true,
    template: 'Template impor saldo awal', title: /neraca saldo|trial balance/i,
    parts: [{ id: 'main', label: 'Neraca Saldo per tanggal pindah', key: 'code', sum: ['debit', 'credit'], fields: [
      text('code', 'Nomor Akun', ['Kode Akun', 'Nomor Akun', 'Account Number'], true),
      text('name', 'Nama Akun', ['Nama Akun', 'Account Name'], true),
      money('debit', 'Debit', ['Debit', 'Saldo Akhir Debit', 'Debit Akhir'], true),
      money('credit', 'Kredit', ['Kredit', 'Saldo Akhir Kredit', 'Kredit Akhir', 'Credit'], true),
    ] }],
  },
  {
    key: 'faktur', label: 'Faktur Penjualan', group: 'Saldo & transaksi', noun: 'faktur', needs: ['kontak', 'produk'],
    template: 'Template impor faktur penjualan', title: /sales list|daftar penjualan/i,
    parts: [
      { id: 'header', label: 'Daftar Penjualan: total dan sisa tagihan', key: 'number', sum: ['total', 'open'], fields: [
        text('number', 'Nomor Faktur', NUMBER, true),
        text('customer', 'Pelanggan', CUSTOMER, true),
        date('date', 'Tanggal Transaksi', DATE, true),
        text('status', 'Status', ['Status', 'Status Hari Ini']),
        money('total', 'Total Faktur', TOTAL, true),
        money('open', 'Sisa Tagihan', OPEN, true),
      ] },
      { id: 'detail', label: 'Daftar Penjualan: rincian produk', key: 'number', fields: [
        text('number', 'Nomor Faktur', NUMBER, true),
        date('due', 'Tanggal Jatuh Tempo', DUE),
        text('product', 'Produk / Jasa', ['Keterangan', 'Nama Produk', 'Produk', 'Product'], true),
        { key: 'qty', label: 'Qty dan Satuan', from: ['Kuantitas', 'Qty', 'Kuantitas Produk', 'Quantity'], type: 'qty', required: true },
        money('price', 'Harga Satuan', ['Harga Satuan', 'Harga', 'Unit Price'], true),
        money('amount', 'Jumlah', ['Jumlah', 'Jumlah Baris', 'Amount']),
      ] },
      // Hanya pembanding: tidak ikut dimasukkan, dipakai untuk mencari faktur yang nilainya berbeda.
      { id: 'banding', label: 'Laporan Piutang Pelanggan (opsional)', key: 'number', optional: true, title: /piutang|receivable/i, sum: ['open'], fields: [
        text('number', 'Nomor Faktur', NUMBER, true),
        text('customer', 'Pelanggan', CUSTOMER, true),
        date('date', 'Tanggal Transaksi', DATE),
        money('open', 'Sisa Tagihan', OPEN, true),
      ] },
    ],
  },
  {
    // Hanya tagihannya, tanpa barang: stok dan aset lama masuk lewat jenis datanya sendiri. `customer` = vendor.
    // Nomor tagihan bisa sama antar vendor, jadi penandanya nomor dan vendor.
    key: 'pembelian', label: 'Faktur Pembelian', group: 'Saldo & transaksi', noun: 'faktur', needs: ['kontak'],
    template: 'Template impor faktur pembelian', title: /purchases? list|daftar pembelian|\bh?utang|payable/i,
    parts: [
      { id: 'header', label: 'Daftar Pembelian: total dan sisa tagihan', key: 'number', same: ['number', 'customer'], sum: ['total', 'open'], fields: [
        text('number', 'Nomor Faktur', NUMBER, true),
        text('customer', 'Vendor', VENDOR, true),
        date('date', 'Tanggal Transaksi', DATE, true),
        date('due', 'Tanggal Jatuh Tempo', DUE),
        text('status', 'Status', ['Status', 'Status Hari Ini']),
        money('total', 'Total Faktur', TOTAL, true),
        money('open', 'Sisa Tagihan', OPEN, true),
      ] },
      { id: 'banding', label: 'Laporan Hutang Supplier (opsional)', key: 'number', optional: true, title: /\bh?utang|payable/i, sum: ['open'], fields: [
        text('number', 'Nomor Faktur', NUMBER, true),
        text('customer', 'Vendor', VENDOR, true),
        date('date', 'Tanggal Transaksi', DATE),
        money('open', 'Sisa Tagihan', OPEN, true),
      ] },
    ],
  },
  {
    // Hanya yang belum lunas: biaya yang sudah dibayar nilainya sudah ada di Saldo Awal. `customer` = penerima.
    // Akun biaya cuma keterangan, karena biaya lama tidak dijurnal lagi.
    key: 'biaya', label: 'Biaya belum lunas', group: 'Saldo & transaksi', noun: 'biaya', needs: ['kontak'],
    template: 'Template impor biaya', title: /biaya|expense|pengeluaran/i,
    parts: [{ id: 'header', label: 'Ekspor Biaya: total dan sisa tagihan', key: 'number', same: ['number', 'customer'], sum: ['total', 'open'], fields: [
      text('number', 'Nomor Biaya', ['Nomor Biaya', 'No. Biaya', ...NUMBER], true),
      text('customer', 'Penerima', ['Penerima', 'Nama Penerima', 'Dibayar Kepada', 'Beneficiary', ...VENDOR], true),
      date('date', 'Tanggal Transaksi', DATE, true),
      date('due', 'Tanggal Jatuh Tempo', DUE),
      text('account', 'Akun Biaya', ['Kategori', 'Kategori Biaya', 'Akun Biaya', 'Akun', 'Category']),
      text('status', 'Status', ['Status', 'Status Hari Ini']),
      money('total', 'Total Biaya', TOTAL, true),
      money('open', 'Sisa Tagihan', OPEN, true),
    ] }],
  },
  {
    key: 'aset', label: 'Aset Tetap', group: 'Saldo & transaksi', noun: 'aset', needs: [],
    template: 'Template impor aset tetap', title: /aset tetap|fixed asset/i,
    parts: [{ id: 'main', label: 'Detail Aset Tetap', key: 'name', same: ['name', 'acquired', 'cost'], sum: ['cost', 'accumulated'], fields: [
      text('name', 'Nama Aset', ['Nama Aset', 'Asset Name'], true),
      date('acquired', 'Tanggal Perolehan', ['Tanggal Akuisisi', 'Tanggal Perolehan', 'Acquisition Date'], true),
      money('cost', 'Nilai Perolehan', ['Biaya Akuisisi', 'Nilai Perolehan', 'Acquisition Cost'], true),
      money('accumulated', 'Akumulasi Penyusutan', ['Akumulasi Penyusutan', 'Accumulated Depreciation']),
    ] }],
  },
  {
    key: 'stok', label: 'Stok awal per gudang', group: 'Saldo & transaksi', noun: 'barang', needs: ['produk', 'gudang'],
    template: 'Template impor stok awal', title: /stok|persediaan|stock|inventory/i,
    parts: [
      { id: 'main', label: 'Stok per gudang', key: 'product', same: ['warehouse', 'product'], sum: ['value'], across: { field: 'warehouse', into: 'qty' }, fields: [
        text('warehouse', 'Gudang', WAREHOUSE, true),
        text('product', 'Produk', PRODUCT, true),
        text('sku', 'SKU', SKU),
        { key: 'qty', label: 'Jumlah', from: STOCK, type: 'count', required: true },
        text('unit', 'Satuan', UNIT),
        money('cost', 'Harga per Satuan', COST),
        money('value', 'Nilai', VALUE),
      ] },
      // Dipakai kalau laporan stok per gudangnya hanya berisi jumlah.
      { id: 'harga', label: 'Ringkasan Persediaan: harga (kalau file stoknya tanpa harga)', key: 'product', optional: true, without: WAREHOUSE, sum: ['value'], fields: [
        text('product', 'Produk', PRODUCT, true),
        text('sku', 'SKU', SKU),
        { key: 'qty', label: 'Jumlah', from: STOCK, type: 'count' },
        money('cost', 'Harga per Satuan', COST, true),
        money('value', 'Nilai', VALUE),
      ] },
    ],
  },
  {
    key: 'jurnal', label: 'Transaksi Jurnal', group: 'Saldo & transaksi', noun: 'baris jurnal', needs: ['akun'],
    template: 'Template impor transaksi jurnal', title: /jurnal umum|general journal/i,
    parts: [{ id: 'main', label: 'Ekspor Jurnal Umum', key: 'code', same: ['group'], sum: ['debit', 'credit'], fields: [
      text('group', 'Kode Jurnal', NUMBER, true),
      date('date', 'Tanggal Transaksi', DATE, true),
      text('code', 'Nomor Akun', ['Kode Akun', 'Nomor Akun'], true),
      text('name', 'Nama Akun', ['Nama Akun']),
      money('debit', 'Debit', ['Debit'], true),
      money('credit', 'Kredit', ['Kredit', 'Credit'], true),
    ] }],
  },
];

// Urutan yang disarankan: yang dipakai data lain lebih dulu, lalu saldo sebagai patokan rinciannya.
export const STAGES = [
  { title: 'Siapkan akun', text: 'Dipakai Saldo Awal dan Transaksi Jurnal.', kinds: ['akun'] },
  { title: 'Lengkapi data master', text: 'Dipakai faktur dan stok, supaya namanya cocok otomatis.', kinds: ['kontak', 'kategori', 'satuan', 'produk', 'gudang'] },
  { title: 'Isi saldo awal', text: 'Patokan total untuk tahap berikutnya.', kinds: ['saldo'] },
  { title: 'Pindahkan rincian saldo', text: 'Totalnya dicocokkan dengan Saldo Awal.', kinds: ['faktur', 'pembelian', 'biaya', 'stok', 'aset'] },
  { title: 'Tambahkan jurnal lama', text: 'Opsional, kalau jurnal lama mau ikut dipindah.', kinds: ['jurnal'] },
];

export const kindOf = (key) => KINDS.find((k) => k.key === key);
/** Saldo dan transaksi dihitung sampai tanggal tertentu; data master tidak. */
export const isDated = (kind) => kind.group === 'Saldo & transaksi';

// Isi dropdown, dikelompokkan dan urutannya sama dengan halaman urutan.
export const kindOptions = () => ['Data master', 'Saldo & transaksi'].map((group) => ({
  group,
  items: STAGES.flatMap((s) => s.kinds).map(kindOf).filter((k) => k.group === group).map((k) => ({ value: k.key, label: k.label })),
}));
