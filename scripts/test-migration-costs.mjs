// Migrasi Data > Biaya belum lunas: yang lunas dilewati, akun, penerima, saldo hutang bersama Faktur Pembelian, dan arsip.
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
  setMaster({ contacts: ['Vendor A', 'Vendor B'].map((displayName) => ({ displayName, types: ['vendor'], company: '', email: 'a@b.test' })), products: [], productCategories: [], productUnits: [], warehouses: [], stockMoves: [], stockOpenings: [], stockOpnames: [], journals: [] });

  const sheet = (name, ...rows) => [{ name, rows: [[name], ['Per 31/10/2026'], ...rows].map((cells, i) => ({ n: i + 1, cells })) }];
  const [biaya, beli] = ['biaya', 'pembelian'].map(kindOf);
  const costs = (...rows) => sheet('Daftar Biaya', ['Tanggal', 'Nomor Transaksi', 'Penerima', 'Kategori', 'Tanggal Jatuh Tempo', 'Total', 'Sisa Tagihan'], ...rows);
  const bills = (...rows) => sheet('Daftar Pembelian', ['Tanggal', 'Nomor Transaksi', 'Supplier', 'Tanggal Jatuh Tempo', 'Total', 'Sisa Tagihan'], ...rows);
  const report = (...rows) => sheet('Laporan Hutang Supplier', ['Supplier', 'Nomor Transaksi', 'Sisa Hutang'], ...rows);
  const seen = (sheets, kind) => { const f = R.recognise(sheets, 'file.xlsx', kind); return [f.parts.map((p) => p.id).join(), f.other?.key]; };
  const A = ['01/10/2026', 'EXP/1', 'Vendor A', 'Beban Listrik', '31/10/2026', 300, 300];
  const B = ['02/10/2026', 'EXP/2', 'Vendor B', 'Beban Air', '01/11/2026', 200, 50];
  const PAID = ['03/10/2026', 'EXP/3', 'Orang Lama', 'Beban Parkir', '', 70, 0];
  const PI = ['01/10/2026', 'PI/1', 'Vendor A', '31/10/2026', 1000, 1000];

  assert.deepEqual(seen(costs(A), biaya), ['header', undefined]);
  assert.equal(seen(costs(A), beli)[1], 'biaya');
  assert.equal(seen(bills(PI), biaya)[1], 'pembelian');

  const read = (sheets, kind, id) => ({ name: `${kind.key}-${id}.xlsx`, ...R.readPart(sheets, kind.parts.find((p) => p.id === id)) });
  const base = { cutoff: '2026-10-31', gates: {}, map: {}, rules: {}, notes: {}, log: [] };
  const cost = (rows, more = {}) => ({ ...structuredClone(base), id: 2, no: 'MIG/2', kind: 'biaya', data: { header: read(costs(...rows), biaya, 'header') }, ...more });
  const bill = (rows, more = {}, bands) => ({ ...structuredClone(base), id: 1, no: 'MIG/1', kind: 'pembelian', data: { header: read(bills(...rows), beli, 'header'), ...(bands && { banding: read(report(...bands), beli, 'banding') }) }, ...more });
  const saldo = (credit, more = {}) => ({ ...structuredClone(base), id: 9, no: 'MIG/9', kind: 'saldo', gates: { ajukan: { seq: 1, at: '2026-11-01' } }, ...more,
    data: { main: { name: 'saldo.xlsx', skipped: 0, rows: [['2-10001', 'Hutang Vendor Lift', 0, credit], ['1-10001', 'Kas', credit, 0]].map(([code, name, debit, c], i) => ({ n: i + 1, v: { code, name, debit, credit: c }, s: {} })) } } });
  const view = (all, m) => E.viewOf(all, m);
  const checks = (m, all = [m]) => E.checksOf(view(all, m)).map((c) => c.id);

  // Yang lunas dilewati seluruhnya, termasuk nama penerimanya yang tidak dikenal.
  const good = cost([A, B, PAID]);
  assert.equal(E.statusOf([good], good), 'siap');
  assert.deepEqual(E.resultOf(view([good], good)), { ok: 2, archived: 0, skipped: 0, paid: 1, repeated: 0 });
  const [first] = E.previewOf(view([good], good));
  assert.deepEqual([first.out['Nomor Biaya'], first.out.Penerima, first.out['Akun Biaya'], first.fate], ['EXP/1', 'Vendor A', 'Beban Listrik', 'Bisa dibayar']);
  const allPaid = cost([PAID]);
  assert.deepEqual(E.issuesFor([allPaid], allPaid), ['Tidak ada biaya belum lunas yang bisa dipindah']);

  // Satu biaya dengan dua akun jadi satu tagihan; isi berbeda tetap ditolak.
  const split = cost([A, ['01/10/2026', 'EXP/1', 'Vendor A', 'Beban Air', '31/10/2026', 300, 300]]);
  assert.deepEqual(E.invoicesOf(view([split], split)).map((i) => [i.account, i.open]), [['Beban Listrik, Beban Air', 300]]);
  assert.deepEqual(checks(cost([A, ['01/10/2026', 'EXP/1', 'Vendor A', '', '31/10/2026', 9, 9]])), ['kembar']);
  assert.deepEqual(checks(cost([['01/10/2026', 'EXP/1', 'Vendor A', '', '31/10/2026', 5, 9]])), ['lebih']);
  assert.deepEqual(checks(cost([['01/11/2026', 'EXP/1', 'Vendor A', '', '30/11/2026', 5, 5]])), ['setelah']);
  assert.deepEqual(checks(cost([['01/10/2026', 'EXP/1', 'Vendor A', '', '', 5, 5]])), ['tempo']);
  const broken = cost([['bukan tanggal', 'EXP/1', 'Vendor A', '', '', 'x', 5]]);
  assert.equal(E.kindState(view([broken], broken)).errors.length, 1);

  // Hutang Usaha = Faktur Pembelian + Biaya, dilihat dari ketiganya.
  const owed = (all, m) => E.reconcile(view(all, m)).filter((r) => r.type === 'hutang').map((r) => [r.mekari, r.proapps, r.basis, r.absent ?? null]);
  const one = bill([PI]);
  const s = saldo(1350);
  assert.deepEqual(owed([one, s], one), [[1350, 1000, '1 faktur belum lunas', 'biaya']]);
  assert.equal(E.statusOf([one, s], one), 'cocok');
  for (const m of [one, good]) {
    assert.deepEqual(owed([one, good, s], m), [[1350, 1350, '1 faktur dan 2 biaya belum lunas', null]]);
    assert.equal(E.statusOf([one, good, s], m), 'siap');
  }
  assert.deepEqual(owed([good, s], good), [[1350, 350, '2 biaya belum lunas', 'pembelian']]);
  assert.deepEqual(owed([one, good, saldo(1400)], good)[0].slice(0, 2), [1400, 1350]);
  const sent = (m, seq) => ({ ...m, gates: { ajukan: { seq, at: '2026-11-01' } } });
  const last = saldo(1350, { gates: {} });
  assert.deepEqual(owed([sent(one, 1), sent(good, 2), last], last), [[1350, 1350, '1 faktur dan 2 biaya belum lunas', null]]);
  // Keputusan di satu migrasi tidak ikut diterapkan ke yang lain.
  const loose = cost([['01/10/2026', 'EXP/1', 'Vendor A', '', '', 5, 5]]);
  const ruled = bill([PI], { rules: { noDue: true } });
  assert.equal(E.openBlocks(view([ruled, loose], loose)).length, 1);
  // Biaya yang dibuat setelah faktur diajukan tidak mengubah angka yang sedang diperiksa penyetuju.
  const late = { ...good, createdAt: '2026-11-02' };
  assert.equal(owed([sent(one, 2), late, s], sent(one, 2))[0][1], 1000);
  assert.equal(owed([sent(one, 2), late, s], late)[0][1], 1350);
  // Yang dibatalkan tidak ikut dihitung.
  assert.equal(owed([one, { ...good, canceledAt: 'x' }, s], one)[0][1], 1000);

  // Laporan Hutang yang ikut memuat biaya tidak dianggap berbeda kalau biayanya sudah diunggah.
  const both = bill([PI], {}, [['Vendor A', 'PI/1', 1000], ['Vendor A', 'EXP/1', 300], ['Vendor B', 'EXP/2', 50]]);
  assert.equal(E.documentDiffs(view([both], both)).length, 2);
  assert.equal(E.documentDiffs(view([both, good], both)).length, 0);
  assert.equal(E.statusOf([both, good], both), 'siap');

  // Vendor baru cukup dibuat sekali: Biaya memakainya, lalu menunggu Faktur Pembelian diajukan.
  const newBill = bill([['01/10/2026', 'PI/5', 'Vendor Baru', '31/10/2026', 5, 5]], { map: { [E.mapKey('vendor', 'Vendor Baru')]: E.NEW } });
  const newCost = cost([['01/10/2026', 'EXP/5', 'Vendor Baru', '', '31/10/2026', 5, 5]], { map: { [E.mapKey('vendor', 'Vendor Baru')]: E.NEW } });
  assert.equal(E.kindState(view([newBill, newCost], newCost)).questions[0].chosen, 'Vendor Baru');
  assert.deepEqual(E.holdsFor([newBill, newCost], newCost, 'siap').map((x) => x.no), ['MIG/1']);
  assert.deepEqual(E.holdsFor([newBill, newCost], newBill, 'siap'), []);
  assert.equal(E.statusOf([newCost], newCost), 'siap');

  // Diajukan dan disetujui bersamaan, lalu masuk arsip. File berikutnya melewati yang sama.
  S.actAs('finance');
  const ids = [[one, 'pembelian'], [good, 'biaya']].map(([m, kind]) => S.submitMigration({ source: 'mekari', cutoff: '2026-10-31', kind, data: m.data }).id);
  assert.equal(S.submitAll(ids), 2);
  S.actAs('kepala'); assert.equal(S.approveAll(ids, 'cfo'), 2);
  S.actAs('bm'); assert.equal(S.approveAll(ids, 'bm'), 2);
  const saved = JSON.parse(box['proapps.migrasi.v4']);
  assert.deepEqual(S.archiveOf(saved).invoices.map((i) => [i.kind, i.number, i.open]), [['pembelian', 'PI/1', 1000], ['biaya', 'EXP/1', 300], ['biaya', 'EXP/2', 50]]);
  const again = cost([A, ['02/10/2026', 'EXP/2', 'Vendor B', 'Beban Air', '01/11/2026', 200, 0], ['09/10/2026', 'EXP/4', 'Vendor B', '', '08/11/2026', 10, 10]], { id: 15, no: 'MIG/15' });
  const v = view([...saved, again], again);
  assert.deepEqual([v.repeats.length, E.resultOf(v).ok, v.paid, checks(again, [...saved, again])], [2, 1, 0, ['berubah']]);
  console.log('Migrasi biaya: semua pemeriksaan lolos');
} finally {
  await server.close();
}
