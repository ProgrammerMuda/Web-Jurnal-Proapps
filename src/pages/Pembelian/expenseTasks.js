import { personLabel } from './data.js';
import { canCreate, canVerify, isApproverTurn, isSuperadmin, prBlockedBySoD, samePerson } from './permissions.js';
import { pvPaid } from './utils.js';
import { lastRejectedPr } from './PaymentRejected.jsx';

export function expenseTasks(rows, pb, role) {
  const tasks = [];
  const active = rows.filter(({ exp }) => !exp.cancelled);
  const last = (doc, actions) => [...(doc.log ?? [])].reverse().find((e) => actions.includes(e.action))?.at;
  const add = (row, title, cta, to, since, extra = {}) => tasks.push({
    ...row, id: `${to.name}-${to.id ?? row.exp.id}-${title}`, title, cta, to,
    since: since || row.exp.date, number: row.exp.number, expenseIds: [row.exp.id], ...extra,
  });
  active.forEach((row) => {
    const { exp, t } = row;
    const to = { name: 'expense', id: exp.id };
    if (exp.stage === 'verifikasi' && canVerify(role, 'expense'))
      add(row, 'Verifikasi biaya', 'Verifikasi', to, last(exp, ['ajukan']));
    if (exp.stage === 'persetujuan' && isApproverTurn(role, exp, 'expense') && (isSuperadmin(role) || exp.createdBy !== personLabel(role)))
      add(row, 'Persetujuan biaya', 'Tinjau & setujui', to, last(exp, ['verifikasi', 'setuju']));
    if (exp.stage === 'dikembalikan' && canCreate(role, 'expense') && (isSuperadmin(role) || samePerson(role, exp.createdBy) || exp.createdBy === personLabel(role)))
      add(row, 'Perbaiki biaya yang dikembalikan', 'Perbaiki', { name: 'expense-edit', id: exp.id }, last(exp, ['kembalikan']));
    if (exp.cancelRequest && (role === 'cfo' || isSuperadmin(role)) && exp.cancelRequest.by !== personLabel(role))
      add(row, 'Persetujuan pembatalan biaya', 'Tinjau', to, exp.cancelRequest.at);
    if (exp.stage === 'dibukukan' && !exp.paidDirect && !exp.cancelRequest && t.free > 0 && canCreate(role, 'pr')) {
      const rejected = lastRejectedPr(pb.prs, exp.id);
      if (rejected?.rejectKind === 'batal') add(row, 'Pembayaran ditolak: ajukan pembatalan', 'Tinjau', to, last(rejected, ['tolak']), { gross: t.free });
      else if (rejected) add(row, 'Pembayaran ditolak: ajukan ulang', 'Ajukan ulang', { name: 'pr-new', invoiceIds: [exp.id] }, last(rejected, ['tolak']), { gross: t.free });
      else add(row, 'Ajukan pembayaran biaya', 'Ajukan pembayaran', { name: 'pr-new', invoiceIds: [exp.id] }, exp.bookedAt, { gross: t.free });
    }
  });
  const linked = (pr) => active.filter(({ exp }) => pr.invoiceIds?.includes(exp.id));
  const payment = (doc, related, title, cta, to, since) => {
    if (!related.length) return;
    add(related[0], title, cta, to, since || doc.date, {
      number: doc.number, gross: doc.amount,
      expenseIds: related.map(({ exp }) => exp.id),
      references: related.map(({ exp }) => exp.number).join(', '),
    });
  };
  pb.prs.forEach((pr) => {
    const related = linked(pr);
    if (pr.status === 'diajukan' && isApproverTurn(role, pr, 'pr') && !prBlockedBySoD(role, pr))
      payment(pr, related, 'Persetujuan Payment Request', 'Tinjau PR', { name: 'pr', id: pr.id }, last(pr, ['setuju']) || pr.submittedAt);
    if (pr.status === 'disetujui' && canCreate(role, 'pv'))
      payment(pr, related, 'Terbitkan Payment Voucher', 'Terbitkan PV', { name: 'pr', id: pr.id }, pr.approvedAt);
  });
  if (canCreate(role, 'pv')) pb.vouchers.filter((v) => !pvPaid(v)).forEach((v) => {
    const ids = new Set(pb.prs.filter((p) => v.prIds?.includes(p.id)).flatMap((p) => p.invoiceIds ?? []));
    payment(v, active.filter(({ exp }) => ids.has(exp.id)), 'Catat pembayaran biaya', 'Catat pembayaran', { name: 'voucher', id: v.id }, v.date);
  });
  return tasks.sort((a, b) => a.since.localeCompare(b.since) || a.number.localeCompare(b.number));
}
