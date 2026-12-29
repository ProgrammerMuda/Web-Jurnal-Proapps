import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom' });
try {
  const load = (p) => server.ssrLoadModule(p);
  await load('/src/lib/store.jsx');
  const O = await load('/src/pages/Gudang/openingStock.js');
  const S = await load('/src/pages/Gudang/stock.js');
  const { moveJournal } = await load('/src/pages/Gudang/journal.js');
  const { openingStockImport } = await load('/src/pages/Gudang/openingStockImport.js');
  const { warehousesSeed } = await load('/src/pages/Gudang/data.js');
  const { seedProducts, productUnitsSeed } = await load('/src/pages/Produk/catalog.js');
  const { dataRows } = await load('/src/lib/importSheet.js');
  const { readSheets } = await load('/src/lib/readSheet.js');

  const today = '2026-12-29';
  const base = { products: seedProducts, units: productUnitsSeed, warehouses: warehousesSeed, moves: S.stockMovesSeed, openings: [], opnames: [], today };
  const doc = (over = {}) => ({ id: 'd1', no: 'SA/2026/12/0001', date: '2026-12-01', warehouseId: 'wh-3', status: 'menunggu', lines: [{ productId: 'kertas-a4', qty: 10, unitCost: 80000 }], ...over });
  const conflict = (productId, warehouseId, date, data = base) => O.openingConflict({ productId, warehouseId, date }, data);
  // Nilai persediaan harus selalu sama dengan akun Persediaan di buku besar.
  const inBooks = (moves) => S.listMoves(moves).reduce((n, m) => n + moveJournal(m, seedProducts.find((p) => p.id === m.productId), m.amount, { residual: m.residual })
    .filter((l) => l.account.startsWith('1-103')).reduce((x, l) => x + l.debit - l.credit, 0), 0);
  const cocok = (moves) => assert.ok(Math.abs(inBooks(moves) - S.getInventoryValue(moves, seedProducts)) < 5, `${inBooks(moves)} vs ${S.getInventoryValue(moves, seedProducts)}`);
  cocok(base.moves);

  // Aturan tanggal, transaksi pertama, dan stok awal ganda.
  assert.equal(O.openingDateError('2026-12-01', today), null);
  for (const d of ['', '2026-09-30', '2026-12-30']) assert.ok(O.openingDateError(d, today), d);
  assert.equal(conflict('kertas-a4', 'wh-3', '2026-12-01'), null);
  assert.match(conflict('kertas-a4', 'wh-1', '2026-12-01'), /Stok Opname/);
  assert.match(conflict('kertas-a4', 'wh-2', '2026-11-02'), /Sudah ada transaksi/);
  assert.equal(conflict('kertas-a4', 'wh-2', '2026-11-01'), null);
  assert.match(conflict('kertas-a4', 'wh-3', '2026-12-01', { ...base, openings: [doc()] }), /Sudah diajukan/);
  assert.equal(conflict('kertas-a4', 'wh-3', '2026-12-01', { ...base, openings: [doc({ status: 'ditolak' })] }), null);
  const counted = { id: 'o', number: 'SO/1', warehouseId: 'wh-3', status: 'posted', date: '2026-12-10', lines: [{ productId: 'kertas-a4' }] };
  assert.match(conflict('kertas-a4', 'wh-3', '2026-12-01', { ...base, opnames: [counted] }), /opname SO\/1/);

  // Persetujuan: stok bertambah, jurnal ke Ekuitas Saldo Awal, dan tidak bisa ganda.
  assert.deepEqual(O.approveOpeningProblems(doc(), { ...base, openings: [doc()] }), []);
  assert.equal(O.approveOpeningProblems(doc({ warehouseId: 'wh-4' }), base).length, 1);
  assert.equal(O.approveOpeningProblems(doc(), { ...base, opnames: [{ ...counted, status: 'counting' }] }).length, 1);
  assert.equal(O.approveOpeningProblems(doc(), { ...base, products: seedProducts.map((p) => ({ ...p, tracked: false })) }).length, 1);
  const posted = O.openingMoves(doc(), 'BM');
  const done = { ...base, moves: [...base.moves, ...posted], openings: [doc({ status: 'disetujui' })] };
  assert.equal(S.getBalance(done.moves, 'kertas-a4', 'wh-3', today), 10);
  assert.deepEqual(moveJournal(posted[0], seedProducts.find((p) => p.id === 'kertas-a4'), 800000).map((l) => [l.account, l.debit, l.credit]), [['1-10300', 800000, 0], ['3-10000', 0, 800000]]);
  cocok(done.moves);
  assert.match(conflict('kertas-a4', 'wh-3', '2026-11-01', done), /batalkan dokumen itu, atau perbaiki lewat Stok Opname/);

  // Bertanggal sebelum pindah barang di gudang lain: rata-rata berubah, buku besar tetap cocok.
  const early = O.openingMoves(doc({ date: '2026-10-05' }), 'BM');
  cocok([...base.moves, ...early]);

  // Pembatalan: saldo dan jurnal kembali, lalu boleh dibuat ulang. Tidak bisa bila sudah dipakai.
  assert.deepEqual(O.cancelOpeningProblems(done.openings[0], done), []);
  const undone = [...done.moves, ...O.openingReversals(done.openings[0], done.moves, today, 'BM')];
  assert.equal(S.getBalance(undone, 'kertas-a4', 'wh-3', today), 0);
  cocok(undone);
  assert.ok(Math.abs(S.getInventoryValue(undone, seedProducts) - S.getInventoryValue(base.moves, seedProducts)) < 1);
  assert.equal(conflict('kertas-a4', 'wh-3', '2026-12-01', { ...base, moves: undone, openings: [doc({ status: 'cancelled' })] }), null);
  const move = (type, warehouseId) => S.buildMove({ date: '2026-12-05', type, productId: 'kertas-a4', warehouseId, qty: 4, unitCost: 1, sourceType: 'stock_transfer', sourceId: 'tx', sourceNo: 'PDH/x' });
  const used = [...done.moves, move('transfer_in', 'wh-2'), move('transfer_out', 'wh-3')];
  assert.match(O.cancelOpeningProblems(done.openings[0], { ...done, moves: used })[0], /sisa 6 dari 10/);
  cocok(used);

  // Nomor melanjutkan dokumen dan mutasi contoh; peringatan nilai dobel dengan menu Saldo Awal.
  assert.equal(O.nextOpeningNo('2026-01-31', [], base.moves), 'SA/2026/01/0002');
  assert.equal(O.nextOpeningNo('2026-12-31', [doc()], base.moves), 'SA/2026/12/0002');
  const sa = (code) => [{ id: 'sa-kas-2025', date: '2026-10-01', lines: [{ code, debit: 5, credit: 0 }] }];
  const kertas = seedProducts.filter((p) => p.id === 'kertas-a4');
  assert.deepEqual(O.filledInSaldoAwal(sa('1-10300'), kertas), ['1-10300']);
  assert.deepEqual(O.filledInSaldoAwal(sa('1-10003'), kertas), []);

  // Impor.
  const spec = openingStockImport(base, '2026-12-01');
  const [p1, p2] = ['kertas-a4', 'map-plastik'].map((id) => seedProducts.find((p) => p.id === id).name);
  const [w2, w3, w4] = ['wh-2', 'wh-3', 'wh-4'].map((id) => warehousesSeed.find((w) => w.id === id).name);
  const read = async (...rows) => {
    const csv = [spec.fields.map((f) => f.label), ...rows].map((r) => r.map((v) => `"${v}"`).join(',')).join('\n');
    return dataRows(await readSheets(new File([csv], 'stok.csv')), spec.fields);
  };
  const good = await read(['01/12/2026', w3, p1, '10', '56000'], ['01/12/2026', w3, p2, '2,5', '3500.50'], ['01/11/2026', w2, p1, '7', '56000']);
  const checked = spec.check(good);
  assert.deepEqual(checked.flatMap((r) => r.errors), []);
  const docs = spec.build(checked);
  assert.equal(docs.length, 2);
  assert.deepEqual(docs[0].lines, [{ productId: 'kertas-a4', qty: 10, unitCost: 56000 }, { productId: 'map-plastik', qty: 2.5, unitCost: 3500.5 }]);
  const bad = [
    [['01/12/2026', w3, p1, '0', '56000'], /Jumlah harus lebih dari 0/], [['01/12/2026', w3, p1, '-1', '56000'], /negatif/],
    [['01/12/2026', w3, p1, '1.000', '56000'], /pemisah ribuan/], [['01/12/2026', w3, p1, '1', '0'], /Harga per Satuan harus/],
    [['01/12/2026', w3, p1, '1', ''], /wajib diisi/], [['01/12/2026', w4, p1, '1', '5'], /nonaktif/], [['01/12/2026', w3, 'Tidak Ada', '1', '5'], /Referensi Produk/],
    [['30/09/2026', w3, p1, '1', '5'], /ditutup/], [['31/12/2026', w3, p1, '1', '5'], /hari ini/], [['31/02/2026', w3, p1, '1', '5'], /tidak dikenali/],
    [['05/12/2026', w2, p1, '1', '5'], /Sudah ada transaksi/],
  ];
  for (const [row, message] of bad) {
    const rows = await read(row);
    assert.match(spec.check(rows)[0].errors.join('; '), message);
  }
  assert.match(spec.check(await read(['01/12/2026', w3, p1, '1', '5'], ['02/12/2026', w3, p1, '1', '5']))[1].errors.join(), /sama dengan baris/);
  assert.equal(spec.template().extraSheets.length, 3);
  console.log('Stok awal: semua pemeriksaan lolos');
} finally {
  await server.close();
}
