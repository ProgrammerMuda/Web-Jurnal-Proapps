import { personLabel } from '../Pembelian/data.js';
import { computeTotals, logActivity, nowIso } from './utils.js';
import {
  canReturnInvoice, canReviewReturn, canSubmitReturn, periodLockedReturn,
  returnableQty, returnTotals, splitSettlement,
} from './returns.js';

// Selama peninjauan, draft tetap true agar semua pembaca jurnal melewati retur ini.
export function submitReturn(ret, role) {
  if (!canSubmitReturn(ret, role)) return null;
  const by = personLabel(role);
  const at = nowIso();
  return logActivity({
    ...ret, draft: true, review: 'pending', submittedBy: by, submittedRole: role,
    submittedAt: at, updatedAt: at, rejectionReason: null,
  }, 'returnSubmitted', '', by);
}

export function rejectReturn(ret, role, reason) {
  if (!canReviewReturn(ret, role) || !reason?.trim()) return null;
  return logActivity({
    ...ret, draft: true, review: 'rejected', rejectionReason: reason.trim(), updatedAt: nowIso(),
  }, 'returnRejected', reason.trim(), personLabel(role));
}

// Faktur dapat dibayar atau diretur lagi selama pengajuan menunggu keputusan.
export function approvalBlock(ret, sale) {
  if (!sale || sale.id !== ret.invoiceId || sale.customerId !== ret.customerId || !canReturnInvoice(sale))
    return 'Faktur asal tidak lagi dapat diretur.';
  if (periodLockedReturn(ret.date) || ret.date < sale.date) return 'Periksa kembali tanggal retur.';
  if (!ret.lines.length || ret.lines.some(l => !sale.items[l.index] || !(Number(l.qty)>0) ||
      Number(l.qty)>returnableQty(sale.items[l.index])))
    return 'Jumlah yang diajukan melebihi sisa item yang dapat diretur.';
  const totals = returnTotals(sale,ret.lines);
  if (totals.total !== ret.total || totals.subtotal !== ret.subtotal || totals.tax !== ret.tax)
    return 'Nilai faktur berubah. Periksa kembali rincian retur.';
  const split = splitSettlement(ret.total,ret.settlement,computeTotals(sale).balance);
  if (split.deducted !== ret.deducted || split.credited !== ret.credited)
    return 'Sisa tagihan berubah. Tolak pengajuan agar pembagian nilai retur diperbarui.';
  return null;
}

export function approveReturn(ret, sale, role) {
  if (!canReviewReturn(ret,role) || approvalBlock(ret,sale)) return null;
  const by = personLabel(role);
  const at = nowIso();
  return logActivity({
    ...ret, draft:false, review:'approved', approvedBy:by, approvedAt:at, updatedAt:at,
  }, 'returnApproved', '', by);
}
