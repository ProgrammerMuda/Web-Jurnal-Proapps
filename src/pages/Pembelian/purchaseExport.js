// Ekspor dokumen pembelian ke Excel (.xlsx) dan CSV.
//
// Satu dokumen (tombol Ekspor di halaman detail) dicetak dengan susunan PDF-nya: kop, pita
// data, panel, tabel, ringkasan, dan tanda tangan elektronik. Beberapa dokumen sekaligus
// (tombol Ekspor di daftar) menjadi satu tabel berisi baris yang sedang tampil di layar.
//
//   purchaseDocs.js   model per jenis dokumen, mengikuti fppbjPdf / poPdf / receiptPdf /
//                     invoicePdf / prPdf / voucherPdf
//   purchaseSheet.js  merender model itu ke lembar Excel dan ke baris CSV
//
// meta untuk Payment Request: saldo rekening dan pemindahan dananya dihitung dari buku
// besar di halaman detailnya, sama dengan yang dicetak di PDF.
import { payableListModel } from './payableList.js';
import { saveBlob } from '@/lib/pdf.js';
import { purchaseListPdf } from './purchaseListPdf.js';
import { downloadXlsx } from '@/lib/xlsx.js';
import { downloadCsv } from '../Kontak/utils.js';
import { docModel, listModel } from './purchaseDocs.js';
import { toCsv, toXlsx } from './purchaseSheet.js';

export function exportPurchase({ kind, pb, documents, doc, meta, format }) {
  if (!doc && !documents?.length) return;
  const model = doc ? docModel(kind, doc, pb, meta)
    : kind === 'payables' ? payableListModel(meta.tab, documents, pb)
    : listModel(kind, documents, pb);
  if (!model) return;
  const filename = `${model.filename}.${format}`;
  if (format === 'pdf') saveBlob(purchaseListPdf(model), filename);
  else if (format === 'csv') downloadCsv(filename, toCsv(model));
  else downloadXlsx(filename, toXlsx(model));
}
