import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
});
try {
  const load = (name) => server.ssrLoadModule('/src/pages/LaporanKeuangan/' + name + '.js');
  const { financialPosition, hasRestrictedFunds } = await load('financialPosition');
  const { balanceSheet, buildLedger } = await load('ledger');
  const { journalsSeed, equityExamples } = await load('../KasBank/journals');
  const check = (ledger, from, to) => {
    const commercial = financialPosition(ledger, from, to, false);
    const raw = balanceSheet(ledger, to).totals;
    assert.deepEqual(commercial.totals, {
      ...raw,
      asetTidakLancar: raw.asetTidakLancar + raw.penyusutan,
    });
    const net = financialPosition(ledger, from, to, true);
    assert.equal(net.totals.selisih, 0);
    for (const key of ['aset', 'liab', 'ekuitas']) assert.equal(net.totals[key], raw[key]);
    assert.equal(net.totals.liabPendek + net.totals.liabPanjang, raw.liab);
    assert.equal(net.totals.asetLancar + net.totals.asetTidakLancar, raw.aset);
    for (const fund of ['operating', 'restricted']) {
      const total = net.funds.rows
        .filter((r) => r.kind !== 'subtotal')
        .reduce((sum, r) => sum + r.vals[fund], net.funds.opening[fund]);
      assert.equal(total, net.funds.closing[fund]);
    }
    return net;
  };
  const { anyNonZero, num } = await server.ssrLoadModule('/src/pages/LaporanKeuangan/StatementParts.jsx');
  assert.equal(anyNonZero({ vals: [0, -0.25] }), true);
  assert.equal(anyNonZero({ a: 0, b: 0.01 }), true);
  assert.equal(anyNonZero({ a: 0, b: 0 }), false);
  assert.equal(num(0.25), '0,25');
  for (const nonprofit of [false, true]) {
    const position = (code) => financialPosition([{
      date: '2026-01-01',
      lines: [{ code: '6-10000', debit: 100, credit: 0 }, { code, debit: 0, credit: 100 }],
    }], '2026-01-01', '2026-01-31', nonprofit);
    const unknown = position('1-99999');
    assert.equal(unknown.unmapped.length, 1);
    assert.equal(unknown.totals.aset, unknown.sections[0].total);
    assert.equal(unknown.totals.selisih, 100);
    const allowance = position('1-10201');
    assert.equal(allowance.unmapped.length, 0);
    assert.equal(allowance.totals.asetLancar, -100);
    assert.equal(allowance.totals.selisih, 0);
    const cash = position('1-10001');
    assert.equal(cash.overdrafts.length, 0);
    assert.equal(cash.negativeCash.length, 1);
    assert.equal(cash.totals.aset, -100);
    assert.equal(cash.totals.liab, 0);
    assert.equal(position('1-10003').totals.liabPendek, 100);
  }
  const demo = buildLedger({ journals: [...journalsSeed, ...equityExamples] });
  check(demo, '2026-11-01', '2026-11-04');
  const entries = [];
  const post = (date, dr, cr, value) =>
    entries.push({
      date,
      no: entries.length + 1,
      title: '',
      module: 'Jurnal Umum',
      lines: [
        { code: dr, debit: value, credit: 0 },
        { code: cr, debit: 0, credit: value },
      ],
    });
  const bank = '1-10003';
  post('2026-01-01', bank, '2-30001', 10000000);
  post('2026-01-01', '1-20003', bank, 5000000);
  post('2026-01-01', '6-40001', '1-20103', 1000000);
  const trial = check(entries, '2026-01-01', '2026-01-31');
  assert.equal(trial.totals.asetTidakLancar, 4000000);
  assert.equal(trial.totals.liabPanjang, 10000000);
  const mapped = financialPosition(entries, '2026-01-01', '2026-01-31', true, {
    banks: { [bank]: 'restricted' },
    longTerm: [],
  });
  assert.equal(mapped.totals.liabPendek, 10000000);
  assert.equal(mapped.totals.liabPanjang, 0);
  assert.deepEqual(mapped.funds.closing, trial.funds.closing);
  assert.equal(
    mapped.sections[0].groups[0].accounts[0].category,
    'Bank / deposito khusus sinking fund',
  );
  entries.length = 0;
  post('2026-01-01', bank, '4-10001', 142000000);
  assert.equal(hasRestrictedFunds([check(entries, '2026-01-01', '2026-01-31')]), false);
  post('2026-01-15', bank, '3-10001', 20000000);
  post('2026-02-01', '3-10001', '3-10002', 8000000);
  post('2026-02-01', '6-40001', bank, 8000000);
  const feb = check(entries, '2026-02-01', '2026-02-28');
  assert.deepEqual(feb.funds.closing, { operating: 142000000, restricted: 12000000 });
  post('2026-03-01', '3-10001', '3-10002', 12000000);
  const march = check(entries, '2026-03-01', '2026-03-31');
  const april = check(entries, '2026-04-01', '2026-04-30');
  assert.equal(march.funds.closing.restricted, 0);
  assert.equal(hasRestrictedFunds([march]), true);
  assert.equal(hasRestrictedFunds([april]), false);
  assert.equal(hasRestrictedFunds([april, feb]), true);
  console.log(
    'Neraca Komersial dan Nirlaba seimbang. Saldo awal, pelepasan dan pembanding sesuai.',
  );
} finally {
  await server.close();
}
