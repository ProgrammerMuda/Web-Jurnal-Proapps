// Data contoh yang digeser ke bulan berjalan: node scripts/test-sample-dates.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const RealDate = Date;
const setNow = (iso) => {
  globalThis.Date = class extends RealDate {
    constructor(...a) { a.length ? super(...a) : super(iso); }
    static now() { return new RealDate(iso).getTime(); }
  };
};
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };

const server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error' });
const at = async (day, anchor) => {
  setNow(`${day}T05:00:00Z`);
  if (anchor) store.set('proapps.contoh.v1', anchor); else store.delete('proapps.contoh.v1');
  server.moduleGraph.invalidateAll();
  return server.ssrLoadModule('/src/lib/sampleDates.js');
};
try {
  const get = (p) => server.ssrLoadModule(`/src/pages/${p}`);
  const pb = await get('Pembelian/data.js');
  const sales = await get('Penjualan/data.js');
  const { seedOrders } = await get('Penjualan/orders.js');
  const { seedQuotes } = await get('Penjualan/quotes.js');
  const raw = JSON.parse(JSON.stringify({ fppbj: pb.fppbjSeed, pos: pb.posSeed, receipts: pb.receiptsSeed, invoices: pb.invoicesSeed, prs: pb.prsSeed, returns: pb.returnsSeed, vouchers: pb.vouchersSeed, sales: sales.seedSales, orders: seedOrders, quotes: seedQuotes }));
  const numbers = (list) => list.map((d) => d.number);

  for (const day of ['2026-11-20', '2026-12-28', '2027-01-01', '2027-02-28', '2028-03-31']) {
    const { shiftSample } = await at(day);
    const out = shiftSample(raw);
    for (const [key, list] of Object.entries(out)) {
      assert.equal(new Set(numbers(list)).size, new Set(numbers(raw[key])).size, `${key} ${day}: nomor kembar`);
      list.forEach((d, i) => {
        assert.equal(d.id, raw[key][i].id);
        if (raw[key][i].date <= '2026-11-04') assert.ok(d.date <= day, `${key} ${d.number} ${d.date} di masa depan`);
        assert.ok(!d.dueDate || !(raw[key][i].dueDate >= raw[key][i].date) || d.dueDate >= d.date, `${d.number} jatuh tempo sebelum tanggalnya`);
      });
      assert.ok(list.some((d) => d.date?.startsWith(day.slice(0, 7))) || !raw[key].some((d) => d.date?.startsWith('2026-11')), `${key} ${day}: bulan ini kosong`);
    }
  }

  const dec = await at('2026-12-28');
  assert.equal(dec.shiftSample('2026-11-30'), '2026-12-31');
  assert.equal(dec.shiftSample('2026-11-02T09:15'), '2026-12-02T09:15');
  assert.equal(dec.shiftSample('PRO/INV/202611/00006'), 'PRO/INV/202612/00006');
  assert.equal(dec.shiftSample('sampai 4 Des 2026, periode Oktober 2026'), 'sampai 4 Jan 2027, periode November 2026');
  assert.equal(dec.shiftSample('po-qa-retensi-202611'), 'po-qa-retensi-202611');

  // Data tersimpan: yang belum disentuh ikut bergeser, rangkaian yang diubah pengguna tidak.
  const pbKeys = ['fppbj', 'pos', 'receipts', 'invoices', 'prs', 'returns', 'vouchers'];
  const pick = (all) => Object.fromEntries(pbKeys.map((k) => [k, all[k]]));
  const samples = (m) => (today) => m.shiftSample(pick(raw), today);
  const clean = dec.moveSaved(pick(raw), samples(dec));
  assert.deepEqual(clean, samples(dec)('2026-12-28'));

  const mine = structuredClone(pick(raw));
  const inv = mine.invoices.find((i) => i.poId);
  inv.note = 'diubah pengguna';
  mine.fppbj.push({ id: 'fppbj-saya', number: 'FPPBJ/2026/12/9999', date: '2026-12-28', items: [] });
  const kept = dec.moveSaved(mine, samples(dec));
  const find = (all, key, id) => all[key].find((d) => d.id === id);
  assert.deepEqual(find(kept, 'invoices', inv.id), inv);
  assert.deepEqual(find(kept, 'pos', inv.poId), find(mine, 'pos', inv.poId));
  assert.deepEqual(kept.fppbj.at(-1), mine.fppbj.at(-1));
  const count = (all) => pbKeys.reduce((n, k) => n + all[k].filter((d, i) => JSON.stringify(d) !== JSON.stringify(mine[k][i])).length, 0);
  assert.ok(count(kept) > 100, `hanya ${count(kept)} dokumen bergeser`);

  // Bulan berikutnya bergeser lagi dari posisi terakhir; di hari yang sama tidak berubah.
  const jan = await at('2027-01-02', '2026-12-28');
  assert.deepEqual(jan.moveSaved(clean, samples(jan)), samples(jan)('2027-01-02'));
  const again = await at('2027-01-02', '2027-01-02');
  assert.equal(again.moveSaved(clean, samples(again)), clean);
  // Mutasi stok: barang yang punya mutasi buatan pengguna tidak ikut bergeser, barang lain bergeser.
  const stock = JSON.parse(JSON.stringify((await get('Gudang/stock.js')).stockMovesSeed));
  const dec3 = await at('2026-12-28');
  const moves = (today) => ({ moves: dec3.shiftSince(stock, '2026-07-01')(today) });
  const own = { id: 'mv-saya', productId: 'kertas-a4', date: '2026-11-04', no: 'PB/2026/11/0001' };
  const after = dec3.moveSaved({ moves: [...stock, own] }, moves, (d) => d.productId).moves;
  after.forEach((d, i) => (d.productId === 'kertas-a4' ? assert.deepEqual(d, [...stock, own][i]) : assert.deepEqual(d, moves('2026-12-28').moves[i])));
  // Nomor yang sudah dipakai pengguna tidak ditabrak.
  const clash = pick(raw);
  const target = dec.shiftSample(clash.pos.at(-1).number, '2026-12-28');
  const taken = { ...clash, pos: [...clash.pos, { id: 'po-saya', number: target }] };
  const dec2 = await at('2026-12-28');
  assert.equal(dec2.moveSaved(taken, samples(dec2)), taken);
  console.log('Pergeseran data contoh: semua lolos');
} finally {
  globalThis.Date = RealDate;
  await server.close();
}
