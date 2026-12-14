import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
});
try {
  const { cashFlow, isCashAccount, buildLedger, accountsByCode } = await server.ssrLoadModule(
    '/src/pages/LaporanKeuangan/ledger.js',
  );
  const { cashRows, flatten } = await server.ssrLoadModule(
    '/src/pages/LaporanKeuangan/cashRows.js',
  );
  const bank = '1-10003',
    dr = (code, debit, extra) => ({ code, debit, credit: 0, ...extra }),
    cr = (code, credit) => ({ code, debit: 0, credit });
  const entries = [];
  function test(title, lines, expected) {
    const date = '2026-11-02';
    const entry = { date, title, lines, no: entries.length + 1, module: 'Jurnal Umum' };
    entries.push(entry);
    const cf = cashFlow([entry], date, date);
    for (const [k, v] of Object.entries(expected))
      assert.equal(cf.totals[k] ?? cf.items[k].amount, v, title + ' ' + k);
    assert.equal(cf.indirect.operasi, cf.totals.operasi, title + ' indirect');
    assert.equal(
      cf.closing,
      cf.accounts.reduce((n, a) => n + a.closing, 0),
      title + ' closing',
    );
    return cf;
  }
  test('Aset laba', [dr(bank, 120), cr('1-20004', 100), cr('8-10005', 20)], {
    investasi: 120,
    operasi: 0,
  });
  test('Aset rugi', [dr(bank, 60), dr('1-20104', 25), dr('8-10005', 15), cr('1-20004', 100)], {
    investasi: 60,
    operasi: 0,
  });
  test('DP', [dr('2-10001', 150), cr('1-10403', 50), cr(bank, 100)], {
    inflow: 0,
    outflow: 100,
    operasi: -100,
  });
  test('Deposit', [dr(bank, 100), cr('2-30001', 100)], { 27: 100 });
  test('Refund', [cr(bank, 50), dr('2-30001', 50)], { 66: -50 });
  test('Klaim', [dr(bank, 100), cr('2-60001', 100)], { pendanaan: 0, review: 100 });
  test('Transfer', [dr(bank, 100), cr('1-10004', 100)], { inflow: 0, outflow: 0 });
  test('Transfer dengan admin', [dr(bank, 100), dr('8-10002', 5), cr('1-10004', 105)], {
    outflow: 5,
    inflow: 0,
  });
  test('Penyusutan', [dr('6-50001', 10), cr('1-20101', 10)], { operasi: 0 });
  test('Aset kredit', [dr('1-20004', 50), cr('2-10200', 50)], { investasi: 0, operasi: 0 });
  test('PV campuran', [dr('2-10200', 100, { invest: 50 }), cr(bank, 100)], {
    investasi: -50,
    operasi: -50,
  });
  test(
    'Pelunasan tenant',
    [dr(bank, 90), dr('1-10405', 10), cr('1-10103', 60), cr('1-10104', 40)],
    { 102: 54, 103: 36, inflow: 90, outflow: 0 },
  );
  test('Selisih kurs', [dr(bank, 25), cr('7-10003', 25)], { fx: 25, operasi: 0 });
  test('Amortisasi', [dr('6-50006', 25), cr('1-40000', 25)], { operasi: 0 });
  test('Pendapatan diterima', [dr(bank, 50), { ...cr('1-10108', 50), sourceCode: '4-10004' }], {
    8: 50,
  });
  assert.equal(isCashAccount('1-10099'), false);
  const report = cashFlow(entries, '2026-11-01', '2026-11-30');
  const blank = cashFlow([], '2026-10-01', '2026-10-31');
  for (const ind of [true, false])
    for (const hide of [true, false]) {
      const rows = flatten(cashRows([blank, report, report], true, ind, hide));
      assert.deepEqual(rows.at(-1).vals, [0, report.closing, report.closing]);
      assert.equal(
        rows.filter((x) => x.parts).reduce((n, r) => n + r.a, 0),
        report.closing,
      );
    }
  const machine = test(
    'Mesin dengan hutang',
    [dr('1-20003', 100000000), cr(bank, 20000000), cr('2-10200', 80000000)],
    { operasi: 0, investasi: -20000000, closing: -20000000 },
  );
  assert.equal(machine.nonCash[0].lines[0].debit, 80000000);
  const date = '2026-11-02';
  const run = (list, options) => cashFlow(list, date, date, options);
  const clearing = run([
    { date, lines: [dr('1-10099', 50000000), dr('8-10002', 6500), cr(bank, 50006500)] },
    { date, lines: [dr('1-10004', 50000000), cr('1-10099', 50000000)] },
  ]);
  assert.equal(clearing.clearing, 0);
  assert.equal(clearing.indirect.operasi, -6500);
  assert.equal(clearing.closing, -6500);
  assert.equal(clearing.items[68].amount, -6500);
  const tax = test(
    'Setor pajak dan admin',
    [dr('2-50001', 15000000), dr('8-10002', 6500), cr(bank, 15006500)],
    { 63: -15000000, 68: -6500 },
  );
  assert.equal(tax.indirect.items.tax.amount, -15000000);
  const loan = test(
    'Angsuran',
    [dr('2-60000', 20000000), dr('8-10000', 2000000), cr(bank, 22000000)],
    { 87: -20000000, 69: -2000000 },
  );
  assert.equal(loan.indirect.items.interest.amount, -2000000);
  const receipt = { date, lines: [dr('1-10005', 1000000), cr('1-10101', 1000000)] };
  const settlement = {
    date,
    lines: [dr(bank, 993500), dr('8-10002', 6500), cr('1-10005', 1000000)],
  };
  assert.equal(run([receipt]).closing, 0);
  assert.equal(run([receipt]).pendingMidtrans, 1000000);
  assert.equal(run([receipt], { midtrans: 'receipt' }).closing, 1000000);
  for (const midtrans of ['receipt', 'settlement']) {
    const paid = run([receipt, settlement], { midtrans });
    assert.equal(paid.closing, 993500);
    assert.equal(paid.indirect.operasi, 993500);
    assert.equal(paid.items[104].amount, midtrans === 'settlement' ? 993500 : 0);
  }
  const later = run([{ ...receipt, date: '2026-10-31' }, settlement]);
  assert.equal(later.opening, 0);
  assert.equal(later.indirect.operasi, 993500);
  const mapped = run([{ date, lines: [dr('2-10200', 500), cr(bank, 500)] }], {
    rules: { '2-10200': { out: '74' } },
  });
  assert.equal(mapped.items[74].amount, -500);
  assert.equal(mapped.indirect.operasi, 0);
  assert.equal(mapped.totals.operasi, 0);
  const { assetsSeed, basSeed } = await server.ssrLoadModule('/src/pages/Aset/data.js');
  const { asetLedger } = await server.ssrLoadModule('/src/pages/Aset/calc.js');
  const assets = asetLedger({ assets: assetsSeed, bas: basSeed }, () => null);
  const starting = assets.filter(
    (e) => ['AST/KTR/0002', 'AST/KTR/0003'].includes(e.ref) && e.date === '2026-01-01',
  );
  assert.equal(starting.length, 2);
  assert.ok(starting.every((e) => e.opening));
  const annual = cashFlow(assets, '2026-01-01', '2026-11-04');
  assert.equal(annual.indirect.operasi, annual.totals.operasi);
  assert.ok(!annual.nonCash.some((r) => r.entry.opening));
  const mixed = test(
    'Penerimaan dan gaji',
    [dr(bank, 5000000), cr('4-10001', 5000000), dr('6-10001', 3000000), cr(bank, 3000000)],
    { inflow: 5000000, outflow: 3000000, operasi: 2000000, 7: 5000000, 35: -3000000 },
  );
  test(
    'Jurnal campuran bersih nol',
    [dr(bank, 55), cr('4-10001', 55), dr('6-10001', 55), cr(bank, 55)],
    { inflow: 55, outflow: 55, operasi: 0 },
  );
  test(
    'Jurnal campuran dengan transfer internal',
    [dr(bank, 120), cr('4-10001', 20), dr('6-10001', 60), cr('1-10004', 160)],
    { inflow: 20, outflow: 60, operasi: -40 },
  );
  const equity = test('Reklasifikasi ekuitas', [dr('3-10002', 20000000), cr('3-10001', 20000000)], {
    inflow: 0,
    outflow: 0,
  });
  assert.equal(equity.nonCash[0].amount, 20000000);
  for (const indirect of [true, false])
    for (const hide of [true, false]) {
      const all = flatten(cashRows([mixed, annual], false, indirect, hide));
      const keys = all.map((r) => r.type + ':' + (r.key ?? r.label));
      assert.equal(new Set(keys).size, keys.length);
      if (!hide)
        assert.deepEqual(
          all.filter((r) => [86, 87, 88, 89, 90, 91].includes(+r.key)).map((r) => +r.key),
          [86, 88, 90, 87, 89, 91],
        );
    }
  const sample = run([
    {
      date,
      lines: [dr(bank, 150), { ...cr('1-10108', 50), sourceCode: '4-10004' }, cr('4-10001', 100)],
    },
    { date, lines: [dr(bank, 20), { ...cr('1-10108', 20), sourceCode: '4-10004' }] },
  ]);
  const clients = cashRows([sample], false, false, true, 'Rinci').find(
    (r) => r.label === 'Penerimaan dari pelanggan',
  );
  assert.equal(clients.a, 170);
  assert.deepEqual(
    clients.children.map((r) => [r.code, r.a]),
    [
      ['1-10108', 70],
      ['4-10001', 100],
    ],
  );
  assert.equal(clients.children[0].parts[0].rows.length, 2);
  for (const indirect of [true, false])
    for (const hide of [true, false])
      for (const cols of [
        [sample, report],
        [blank, report, annual],
      ]) {
        const args = [cols, cols.length > 2, indirect, hide];
        const recap = cashRows(...args);
        const detail = cashRows(...args, 'Rinci');
        const summary = (r) => [r.label, r.values];
        assert.deepEqual(detail.map(summary), recap.map(summary));
        assert.ok(recap.every((r) => !r.children));
        for (const group of detail.filter((r) => r.children)) {
          assert.equal(new Set(group.children.map((r) => r.code)).size, group.children.length);
          group.values.forEach((v, index) => {
            const sum = group.children.reduce((n, r) => n + r.values[index], 0);
            assert.ok(Math.abs(v - sum) < 0.001, group.label + ' ' + v + ' vs ' + sum);
          });
        }
      }
  const { mapping } = await server.ssrLoadModule('/src/pages/LaporanKeuangan/cashMapping.js');
  for (const [, codes] of Object.values(mapping))
    for (const code of codes) assert.ok(accountsByCode[code], code);
  const invoice = {
    id: 'combined',
    number: 'QA-1',
    date: '2026-10-01',
    items: [
      { productId: 'pameran', qty: 1, price: 1000000 },
      { productId: 'fitout', qty: 1, price: 10000000 },
    ],
  };
  function receive(amount, salesReturns = [], sale = invoice) {
    const sales = [{ ...sale, payments: [{ date, account: bank, amount }] }];
    const ledger = buildLedger({ sales, salesReturns });
    const cf = run(ledger);
    assert.equal(cf.net, amount);
    assert.equal(cf.indirect.operasi, amount);
    assert.equal(ledger.find((e) => e.date === date).lines.length, 2);
    return cf;
  }
  const combined = receive(11000000);
  assert.equal(combined.items[16].amount, 1000000);
  assert.equal(combined.items[27].amount, 10000000);
  const split = flatten(cashRows([combined], false, false, true, 'Rinci'));
  assert.deepEqual(
    split.filter((r) => r.code === '1-10108').map((r) => r.a),
    [1000000, 10000000],
  );
  const half = receive(5500000);
  assert.equal(half.items[16].amount, 500000);
  assert.equal(half.items[27].amount, 5000000);
  const returned = receive(1000000, [
    {
      id: 'return',
      invoiceId: invoice.id,
      date: '2026-10-03',
      lines: [{ index: 1, qty: 1 }],
      settlement: 'deduct',
      total: 10000000,
      deducted: 10000000,
    },
  ]);
  assert.equal(returned.items[27].amount, 0);
  assert.equal(returned.items[16].amount, 1000000);
  const taxed = receive(11110000, [], {
    ...invoice,
    items: [{ ...invoice.items[0], tax: 'ppn11' }, invoice.items[1]],
  });
  assert.equal(taxed.items[16].amount, 1110000);
  assert.equal(taxed.items[27].amount, 10000000);
  test(
    'Biaya admin tetap saat PPh dipotong',
    [dr('6-40001', 10000000), cr('2-50003', 200000), dr('8-10002', 6500), cr(bank, 9806500)],
    { 50: -9800000, 68: -6500, operasi: -9806500 },
  );
  const decimals = run(
    buildLedger({
      journals: [
        {
          id: 'decimals',
          date,
          lines: [dr('6-40001', 100.4), dr('6-40002', 200.61), cr(bank, 301.01)],
        },
      ],
    }),
  );
  assert.equal(decimals.items[50].amount, -100.4);
  assert.equal(decimals.items[51].amount, -200.61);
  assert.equal(decimals.closing, -301.01);
  assert.equal(decimals.indirect.operasi, decimals.closing);
  console.log('Cash flow checks passed');
} finally {
  await server.close();
}
