export const initialTaxes = [
  {
    id: 'ppn11',
    name: 'PPN 11%',
    rate: 11,
    effect: 'add',
    salesAccount: '2-50006',
    purchaseAccount: '1-10407',
    active: true,
  },
  {
    id: 'pph23',
    name: 'PPh 23 · Jasa badan',
    rate: 2,
    effect: 'deduct',
    salesAccount: '1-10405',
    purchaseAccount: '2-50003',
    active: true,
  },
];

const legacyTaxes = {
  ppn: initialTaxes[0],
  ppn_incl: initialTaxes[0],
  pph23: initialTaxes[1],
  pph4: { id: 'pph4', name: 'PPh 4(2)', rate: 10, effect: 'deduct' },
};

export function quoteTaxes(quote, line) {
  if (line?.taxDetails) return line.taxDetails;
  const mode = line?.ppn ?? quote?.ppn;
  const keys = line?.taxes ?? (mode === 'none' ? [] : ['ppn']);
  return keys.map((key) => legacyTaxes[key]).filter(Boolean);
}

export function invoiceLineTaxes(line, doc = {}) {
  if (line.taxDetails) return line.taxDetails;
  const rate = (line.ppnRate ?? 0) * 100;
  const deducted = line.pphRate != null ? line.pphRate * 100 : (doc.pphPct ?? 0);
  return [
    ...(rate
      ? [
          {
            ...initialTaxes[0],
            id: rate === 11 ? 'ppn11' : 'ppn-' + rate,
            rate,
            name: 'PPN ' + rate + '%',
          },
        ]
      : []),
    ...(deducted
      ? [
          {
            id: doc.pphType || 'pph-' + deducted,
            name: doc.pphType === 'pph21' ? 'PPh 21' : doc.pphType === 'pph23' ? 'PPh 23' : 'PPh',
            rate: deducted,
            effect: 'deduct',
            purchaseAccount: doc.pphAccount,
          },
        ]
      : []),
  ];
}

// DPP nilai lain: pajak dihitung dari sebagian harga, mis. PPN 12% atas DPP 11/12 harga.
export const dppFactor = (tax) => (tax.dpp?.num > 0 && tax.dpp?.den > 0 ? tax.dpp.num / tax.dpp.den : 1);
export const dppLabel = (tax) => (tax.dpp ? 'DPP ' + tax.dpp.num + '/' + tax.dpp.den : '');
// Tarif efektif terhadap harga (persen), mis. 12% x 11/12 = 11%.
export const effectiveRate = (tax) => tax.rate * dppFactor(tax);
export const taxAmount = (base, tax) => Math.round(base * effectiveRate(tax) / 100);
export const taxRate = (taxes, effect) =>
  taxes.reduce((sum, tax) => sum + (tax.effect === effect ? effectiveRate(tax) : 0), 0) / 100;
export const taxLabel = (tax) =>
  tax.name + ' (' + (tax.effect === 'add' ? '+' : '−') + tax.rate.toLocaleString('id-ID') + '%' +
  (dppLabel(tax) ? ' × ' + dppLabel(tax) : '') + ')';

export function amountTaxes(lines, { advance = 0, retention = 0, adjustments, doc } = {}) {
  const base = lines.reduce((sum, line) => sum + line.qty * line.price, 0);
  const totals = new Map();
  const byLine = new Map();
  for (const line of lines) {
    const value = line.qty * line.price;
    const share = base ? value / base : 0;
    const advanceCut = adjustments?.get(line)?.advance ?? share * advance;
    const retentionCut = adjustments?.get(line)?.retention ?? share * retention;
    const taxes = invoiceLineTaxes(line, doc);
    const rows = taxes.map((tax) => ({
      ...tax,
      amount: taxAmount(value - advanceCut - (tax.effect === 'deduct' ? retentionCut : 0), tax),
    }));
    // Inclusive expense prices are entered in whole rupiah. Keep the invoice total exact.
    if (line.ppnIncluded && line.gross != null && !advanceCut && !retentionCut) {
      const additions = rows.filter((row) => row.effect === 'add' && row.rate > 0);
      if (additions.length) {
        let difference =
          Math.round(line.gross - value) - additions.reduce((n, row) => n + row.amount, 0);
        additions.sort((a, b) => b.rate - a.rate || a.id.localeCompare(b.id));
        for (const row of additions) {
          const adjustment = Math.max(-row.amount, difference);
          row.amount += adjustment;
          difference -= adjustment;
          if (!difference) break;
        }
      }
    }
    byLine.set(line, rows);
    for (const row of rows) {
      const key = JSON.stringify([row.id, row.name, row.rate, row.dpp ?? null, row.effect, row.purchaseAccount]);
      if (totals.has(key)) totals.get(key).amount += row.amount;
      else totals.set(key, { ...row });
    }
  }
  const rows = [...totals.values()];
  const sum = (effect) => rows.reduce((n, row) => n + (row.effect === effect ? row.amount : 0), 0);
  return { rows, byLine, added: sum('add'), deducted: sum('deduct') };
}

export function offerAmounts(lines, discount, shipping) {
  const base = lines.reduce((n, l) => n + l.qty * l.price, 0);
  const disc = Math.min(base, discount);
  const discounted = lines.map((l) => ({
    ...l,
    price:
      (l.price * (base ? 1 - disc / base : 1)) /
      (l.ppnIncluded ? 1 + taxRate(l.taxDetails, 'add') : 1),
  }));
  const dpp = Math.round(discounted.reduce((n, l) => n + l.qty * l.price, 0));
  const taxes = amountTaxes(discounted);
  const total = dpp + taxes.added + shipping;
  return {
    base,
    disc,
    ship: shipping,
    dpp,
    ppn: taxes.added,
    pph: taxes.deducted,
    taxRows: taxes.rows,
    total,
    payable: total - taxes.deducted,
  };
}

// Allocate advances and retention releases by item so mixed tax rates keep their own base.
export function allocateTaxLines(items, amount, template, effect) {
  const weighted = items.filter((i) => i.qty * i.price > 0);
  const total = weighted.reduce((n, i) => n + i.qty * i.price, 0);
  let allocated = 0;
  let weight = 0;
  return weighted.map((i, index) => {
    weight += i.qty * i.price;
    const cumulative =
      index === weighted.length - 1 ? amount : Math.round((amount * weight) / total);
    const price = cumulative - allocated;
    allocated = cumulative;
    const taxDetails = invoiceLineTaxes(i).filter((t) => !effect || t.effect === effect);
    return {
      ...template,
      key: 'portion-' + index,
      desc: [template.desc, i.desc].filter(Boolean).join(' · '),
      qty: 1,
      price,
      taxDetails,
      ppnRate: taxRate(taxDetails, 'add'),
      pphRate: taxRate(taxDetails, 'deduct'),
    };
  });
}
