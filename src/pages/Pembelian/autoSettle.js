// Pesanan yang dibayar 100% di muka (CBD / bayar penuh di muka) tidak perlu faktur pelunasan
// manual. Vendor sudah menagih seluruh nilainya di faktur uang muka, dan uangnya sudah dibayar
// lewat PR/PV. Begitu barang/jasa diterima, sistem membuat sendiri faktur penutupnya:
//   - nilainya sama dengan penerimaan, seluruhnya dipotong uang muka, jadi sisa bayar Rp 0
//   - jurnalnya menutup Belum Ditagih (dari penerimaan) dengan Uang Muka Pembelian
//   - tidak muncul tugas "Catat faktur pelunasan" dan tidak ada PR baru
// Faktur penutup hanya dibuat bila uang mukanya sudah lunas dan benar-benar menutup seluruh
// nilai penerimaan. Kalau ada sisa tagihan (mis. harga PO naik sesudah DP dibayar), faktur
// tetap dicatat manual dari invoice vendor seperti biasa.
import {
  advancePct,
  dpState,
  invTotals,
  nextNumber,
  poHasReceipt,
  receiptConfirmed,
  receiptPriceAdj,
  uid,
  uninvoicedLines,
  uninvoicedPoLines,
  invoiceShippingFor,
} from './utils.js';
import { TODAY } from './data.js';

export const AUTO_SETTLE_NOTE = 'Dibuat otomatis: pesanan dibayar penuh di muka, nilai penerimaan ditutup dengan uang muka.';
export const isAutoSettlement = (inv) => !!inv?.autoSettle;

const later = (a, b) => (a && b ? (a > b ? a : b) : a || b);

// Mengembalikan state `pb` yang sama bila tidak ada yang perlu ditutup (aman dipanggil berulang).
export function settleFullAdvance(pb) {
  let invoices = pb.invoices;
  const ctx = () => ({ pos: pb.pos, prs: pb.prs, returns: pb.returns ?? [], invoices });
  for (const po of pb.pos) {
    if (po.closedAs || advancePct(po.term) < 100) continue;
    const s = dpState(po, ctx());
    if (s?.state !== 'lunas' || !s.inv) continue;
    const item = (id) => po.items.find((i) => i.id === id);
    // Ada FPB/BAPP: tutup per penerimaan. Pesanan tanpa serah terima ditutup dari PO-nya.
    const receipts = pb.receipts.filter((r) => r.poId === po.id);
    const batches = receipts.length || poHasReceipt(po)
      ? receipts
        .filter((r) => receiptConfirmed(r))
        .map((r) => ({
          date: r.date,
          lines: uninvoicedLines(r, invoices).map((l) => ({
            receiptId: r.id,
            poId: po.id,
            itemId: l.itemId,
            qty: l.open,
            price: item(l.itemId)?.price ?? l.price ?? 0,
            taxDetails: item(l.itemId)?.taxDetails,
            ppnRate: item(l.itemId)?.ppnRate ?? 0,
            ...(receiptPriceAdj(l) ? { priceAdj: receiptPriceAdj(l) } : {}),
          })),
        }))
      : [{
        date: s.inv.date,
        lines: uninvoicedPoLines(po, invoices).map((l) => ({ poId: po.id, itemId: l.id, qty: l.open, price: l.price, taxDetails: l.taxDetails, ppnRate: l.ppnRate ?? 0 })),
      }];
    for (const b of batches) {
      if (!b.lines.length) continue;
      const doc = {
        id: uid('fkt'),
        number: nextNumber('FKT', invoices),
        autoSettle: true,
        vendorNo: s.inv.vendorNo,
        taxNo: s.inv.taxNo,
        poId: po.id,
        vendorId: po.vendorId,
        date: later(b.date, s.inv.date) > TODAY ? TODAY : later(b.date, s.inv.date),
        dueDate: later(b.date, s.inv.date) > TODAY ? TODAY : later(b.date, s.inv.date),
        lines: b.lines,
        // Ongkir tidak ikut uang muka 100%, jadi faktur yang membawa ongkir menyisakan tagihan
        // dan dilewati di bawah: dicatat manual dari form faktur.
        shipping: invoiceShippingFor(b.lines, pb.pos, invoices),
        freightSeparate: true,
        pphPct: s.inv.pphPct || 0,
        files: s.inv.files ?? [],
        note: AUTO_SETTLE_NOTE,
        createdBy: 'Sistem',
      };
      // Ada sisa yang harus dibayar: bukan lagi "lunas di muka", biarkan dicatat manual.
      if (invTotals(doc, ctx()).total > 0) continue;
      invoices = [doc, ...invoices];
    }
  }
  return invoices === pb.invoices ? pb : { ...pb, invoices };
}
