// Migrasi Data > Stok awal per gudang: bentuk laporan, pasangan nama, masalah data, dan total nilainya.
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
  const { setMaster } = await load('/src/pages/Migrasi/master.js');
  const { warehousesSeed } = await load('/src/pages/Gudang/data.js');
  const { seedProducts, productUnitsSeed, productCategoriesSeed } = await load('/src/pages/Produk/catalog.js');
  const master = { contacts: [], products: seedProducts, productCategories: productCategoriesSeed ?? [], productUnits: productUnitsSeed, warehouses: warehousesSeed, stockMoves: [], stockOpenings: [], stockOpnames: [], journals: [] };
  setMaster(master);

  const sheet = (name, ...rows) => [{ name, rows: [[name], ['Per 31/10/2026'], ...rows].map((cells, i) => ({ n: i + 1, cells })) }];
  const stok = kindOf('stok');
  const partsOf = (sheets, kind = stok, file = 'file.xlsx') => { const f = R.recognise(sheets, file, kind); return [f.parts.map((p) => p.id).join(), f.other?.key]; };
  const read = (sheets, id = 'main') => R.readPart(sheets, stok.parts.find((p) => p.id === id));
  const HEAD = ['Gudang', 'Nama Produk', 'Kode Produk', 'Kuantitas', 'Satuan', 'Harga Rata-rata', 'Nilai'];
  const [w1, w2] = warehousesSeed.filter((w) => w.status === 'active');
  const [p1, p2] = seedProducts.filter((p) => p.tracked && !p.archived);
  const unitOf = (p) => productUnitsSeed.find((u) => u.id === p.baseUnitId).name;
  const line = (w, p, qty, cost, value = qty * cost) => [w.name, p.name, p.sku, qty, unitOf(p), cost, value];

  // Pengenalan file: baris per gudang, kolom per gudang, harga terpisah, dan salah pilih jenis data.
  const rowFile = sheet('Nilai Stok Gudang', HEAD, line(w1, p1, 10, 5000), line(w2, p1, 0, 5000), ['Total', '', '', '', '', '', 50000]);
  const wide = sheet('Kuantitas Stok Gudang', ['Nama Produk', 'Kode Produk', 'Satuan', w1.name, w2.name, 'Total'], [p1.name, p1.sku, unitOf(p1), 10, '', 10], [p2.name, p2.sku, unitOf(p2), '1.250', '2,5', '1.252,5'], ['Total', '', '', 1260, 2.5, 1262.5]);
  const price = sheet('Ringkasan Persediaan Barang', ['Nama Produk', 'Kode Produk', 'Kuantitas', 'Satuan', 'Harga Rata-rata', 'Nilai'], [p1.name, p1.sku, 10, unitOf(p1), 5000, 50000], [p2.name, p2.sku, 3, unitOf(p2), 33.33, 100]);
  assert.deepEqual(partsOf(rowFile), ['main', undefined]);
  assert.deepEqual(partsOf(wide), ['main', undefined]);
  assert.deepEqual(partsOf(price), ['harga', undefined]);
  assert.equal(partsOf(rowFile, kindOf('gudang'))[1], 'stok');
  assert.equal(partsOf(rowFile, kindOf('produk'))[1], 'stok');
  assert.deepEqual(partsOf(sheet('Daftar Gudang', ['Nama Gudang', 'Kode Gudang'], ['A', 'B']), kindOf('gudang')), ['main', undefined]);
  assert.deepEqual(partsOf(sheet('Daftar Produk', ['Nama Produk', 'Unit'], ['A', 'B']), kindOf('produk')), ['main', undefined]);
  assert.equal(partsOf(sheet('Daftar Gudang', ['Nama Gudang', 'Kode Gudang'], ['A', 'B']))[1], 'gudang');
  assert.deepEqual(read(wide).rows.map((r) => [r.v.warehouse, r.v.product, r.v.qty, r.n]), [[w1.name, p1.name, 10, 4], [w1.name, p2.name, 1250, 5], [w2.name, p2.name, 2.5, 5]]);
  assert.equal(read(wide).asOf, '2026-10-31');
  assert.equal(read(rowFile).printed.value, 50000);
  const errors = read(sheet('Stok', HEAD, line(w1, p1, 'abc', 1, 1), line(w1, p1, 1.234, 1, 1), ['', p1.name, '', 1, '', 1, 1])).rows.map((r) => r.e?.[0] ?? '');
  assert.match(errors[0], /bukan angka/); assert.match(errors[1], /2 angka desimal/); assert.match(errors[2], /Gudang kosong/);

  const make = (rows, over = {}) => ({ id: 1, no: 'MIG/1', kind: 'stok', cutoff: '2026-10-31', data: { main: read(sheet('Stok Gudang', HEAD, ...rows)) }, map: {}, rules: {}, merge: {}, notes: {}, gates: {}, log: [], ...over });
  const checks = (m, list = [m]) => E.checksOf(E.viewOf(list, m)).map((c) => c.id);
  const lines = (m, list = [m]) => E.stockLines(E.viewOf(list, m));
  const good = make([line(w1, p1, 10, 5000), line(w2, p1, 0, 5000), line(w2, p2, 4, 2500)]);
  assert.deepEqual(checks(good), []);
  assert.equal(E.statusOf([good], good), 'siap');
  assert.deepEqual(E.resultOf(E.viewOf([good], good)), { ok: 2, archived: 0, skipped: 1, repeated: 0 });

  // Harga dari file kedua: nilai dibagi jumlah, bukan harga yang sudah dibulatkan.
  const split = make([], { data: { main: read(wide) } });
  assert.deepEqual(checks(split), ['harga']);
  split.data.harga = read(price, 'harga');
  assert.deepEqual(checks(split), []);
  assert.equal(lines(split)[1].amount, 41666.67);

  // Yang harus ditahan.
  assert.deepEqual(checks(make([line(w1, p1, -2, 5000)])), ['minus']);
  assert.deepEqual(checks(make([line(w1, p1, 1, 5000), line(w1, p1, 2, 5000)])), ['kembarStok']);
  assert.deepEqual(checks(make([line(w1, p1, 1, 0, 0)])), ['harga']);
  assert.deepEqual(checks(make([[w1.name, p1.name, '', 1, 'Karung', 100, 100]])), ['satuan']);
  const gap = make([line(w1, p1, 10, 5000, 70000)]);
  assert.deepEqual(checks(gap), ['nilai']);
  assert.deepEqual([lines(gap)[0].cost, lines(gap)[0].amount], [7000, 70000]);
  const loose = seedProducts.find((p) => p.tracked === false);
  assert.deepEqual(checks(make([[w1.name, loose.name, '', 1, '', 100, 100]])), ['dilacak']);
  const with_ = (over, fn) => { setMaster({ ...master, ...over }); fn(); setMaster(master); };
  with_({ warehouses: warehousesSeed.map((w) => (w.id === w1.id ? { ...w, status: 'inactive' } : w)) }, () => assert.deepEqual(checks(good), ['gudang']));
  with_({ stockMoves: [{ productId: p1.id, warehouseId: w1.id, date: '2026-10-05', type: 'receipt', sourceNo: 'RB/1' }] }, () => {
    assert.deepEqual(checks(good), ['transaksi']);
    assert.equal(E.statusOf([good], good), 'cocok');
    const skip = { ...good, rules: { transaksi: true } };
    assert.equal(E.resultOf(E.viewOf([skip], skip)).ok, 1);
  });
  const none = make([line(w1, p1, -2, 5000)], { rules: { minus: true } });
  assert.ok(E.issuesFor([none], none).includes('Tidak ada stok yang bisa dipindah'));

  // Nama: SKU sama hanya saran, nama asing harus dipilih, "buat baru" diterima.
  const names = make([[w1.name, 'Nama Lain', p1.sku, 1, '', 100, 100], ['Gudang Asing', p2.name, '', 1, '', 100, 100]]);
  const q = E.questionsOf(E.viewOf([names], names), 'stok');
  assert.equal(q.find((x) => x.value === 'Nama Lain').suggest, p1.name);
  assert.equal(q.filter((x) => x.open).length, 2);
  names.map = { [E.mapKey('produk', 'Nama Lain')]: p1.name, [E.mapKey('gudang', 'Gudang Asing')]: E.NEW };
  assert.equal(E.statusOf([names], names), 'siap');

  // Total dibanding akun Persediaan di Saldo Awal, dari kedua arah, dan dari beberapa migrasi stok.
  const saldo = (total) => ({ id: 9, no: 'MIG/9', kind: 'saldo', cutoff: '2026-10-31', data: { main: R.readPart(sheet('Neraca Saldo', ['Kode Akun', 'Nama Akun', 'Debit', 'Kredit'], ['1-10300', 'Persediaan', total, 0], ['3-10000', 'Ekuitas Saldo Awal', 0, total]), kindOf('saldo').parts[0]) }, map: {}, rules: {}, merge: {}, notes: {}, gates: { ajukan: { seq: 1 } }, log: [] });
  const compare = (list, m) => E.reconcile(E.viewOf(list, m)).filter((g) => g.type === 'persediaan').map((g) => [g.mekari, g.proapps, g.diff]);
  assert.deepEqual(compare([good, saldo(60000)], good), [[60000, 60000, 0]]);
  const off = saldo(75000);
  assert.deepEqual(compare([good, off], good), [[75000, 60000, -15000]]);
  assert.equal(E.statusOf([good, off], good), 'cocok');
  const sent = { ...good, gates: { ajukan: { seq: 1 } } };
  const later = { ...saldo(60000), gates: {} };
  assert.deepEqual(compare([sent, later], later), [[60000, 60000, 0]]);
  const second = make([line(w1, p1, 10, 5000), line(w1, p2, 2, 1000)], { id: 2, no: 'MIG/2' });
  assert.equal(E.viewOf([good, second], second).repeats[0].label, `${p1.name}, ${w1.name}`);
  assert.equal(E.viewOf([good, second], second).repeats.length, 1); // baris yang sama tidak masuk dua kali
  assert.deepEqual(compare([good, second, saldo(62000)], second), [[62000, 62000, 0]]);
  // Nama berbeda yang dipasangkan ke barang yang sudah dipindah tetap ketahuan.
  const alias = make([[w1.name, 'Nama Lain', '', 5, '', 100, 500]], { id: 3, no: 'MIG/3', map: { [E.mapKey('produk', 'Nama Lain')]: p1.name } });
  assert.deepEqual(checks(alias, [good, alias]), ['transaksi']);

  // Alur lengkap: submit, ajukan, Chief Finance, Building Manager. Yang dilewati bisa dipindah lagi nanti.
  S.actAs('finance');
  const made = S.submitMigration({ source: 'mekari', cutoff: '2026-10-31', kind: 'stok', data: make([line(w1, p1, 10, 5000), line(w1, p2, -1, 100)]).data });
  assert.equal(S.submitAll([made.id]), 0);
  S.change(made.id, 'x', (x) => { x.rules.minus = true; });
  assert.equal(S.submitAll([made.id]), 1);
  assert.equal(S.approveAll([made.id], 'cfo'), 0);
  S.actAs('kepala'); assert.equal(S.approveAll([made.id], 'cfo'), 1);
  S.actAs('bm');
  setMaster({ ...master, stockMoves: [{ productId: p1.id, warehouseId: w1.id, date: '2026-10-05', type: 'receipt', sourceNo: 'RB/1' }] });
  assert.equal(S.approveAll([made.id], 'bm'), 0); // ada transaksi baru selama menunggu
  setMaster(master);
  assert.equal(S.approveAll([made.id], 'bm'), 1);
  const saved = JSON.parse(box['proapps.migrasi.v4']);
  assert.deepEqual(E.resultOf(E.viewOf(saved, saved[0])), { ok: 1, archived: 0, skipped: 1, repeated: 0 });
  const again = make([line(w1, p1, 10, 5000), line(w1, p2, 3, 100)], { id: 5, no: 'MIG/5' });
  assert.deepEqual([E.viewOf([...saved, again], again).repeats.length, E.statusOf([...saved, again], again)], [1, 'siap']);

  // Halaman urutan: semua jenis data muncul sekali, dan statusnya mengikuti migrasi serta isi ProApps.
  const { KINDS, STAGES, kindOptions } = await load('/src/pages/Migrasi/kinds.js');
  assert.deepEqual(STAGES.flatMap((x) => x.kinds).sort(), KINDS.map((k) => k.key).sort());
  assert.equal(kindOptions().flatMap((g) => g.items).length, KINDS.length);
  const progress = (list, key) => { const x = E.progressOf(list, key); return [x.status, x.open?.id]; };
  assert.deepEqual(['akun', 'gudang', 'kontak', 'saldo', 'faktur', 'stok'].map((k) => progress([], k)[0]), ['ada', 'ada', 'belum', 'belum', 'belum', 'belum']);
  assert.deepEqual(progress([good], 'stok'), ['proses', 1]);
  assert.deepEqual(progress([{ ...good, doneAt: 'x' }], 'stok'), ['selesai', undefined]);
  assert.deepEqual(progress([{ ...good, doneAt: 'x' }, { ...second }], 'stok'), ['proses', 2]);
  assert.deepEqual(progress([{ ...good, canceledAt: 'x' }], 'stok'), ['belum', undefined]);
  assert.deepEqual(progress([{ ...saldo(1), doneAt: 'x' }], 'saldo'), ['selesai', 9]); // hanya boleh sekali, jadi dibuka lagi

  const many = make(Array.from({ length: 5000 }, (_, i) => [w1.name, `Barang ${i}`, '', 1, 'pcs', 100, 100]));
  const t = Date.now(); E.issuesFor([many], many); E.previewOf(E.viewOf([many], many));
  assert.ok(Date.now() - t < 3000, `5.000 baris: ${Date.now() - t} ms`);
  console.log(`Migrasi stok: semua pemeriksaan lolos (5.000 baris ${Date.now() - t} ms)`);
} finally {
  await server.close();
}
