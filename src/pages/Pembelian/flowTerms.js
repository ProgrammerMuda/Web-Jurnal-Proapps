// Nomor termin pada rantai dokumen. Jasa memakai slot item SPK; barang dialokasikan
// berurutan ke rencana qty penerimaan yang tersimpan pada PO.
const positive = (value) => Math.max(0, Number(value) || 0);
const refKey = (ref) => `${ref.poId}:${ref.kind}:${ref.slot}`;
const lineKey = (docId, itemId) => `${docId}:${itemId}`;

const unique = (refs) => [...new Map(refs.map((ref) => [refKey(ref), ref])).values()];
const itemOf = (po, itemId) => po?.items.find((item) => item.id === itemId);
const itemRef = (po, item) => {
  const slot = Number(item?.slot);
  if (!po || !Number.isInteger(slot) || slot < 1 || item.unit === 'retensi') return null;
  return { poId: po.id, kind: item.unit === 'periode' ? 'Periode' : 'Termin', slot };
};
const goodsPlan = (po) => (po?.deliveryPlan?.length > 1 ? po.deliveryPlan : []);

// Pecah rentang qty satu item menurut batas tiap termin barang.
function planSegments(plan, itemId, start, qty) {
  let before = 0;
  const end = start + qty;
  return plan.flatMap((stage, index) => {
    const stageQty = positive(stage.quantities?.[itemId]);
    const overlap = Math.max(0, Math.min(end, before + stageQty) - Math.max(start, before));
    before += stageQty;
    return overlap > 0 ? [{ slot: index + 1, qty: overlap }] : [];
  });
}

// Pecah qty yang difaktur dari satu FPB menurut alokasi terminnya.
function billedSegments(segments, start, qty) {
  let before = 0;
  const end = start + qty;
  return segments.flatMap((segment) => {
    const overlap = Math.max(0, Math.min(end, before + segment.qty) - Math.max(start, before));
    before += segment.qty;
    return overlap > 0 ? [{ slot: segment.slot, qty: overlap }] : [];
  });
}

const segmentRefs = (poId, segments) => segments.map((segment) => ({ poId, kind: 'Termin', slot: segment.slot }));

export function buildFlowTermIndex({ pos, receipts, invoices, prs, vouchers }) {
  const poById = new Map(pos.map((po) => [po.id, po]));
  const receipt = new Map();
  const invoice = new Map();
  const pr = new Map();
  const voucher = new Map();
  const receivedByItem = new Map();
  const receiptParts = new Map();

  for (const doc of receipts) {
    const po = poById.get(doc.poId);
    if (!po) continue;
    const refs = [];
    for (const line of doc.lines ?? []) {
      const item = itemOf(po, line.itemId);
      const direct = itemRef(po, item);
      if (direct) refs.push(direct);
      if (item?.kind === 'jasa' || doc.status === 'dibatalkan') continue;
      const plan = goodsPlan(po);
      if (!plan.length) continue;
      const key = lineKey(po.id, line.itemId);
      const qty = positive(line.qty);
      const parts = planSegments(plan, line.itemId, receivedByItem.get(key) ?? 0, qty);
      receiptParts.set(lineKey(doc.id, line.itemId), parts);
      receivedByItem.set(key, (receivedByItem.get(key) ?? 0) + qty);
      refs.push(...segmentRefs(po.id, parts));
    }
    receipt.set(doc.id, unique(refs));
  }

  const billedByReceipt = new Map();
  const billedDirect = new Map();
  for (const doc of invoices) {
    if (doc.type === 'dp' || doc.type === 'retensi') continue;
    const refs = [];
    for (const line of doc.lines ?? []) {
      const po = poById.get(line.poId ?? doc.poId);
      if (!po) continue;
      const item = itemOf(po, line.itemId);
      const direct = itemRef(po, item);
      if (direct) refs.push(direct);
      if (item?.kind === 'jasa' || doc.cancelled) continue;
      const plan = goodsPlan(po);
      if (!plan.length) continue;
      const qty = positive(line.qty);
      if (line.receiptId) {
        const key = lineKey(line.receiptId, line.itemId);
        const parts = billedSegments(receiptParts.get(key) ?? [], billedByReceipt.get(key) ?? 0, qty);
        billedByReceipt.set(key, (billedByReceipt.get(key) ?? 0) + qty);
        refs.push(...segmentRefs(po.id, parts));
      } else {
        const key = lineKey(po.id, line.itemId);
        const parts = planSegments(plan, line.itemId, billedDirect.get(key) ?? 0, qty);
        billedDirect.set(key, (billedDirect.get(key) ?? 0) + qty);
        refs.push(...segmentRefs(po.id, parts));
      }
    }
    invoice.set(doc.id, unique(refs));
  }

  for (const doc of prs) {
    if (doc.kind === 'dp') continue;
    pr.set(doc.id, unique((doc.invoiceIds ?? []).flatMap((id) => invoice.get(id) ?? [])));
  }
  for (const doc of vouchers) {
    voucher.set(doc.id, unique((doc.prIds ?? []).flatMap((id) => pr.get(id) ?? [])));
  }
  return { receipt, invoice, pr, voucher };
}

// Satu badge per PO dan jenis tahap. Nomor PO ditambahkan bila dokumen menggabungkan
// beberapa pesanan, agar "Termin 1" tidak rancu asalnya.
export function flowTermLabels(refs, pos) {
  if (!refs?.length) return [];
  const poById = new Map(pos.map((po) => [po.id, po]));
  const groups = new Map();
  for (const ref of refs) {
    const key = `${ref.poId}:${ref.kind}`;
    if (!groups.has(key)) groups.set(key, { poId: ref.poId, kind: ref.kind, slots: new Set() });
    groups.get(key).slots.add(ref.slot);
  }
  const multiplePos = new Set(refs.map((ref) => ref.poId)).size > 1;
  return [...groups.values()].map(({ poId, kind, slots }) => {
    const numbers = [...slots].sort((a, b) => a - b).join(', ');
    return `${multiplePos ? `${poById.get(poId)?.number ?? poId} · ` : ''}${kind} ${numbers}`;
  });
}
