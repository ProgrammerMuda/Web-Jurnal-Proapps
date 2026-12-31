import { BUCKETS } from '@/lib/aging.js';
import { fromAccounts, parentCodes } from '@/pages/DaftarAkun/accounts.js';
import { salesAgingRows, glCheck, RECEIVABLE_ACCOUNTS } from '@/pages/Penjualan/receivables.js';
import { payableRows } from '@/pages/Pembelian/payables.js';
import { AKUN } from '@/pages/Pembelian/journal.js';
import { isExpense } from '@/pages/Pembelian/utils.js';
import { accountBalances, accountFamily } from './ledger.js';

export const payableAccounts = fromAccounts(() => [...new Set([...accountFamily('2-10000'), AKUN.hutangUsaha])].filter(
  (code) =>
    code !== AKUN.belumDitagih && code !== '2-10160' && !parentCodes.has(code),
));
export const sumBalance = (rows) => rows.reduce((n, r) => n + r.balance, 0);
export const matrix = (rows) => [
  ...BUCKETS.map((b) => sumBalance(rows.filter((r) => r.bucket === b.key))),
  sumBalance(rows),
];

export function groupsOf(rows, unit = false) {
  const groups = new Map();
  for (const row of rows) {
    const key = unit ? row.unit || 'Tanpa unit' : row.partyId;
    if (!groups.has(key))
      groups.set(key, {
        key,
        name: unit ? key : row.party,
        contact: unit ? null : row.contact,
        rows: [],
      });
    groups.get(key).rows.push(row);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, values: matrix(g.rows) }))
    .sort((a, b) => b.values[5] - a.values[5]);
}

// `tags` (opsional, dari useTagFilter): faktur disaring menurut tagnya. Buku besar tidak dipecah per
// faktur, jadi pencocokannya hanya berlaku untuk laporan tanpa filter.
export function agingReport(data, ledger, asOf, kind, tags) {
  const tagged = !!tags?.active;
  const ar = kind === 'piutang';
  const contacts = data.contacts ?? [];
  const vendors = new Map((data.pb?.vendors ?? []).map((v) => [v.id, v]));
  const source = (ar ? salesAgingRows(data.sales, asOf) : payableRows(data.pb, asOf))
    .filter((r) => !tagged || tags.match(ar ? r.sale : r.inv));
  const rows = source
    .map((r) => {
      const doc = ar ? r.sale : r.inv;
      const partyId = ar ? r.customerId : r.vendorId;
      const vendor = vendors.get(partyId) ?? doc.recipientSnapshot;
      const id = ar ? partyId : (vendor?.contactId ?? partyId?.replace(/^contact:/, ''));
      const contact =
        contacts.find((c) => c.id === id) ??
        (!ar && vendor && contacts.find((c) => c.displayName === vendor.name));
      const party = contact?.displayName || vendor?.name || partyId || 'Tanpa kontak';
      const unit = doc.unit || contact?.unit || (contact?.types?.includes('unit') ? party : '');
      const href = ar
        ? '#penjualan/invoice/'
        : isExpense(doc)
          ? '#pembelian/biaya/'
          : '#pembelian/invoice/';
      return {
        ...r,
        partyId,
        party,
        vendor,
        contact: contact?.id,
        unit,
        number: doc.number,
        date: doc.date,
        due: doc.dueDate,
        href: href + doc.id,
      };
    })
    .sort((a, b) => b.balance - a.balance || a.number.localeCompare(b.number));
  const codes = ar ? RECEIVABLE_ACCOUNTS : payableAccounts;
  const balances = accountBalances(ledger, asOf);
  const book = ar
    ? glCheck({ ...data, postedLedger: ledger }, rows, asOf).ledger
    : codes.reduce((n, c) => n + (balances[c] ?? 0), 0);
  const diff = tagged ? 0 : Math.round((sumBalance(rows) - book) * 100) / 100;
  let saldo = 0;
  const candidates = [];
  if (diff) {
    for (const entry of ledger) {
      if (
        entry.date > asOf ||
        (ar ? entry.id.startsWith('pj-') : /^pb-(invx?|pv|rt)-/.test(entry.id))
      )
        continue;
      for (const line of entry.lines.filter((l) => codes.includes(l.code))) {
        saldo += (ar ? 1 : -1) * (line.debit - line.credit);
        candidates.push({ entry, line, saldo });
      }
    }
  }
  return {
    rows,
    asOf,
    kind,
    title: ar ? 'Umur Piutang' : 'Umur Hutang',
    partyLabel: ar ? 'Pelanggan' : 'Vendor',
    accountLabel: ar ? 'Piutang Usaha' : 'Hutang Usaha',
    tagText: tagged ? tags.text : '',
    book,
    diff,
    candidates,
    unbilled: ar || tagged ? null : (balances[AKUN.belumDitagih] ?? 0),
    retention: ar || tagged ? null : (balances['2-10160'] ?? 0),
  };
}
