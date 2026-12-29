// Migrasi Data > Faktur Pembelian: pengenalan file, vendor, masalah data, saldo hutang, arsip, dan persetujuan.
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
  const contact = (displayName) => ({ displayName, types: ['vendor'], company: '', email: 'a@b.test' });
  setMaster({ contacts: [contact('Vendor A'), contact('Vendor B')], products: [], productCategories: [], productUnits: [], warehouses: [], stockMoves: [], stockOpenings: [], stockOpnames: [], journals: [] });

  const sheet = (name, ...rows) => [{ name, rows: [[name], ['Per 31/10/2026'], ...rows].map((cells, i) => ({ n: i + 1, cells })) }];
  const [beli, jual] = ['pembelian', 'faktur'].map(kindOf);
  const HEAD = ['Tanggal', 'Nomor Transaksi', 'Supplier', 'Tanggal Jatuh Tempo', 'Total', 'Sisa Tagihan'];
  const list = (...rows) => sheet('Daftar Pembelian', HEAD, ...rows);
  const report = (...rows) => sheet('Laporan Hutang Supplier', ['Supplier', 'Nomor Transaksi', 'Sisa Hutang'], ...rows);
  const seen = (sheets, kind, file = 'file.xlsx') => { const f = R.recognise(sheets, file, kind); return [f.parts.map((p) => p.id).join(), f.other?.key]; };
  const A = ['01/10/2026', 'PI/1', 'Vendor A', '31/10/2026', 1000, 1000];
  const B = ['02/10/2026', 'PI/2', 'Vendor B', '01/11/2026', 2000, 500];
  const PAID = ['03/10/2026', 'PI/3', 'Vendor B', '02/11/2026', 700, 0];

  // File hutang dan piutang tidak tertukar.
  assert.deepEqual(seen(list(A), beli), ['header', undefined]);
  assert.deepEqual(seen(report(['Vendor A', 'PI/1', 1000]), beli), ['banding', undefined]);
  assert.equal(seen(list(A), jual)[1], 'pembelian');
  assert.equal(seen(report(['Vendor A', 'PI/1', 1000]), jual)[1], 'pembelian');
  assert.equal(seen(sheet('Daftar Penjualan', ['Tanggal', 'Nomor Transaksi', 'Nama Panggilan', 'Total', 'Sisa Tagihan'], ['01/10/2026', 'INV/1', 'X', 1, 1]), beli)[1], 'faktur');
  assert.deepEqual(seen(sheet('Laporan Piutang Pelanggan', ['Nama Panggilan', 'Nomor Transaksi', 'Sisa Tagihan'], ['X', 'INV/1', 1]), jual), ['banding', undefined]);

  const read = (sheets, id) => ({ name: `${id}.xlsx`, ...R.readPart(sheets, beli.parts.find((p) => p.id === id)) });
  const make = (rows, more = {}, bands) => ({
    id: 1, no: 'MIG/1', kind: 'pembelian', cutoff: '2026-10-31', gates: {}, map: {}, rules: {}, notes: {}, log: [],
    data: { header: read(list(...rows), 'header'), ...(bands && { banding: read(report(...bands), 'banding') }) }, ...more,
  });
  const checks = (m, all = [m]) => E.checksOf(E.viewOf(all, m)).map((c) => c.id);

  const good = make([A, B, PAID]);
  assert.equal(E.statusOf([good], good), 'siap');
  assert.deepEqual(E.resultOf(E.viewOf([good], good)), { ok: 2, archived: 1, skipped: 0, repeated: 0 });
  const [first] = E.previewOf(E.viewOf([good], good));
  assert.deepEqual([first.out.Vendor, first.out['Jatuh Tempo'], first.out.Asal, first.items, first.fate], ['Vendor A', '2026-10-31', 'Dari aplikasi lama', undefined, 'Bisa dibayar']);

  // Masalah data dan keputusannya.
  assert.deepEqual(checks(make([A, ['01/10/2026', 'PI/1', 'Vendor A', '31/10/2026', 9, 9]])), ['kembar']);
  assert.deepEqual(checks(make([A, ['01/10/2026', 'PI/1', 'Vendor B', '31/10/2026', 9, 9]])), []); // nomor sama, vendor berbeda
  assert.deepEqual(checks(make([['01/10/2026', 'PI/1', 'Vendor A', '31/10/2026', 5, 9]])), ['lebih']);
  assert.deepEqual(checks(make([['01/10/2026', 'PI/1', 'Vendor A', '31/10/2026', 5, -1]])), ['lebih']);
  assert.deepEqual(checks(make([['01/11/2026', 'PI/1', 'Vendor A', '30/11/2026', 5, 5]])), ['setelah']);
  const noDue = make([['01/10/2026', 'PI/1', 'Vendor A', '', 5, 5]]);
  assert.deepEqual(checks(noDue), ['tempo']);
  noDue.rules.noDue = true;
  assert.equal(E.invoicesOf(E.viewOf([noDue], noDue))[0].due, '2026-10-01');
  assert.equal(E.statusOf([noDue], noDue), 'siap');
  const broken = make([['bukan tanggal', 'PI/1', 'Vendor A', '', 'x', 5]]);
  assert.equal(E.kindState(E.viewOf([broken], broken)).errors.length, 1);

  // Vendor yang belum ada harus dipasangkan atau dibuat.
  const unknown = make([['01/10/2026', 'PI/9', 'Vendor Baru', '31/10/2026', 5, 5]]);
  const [q] = E.kindState(E.viewOf([unknown], unknown)).open;
  assert.deepEqual([q.type, q.missing], ['vendor', true]);
  unknown.map[E.mapKey('vendor', 'Vendor Baru')] = E.NEW;
  assert.equal(E.statusOf([unknown], unknown), 'siap');
  // Dibuat di migrasi yang selesai, jadi cocok otomatis di migrasi berikutnya.
  const next = make([['05/10/2026', 'PI/10', 'Vendor Baru', '31/10/2026', 5, 5]], { id: 2, no: 'MIG/2' });
  assert.equal(E.statusOf([{ ...unknown, doneAt: 'x', doneSeq: 1 }, next], next), 'siap');

  // Saldo hutang: dibanding Neraca Saldo, angkanya positif. Barang belum ditagih dan retensi bukan bagiannya.
  const saldo = (credit, more = {}) => ({
    id: 9, no: 'MIG/9', kind: 'saldo', cutoff: '2026-10-31', gates: { ajukan: { seq: 1 } }, map: {}, rules: {}, notes: {}, log: [], ...more,
    data: { main: { name: 'saldo.xlsx', skipped: 0, rows: [['2-10001', 'Hutang Vendor Lift', 0, credit], ['2-10150', 'Barang Diterima Belum Ditagih', 0, 77], ['1-10001', 'Kas', credit + 77, 0]].map(([code, name, debit, c], i) => ({ n: i + 1, v: { code, name, debit, credit: c }, s: {} })) } },
  });
  const compare = (all, m) => E.reconcile(E.viewOf(all, m)).filter((r) => r.type === 'hutang').map((r) => [r.label, r.mekari, r.proapps, r.diff]);
  assert.deepEqual(compare([good, saldo(1500)], good), [['Hutang Usaha', 1500, 1500, 0]]);
  assert.deepEqual(compare([good, saldo(1600)], good), [['Hutang Usaha', 1600, 1500, -100]]);
  assert.equal(E.statusOf([good, saldo(1600)], good), 'cocok');
  const alone = saldo(1500, { gates: {} });
  const [row] = E.reconcile(E.viewOf([alone], alone)).filter((r) => r.type === 'hutang');
  assert.deepEqual([row.mekari, row.diff, row.basis], [1500, 0, 'Faktur pembelian belum dimigrasi']);
  const sent = { ...good, gates: { ajukan: { seq: 1 } } };
  assert.deepEqual(compare([sent, alone], alone), [['Hutang Usaha', 1500, 1500, 0]]);

  // Laporan Hutang menunjukkan faktur mana yang berbeda.
  const same = make([A, B], {}, [['Vendor A', 'PI/1', 1000], ['Vendor B', 'PI/2', 500]]);
  assert.equal(E.statusOf([same], same), 'siap');
  const differ = make([A, B], {}, [['Vendor A', 'PI/1', 900], ['Vendor C', 'PI/8', 600]]);
  assert.deepEqual(E.documentDiffs(E.viewOf([differ], differ)).map((d) => [d.number, d.type]), [['PI/1', 'Nilai berbeda'], ['PI/8', 'Hanya di aplikasi lama'], ['PI/2', 'Hanya di ProApps']]);

  // Persetujuan lengkap, arsip, lalu file yang sama diunggah lagi.
  S.actAs('finance');
  const made = S.submitMigration({ source: 'mekari', cutoff: '2026-10-31', kind: 'pembelian', data: good.data });
  assert.equal(S.submitAll([made.id]), 1);
  S.actAs('kepala'); assert.equal(S.approveAll([made.id], 'cfo'), 1);
  S.actAs('bm'); assert.equal(S.approveAll([made.id], 'bm'), 1);
  const saved = JSON.parse(box['proapps.migrasi.v4']);
  assert.deepEqual(S.archiveOf(saved).invoices.map((i) => [i.kind, i.number, i.open]), [['pembelian', 'PI/1', 1000], ['pembelian', 'PI/2', 500], ['pembelian', 'PI/3', 0]]);
  const again = make([A, ['02/10/2026', 'PI/2', 'Vendor B', '01/11/2026', 2000, 0], ['09/10/2026', 'PI/4', 'Vendor B', '08/11/2026', 10, 10]], { id: 5, no: 'MIG/5' });
  const v = E.viewOf([...saved, again], again);
  assert.deepEqual([v.repeats.length, E.resultOf(v).ok, checks(again, [...saved, again])], [2, 1, ['berubah']]);
  console.log('Migrasi faktur pembelian: semua pemeriksaan lolos');
} finally {
  await server.close();
}
