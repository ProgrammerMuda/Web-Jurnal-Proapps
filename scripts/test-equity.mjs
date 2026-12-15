import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
});
try {
  const load = (name) => server.ssrLoadModule('/src/pages/LaporanKeuangan/' + name + '.js');
  const { equityBlock, summaryRows, netAssetBlock, equityAccounts, fundReviewText } =
    await load('equity');
  const { buildLedger, incomeStatement } = await load('ledger');
  const { journalsSeed, equityExamples } = await server.ssrLoadModule('/src/pages/KasBank/journals.js');
  const seed = buildLedger({ journals: journalsSeed });
  const annual = equityBlock(seed, '2026-01-01', '2026-12-31');
  const item = (block, key) => block.rows.find((r) => r.key === key);
  assert.equal(item(annual, 'setoran').total, 150000000);
  assert.equal(item(annual, 'prive').total, -25000000);
  assert.equal(item(annual, 'cadangan').vals['3-10001'], 10000000);
  const demo = buildLedger({ journals: [...journalsSeed, ...equityExamples] });
  const november = equityBlock(demo, '2026-11-01', '2026-11-04');
  assert.equal(new Set(demo.map(e => e.id)).size, demo.length);
  assert.ok(demo.every(e => e.lines.reduce((n,l) => n + l.credit - l.debit, 0) === 0));
  assert.ok(november.rows.every(r => !r.empty));
  assert.ok(summaryRows(november).every(r => r.v !== 0));
  assert.equal(november.openingAdj,12500000);
  assert.equal(item(november,'other').total,1500000);
  assert.equal(november.ownerNet,50000000);
  assert.equal(november.closing['3-10001'],14000000);
  assert.ok(november.checks.every(c => c.ok));
  assert.equal(netAssetBlock(demo,november).reviewRefs.length,0);
  assert.equal(equityAccounts(demo,november.from,november.to).total.closing,november.total.closing);
  const bank = '1-10003',
    reserve = '3-10001',
    retained = '3-10002';
  const journal = (no, debit, credit, value, title = '', date = '2026-01-15') => ({
    no,
    date,
    title,
    module: 'Jurnal Umum',
    lines: [
      { code: debit, debit: value, credit: 0 },
      { code: credit, debit: 0, credit: value },
    ],
  });
  const ledger = [
    journal(1, bank, reserve, 1000, '', '2025-12-31'),
    journal(2, bank, '4-20012', 500),
    journal(3, bank, '7-10001', 30, 'Bunga sinking fund'),
    journal(4, '8-10003', bank, 6, 'Pajak dana cadangan'),
    journal(5, bank, '7-10001', 25),
    journal(6, bank, '2-20000', 250),
    journal(7, retained, reserve, 400),
    journal(8, reserve, retained, 300),
    journal(9, bank, retained, 20.25, 'Koreksi saldo'),
    journal(10, '6-40001', bank, 300),
  ];
  const b = equityBlock(ledger, '2026-01-01', '2026-01-31');
  const n = netAssetBlock(ledger, b);
  assert.equal(item(b, 'other').total, 20.25);
  assert.equal(item(b, 'setoran').total, 0);
  assert.equal(item(b, 'prive').total, 0);
  assert.equal(item(b, 'release').vals[reserve], -300);
  assert.equal(item(n, 'cadangan').total, 0);
  assert.equal(item(n, 'release').total, 0);
  assert.deepEqual(item(n, 'laba').vals, { operating: -275, restricted: 524 });
  assert.deepEqual(n.closing, { operating: -354.75, restricted: 1624 });
  assert.equal(n.total.closing, 1269.25);
  assert.equal(item(n, 'change').total, 269.25);
  assert.equal(equityAccounts(ledger, b.from, b.to).total.closing, n.total.closing);
  const next = netAssetBlock(ledger, equityBlock(ledger, '2026-02-01', '2026-02-28'));
  assert.deepEqual(next.opening, n.closing);
  const closed = [...ledger, journal(11, '4-20012', retained, 500, 'Penutup', '2026-01-31')];
  assert.deepEqual(netAssetBlock(closed, equityBlock(closed, b.from, b.to)).closing, n.closing);
  for (const block of [annual, b, n, next])
    assert.ok(
      block.checks.every((c) => c.ok),
      JSON.stringify(block.checks),
    );
  for (const block of [annual, b]) {
    const rows = summaryRows(block);
    assert.equal(
      rows.filter((r) => !['reserve', 'akhir'].includes(r.key)).reduce((v, r) => v + r.v, 0),
      block.total.closing,
    );
  }
  const january = (entries) => equityBlock(entries, b.from, b.to);
  const fund = (entries, from = b.from, to = b.to) =>
    netAssetBlock(entries, equityBlock(entries, from, to));
  const owner = journal(20, bank, '3-10003', 100000000, 'Setoran modal dan prive');
  owner.lines.push(...journal(20, '3-10003', bank, 20000000).lines);
  const gross = january([owner]);
  assert.equal(item(gross, 'setoran').total, 100000000);
  assert.equal(item(gross, 'prive').total, -20000000);
  assert.equal(gross.ownerNet, 80000000);
  const correction = journal(21, '4-10001', retained, 2000000, 'Koreksi pendapatan tahun lalu');
  assert.equal(january([correction]).profit, -2000000);
  assert.equal(item(january([correction]), 'other').total, 2000000);
  const start = journal(22, bank, '3-10000', 500);
  const summary = summaryRows(january([start, correction]));
  assert.equal(summary.find((r) => r.key === 'opening').v, 500);
  assert.equal(summary.find((r) => r.key === 'other').v, 2000000);
  const direct = [journal(23, bank, reserve, 1000000, 'Setoran modal')];
  assert.equal(fund(direct).closing.restricted, 1000000);
  assert.deepEqual(fund(direct).closing, fund(direct, '2026-02-01', '2026-02-28').opening);
  const transfer = 'Pindahkan hasil sinking fund ke cadangan';
  const movements = [
    journal(24, bank, '4-20012', 10000000),
    journal(25, '4-20012', retained, 10000000, 'Penutup'),
    journal(26, retained, reserve, 4000000, transfer),
    journal(27, retained, reserve, 6000000, transfer, '2026-02-01'),
    journal(28, retained, reserve, 500000, 'Alokasi dari operasional', '2026-02-02'),
  ];
  assert.equal(incomeStatement(movements, b.from, b.to).totals.labaBersih, 10000000);
  assert.equal(january(movements).checks.find((c) => c.key === 'laba').expected, 10000000);
  assert.deepEqual(fund(movements).closing, { operating: 0, restricted: 10000000 });
  const february = fund(movements, '2026-02-01', '2026-02-28');
  assert.deepEqual(february.opening, fund(movements).closing);
  assert.deepEqual(february.closing, { operating: -500000, restricted: 10500000 });
  assert.deepEqual(february.closing, fund(movements, b.from, '2026-02-28').closing);
  assert.deepEqual(february.closing, fund(movements, '2026-03-01', '2026-03-31').opening);
  const closedIncome = movements.slice(0, 2);
  const shortTransfer = journal(29, retained, reserve, 10000000, 'Transfer sinking fund');
  const shifted = [...closedIncome, shortTransfer];
  const original = { operating: 0, restricted: 10000000 };
  assert.deepEqual(fund(shifted).closing, original);
  const reversed = [
    ...shifted,
    journal(
      30,
      reserve,
      retained,
      10000000,
      'Pembalikan pemindahan hasil sinking fund',
      '2026-02-03',
    ),
  ];
  const feb = fund(reversed, '2026-02-01', '2026-02-28');
  assert.deepEqual(feb.opening, original);
  assert.deepEqual(feb.closing, original);
  assert.deepEqual(fund(reversed, '2026-03-01', '2026-03-31').opening, original);
  const operating = journal(
    31,
    retained,
    reserve,
    2500000,
    'Alokasi surplus operasional ke dana cadangan',
  );
  assert.equal(fund([...closedIncome, operating]).closing.restricted, 12500000);
  const unclear = fund([...closedIncome, { ...shortTransfer, title: '' }]);
  assert.match(fundReviewText([{ block: unclear }]), /#29/);
  const combo = journal(32, bank, '3-10003', 100000000, 'Setoran modal dan pembentukan cadangan');
  combo.lines.push(...journal(32, retained, reserve, 2000000).lines);
  const compound = january([combo]);
  assert.equal(item(compound, 'setoran').total, 100000000);
  assert.equal(item(compound, 'prive').total, 0);
  assert.equal(item(compound, 'cadangan').vals[reserve], 2000000);
  assert.equal(item(compound, 'setoran').refs[0].lines.length, 1);
  assert.equal(combo.lines.length, 4);
  const adjust = journal(
    33,
    '4-10001',
    retained,
    2000000,
    'Pembetulan pendapatan setelah tutup buku',
  );
  assert.equal(january([adjust]).profit, -2000000);
  assert.equal(item(january([adjust]), 'other').total, 2000000);
  const directClose = [
    closedIncome[0],
    journal(34, '4-20012', reserve, 10000000, 'Penutup iuran sinking fund'),
  ];
  assert.deepEqual(fund(directClose).closing, original);
  assert.equal(january(directClose).profit, 10000000);
  const manual = (entries) =>
    buildLedger({
      journals: entries.map((e) => ({ ...e, id: String(e.no), kind: 'umum', memo: e.title })),
    });
  const explicit = manual([
    closedIncome[0],
    { ...closedIncome[1], title: 'Koreksi', equityAction: 'closing' },
    { ...operating, equityAction: 'transfer' },
    { ...shortTransfer, equityAction: 'allocation' },
  ]);
  assert.equal(fund(explicit).closing.restricted, 20000000);
  assert.equal(fund(explicit).reviewRefs.length, 0);
  assert.equal(
    january(manual([{ ...adjust, title: 'Penutup', equityAction: 'adjustment' }])).profit,
    -2000000,
  );
  for (let i = 1; i <= 100; i++) {
    const amount = i * 100000;
    const partial = [
      ...closedIncome,
      { ...journal(35, retained, reserve, amount), equityAction: 'transfer' },
      { ...journal(36, reserve, retained, amount / 2, '', '2026-02-01'), equityAction: 'reverse' },
      { ...journal(37, retained, reserve, amount / 2, '', '2026-03-01'), equityAction: 'transfer' },
    ];
    const march = fund(partial, '2026-03-01', '2026-03-31');
    assert.deepEqual(march.opening, original);
    assert.deepEqual(march.closing, original);
    assert.deepEqual(march.closing, fund(partial, b.from, '2026-03-31').closing);
    assert.equal(march.reviewRefs.length, 0);
  }
  console.log('Equity checks passed');
} finally {
  await server.close();
}
