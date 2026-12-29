import { bucketOf, daysLate } from '@/lib/aging.js';
import { TODAY } from './data.js';
import { invTotals, isExpense, isPendingExpense, pvJournalDate } from './utils.js';

export function payableRows(pb, asOf = TODAY) {
  const invoices = pb.invoices
    .filter(
      (inv) =>
        (inv.opening?.date ?? inv.date) <= asOf &&
        !isPendingExpense(inv) &&
        !(isExpense(inv) && inv.bookedAt?.slice(0, 10) > asOf) &&
        !(inv.cancelled && (!inv.cancelledAt || inv.cancelledAt.slice(0, 10) <= asOf)),
    )
    .map((inv) => (inv.cancelled ? { ...inv, cancelled: false } : inv));
  const prs = new Map(pb.prs.map((p) => [p.id, p]));
  const paid = new Map();
  const paidPrIds = new Set();
  for (const voucher of pb.vouchers) {
    const date = pvJournalDate(voucher)?.slice(0, 10);
    if (!date || date > asOf) continue;
    for (const id of voucher.prIds ?? []) {
      const pr = prs.get(id);
      if (!pr) continue;
      paidPrIds.add(id);
      for (const invoiceId of pr.invoiceIds ?? []) {
        const inv = invoices.find((i) => i.id === invoiceId);
        if (!inv || (voucher.vendorId && inv.vendorId !== voucher.vendorId)) continue;
        const amount = pr.alloc?.[invoiceId] ?? (pr.invoiceIds.length === 1 ? pr.amount : 0);
        paid.set(invoiceId, (paid.get(invoiceId) ?? 0) + amount);
      }
    }
  }
  const context = {
    pos: pb.pos,
    invoices,
    returns: pb.returns.filter((r) => r.date <= asOf),
    prs: pb.prs.filter((p) => paidPrIds.has(p.id)).map((p) => ({ ...p, status: 'dibayar' })),
  };
  return invoices.flatMap((inv) => {
    const t = invTotals(inv, context);
    const payment = inv.paidDirect ? t.total : (inv.opening?.paid ?? 0) + (paid.get(inv.id) ?? 0);
    const balance = t.total - payment;
    if (!balance) return [];
    const late = daysLate(inv.dueDate, asOf);
    return [
      {
        inv,
        id: inv.id,
        vendorId: inv.vendorId,
        total: t.total,
        paid: payment,
        balance,
        late,
        bucket: bucketOf(late).key,
      },
    ];
  });
}
