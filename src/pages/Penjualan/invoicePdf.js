// Pratinjau kirim dan unduhan memakai data yang sama dengan Excel dan CSV.
import { DOC } from './docTypes.js';
import { exportSalesDocument, salesDocument } from './salesExport.js';
import { salesPdfBlob } from './salesItemPdf.js';

export function invoicePdfBlob(record, { customer, doc = DOC.invoice } = {}) {
  return salesPdfBlob(salesDocument({ kind: doc.kind, record, customer }));
}

export function downloadInvoice(record, { customer, doc = DOC.invoice } = {}) {
  exportSalesDocument({ kind: doc.kind, record, customer }, 'pdf');
}
