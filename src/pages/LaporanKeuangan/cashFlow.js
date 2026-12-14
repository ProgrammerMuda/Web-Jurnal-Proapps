import { mapping } from './cashMapping.js';

export const CF_SECTIONS = ['operasi', 'investasi', 'pendanaan'].map((key) => ({
  key,
  label: 'Arus kas dari aktivitas ' + key,
  result: 'Kas bersih dari aktivitas ' + key,
}));
const codes = Object.fromEntries(
  Object.entries(mapping).flatMap(([k, [, list]]) => list.map((c) => [c, Number(k)])),
);
const receivable = {
  '1-10101': 7,
  '1-10102': 9,
  '1-10103': 12,
  '1-10104': 10,
  '1-10105': 25,
  '1-10106': 20,
  '1-10107': 19,
};
const extra = {
  104: 'Settlement Midtrans',
  31: 'Pelunasan piutang pelanggan lainnya',
  32: 'Pengembalian dari pemasok',
  68: 'Biaya administrasi bank',
  69: 'Pembayaran bunga',
  70: 'Uang muka pemasok',
  71: 'Pengembalian kepada pelanggan',
  82: 'Perolehan aset lainnya',
  86: 'Penerimaan pinjaman',
  87: 'Pembayaran pokok pinjaman',
  88: 'Setoran modal',
  89: 'Distribusi kepada pemilik',
  90: 'Penerimaan pembiayaan akuisisi',
  91: 'Pembayaran pembiayaan akuisisi',
  92: 'Penerimaan yang perlu ditinjau',
  93: 'Pembayaran yang perlu ditinjau',
  94: 'Pengaruh perubahan kurs',
};
const indirectLabels = {
  laba: 'Laba (rugi) sebelum pajak',
  dep: 'Penyusutan aset tetap',
  amort: 'Amortisasi',
  gain: '(Keuntungan) kerugian pelepasan aset',
  ar: '(Kenaikan) penurunan piutang',
  stock: '(Kenaikan) penurunan persediaan',
  advance: '(Kenaikan) penurunan aset lancar lainnya',
  ap: 'Kenaikan (penurunan) hutang usaha',
  accrual: 'Perubahan biaya yang masih harus dibayar',
  deposit: 'Perubahan deposit tenant',
  liability: 'Perubahan kewajiban lancar lainnya',
  other: 'Perubahan akun lainnya',
  settlement: 'Perubahan saldo Midtrans yang belum cair',
  reclass: 'Reklasifikasi sesuai pemetaan akun',
  noncash: 'Penyesuaian lainnya',
  unpaid: 'Koreksi aset dan pendanaan nonkas',
  invest: 'Pembayaran aset melalui hutang usaha',
  tax: 'Pembayaran pajak penghasilan',
  interest: 'Pembayaran bunga',
};
const sectionOf = (k) =>
  k >= 101
    ? 'operasi'
    : k === 94
      ? 'kurs'
      : k >= 92
        ? 'review'
        : k >= 86
          ? 'pendanaan'
          : k >= 72
            ? 'investasi'
            : 'operasi';
const asset = (cat) => ['Aktiva Tetap', 'Aktiva Lainnya', 'Depresiasi & Amortisasi'].includes(cat);
const finance = (cat) => ['Ekuitas', 'Kewajiban Jangka Panjang'].includes(cat);
export const cashOptions = (incoming) =>
  Object.entries({
    ...Object.fromEntries(Object.entries(mapping).map(([k, [name]]) => [k, name])),
    ...extra,
  })
    .filter(([key]) =>
      incoming
        ? +key <= 32 || [81, 86, 88, 90, 92, 101, 102, 103, 104].includes(+key)
        : (+key >= 33 && +key <= 80) || [82, 87, 89, 91, 93].includes(+key),
    )
    .map(([value, label]) => ({ value, label }));

function isInterest(l, e, settings) {
  if (settings.rules?.[l.code]?.out) return +settings.rules[l.code].out === 69;
  if (l.code === '8-10002') return false;
  const note = l.memo || '';
  return (
    /\bbunga (pinjaman|kredit|angsuran)\b/i.test(note) ||
    (l.code === '8-10000' && /\bbunga\b/i.test(note)) ||
    (l.code === '8-10000' &&
      (/bunga pinjaman/i.test(e.title) || e.lines.some((x) => x.code === '2-60000' && x.debit > 0)))
  );
}
const change = (l) => (l.credit || 0) - (l.debit || 0);
export const cashAmount = (value) => Math.round(value * 100) / 100 || 0;
const sum = (arr) => arr.reduce((n, v) => n + Math.round(v * 100), 0) / 100;

// Alokasikan dalam sen. Biaya admin bank sudah final, jadi potongan pajak
// dan penyesuaian nilai hanya diterapkan pada bagian selain biaya admin.
function allocate(flow, parts) {
  const fees = parts.filter((p) => p.l.code === '8-10002');
  const fixed = sum(fees.map((p) => p.weight));
  const separate = flow < 0 && fees.length > 0 && fixed <= -flow && fees.length < parts.length;
  const flexible = separate ? parts.filter((p) => p.l.code !== '8-10002') : parts;
  const cents = Math.round((separate ? flow + fixed : flow) * 100);
  const total = flexible.reduce((n, p) => n + p.weight, 0);
  let used = 0,
    weight = 0;
  if (separate) for (const p of fees) p.amount = -p.weight;
  for (const part of flexible) {
    weight += part.weight;
    const allocated = weight === total ? cents : Math.round(cents * (weight / total));
    part.amount = (allocated - used) / 100;
    used = allocated;
  }
}

function splitSources(line) {
  if (!line.sourceWeights) return [line];
  const sources = Object.entries(line.sourceWeights);
  const total = sources.reduce((n, [, weight]) => n + weight, 0);
  if (!total) return [line];
  return sources.map(([sourceCode, weight]) => ({
    ...line,
    sourceCode,
    credit: line.credit * (weight / total),
  }));
}
function classify(code, v, cat, e) {
  const incoming = v > 0;
  const note = e.title || '';
  if (asset(cat)) return incoming ? 81 : codes[code] || 82;
  if (cat === 'Ekuitas') return incoming ? 88 : 89;
  if (cat === 'Kewajiban Jangka Panjang') {
    if (/pembiayaan akuisisi/i.test(note)) return incoming ? 90 : 91;
    if (/\bpinjaman\b/i.test(note) || code === '2-60000') return incoming ? 86 : 87;
    return incoming ? 92 : 93;
  }
  if (!cat || code === '1-10099') return incoming ? 92 : 93;
  if (code === '8-10002' && !incoming) return 68;
  if (code === '1-10005') return incoming ? 104 : 71;
  if (/^2-3000[1-7]/.test(code) && !incoming) return 66;
  if (code === '1-10403') return incoming ? 32 : 70;
  if (cat === 'Akun Piutang' && e.module === 'Pembelian') return incoming ? 32 : 47;
  if (incoming) {
    if (code === '1-10101' || code === '1-10103' || code === '1-10104') {
      if (!/komersial|town house|apartemen/i.test(note))
        return { '1-10101': 101, '1-10103': 102, '1-10104': 103 }[code];
      return receivable[code] + Number(/komersial/i.test(note));
    }
    if (cat === 'Akun Piutang') return receivable[code] || 31;
    if (codes[code] <= 30) return codes[code];
    return cat === 'Akun Hutang' ? 32 : 30;
  }
  if (cat === 'Akun Piutang' || cat === 'Pendapatan') return 71;
  if (code === '8-20002' || code === '1-10406') return 63;
  if (codes[code] >= 33 && codes[code] <= 67) return codes[code];
  return ['Akun Hutang', 'Persediaan', 'Harga Pokok Penjualan'].includes(cat) ? 47 : 67;
}
Object.assign(extra, { 101: 'Penerimaan IPL', 102: 'Penerimaan air', 103: 'Penerimaan listrik' });

const bucket = (key, label) => ({ key, label, rows: [], amount: 0, inflow: 0, outflow: 0 });
function post(item, entry, amount, line) {
  if (!amount) return;
  item.amount = cashAmount(item.amount + amount);
  if (amount > 0) item.inflow = cashAmount(item.inflow + amount);
  else item.outflow = cashAmount(item.outflow - amount);
  item.rows.push({ entry, amount, code: line?.code, memo: line?.memo });
}

// Only one side of a reclassification represents the transaction value.
function nonCashEntry(entry, lines) {
  const amount = Math.max(
    sum(lines.map((l) => l.debit || 0)),
    sum(lines.map((l) => l.credit || 0)),
  );
  return { entry, lines, amount };
}

export function computeCashFlow(
  ledger,
  from,
  to,
  { accountsByCode: coa, isCashAccount, PL_CATS, INCOME_TAX_CODES, settings = {} },
) {
  const onSettlement = settings.midtrans !== 'receipt';
  const items = Object.fromEntries(
    [...Object.entries(mapping).map(([k, [label]]) => [k, label]), ...Object.entries(extra)].map(
      ([k, label]) => [k, { ...bucket(k, label), section: sectionOf(+k) }],
    ),
  );
  const adj = Object.fromEntries(Object.entries(indirectLabels).map(([k, v]) => [k, bucket(k, v)]));
  const accounts = new Map(),
    balances = {},
    nonCash = [],
    transfers = [],
    modules = {};
  let count = 0,
    clearing = 0;
  for (const e of ledger) {
    if (!e.date || e.date > to) continue;
    const prior = e.opening || e.date < from;
    const cash = [],
      other = [];
    for (const l of e.lines) {
      const code = l.code;
      if (code === '1-10099') clearing = cashAmount(clearing - change(l));
      if (isCashAccount(code) && !(onSettlement && code === '1-10005')) {
        if (!accounts.has(code))
          accounts.set(code, { code, name: coa[code].name, opening: 0, inflow: 0, outflow: 0 });
        const a = accounts.get(code);
        if (prior) a.opening -= change(l);
        else {
          a.inflow += l.debit || 0;
          a.outflow += l.credit || 0;
          cash.push(l);
        }
      } else {
        const bal = (balances[code] ??= { opening: 0, closing: 0 });
        const signed = change(l) * (coa[code]?.normal === 'kredit' ? 1 : -1);
        if (prior) bal.opening += signed;
        bal.closing += signed;
        other.push(l);
      }
    }
    if (prior) continue;
    // Match cash debits to external credits and vice versa. The residual pair
    // between cash accounts is an internal transfer, even if a fee was charged.
    const external = other.filter((l) => l.code !== '1-10099');
    const clearingLines = other.filter((l) => l.code === '1-10099');
    const incoming = Math.max(
      0,
      sum(cash.map((l) => l.debit || 0)) - sum(clearingLines.map((l) => l.credit || 0)),
    );
    const outgoing = Math.max(
      0,
      sum(cash.map((l) => l.credit || 0)) - sum(clearingLines.map((l) => l.debit || 0)),
    );
    const net = cashAmount(incoming - outgoing);
    const internal = Math.min(
      incoming,
      outgoing,
      Math.max(
        0,
        incoming - sum(external.map((l) => l.credit || 0)),
        outgoing - sum(external.map((l) => l.debit || 0)),
      ),
    );
    const cashIn = cashAmount(incoming - internal);
    const cashOut = cashAmount(outgoing - internal);
    const hasFlow = !!(cashIn || cashOut);
    const cat = (l) => coa[l.code]?.category;
    const capital = other.filter((l) => asset(cat(l)) || finance(cat(l)));
    // A single purchase can be paid partly in cash and partly on credit.
    const acquired = capital.filter((l) => asset(cat(l)) && change(l) < 0);
    const payable = sum(other.filter((l) => cat(l) === 'Akun Hutang' && change(l) > 0).map(change));
    const partial = cashOut
      ? Math.min(Math.max(0, payable - cashIn), -sum(acquired.map(change)))
      : 0;
    const creditShares = new Map();
    if (partial) {
      let left = partial;
      const lines = [];
      for (const l of acquired) {
        const credit = Math.min(left, -change(l));
        if (!credit) break;
        creditShares.set(l, credit);
        lines.push({ ...l, debit: credit, credit: 0 });
        post(adj.unpaid, e, -credit, l);
        left -= credit;
      }
      nonCash.push(nonCashEntry(e, lines));
    }
    const amortization = other.some((l) => l.code === '6-50006');
    const disposal = capital.some((l) => asset(cat(l))) && other.some((l) => l.code === '8-10005');
    const fx =
      /selisih kurs|revaluasi kurs/i.test(e.title || '') &&
      cash.length &&
      other.every((l) => PL_CATS.includes(cat(l)));
    // Reconcile posted P&L and operating account movements independently of the cash totals.
    for (const l of other) {
      const c = l.code || '',
        v = change(l),
        type = cat(l);
      const add = (k, x = v) => post(adj[k], e, x, l);
      if (!type && hasFlow) continue;
      if (PL_CATS.includes(type)) {
        if (INCOME_TAX_CODES.includes(c)) {
          add(cashOut ? 'tax' : 'other');
          continue;
        }
        add('laba');
        if (fx) add('noncash', -v);
        else if (c === '8-10005') add('gain', -v);
        if (/^6-5000[0-6]/.test(c)) add(c === '6-50006' ? 'amort' : 'dep', -v);
        if (cashOut && type.startsWith('Beban') && isInterest(l, e, settings)) {
          add('noncash', -v);
          add('interest');
        }
      } else if (asset(type) || finance(type)) {
        if (
          !hasFlow &&
          type !== 'Depresiasi & Amortisasi' &&
          !disposal &&
          !(c === '1-40000' && amortization)
        )
          add('unpaid');
      } else if (c === '1-10099') continue;
      else if (c === '1-10005') add('settlement');
      else if (/^2-3000[1-7]/.test(c)) add('deposit');
      else if (/^2-4/.test(c)) add('accrual');
      else if (cashOut && (/^2-5000[1-4]$/.test(c) || c === '1-10406')) add('tax');
      else
        add(
          {
            'Akun Piutang': 'ar',
            Persediaan: 'stock',
            'Aktiva Lancar Lainnya': 'advance',
            'Akun Hutang': 'ap',
            'Kewajiban Lancar Lainnya': 'liability',
          }[type] || 'other',
        );
      if (cashOut && l.invest) add('invest', l.invest);
    }
    if (!cash.length) {
      const lines = capital.filter(
        (l) => cat(l) !== 'Depresiasi & Amortisasi' && !(l.code === '1-40000' && amortization),
      );
      if (lines.length) nonCash.push(nonCashEntry(e, lines));
      continue;
    }
    if (!hasFlow) {
      transfers.push(e);
      continue;
    }
    count++;
    modules[e.module] = (modules[e.module] || 0) + 1;
    if (fx) {
      post(items[94], e, net, other[0]);
      continue;
    }
    for (const flow of [cashIn, -cashOut]) {
      if (!flow) continue;
      // Allocate only cash actually paid/received. DP offsets, withholding and disposal gains
      // cannot create another inflow or outflow. Preserve individual PV invoice allocations.
      let candidates = external.filter((l) => change(l) * flow > 0);
      if (disposal && flow > 0) {
        const sold =
          capital.find((l) => asset(cat(l)) && change(l) > 0) || capital.find((l) => asset(cat(l)));
        const target = Number(settings.rules?.[sold.code]?.in) || 81;
        if (sectionOf(target) === 'operasi') post(adj.reclass, e, flow, sold);
        post(items[target], e, flow, sold);
        continue;
      }
      // VAT on a purchase follows its base. A tax remittance keeps its own amount.
      if (candidates.some((l) => !['1-10407', '2-50006', '8-10002'].includes(l.code)))
        candidates = candidates.filter((l) => l.code !== (flow > 0 ? '2-50006' : '1-10407'));
      const direction = flow > 0 ? 'in' : 'out';
      const parts = candidates.flatMap(splitSources).flatMap((l) => {
        const c =
            l.sourceCode && (codes[l.sourceCode] || asset(coa[l.sourceCode]?.category))
              ? l.sourceCode
              : l.code,
          value = Math.abs(change(l)) - (creditShares.get(l) || 0);
        const rule = Number(
          settings.rules?.[l.code]?.[direction] || settings.rules?.[c]?.[direction],
        );
        const base =
          flow < 0 && cat(l)?.startsWith('Beban') && isInterest(l, e, settings)
            ? 69
            : classify(c, flow, coa[c]?.category, e);
        const k = items[rule] ? rule : base;
        const inv = flow < 0 ? Math.min(value, l.invest || 0) : 0;
        const investment = asset(coa[c]?.category) ? codes[c] || 82 : 82;
        return [
          { l, k, weight: value - inv, base },
          { l, k: items[rule] ? rule : investment, weight: inv, base: investment },
        ].filter((x) => x.weight);
      });
      if (!parts.length) {
        post(items[flow > 0 ? 92 : 93], e, flow, other[0]);
        continue;
      }
      allocate(flow, parts);
      for (const { l, k, amount, base } of parts) {
        if (base && k !== base) {
          const delta = Number(sectionOf(k) === 'operasi') - Number(sectionOf(base) === 'operasi');
          if (delta) post(adj.reclass, e, delta * amount, l);
        }
        post(items[k], e, amount, l);
      }
    }
  }
  // In bank-settlement mode Midtrans is the counter-account, not a second cash account.
  if (onSettlement)
    for (const item of [...Object.values(items), ...Object.values(adj)]) {
      for (const r of item.rows)
        if (r.entry.lines.some((l) => l.code === '1-10005')) r.excludeMidtrans = true;
    }
  const sections = CF_SECTIONS.map((s) => {
    const list = Object.values(items).filter((i) => i.section === s.key);
    return { ...s, items: list, total: sum(list.map((i) => i.amount)) };
  });
  const totals = Object.fromEntries(sections.map((s) => [s.key, s.total]));
  const list = [...accounts.values()]
    .map((a) => ({ ...a, closing: cashAmount(a.opening + a.inflow - a.outflow) }))
    .sort((a, b) => a.code.localeCompare(b.code));
  const opening = sum(list.map((a) => a.opening)),
    review = items[92].amount + items[93].amount,
    fx = items[94].amount;
  const net = cashAmount(sum(sections.map((s) => s.total)) + review),
    closing = cashAmount(opening + net + fx);
  const movements = Object.values(items).filter((i) => i.key !== '94');
  const operasi = sum(Object.values(adj).map((i) => i.amount));
  return {
    from,
    to,
    sections,
    items,
    accounts: list,
    balances,
    transfers,
    nonCash,
    count,
    modules,
    clearing,
    pendingMidtrans: onSettlement ? balances['1-10005']?.closing || 0 : 0,
    opening,
    net,
    closing,
    indirect: {
      laba: adj.laba.amount,
      adjustments: Object.values(adj).slice(1),
      items: adj,
      operasi,
    },
    totals: {
      ...totals,
      opening,
      net,
      closing,
      review,
      fx,
      inflow: sum(movements.map((i) => i.inflow)),
      outflow: sum(movements.map((i) => i.outflow)),
    },
  };
}
