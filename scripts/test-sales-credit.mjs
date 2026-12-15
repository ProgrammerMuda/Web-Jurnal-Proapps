import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
});
try {
  const load = (name) => server.ssrLoadModule('/src/pages/' + name + '.js');
  const { allocateCredit, applyCredit, releaseCredit } = await load('Penjualan/payments');
  const { withRefunds, customerCredit, canVoidReturn, returnStatus } =
    await load('Penjualan/returns');
  const { voucherJournal, journalBalanced } = await load('Pembelian/journal');
  const { paymentPdfRows } = await load('Pembelian/paymentPdfRows');
  const date = '2026-11-04';
  const { newReturnFrom, returnTotals, splitSettlement, applyReturnToSale, canEditReturn } =
    await load('Penjualan/returns');
  const { submitReturn, rejectReturn, approveReturn } = await load('Penjualan/returnApproval');
  const { returnJournals } = await load('Penjualan/journal');
  const { computeTotals } = await load('Penjualan/utils');
  const { isApproverTurn, signApproval } = await load('Pembelian/permissions');
  for (const paid of [false, true]) {
    const sale = { id:'s', number:'INV/1', customerId:'c', date,
      items:[{qty:1, price:100000, description:'Uji'}], returns:[],
      payments:paid ? [{date, amount:100000}] : [] };
    const draft = newReturnFrom(sale,'RTR/1');
    const lines = [{index:0, qty:1}];
    const doc = { ...draft, lines, ...returnTotals(sale, lines),
      ...splitSettlement(100000, draft.settlement, computeTotals(sale).balance) };
    const pending = submitReturn(doc, 'accounting');
    assert.equal(returnStatus(pending), 'pending');
    assert.equal(customerCredit([pending], 'c'), 0);
    assert.equal(returnJournals(pending, sale).length, 0);
    assert.equal(approveReturn(pending, sale, 'bm'), null);
    assert.equal(approveReturn(pending, {...sale, items:[{...sale.items[0], returnedQty:1}]}, 'cfo'), null);
    if (!paid) assert.equal(approveReturn(pending, {...sale, payments:[{date,amount:50000}]}, 'cfo'), null);
    const rejected = rejectReturn(pending, 'cfo', 'Periksa jumlah');
    assert.ok(canEditReturn(rejected));
    assert.equal(returnJournals(rejected, sale).length, 0);
    const approved = approveReturn(pending, sale, 'cfo');
    assert.ok(approved);
    assert.equal(approveReturn(approved, sale, 'cfo'), null);
    const updated = applyReturnToSale(sale, approved);
    assert.equal(computeTotals(updated).balance, 0);
    assert.equal(returnJournals(approved, updated).length, 1);
    assert.equal(customerCredit([approved], 'c'), paid ? 100000 : 0);
  }
  for (const kind of ['pr','pv']) {
    const doc = {refundReturnId:'r', ...(kind === 'pr' ? {kind:'refund'} : {})};
    for (const role of ['bm','accounting','superadmin']) {
      assert.equal(isApproverTurn(role,doc,kind),false);
      assert.equal(signApproval(doc,kind,role).doc, doc);
    }
    const first = signApproval(doc,kind,'cfo');
    assert.equal(first.complete,false);
    assert.ok(isApproverTurn('bm',first.doc,kind));
    assert.equal(signApproval(first.doc,kind,'bm').complete,true);
  }
  const ret = { id: 'a', customerId: 'c', credited: 1110000, creditUsed: 0, date };
  const list = [ret, { ...ret, id: 'b', date: '2026-11-01', credited: 500000 }];
  const alloc = allocateCredit(list, 'c', 600000, date, 'a');
  const sameDay = [
    { ...ret, number: 'RTR/3', createdAt: date + 'T12:00' },
    { ...ret, id: 'b', number: 'RTR/2', createdAt: date + 'T11:00', credited: 50000 },
  ];
  assert.deepEqual(allocateCredit(sameDay, 'c', 60000, date), [
    { returnId: 'b', amount: 50000 },
    { returnId: 'a', amount: 10000 },
  ]);
  assert.deepEqual(allocateCredit(sameDay, 'c', 60000, date, 'a'), [
    { returnId: 'a', amount: 60000 },
  ]);
  assert.deepEqual(alloc, [{ returnId: 'a', amount: 600000 }]);
  assert.deepEqual(allocateCredit(list, 'c', 600000, date), [
    { returnId: 'b', amount: 500000 },
    { returnId: 'a', amount: 100000 },
  ]);
  assert.deepEqual(allocateCredit(list, 'other', 1, date, 'a'), []);
  assert.deepEqual(allocateCredit(list, 'c', 1110001, date, 'a'), []);
  assert.deepEqual(allocateCredit(list, 'c', 1, '2026-11-02', 'a'), []);
  const used = applyCredit(list, alloc, date);
  assert.equal(customerCredit(used, 'c'), 1010000);
  assert.equal(releaseCredit(used, 'c', 600000, date, alloc)[0].creditUsed, 0);
  const pr = {
    kind: 'refund',
    refundReturnId: 'a',
    returnNumber: 'RTR/1',
    id: 'request',
    amount: 510000,
    invoiceIds: [],
    vendorId: 'recipient',
  };
  for (const status of ['diajukan', 'disetujui', 'diproses', 'dibayar', 'ditolak']) {
    const r = withRefunds(used[0], [{ ...pr, status }]);
    assert.equal(customerCredit([r], 'c'), status === 'ditolak' ? 510000 : 0);
    assert.equal(canVoidReturn(withRefunds(ret, [{ ...pr, status }])), status === 'ditolak');
    assert.equal(returnStatus(r), status === 'dibayar' ? 'completed' : 'issued');
  }
  const pv = {
    prIds: ['request'],
    status: 'terbit',
    amount: 510000,
    adminFee: 6500,
    sourceAccount: '1-10004',
  };
  const pb = { prsById: { request: pr } };
  assert.deepEqual(voucherJournal(pv, pb), []);
  const lines = voucherJournal({ ...pv, status: 'dibayar' }, pb);
  assert.equal(journalBalanced(lines), true);
  assert.equal(lines.find((l) => l.code === '2-30008').debit, 510000);
  assert.equal(lines.find((l) => l.code === '1-10004').credit, 516500);
  assert.equal(paymentPdfRows(pr, {}, {})[0].invoice, 'RTR/1');
  console.log('OK: alokasi kredit, pembatalan, status PR, refund PV, jurnal dan referensi retur.');
} finally {
  await server.close();
}
