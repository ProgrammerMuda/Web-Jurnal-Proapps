import { bankOf, invLineDesc, isExpense } from './utils.js';
import { expenseLineName } from './expenses.js';

export const expenseDocument = (document) => isExpense(document) || document?.number?.startsWith('EXP/');

// Biaya berisi uraian tagihan; Faktur berisi nomor dokumennya, baik EXP maupun FKT.
// PV memfilter vendor karena satu PR dapat menerbitkan beberapa PV.
export function paymentPdfRows(pr, invoicesById, vendorsById, { vendorId, posById = {} } = {}) {
  const documents = (pr.invoiceIds ?? [])
    .map((id) => invoicesById[id])
    .filter((document) => document && (!vendorId || document.vendorId === vendorId));

  if (!documents.length) {
    if (vendorId && ((pr.invoiceIds ?? []).length || pr.vendorId !== vendorId)) return [];
    const vendor = vendorsById[pr.vendorId];
    const bank = bankOf(vendor);
    const order = posById[pr.poId];
    return [{
      contact: vendor?.name ?? 'Penerima tidak ditemukan',
      bank: bank?.number || 'Belum dicatat', bankName: bank?.bank,
      cost: pr.kind === 'refund' ? 'Refund kredit pelanggan' : pr.kind === 'dp' ? `Uang muka ${order?.number ?? 'pesanan'}` : 'Uraian belum dicatat',
      invoice: pr.returnNumber ?? 'Belum ada faktur',
      documentId: null,
      documentType: null,
      amount: pr.amount,
    }];
  }

  return documents.map((document) => {
    const vendor = vendorsById[document.vendorId];
    const bank = bankOf(vendor);
    const expense = expenseDocument(document);
    const descriptions = [...new Set((document.lines ?? []).map((line) => {
      if (expense) return expenseLineName(line);
      const item = posById[line.poId ?? document.poId]?.items?.find((candidate) => candidate.id === line.itemId);
      return invLineDesc(line, item);
    }).filter((description) => description && description !== '—'))];
    return {
      contact: vendor?.name ?? 'Penerima tidak ditemukan',
      bank: bank?.number || 'Belum dicatat',
      bankName: bank?.bank,
      cost: descriptions.join(', ') || (document.type === 'retensi' ? 'Pelepasan retensi' : 'Uraian belum dicatat'),
      invoice: document.number,
      documentId: document.id,
      documentType: expense ? 'expense' : 'invoice',
      amount: pr.alloc?.[document.id] ?? ((pr.invoiceIds ?? []).length === 1 ? pr.amount : 0),
    };
  });
}
