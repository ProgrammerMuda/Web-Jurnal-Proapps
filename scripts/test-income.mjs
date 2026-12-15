import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
});
try {
  const load = (name) => server.ssrLoadModule('/src/pages/LaporanKeuangan/' + name + '.js');
  const { commercialIncome, incomeByFund } = await load('incomePresentation');
  const { incomeStatement, buildLedger } = await load('ledger');
  const { equityBlock, netAssetBlock } = await load('equity');
  const { journalsSeed, equityExamples } = await load('../KasBank/journals');
  function check(ledger, from = '2026-01-01', to = '2026-12-31') {
    const r = incomeByFund(ledger, from, to);
    const profit = incomeStatement(ledger, from, to).totals;
    assert.deepEqual(commercialIncome(ledger, from, to).totals, profit);
    const funds = netAssetBlock(ledger, equityBlock(ledger, from, to)).rows.find(
      (x) => x.key === 'laba',
    ).vals;
    for (const k of ['restricted', 'operating']) assert.equal(r[k].totals.surplus, funds[k]);
    for (const k of ['income', 'expense', 'surplus'])
      assert.equal(r.total.totals[k], r.operating.totals[k] + r.restricted.totals[k]);
    assert.equal(r.total.totals.surplus, profit.labaBersih);
    return r;
  }
  const demo = buildLedger({ journals: [...journalsSeed, ...equityExamples] });
  check(demo);
  check(demo, '2026-11-01', '2026-11-04');
  const rows = [];
  const add = (debit, credit, n, title = '') =>
    rows.push({
      no: rows.length + 1,
      date: '2026-01-01',
      title,
      module: 'Jurnal Umum',
      lines: [
        { code: debit, debit: n, credit: 0 },
        { code: credit, credit: n, debit: 0 },
      ],
    });
  const bank = '1-10003';
  add(bank, '4-10001', 180000000);
  add(bank, '4-10002', 80000000);
  add('6-40001', bank, 160000000);
  add(bank, '2-20000', 20000000);
  assert.equal(check(rows).active, false);
  add(bank, '4-20012', 30000000);
  assert.deepEqual(check(rows).total.totals, {
    income: 290000000,
    expense: 160000000,
    surplus: 130000000,
  });
  add(bank, '7-10001', 500);
  add(bank, '7-10001', 1000, 'Jasa giro dana cadangan');
  add('8-10003', bank, 200, 'Pajak sinking fund');
  add('4-20012', '3-10002', 30000000, 'Jurnal penutup');
  add('3-10002', '3-10001', 30000000, 'Transfer pendapatan sinking fund');
  const result = check(rows);
  assert.equal(result.restricted.totals.surplus, 30000800);
  assert.equal(result.operating.totals.surplus, 100000500);
  assert.equal(result.total.count, 7);
  assert.equal(result.restricted.count, 3);
  assert.equal(result.operating.count, 4);
  rows.length = 0;
  for (const label of [
    'non sinking fund',
    'non-SF',
    'bukan dana cadangan',
    'bukan untuk sinking fund',
  ]) {
    add(bank, '7-10001', 100, 'Jasa giro ' + label);
  }
  add(bank, '7-10004', 0.25);
  add('5-10001', bank, 10);
  add('6-40001', bank, 20);
  add('8-10002', bank, 5);
  add('8-20002', bank, 2);
  add('8-20003', bank, 3);
  const trial = check(rows);
  assert.equal(trial.restricted.count, 0);
  assert.equal(trial.operating.totals.surplus, 360.25);
  const commercial = commercialIncome(rows, '2026-01-01', '2026-01-31');
  assert.equal(commercial.totals.totalBeban, 40);
  assert.equal(commercial.totals.lainMasuk, 400.25);
  assert.equal(commercial.totals.pajak, 5);
  rows.length = 0;
  rows.push({
    date: '2026-01-01',
    title: 'Jasa giro sinking fund',
    module: 'Kas & Bank',
    lines: [
      { code: bank, debit: 1500, credit: 0 },
      { code: '7-10001', debit: 0, credit: 1000, memo: 'Giro operasional' },
      { code: '7-10001', debit: 0, credit: 500, memo: 'Giro dana cadangan' },
    ],
  });
  const mixed = check(rows);
  assert.equal(mixed.total.count, 1);
  assert.equal(mixed.total.modules['Kas & Bank'], 1);
  assert.equal(mixed.restricted.totals.surplus, 500);
  assert.equal(mixed.operating.totals.surplus, 1000);
  console.log('Income totals, split, interest, deferred income and closings passed');
} finally {
  await server.close();
}
