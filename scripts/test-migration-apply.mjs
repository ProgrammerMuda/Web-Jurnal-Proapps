// Migrasi Data > hasil yang disetujui masuk ke menu aslinya, dan nilainya tidak pernah terhitung dua kali.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const box = {};
globalThis.localStorage = { getItem: (k) => box[k] ?? null, setItem: (k, v) => { box[k] = String(v); }, removeItem: (k) => { delete box[k]; } };
const server = await createServer({ server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' });
try {
  const load = (p) => server.ssrLoadModule(p);
  await load('/src/lib/store.jsx');
  const { kindOf } = await load('/src/pages/Migrasi/kinds.js');
  const R = await load('/src/pages/Migrasi/reader.js');
  const E = await load('/src/pages/Migrasi/engine.js');
  const S = await load('/src/pages/Migrasi/store.js');
  const { relink } = await load('/src/pages/Migrasi/apply.js');
  const { appData, setMaster } = await load('/src/pages/Migrasi/master.js');
  const { accounts } = await load('/src/pages/DaftarAkun/accounts.js');
  const { syncLegacyViews } = await load('/src/pages/Produk/catalog.js');
  const { accountBalances, buildLedger } = await load('/src/pages/LaporanKeuangan/ledger.js');
  const { payableAccounts } = await load('/src/pages/LaporanKeuangan/aging.js');
  const { RECEIVABLE_ACCOUNTS, salesAgingRows, glCheck } = await load('/src/pages/Penjualan/receivables.js');
  const { payableRows } = await load('/src/pages/Pembelian/payables.js');
  const { listMoves } = await load('/src/pages/Gudang/stock.js');
  const { publish, valuesOf, openingOf } = await load('/src/pages/SaldoAwal/opening.js');

  const CUT = '2026-10-31';
  const AFTER = '2026-11-30';
  const account = (code) => accounts.find((a) => a.code === code);
  const leaf = (category) => accounts.find((a) => a.category === category && !accounts.some((x) => x.parent === a.code) && a.parent);
  const [ar1, ar2] = RECEIVABLE_ACCOUNTS;
  const [ap1, ap2] = payableAccounts;
  const cash = leaf('Kas & Bank');
  const stockAccount = leaf('Persediaan') ?? accounts.find((a) => a.category === 'Persediaan');
  const fixed = leaf('Aktiva Tetap');
  const NAME = { barang: 'Lampu LED migrasi', jasa: 'IPL migrasi', gudang: 'Gudang migrasi' };

  const read = (kind, tables) => Object.fromEntries(Object.entries(tables).map(([id, rows]) => [id, { name: `${kind}.xlsx`, ...R.readPart([{ name: kind, rows: rows.map((cells, i) => ({ n: i + 1, cells })) }], kindOf(kind).parts.find((p) => p.id === id)) }]));
  // Piutang 1.500 (700 + 800), hutang 900 (600 + 300), persediaan 500, aset 2.000 dikurangi akumulasi.
  const saldoRows = [[cash.code, 3000, 0], [ar1, 1000, 0], [ar2, 500, 0], [stockAccount.code, 500, 0], [fixed.code, 2000, 0], [ap1, 0, 600], [ap2, 0, 300], ['3-10000', 0, 6100]];
  const DATA = {
    kontak: read('kontak', { main: [['Nama Panggilan', 'Tipe Kontak', 'Nama Perusahaan', 'Email', 'Handphone'], ['Budi', 'Pelanggan', 'Kios A-01', 'budi1@contoh.id', '0811'], ['Budi', 'Pelanggan', 'Kios A-02', 'budi2@contoh.id', '0812'], ['Vendor A', 'Supplier', '', 'a@contoh.id', '0813']] }),
    kategori: read('kategori', { main: [['Nama Kategori'], ['Lampu migrasi']] }),
    satuan: read('satuan', { main: [['Nama Satuan'], ['Biji']] }),
    produk: read('produk', { main: [['Nama Produk', 'Kode Produk', 'Kategori', 'Unit', 'Harga Jual'], [NAME.barang, 'LMP-1', 'Lampu migrasi', 'Biji', 60], [NAME.jasa, 'IPL-1', '', 'Bulan', 700]] }),
    gudang: read('gudang', { main: [['Nama Gudang', 'Kode Gudang'], [NAME.gudang, 'GDM']] }),
    saldo: read('saldo', { main: [['Kode Akun', 'Nama Akun', 'Debit', 'Kredit'], ...saldoRows.map(([c, d, k]) => [c, account(c).name, d, k])] }),
    faktur: read('faktur', {
      header: [['Tanggal', 'Nomor Transaksi', 'Nama Panggilan', 'Status', 'Total', 'Sisa Tagihan'], ['01/10/2026', 'INV/L/1', 'Budi', '', 1000, 700], ['05/10/2026', 'INV/L/2', 'Penghuni Baru', '', 800, 800], ['02/10/2026', 'INV/L/3', 'Penghuni Baru', '', 50, 0]],
      detail: [['Nomor Transaksi', 'Jatuh Tempo', 'Nama Produk', 'Kuantitas', 'Harga Satuan', 'Jumlah'], ['INV/L/1', '31/10/2026', NAME.jasa, '1 Bulan', 900, 900], ['INV/L/2', '31/10/2026', NAME.barang, '3 Biji', 266.67, 800], ['INV/L/3', '31/10/2026', NAME.jasa, '1 Bulan', 50, 50]],
    }),
    pembelian: read('pembelian', { header: [['Tanggal', 'Nomor Transaksi', 'Nama Panggilan', 'Tanggal Jatuh Tempo', 'Total', 'Sisa Tagihan'], ['01/10/2026', 'PI/L/1', 'Vendor A', '31/10/2026', 900, 600]] }),
    biaya: read('biaya', { header: [['Tanggal', 'Nomor Transaksi', 'Penerima', 'Kategori', 'Tanggal Jatuh Tempo', 'Total', 'Sisa Tagihan'], ['01/10/2026', 'EXP/L/1', 'Vendor Baru', 'Beban Listrik', '31/10/2026', 300, 300]] }),
    stok: read('stok', { main: [['Gudang', 'Nama Produk', 'Kode Produk', 'Kuantitas', 'Satuan', 'Harga Rata-rata', 'Nilai'], [NAME.gudang, NAME.barang, 'LMP-1', 10, 'Biji', 50, 500]] }),
    aset: read('aset', { main: [['Nama Aset', 'Tanggal Akuisisi', 'Biaya Akuisisi', 'Akumulasi Penyusutan'], ['Genset lama', '10/01/2025', 2000, 0]] }),
    jurnal: read('jurnal', { main: [['Nomor Transaksi', 'Tanggal', 'Kode Akun', 'Nama Akun', 'Debit', 'Kredit'], ['JU/L/1', '15/10/2026', cash.code, cash.name, 40, 0], ['JU/L/1', '15/10/2026', ar1, account(ar1).name, 0, 40]] }),
  };
  const ANSWERS = {
    faktur: { [E.mapKey('pelanggan', 'Budi')]: 'Budi · Kios A-01', [E.mapKey('pelanggan', 'Penghuni Baru')]: E.NEW },
    biaya: { [E.mapKey('vendor', 'Vendor Baru')]: E.NEW },
    stok: {},
  };
  const RULES = { faktur: { gap: true }, kontak: {}, saldo: {} };
  const blank = () => ({ contacts: [], sales: [], salesReturns: [], products: [], productCategories: [], productUnits: [], warehouses: [], stockMoves: [], stockOpenings: [], stockOpnames: [], journals: [], aset: { assets: [], bas: [] }, pb: { vendors: [], fppbj: [], quotations: [], pos: [], receipts: [], invoices: [], returns: [], prs: [], vouchers: [] } });
  let app;
  // Satu migrasi penuh: dibuat, dijawab, diajukan, lalu disetujui dua kali.
  const migrate = (kind, { map, rules, data = DATA[kind], cutoff = CUT } = {}) => {
    setMaster(app);
    S.actAs('super');
    const m = S.submitMigration({ source: 'mekari', cutoff, kind, data });
    S.change(m.id, null, (x) => {
      Object.assign(x.map, map ?? ANSWERS[kind]);
      Object.assign(x.rules, rules ?? RULES[kind]);
    });
    const list = () => JSON.parse(box['proapps.migrasi.v4']);
    // Saldo yang berbeda (rincian belum lengkap) dijelaskan, seperti yang dilakukan Finance.
    const p = E.viewOf(list(), list().find((x) => x.id === m.id));
    S.change(m.id, null, (x) => { for (const r of E.reconcile(p)) if (!r.ok) x.notes[r.key] = { text: 'belum lengkap', sign: r.sign }; });
    assert.equal(S.submitAll([m.id]), 1, `${kind} ${m.no} bisa diajukan: ${E.issuesFor(list(), list().find((x) => x.id === m.id))}`);
    assert.equal(S.approveAll([m.id], 'cfo'), 1);
    let saved = 0;
    assert.equal(S.approveAll([m.id], 'bm', (next) => { app = next; saved += 1; }), 1);
    assert.equal(saved, 1);
    syncLegacyViews(app.products, app.productUnits);
    return m;
  };
  const start = () => { S.resetDemo(); app = blank(); syncLegacyViews([], []); };
  const run = (kinds) => { start(); kinds.forEach((k) => migrate(k)); return app; };
  const gl = (codes, date = CUT) => { const b = accountBalances(buildLedger(app), date); return [codes].flat().reduce((t, c) => t + b[c], 0); };
  const balanced = () => buildLedger(app).forEach((e) => assert.ok(Math.abs(e.lines.reduce((t, l) => t + l.debit - l.credit, 0)) < 0.01, `${e.title} seimbang`));
  const total = (rows) => rows.reduce((t, r) => t + r.balance, 0);
  const check = (label, piutang = 1500, hutang = 900, stok = 500) => {
    balanced();
    assert.equal(total(salesAgingRows(app.sales, CUT)), piutang, `${label}: laporan piutang`);
    assert.equal(gl(RECEIVABLE_ACCOUNTS), piutang, `${label}: akun piutang`);
    assert.equal(glCheck(app, salesAgingRows(app.sales, CUT), CUT).diff, 0);
    assert.equal(total(payableRows(app.pb, CUT)), hutang, `${label}: laporan hutang`);
    assert.equal(gl(payableAccounts), hutang, `${label}: akun hutang`);
    assert.equal(listMoves(app.stockMoves).reduce((t, m) => t + m.amount, 0), stok, `${label}: nilai stok`);
    assert.equal(gl(stockAccount.code) + (stockAccount.code === '1-10300' ? 0 : gl('1-10300')), stok, `${label}: akun persediaan`);
  };

  // 1. Urutan yang disarankan: semua menu terisi, dan buku besar persis Saldo Awal.
  const MASTER = ['kontak', 'kategori', 'satuan', 'produk', 'gudang'];
  const DETAIL = ['faktur', 'pembelian', 'biaya', 'stok', 'aset', 'jurnal'];
  run([...MASTER, 'saldo', ...DETAIL]);
  assert.deepEqual(app.contacts.map((c) => c.displayName).sort(), ['Budi · Kios A-01', 'Budi · Kios A-02', 'Penghuni Baru', 'Vendor A', 'Vendor Baru']);
  assert.deepEqual([app.productCategories.length, app.productUnits.length, app.products.length, app.warehouses.length], [2, 2, 2, 1]);
  assert.equal(app.warehouses[0].isDefault, true);
  assert.deepEqual(app.sales.map((s) => s.number).sort(), ['INV/L/1', 'INV/L/2']); // yang lunas hanya masuk arsip
  assert.equal(app.contacts.find((c) => c.id === app.sales.find((s) => s.number === 'INV/L/1').customerId).displayName, 'Budi · Kios A-01');
  const lampu = app.products.find((p) => p.name === NAME.barang);
  assert.deepEqual([lampu.tracked, lampu.kind, lampu.baseUnitId, lampu.inventoryAccount], [true, 'barang', 'Biji', stockAccount.code]);
  assert.deepEqual([app.aset.assets.length, app.aset.assets[0].activatedAt], [1, undefined]);
  assert.deepEqual(app.pb.invoices.map((i) => i.type ?? 'faktur').sort(), ['biaya', 'faktur']);
  check('urutan biasa');
  const trial = accountBalances(buildLedger(app), CUT);
  for (const [code, d, k] of saldoRows.filter(([c]) => c !== '3-10000')) assert.equal(trial[code], (d || k) * (account(code).normal === 'kredit' ? (k ? 1 : -1) : d ? 1 : -1), `saldo ${code}`);
  assert.equal(buildLedger(app).filter((e) => e.date <= CUT).length, 1); // hanya jurnal Saldo Awal

  // 2. Melunasi semua faktur lama menghabiskan tiap akun piutang dan hutang.
  const paySales = () => { app = { ...app, sales: app.sales.map((s) => ({ ...s, payments: [{ id: `bayar-${s.id}`, no: `PAY-${s.number}`, date: '2026-11-10', amount: salesAgingRows([s], CUT)[0].balance, account: cash.code }] })) }; };
  const payBills = () => {
    const prs = app.pb.invoices.map((i, n) => ({ id: `pr${n}`, number: `PR/${n}`, kind: 'pelunasan', status: 'dibayar', invoiceIds: [i.id], vendorId: i.vendorId, amount: i.lines[0].price - i.opening.paid, date: '2026-11-10' }));
    const vouchers = prs.map((p, n) => ({ id: `pv${n}`, number: `PV/${n}`, prIds: [p.id], vendorId: p.vendorId, amount: p.amount, status: 'dibayar', date: '2026-11-10', paidAt: '2026-11-10', journalPostedAt: '2026-11-10' }));
    app = { ...app, pb: { ...app.pb, prs, vouchers } };
  };
  paySales(); payBills(); balanced();
  for (const code of [ar1, ar2, ap1, ap2]) assert.equal(gl(code, AFTER), 0, `akun ${code} habis setelah lunas`);
  assert.equal(total(salesAgingRows(app.sales, AFTER)) + total(payableRows(app.pb, AFTER)), 0);
  check('sebelum pelunasan'); // laporan per tanggal pindah tidak berubah

  // 3. Rincian lebih dulu, Saldo Awal paling akhir: selama belum ada, nilainya di Ekuitas Saldo Awal.
  run([...MASTER, ...DETAIL.filter((k) => k !== 'jurnal')]);
  check('tanpa saldo awal');
  assert.equal(gl('3-10000'), 1500 + 500 - 900);
  migrate('saldo');
  check('saldo awal belakangan');
  assert.equal(buildLedger(app).filter((e) => e.date <= CUT).length, 1);

  // 4. Tanpa migrasi data master: kontak, produk, dan gudangnya dibuat dari dokumennya, masing-masing sekali.
  start();
  migrate('faktur', { map: Object.fromEntries([['pelanggan', 'Budi'], ['pelanggan', 'Penghuni Baru'], ['produk', NAME.barang], ['produk', NAME.jasa]].map(([t, v]) => [E.mapKey(t, v), E.NEW])) });
  migrate('pembelian', { map: { [E.mapKey('vendor', 'Vendor A')]: E.NEW } });
  migrate('biaya');
  migrate('stok', { map: { [E.mapKey('gudang', NAME.gudang)]: E.NEW } });
  migrate('saldo');
  assert.deepEqual([app.contacts.length, app.products.length, app.warehouses.length], [4, 2, 1]);
  check('tanpa data master');

  // 5. Riwayat dihapus lalu file yang sama diunggah lagi: tidak ada yang masuk dua kali.
  S.resetDemo();
  setMaster(app);
  S.actAs('super');
  const issues = (kind, more = {}) => { const m = { id: 90, no: 'MIG/90', source: 'mekari', cutoff: CUT, kind, data: DATA[kind], gates: {}, map: {}, rules: {}, notes: {}, log: [], ...more }; return [E.issuesFor([m], m), E.checksOf(E.viewOf([m], m)).map((c) => c.id)]; };
  for (const kind of ['pembelian', 'biaya']) assert.deepEqual(issues(kind)[0][0], 'Semua datanya sudah ada di Jurnal ProApps', kind);
  assert.equal(E.viewOf([], { id: 91, kind: 'faktur', cutoff: CUT, data: DATA.faktur, gates: {}, map: {}, rules: {}, notes: {} }).repeats.length, 2);
  assert.ok(issues('stok', { map: { [E.mapKey('produk', NAME.barang)]: NAME.barang } })[1].includes('transaksi'));
  assert.ok(issues('saldo')[1].includes('sudahSaldo'));
  assert.ok(issues('saldo', { cutoff: '2025-01-31' })[1].includes('tutupBuku'));

  // 6. Migrasi susulan setelah Saldo Awal: nilainya belum termasuk, jadi dijurnal.
  run([...MASTER, 'saldo', ...DETAIL]);
  const LATE = '2026-11-15';
  migrate('pembelian', { cutoff: LATE, data: read('pembelian', { header: [['Tanggal', 'Nomor Transaksi', 'Nama Panggilan', 'Tanggal Jatuh Tempo', 'Total', 'Sisa Tagihan'], ['10/11/2026', 'PI/L/9', 'Vendor A', '30/11/2026', 70, 70]] }) });
  assert.deepEqual([gl(payableAccounts, AFTER), total(payableRows(app.pb, AFTER))], [970, 970]);
  check('susulan tidak mengubah saldo lama');

  // 7. Saldo Awal diubah sendiri di menunya: akun pelunasan mengikuti. Dikosongkan: rinciannya dijurnal.
  const edit = (values) => { app = relink({ ...app, journals: publish(app.journals, CUT, values, 'Finance') }); };
  edit({ ...valuesOf(openingOf(app.journals).lines), [ar1]: { debit: 1500, credit: 0 }, [ar2]: { debit: 0, credit: 0 }, '3-10000': { debit: 0, credit: 6100 } });
  paySales();
  assert.equal(gl(ar1, AFTER), 0);
  app = { ...app, journals: app.journals.filter((j) => j.kind !== 'umum') };
  edit({});
  assert.equal(gl(RECEIVABLE_ACCOUNTS), 1500);
  balanced();

  // 8. Akun baru: nomor yang sudah dipakai akun lain tidak menimpa akun itu.
  start();
  setMaster(app);
  assert.deepEqual(issues('jurnal')[1], ['tanpaSaldo']);
  const before = accounts.length;
  migrate('akun', { data: read('akun', { main: [['Kode Akun', 'Nama Akun', 'Kategori'], [cash.code, 'Bank migrasi satu', 'Kas & Bank'], ['1-19991', 'Bank migrasi dua', 'Kas & Bank']] }), map: { [E.mapKey('akun', cash.code)]: E.NEW, [E.mapKey('akun', '1-19991')]: E.NEW } });
  assert.equal(accounts.length, before + 2);
  assert.equal(account(cash.code).name, cash.name);
  const made = accounts.find((a) => a.name === 'Bank migrasi satu');
  assert.notEqual(made.code, cash.code);
  migrate('saldo', { data: read('saldo', { main: [['Kode Akun', 'Nama Akun', 'Debit', 'Kredit'], [cash.code, 'Bank migrasi satu', 10, 0], ['3-10000', account('3-10000').name, 0, 10]] }) });
  assert.equal(gl(made.code), 10);
  assert.ok(appData());

  // 9. Hutang Usaha dibuat sebagai akun baru: tetap dicocokkan, masuk laporan hutang, dan habis saat dilunasi.
  start();
  migrate('akun', { data: read('akun', { main: [['Kode Akun', 'Nama Akun', 'Kategori'], ['2-29100', 'Hutang migrasi', 'Akun Hutang']] }), map: { [E.mapKey('akun', '2-29100')]: E.NEW } });
  assert.equal(account('2-29100').parent, '2-10000');
  migrate('saldo', { data: read('saldo', { main: [['Kode Akun', 'Nama Akun', 'Debit', 'Kredit'], ['2-29100', 'Hutang migrasi', 0, 600], ['3-10000', account('3-10000').name, 600, 0]] }) });
  migrate('kontak');
  migrate('pembelian');
  const saved = JSON.parse(box['proapps.migrasi.v4']);
  assert.deepEqual(E.reconcile(E.viewOf(saved, saved.at(-1))).map((r) => [r.mekari, r.proapps]), [[600, 600]]);
  payBills();
  assert.equal(gl('2-29100', AFTER), 0);
  console.log('Migrasi masuk ke menu asli: semua pemeriksaan lolos');
} finally {
  await server.close();
}
