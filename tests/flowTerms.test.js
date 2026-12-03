import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFlowTermIndex, flowTermLabels } from '../src/pages/Pembelian/flowTerms.js';

const labels = (index, kind, id, pos) => flowTermLabels(index[kind].get(id), pos);

test('jasa: BAPP, faktur, PR, dan PV mengikuti termin item SPK', () => {
  const pos = [{ id: 'spk', number: 'SPK/001', items: [
    { id: 'j1', kind: 'jasa', unit: 'termin', slot: 1 },
    { id: 'j2', kind: 'jasa', unit: 'termin', slot: 2 },
  ] }];
  const receipts = [1, 2].map((n) => ({ id: `b${n}`, poId: 'spk', lines: [{ itemId: `j${n}`, qty: 1 }] }));
  const invoices = [1, 2].map((n) => ({ id: `i${n}`, poId: 'spk', lines: [{ receiptId: `b${n}`, itemId: `j${n}`, qty: 1 }] }));
  const prs = [{ id: 'p1', invoiceIds: ['i1', 'i2'] }];
  const vouchers = [{ id: 'v1', prIds: ['p1'] }];
  const index = buildFlowTermIndex({ pos, receipts, invoices, prs, vouchers });

  assert.deepEqual(labels(index, 'receipt', 'b2', pos), ['Termin 2']);
  assert.deepEqual(labels(index, 'invoice', 'i1', pos), ['Termin 1']);
  assert.deepEqual(labels(index, 'pr', 'p1', pos), ['Termin 1, 2']);
  assert.deepEqual(labels(index, 'voucher', 'v1', pos), ['Termin 1, 2']);
});

test('barang: penerimaan dan faktur parsial mengikuti batas qty rencana termin', () => {
  const pos = [{ id: 'po', number: 'PO/001', items: [{ id: 'a', kind: 'barang', qty: 10 }], deliveryPlan: [
    { quantities: { a: 4 } }, { quantities: { a: 6 } },
  ] }];
  const receipts = [
    { id: 'r1', poId: 'po', lines: [{ itemId: 'a', qty: 6 }] },
    { id: 'r2', poId: 'po', lines: [{ itemId: 'a', qty: 4 }] },
  ];
  const invoices = [
    { id: 'dp', poId: 'po', type: 'dp', lines: [] },
    { id: 'i1', poId: 'po', lines: [{ receiptId: 'r1', itemId: 'a', qty: 3 }] },
    { id: 'icancel', poId: 'po', cancelled: true, lines: [{ receiptId: 'r1', itemId: 'a', qty: 3 }] },
    { id: 'i2', poId: 'po', lines: [{ receiptId: 'r1', itemId: 'a', qty: 3 }] },
    { id: 'i3', poId: 'po', lines: [{ receiptId: 'r2', itemId: 'a', qty: 4 }] },
    { id: 'ret', poId: 'po', type: 'retensi', lines: [] },
  ];
  const prs = [
    { id: 'pdp', kind: 'dp', invoiceIds: ['dp'] },
    { id: 'p1', invoiceIds: ['i1', 'i2'] },
    { id: 'p2', invoiceIds: ['i3'] },
    { id: 'pret', invoiceIds: ['ret'] },
  ];
  const vouchers = [{ id: 'v1', prIds: ['p1', 'p2'] }];
  const index = buildFlowTermIndex({ pos, receipts, invoices, prs, vouchers });

  assert.deepEqual(labels(index, 'receipt', 'r1', pos), ['Termin 1, 2']);
  assert.deepEqual(labels(index, 'receipt', 'r2', pos), ['Termin 2']);
  assert.deepEqual(labels(index, 'invoice', 'i1', pos), ['Termin 1']);
  assert.deepEqual(labels(index, 'invoice', 'i2', pos), ['Termin 1, 2']);
  assert.deepEqual(labels(index, 'pr', 'p1', pos), ['Termin 1, 2']);
  assert.deepEqual(labels(index, 'voucher', 'v1', pos), ['Termin 1, 2']);
  assert.deepEqual(labels(index, 'invoice', 'dp', pos), []);
  assert.deepEqual(labels(index, 'pr', 'pdp', pos), []);
  assert.deepEqual(labels(index, 'pr', 'pret', pos), []);
});
