import { BUCKETS, daysLate } from '@/lib/aging.js';
import { payableRows } from './payables.js';
// Turunan data untuk menu "Buat baru" (dokumen siap dilanjutkan) dan halaman Ringkasan.
import { personLabel, TODAY } from './data.js';
import { blockedBySoD, approvalState, canApprove, isApproverTurn, canCreate, canVerify, prBlockedBySoD, receiptDoc, receiptKind, receiptName, samePerson } from './permissions.js';
import {
  canReturn,
  poAllBarang,
  receiptPending,
  poAllJasa,
  advancePct,
  dpInvoiceOf,
  isDpInvoice,
  dpBlocks,
  dpState,
  invTotals,
  poStatus,
  receiptsOf,
  remainingQty,
  poHasReceipt,
  pvCanPay,
  pvStatus,
  prCancelledPo,
  uninvoicedLines,
  uninvoicedPoLines,
  poRetention,
  addDays,
  retentionDocName,
  rupiahShort,
  poPending,
  reorderBlock,
  priceChangePending,
  receiptConfirmed,
  liveInvoices,
  isRetentionRelease,
  returnGross,
  returnState,
  isExpense,
  isPendingExpense,
  receiptPriceAdj,
  returnCreditLeft,
  invDpp,
  invDpDeduct,
  dpAmortization,
} from './utils.js';
import { awaitsExpenseVerification } from './expenses.js';
import { lastRejectedPr } from './PaymentRejected.jsx';
import { AKUN, receiptJournal } from './journal.js';

// Saringan periode Ringkasan: `has(dokumen)` memilih dokumen yang ikut dihitung. Data yang dipakai
// menghitung tetap lengkap, supaya sisa hutang dan status dokumen tidak berubah karena filternya.
const every = () => true;

export function readiness(pb) {
  const c = pb.calc;
  // Penerimaan dan faktur uang muka tidak menunggu dokumen terkirim: barang bisa datang
  // lebih dulu, dan tagihan DP vendor sering terbit begitu pesanan disepakati, sebelum
  // PO/SPK-nya sempat dikirim resmi.
  // PO pesan ulang yang menunggu approval harga belum berlaku: belum bisa diterima atau ditagih.
  const livePos = pb.pos.filter((p) => !p.closedAs && !poPending(p));
  const r = {
    // Penawaran: permintaan terverifikasi / dalam pengadaan jalur bidding yang belum disetujui.
    quotes: pb.fppbj.filter(
      (f) =>
        (f.status === 'diverifikasi' || (f.status === 'dalam_pengadaan' && f.route === 'bidding')) &&
        f.procurement?.status !== 'disetujui',
    ),
    // PO: pengadaan sudah disetujui dan belum dibuat PO.
    po: pb.fppbj.filter(
      (f) => f.status !== 'dibatalkan' && f.procurement?.status === 'disetujui' && !pb.pos.some((p) => p.fppbjId === f.id),
    ),
    // Pesanan tanpa serah terima tidak pernah menghasilkan FPB/BAPP: fakturnya langsung dari PO/SPK.
    receipt: livePos.filter((p) => poHasReceipt(p) && p.items.some((i) => remainingQty(p, i.id, pb.receipts) > 0)),
    // Penerimaan yang uang muka pesanannya belum beres tidak dihitung siap difaktur:
    // faktur pelunasannya ditahan sampai DP lunas atau dibatalkan resmi.
    invoice: pb.receipts.filter((r) => uninvoicedLines(r, pb.invoices).length > 0 && !dpBlocks(dpState(pb.posById[r.poId], c))),
    // Pesanan tanpa FPB/BAPP (CBD, jasa per termin tanpa berita acara) ditagih langsung dari
    // PO/SPK-nya (mengirim ke vendor opsional); uang muka yang belum beres tetap menahannya.
    invoicePo: livePos.filter((p) => uninvoicedPoLines(p, pb.invoices).length > 0 && !dpBlocks(dpState(p, c))),
    // Pesanan beruang muka yang faktur uang mukanya belum dicatat (PR DP lama tanpa faktur
    // tetap dihitung sudah diajukan).
    prDp: livePos.filter(
      (p) => advancePct(p.term) > 0
        && !dpInvoiceOf(p.id, pb.invoices)
        && !pb.prs.some((x) => x.kind === 'dp' && x.poId === p.id && x.status !== 'ditolak'),
    ),
    prPay: pb.invoices.filter((i) => invTotals(i, c).free > 0),
    returns: pb.invoices.filter((i) => {
      return !isExpense(i) && canReturn(i, pb.posById[i.poId], pb.returns);
    }),
  };
  // Payment Request gabungan DP/CBD + pelunasan.
  r.pr = [...r.prDp, ...r.prPay];
  // Pesan ulang: PO/SPK yang sudah Selesai, terbaru di atas. `reorderAll` ikut memuat kontrak
  // bertermin supaya tetap terlihat di daftar (nonaktif, dengan alasannya); angka di menu
  // hanya menghitung yang memang bisa dipesan ulang.
  r.reorderAll = pb.pos
    .filter((p) => poStatus(p, c) === 'selesai')
    .sort((a, b) => b.date.localeCompare(a.date));
  r.reorder = r.reorderAll.filter((p) => !reorderBlock(p));
  // Retensi yang masih ditahan setelah semua termin difaktur, urut dari yang paling dulu
  // selesai masa pemeliharaannya. `due`: yang sudah boleh dilepas hari ini.
  r.retention = pb.pos
    .map((p) => ({ po: p, rt: poRetention(p, pb.invoices) }))
    .filter(({ rt }) => rt && rt.balance > 0 && rt.billedAll && rt.maintenanceEnd)
    .sort((a, b) => a.rt.maintenanceEnd.localeCompare(b.rt.maintenanceEnd));
  r.retentionDue = r.retention.filter(({ rt }) => rt.maintenanceEnd <= TODAY);
  return r;
}

export { daysLate };

// --- Batas wajar tiap langkah (hari) --------------------------------------------------------------
// Berapa lama sebuah tugas boleh menggantung sebelum dianggap terlambat dan ditandai di dashboard
// peran yang harus mengerjakannya. Angkanya ada di satu tempat supaya gampang disetel.
export const SLA = {
  verify: 14, // permintaan diajukan -> diverifikasi
  route: 7, // diverifikasi -> jalur pengadaan dipilih
  quotes: 14, // jalur dipilih -> penawaran lengkap dan pengadaan diajukan
  approve: 7, // pengadaan diajukan -> disetujui approver
  po: 3, // pengadaan disetujui -> PO/SPK dibuat
  receipt: 14, // PO/SPK dikirim -> barang/jasa diterima (dipakai kalau PO tidak punya perkiraan tiba)
  bapp: 5, // BAPP dicatat -> disetujui Building Manager
  invoice: 7, // penerimaan dikonfirmasi -> faktur dicatat
  prDp: 5, // PO dengan uang muka -> PR diajukan
  dpReceived: 1, // barang/jasa SUDAH diterima tapi uang mukanya belum beres -> faktur pelunasan tertahan
  prApprove: 5, // PR diajukan -> disetujui
  pv: 2, // PR disetujui -> PV dibuat dan diajukan
  pvApprove: 5, // PV diajukan -> disetujui Chief Finance dan Building Manager
  expenseVerify: 3, // biaya diajukan -> diverifikasi Building Manager
  pay: 3, // PV terbit -> uang ditransfer
  returned: 7, // permintaan dikembalikan -> diperbaiki peminta
  draft: 14, // draf permintaan tidak diajukan-ajukan
};

// Umur satu tugas. Tugas boleh menyebut batasnya lewat `since` + `limit` (dihitung dari kejadian)
// atau lewat `due` (tanggal janji yang sudah ada, mis. perkiraan tiba atau jatuh tempo faktur).
// Dokumen lama belum punya stempel waktu, jadi tanggal dokumen dipakai sebagai perkiraan.
//
// `level` dipakai untuk warna baris di dashboard:
//   ok    masih dalam batas wajar
//   warn  oranye: sudah lewat batas wajar
//   stale merah: berlarut, lewat batas lagi sepanjang batasnya sendiri (min. 3 hari, atau
//         7 hari untuk tugas yang acuannya tanggal janji seperti jatuh tempo)
export function taskAge(a) {
  const anchor = a.since ?? null;
  const due = a.due ?? (anchor && a.limit != null ? isoPlus(anchor, a.limit) : null);
  if (!due) return { waiting: anchor ? daysLate(anchor) : null, late: 0, due: null, level: 'ok' };
  const late = daysLate(due);
  const stretch = a.due ? 7 : Math.max(a.limit ?? 7, 3);
  const level = late <= 0 ? 'ok' : late > stretch ? 'stale' : 'warn';
  return { waiting: anchor ? daysLate(anchor) : null, late, due, level };
}
const isoPlus = (iso, days) => new Date(Date.parse(iso) + days * 864e5).toISOString().slice(0, 10);

export function aging(pb, has = every) {
  const rows = payableRows(pb).filter((r) => has(r.inv));
  return BUCKETS.map((b) => {
    const items = rows.filter((r) => r.bucket === b.key);
    return { ...b, count: items.length, value: items.reduce((n, r) => n + r.balance, 0) };
  });
}

// Daftar "Perlu tindakan" untuk satu peran. Urutan: keputusan, pembayaran, verifikasi, tindak lanjut.
export function actionsFor(role, pb) {
  const r = readiness(pb);
  const out = [];
  const add = (a) => out.push(a);
  // Uang muka yang menahan faktur pelunasan karena barang/jasanya SUDAH diterima: tugas
  // pembuka blokirnya dinaikkan prioritasnya di dashboard orang yang bisa membukanya,
  // supaya fakturnya tidak tertahan diam-diam berhari-hari.
  const dpHot = (poId) => {
    const po = pb.posById[poId];
    if (!dpBlocks(dpState(po, pb.calc))) return null;
    const terima = pb.receipts.filter((x) => x.poId === poId).map((x) => x.date).sort();
    return terima[0] ?? null;
  };
  const prPo = (p) => p.poId ?? pb.invoicesById[(p.invoiceIds ?? [])[0]]?.poId;
  const hotTask = (base, poId) => {
    const since = dpHot(poId);
    return since ? { ...base, since, limit: SLA.dpReceived, due: undefined } : base;
  };
  // Biaya operasional: verifikasi Building Manager dan perbaikan oleh pengaju.
  const expSince = (x, action) => [...(x.log ?? [])].reverse().find((e) => e.action === action)?.at?.slice(0, 10) ?? x.date;
  pb.invoices.filter((x) => isExpense(x) && !x.cancelled).forEach((x) => {
    const to = { name: 'expense', id: x.id };
    if (awaitsExpenseVerification(x) && canVerify(role, 'expense')) {
      add({ id: `xv-${x.id}`, title: 'Verifikasi biaya', sub: x.number, cta: 'Verifikasi', to, since: expSince(x, 'ajukan'), limit: SLA.expenseVerify });
    }
    if (x.stage === 'dikembalikan' && x.createdBy === personLabel(role)) {
      add({ id: `xk-${x.id}`, title: 'Biaya dikembalikan', sub: x.number, cta: 'Perbaiki', to, since: expSince(x, 'kembalikan'), limit: SLA.expenseVerify });
    }
    if (x.stage === 'draft' && x.createdBy === personLabel(role)) {
      add({ id: `xd-${x.id}`, title: 'Draf biaya belum diajukan', sub: x.number, cta: 'Lengkapi', to, since: x.createdAt?.slice(0, 10) ?? x.date, limit: SLA.expenseVerify });
    }
    // Pembatalan biaya yang sudah dibukukan: diputuskan Chief Finance.
    if (x.cancelRequest && (role === 'cfo' || role === 'superadmin') && x.cancelRequest.by !== personLabel(role)) {
      add({ id: `xc-${x.id}`, title: 'Persetujuan pembatalan biaya', sub: x.number, cta: 'Tinjau', to, since: x.cancelRequest.at, limit: SLA.approve });
    }
    // PR biaya ditolak dan belum ada penggantinya: Accounting menindaklanjuti.
    const rejected = x.stage === 'dibukukan' && !x.cancelRequest && !x.paidDirect && canCreate(role, 'pr') ? lastRejectedPr(pb.prs, x.id) : null;
    if (rejected) {
      add({
        id: `xp-${x.id}`,
        title: rejected.rejectKind === 'batal' ? 'Pembayaran ditolak: ajukan pembatalan biaya' : 'Pembayaran ditolak: ajukan ulang',
        sub: x.number, cta: 'Buka', to, since: expSince(rejected, 'tolak'), limit: SLA.approve,
      });
    }
  });
  // Pembatalan uang muka menunggu Chief Finance.
  if (canApprove(role, 'dpWaiver')) {
    pb.pos
      .filter((p) => p.dpWaiver?.status === 'diajukan')
      .forEach((p) => add(hotTask({ id: `dw-${p.id}`, title: 'Approval pembatalan uang muka', sub: `${p.number}`, cta: 'Tinjau', to: { name: 'po', id: p.id }, since: p.dpWaiver.at, limit: SLA.approve }, p.id)));
  }
  // Approver pengadaan (spesifikasi 2.2).
  if (canApprove(role, 'procurement')) {
    pb.fppbj
      // Hanya muncul bagi peran yang sedang giliran, supaya satu dokumen tidak nongol di
      // dua dashboard sekaligus padahal urutannya memang berjenjang.
      .filter((f) => f.procurement?.status === 'diajukan' && isApproverTurn(role, f.procurement, 'procurement') && !blockedBySoD(role, f))
      .forEach((f) =>
        add({
          id: `ap-${f.id}`,
          title: `Approval ${f.single?.on ? 'vendor tunggal' : 'bidding'} (${approvalState(f.procurement, 'procurement').done.length + 1}/${approvalState(f.procurement, 'procurement').total})`,
          sub: f.number,
          cta: 'Tinjau',
          to: { name: 'fppbj', id: f.id },
          since: f.procurement?.submittedAt ?? f.routedAt ?? f.date,
          limit: SLA.approve,
        }),
      );
  }
  // Approval Payment Request berjenjang sama: Chief Finance lalu Building Manager.
  if (canApprove(role, 'pr')) {
    pb.prs
      .filter((p) => p.status === 'diajukan' && isApproverTurn(role, p, 'pr') && !prBlockedBySoD(role, p))
      .forEach((p) =>
        add(hotTask({ id: `ar-${p.id}`, title: `Approval Payment Request ${p.kind === 'refund' ? 'refund' : p.kind === 'dp' ? 'DP' : 'pelunasan'} (${approvalState(p, 'pr').done.length + 1}/${approvalState(p, 'pr').total})`, sub: p.number, cta: 'Tinjau', to: { name: 'pr', id: p.id }, since: p.submittedAt ?? p.date, limit: SLA.prApprove }, p.kind === 'dp' ? prPo(p) : null)),
      );
  }
  if (canApprove(role, 'pv')) {
    pb.vouchers
      .filter((v) => pvStatus(v) === 'diajukan' && isApproverTurn(role, v, 'pv') && !samePerson(role, v.createdBy)
        && !(v.prIds ?? []).some((id) => pb.prsById[id] && prCancelledPo(pb.prsById[id], pb.calc)))
      .forEach((v) => add(hotTask({
        id: `av-${v.id}`,
        title: `Approval Payment Voucher (${approvalState(v, 'pv').done.length + 1}/${approvalState(v, 'pv').total})`,
        sub: v.number,
        cta: 'Tinjau',
        to: { name: 'voucher', id: v.id },
        since: v.submittedAt ?? v.date,
        limit: SLA.pvApprove,
      })));
  }
  if (canCreate(role, 'pv')) {
    // PV dibuat, disetujui berjenjang, diterbitkan, lalu pembayarannya dicatat.
    // Jurnal kas keluar ikut terposting saat pembayaran dicatat, jadi tidak jadi tugas sendiri.
    pb.prs
      .filter((p) => ['disetujui', 'diproses'].includes(p.status) && !prCancelledPo(p, pb.calc)
        && (p.vendorIds?.length ? p.vendorIds : [p.vendorId]).some((id) => id && !pb.vouchers.some((v) => v.prIds?.includes(p.id) && v.vendorId === id && pvStatus(v) !== 'ditolak')))
      .forEach((p) =>
        add(hotTask({ id: `fp-${p.id}`, title: 'Buat & ajukan Payment Voucher', sub: `${p.number}`, cta: 'Buat PV', to: { name: 'pr', id: p.id }, since: p.approvedAt ?? p.date, limit: SLA.pv, due: p.dueDate }, p.kind === 'dp' ? prPo(p) : null)),
      );
    pb.vouchers
      .filter((v) => pvStatus(v) === 'disetujui' && !(v.prIds ?? []).some((id) => pb.prsById[id] && prCancelledPo(pb.prsById[id], pb.calc)))
      .forEach((v) =>
        add(hotTask({ id: `iv-${v.id}`, title: 'Terbitkan Payment Voucher', sub: v.number, cta: 'Terbitkan', to: { name: 'voucher', id: v.id }, since: v.approvedAt ?? v.date, limit: SLA.pv }, (() => { const p = pb.prsById[(v.prIds ?? [])[0]]; return p?.kind === 'dp' ? prPo(p) : null; })())),
      );
    pb.vouchers
      .filter((v) => pvCanPay(v))
      .forEach((v) =>
        add(hotTask({ id: `pv-${v.id}`, title: 'Catat pembayaran', sub: `${v.number}`, cta: 'Bayar', to: { name: 'voucher', id: v.id }, since: v.issuedAt ?? v.date, limit: SLA.pay }, (() => { const p = pb.prsById[(v.prIds ?? [])[0]]; return p?.kind === 'dp' ? prPo(p) : null; })())),
      );
  }
  // Verifikasi permintaan: hanya memeriksa kelayakan, belum menyentuh jalur pengadaan.
  if (canVerify(role)) {
    pb.fppbj.filter((f) => f.status === 'diajukan').forEach((f) => add({ id: `v-${f.id}`, title: 'Verifikasi permintaan', sub: f.number, cta: 'Verifikasi', to: { name: 'fppbj', id: f.id }, since: f.submittedAt ?? f.date, limit: SLA.verify }));
  }
  // Langkah berikutnya, dan ini pekerjaan pengadaan: tentukan jalurnya.
  if (canCreate(role, 'procurement')) {
    pb.fppbj.filter((f) => f.status === 'diverifikasi').forEach((f) => add({ id: `j-${f.id}`, title: 'Pilih jalur pengadaan', sub: f.number, cta: 'Pilih jalur', to: { name: 'fppbj', id: f.id }, since: f.verifiedAt ?? f.submittedAt ?? f.date, limit: SLA.route }));
  }
  if (canCreate(role, 'po')) {
    pb.fppbj
      .filter((f) => f.status === 'dalam_pengadaan' && ['draf', 'ditolak', undefined].includes(f.procurement?.status))
      .forEach((f) => add({ id: `p-${f.id}`, title: f.procurement?.status === 'ditolak' ? 'Revisi pengadaan (ditolak)' : 'Lengkapi pengadaan', sub: f.number, cta: 'Buka', to: { name: 'fppbj', id: f.id }, since: f.routedAt ?? f.verifiedAt ?? f.date, limit: SLA.quotes }));
    r.po.forEach((f) => add({ id: `g-${f.id}`, title: 'Buat PO', sub: f.number, cta: 'Buat', to: { name: 'fppbj', id: f.id }, since: f.procurement?.submittedAt ?? f.routedAt ?? f.date, limit: SLA.po }));
    r.prDp
      .filter((p) => p.dpWaiver?.status !== 'diajukan' && p.dpWaiver?.status !== 'disetujui')
      .forEach((p) => add(hotTask({ id: `d-${p.id}`, title: 'Catat faktur uang muka', sub: `${p.number}`, cta: 'Buka', to: { name: 'po', id: p.id }, since: p.sentAt ?? p.date, limit: SLA.prDp }, p.id)));
    r.invoice.forEach((x) => add({ id: `f-${x.id}`, title: 'Catat faktur dari penerimaan', sub: `${x.number}`, cta: 'Buka', to: { name: 'po', id: x.poId }, since: x.date, limit: SLA.invoice }));
    r.invoicePo.forEach((p) => add({ id: `fo-${p.id}`, title: 'Catat faktur pelunasan', sub: `${p.number}`, cta: 'Buka', to: { name: 'po', id: p.id }, since: p.sentAt ?? p.date, limit: SLA.invoice }));
    r.prPay
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .forEach((i) => add(hotTask({ id: `b-${i.id}`, title: isDpInvoice(i) ? 'Ajukan pembayaran uang muka' : 'Ajukan pembayaran faktur', sub: i.number, cta: 'Buka', to: { name: isDpInvoice(i) ? 'invoice' : 'po', id: isDpInvoice(i) ? i.id : i.poId }, due: i.dueDate }, isDpInvoice(i) ? i.poId : null)));
    // Retensi dua tahap. H-30: minta dokumen serah terima akhir ke vendor/PIC supaya sudah
    // di tangan saat jatuh waktu. Hari H dan sesudahnya: lepas retensinya — tombol tugas ini
    // langsung membuka modal pelepasan, tidak perlu mencari PO-nya.
    r.retention
      .filter(({ rt }) => rt.maintenanceEnd > TODAY && addDays(rt.maintenanceEnd, -30) <= TODAY)
      .forEach(({ po: p, rt }) => add({ id: `rb-${p.id}`, title: `Minta ${retentionDocName(p)}`, sub: p.number, cta: 'Buka', to: { name: 'po', id: p.id }, due: rt.maintenanceEnd }));
    r.retentionDue.forEach(({ po: p, rt }) => add({ id: `rl-${p.id}`, title: `Lepas retensi ${rupiahShort(rt.balance)}`, sub: p.number, cta: 'Lepas', to: { name: 'po', id: p.id }, dialog: { type: 'retention-release', poId: p.id }, since: rt.maintenanceEnd, limit: SLA.invoice }));
  }
  // FPB untuk barang ke Gudang, BAPP untuk jasa ke PIC jasa.
  r.receipt
    .filter((p) => canCreate(role, receiptDoc(poAllJasa(p))))
    .forEach((p) => add({ id: `r-${p.id}`, title: poAllJasa(p) ? 'Catat BAPP' : poAllBarang(p) ? 'Catat penerimaan barang' : 'Catat penerimaan (FPB/BAPP)', sub: `${p.number}`, cta: 'Catat', to: { name: 'po', id: p.id }, since: p.sentAt ?? p.date, due: p.expectedAt || undefined, limit: SLA.receipt }));
  // FPB dan BAPP yang menunggu approval berjenjang.
  if (canApprove(role, 'bapp') || canApprove(role, 'fpb')) {
    pb.receipts
      .filter((x) => receiptPending(x) && canApprove(role, receiptKind(x)) && isApproverTurn(role, x, receiptKind(x)))
      .forEach((x) => add({ id: `ba-${x.id}`, title: `Setujui ${receiptName(x)} (${approvalState(x, receiptKind(x)).done.length + 1}/${approvalState(x, receiptKind(x)).total})`, sub: `${x.number}`, cta: 'Tinjau', to: { name: 'receipt', id: x.id }, since: x.date, limit: SLA.bapp }));
  }
  // Pesan ulang dengan harga naik menunggu approval berjenjang sebelum PO-nya berlaku.
  if (canApprove(role, 'reorder')) {
    pb.pos
      .filter((p) => poPending(p) && isApproverTurn(role, p.reorder, 'reorder'))
      .forEach((p) => add({ id: `ro-${p.id}`, title: `${p.reorder.increased === false ? 'Setujui pesan ulang' : 'Setujui pesan ulang, harga naik'} (${approvalState(p.reorder, 'reorder').done.length + 1}/${approvalState(p.reorder, 'reorder').total})`, sub: p.number, cta: 'Tinjau', to: { name: 'po', id: p.id }, since: p.date, limit: SLA.bapp }));
  }
  // Ubah harga PO dari invoice vendor yang beda harga: fakturnya ditahan sampai diputuskan.
  if (canApprove(role, 'priceChange')) {
    pb.pos
      .filter((p) => priceChangePending(p) && isApproverTurn(role, p.priceChange, 'priceChange'))
      .forEach((p) => add({ id: `pc-${p.id}`, title: `Setujui ubah harga (${approvalState(p.priceChange, 'priceChange').done.length + 1}/${approvalState(p.priceChange, 'priceChange').total})`, sub: p.number, cta: 'Tinjau', to: { name: 'po', id: p.id }, since: p.priceChange.at, limit: SLA.bapp }));
  }
  // FPB/BAPP yang ditolak kembali ke pencatatnya untuk diajukan ulang atau dibatalkan.
  pb.receipts
    .filter((x) => x.status === 'ditolak' && canCreate(role, receiptDoc(receiptKind(x) === 'bapp')))
    .forEach((x) => add({ id: `rt-${x.id}`, title: `${receiptName(x)} ditolak`, sub: x.number, cta: 'Buka', to: { name: 'receipt', id: x.id }, since: x.rejectedAt?.slice(0, 10) ?? x.date, limit: SLA.returned }));
  if (canCreate(role, 'fppbj')) {
    pb.fppbj.filter((f) => f.status === 'dikembalikan').forEach((f) => add({ id: `k-${f.id}`, title: 'Permintaan dikembalikan', sub: f.number, cta: 'Buka', to: { name: 'fppbj', id: f.id }, since: f.returnedAt ?? f.date, limit: SLA.returned }));
    pb.fppbj.filter((f) => f.status === 'draft').forEach((f) => add({ id: `dr-${f.id}`, title: 'Draf permintaan belum diajukan', sub: f.number, cta: 'Buka', to: { name: 'fppbj', id: f.id }, since: f.date, limit: SLA.draft }));
  }
  // Merah (berlarut) paling atas, lalu oranye, lalu yang paling lama menggantung. Tugas tanpa
  // batas waktu (belum punya acuan tanggal) ditaruh paling bawah tanpa mengubah urutan aslinya.
  const rank = { stale: 2, warn: 1, ok: 0 };
  return out
    .map((a, i) => ({ ...a, ...taskAge(a), seq: i }))
    .sort((x, y) => rank[y.level] - rank[x.level] || (y.late ?? -Infinity) - (x.late ?? -Infinity) || x.seq - y.seq);
}

// Pipeline: jumlah dokumen yang masih berjalan per tahap.
// Alur dokumen yang masih berjalan. Tiap tahap menghitung satu keadaan saja, jadi satu dokumen
// tidak terhitung di dua kotak: permintaan tanpa PO → PO yang masih menunggu barang/jasa →
// FPB/BAPP (atau PO tanpa serah terima) yang belum difaktur → faktur yang belum diajukan bayar →
// Payment Request yang sedang diproses. Draf belum masuk alur.
export function pipeline(pb, has = every) {
  const r = readiness(pb);
  const unbilled = pb.receipts.filter((x) => has(x) && receiptConfirmed(x) && uninvoicedLines(x, pb.invoices).length > 0);
  return [
    { key: 'fppbj', label: 'Permintaan', hint: 'belum jadi PO', tab: 'fppbj', count: pb.fppbj.filter((f) => has(f) && ['diajukan', 'diverifikasi', 'dalam_pengadaan', 'dikembalikan'].includes(f.status) && !pb.pos.some((p) => p.fppbjId === f.id)).length },
    { key: 'po', label: 'Menunggu barang/jasa', hint: 'PO/SPK belum diterima penuh', tab: 'orders', count: r.receipt.filter(has).length },
    { key: 'receipt', label: 'Menunggu faktur', hint: 'FPB/BAPP & PO belum ditagih', tab: 'receipts', count: unbilled.length + r.invoicePo.filter((p) => has(p) && !poHasReceipt(p)).length },
    { key: 'invoice', label: 'Faktur belum diajukan', hint: 'belum masuk Payment Request', tab: 'bills', count: r.prPay.filter(has).length },
    { key: 'pay', label: 'Pembayaran diproses', hint: 'Payment Request berjalan', tab: 'payments', count: pb.prs.filter((p) => has(p) && ['diajukan', 'disetujui', 'diproses'].includes(p.status)).length },
  ];
}

// Barang/jasa sudah diterima tapi fakturnya belum dicatat (akun Belum Ditagih). Nilainya dari
// jurnal penerimaan tiap baris, sebanding dengan qty yang belum difaktur, ditambah penyesuaian
// harga yang sudah dijurnal untuk baris itu.
export function unbilled(pb, ctx, has = every) {
  const docs = pb.receipts.filter((x) => has(x) && uninvoicedLines(x, pb.invoices).length > 0);
  const lineValue = (x, { open, ...l }) => {
    const kredit = receiptJournal({ ...x, lines: [l] }, pb, ctx)
      .filter((j) => j.account === AKUN.belumDitagih)
      .reduce((n, j) => n + j.credit - j.debit, 0);
    return (kredit / l.qty + receiptPriceAdj(l)) * open;
  };
  return {
    value: Math.round(docs.reduce((n, x) => n + uninvoicedLines(x, pb.invoices).reduce((m, l) => m + lineValue(x, l), 0), 0)),
    count: docs.length,
  };
}

// Sisa uang muka satu faktur uang muka: DPP-nya dikurangi yang sudah dipotong atau dipakai faktur
// lain di pesanan yang sama.
function advanceLeft(inv, pb) {
  const po = pb.posById[inv.poId];
  if (!po) return invDpp(inv);
  const used = liveInvoices(pb.invoices)
    .filter((i) => !isPendingExpense(i))
    .reduce((n, i) => n + invDpDeduct(i, [po], pb.prs, pb.invoices) + dpAmortization(i, [po], pb.prs, pb.invoices).reduce((m, a) => m + a.amount, 0), 0);
  return Math.max(invDpp(inv) - used, 0);
}

// Uang muka yang sudah ditagih vendor tapi belum dipotong ke faktur pelunasan, kredit retur yang
// belum terpakai, dan refund yang belum diterima: hak kita atas vendor.
export function vendorClaims(pb, has = every) {
  const open = pb.returns.filter(has).map((x) => ({ ret: x, state: returnState(x, pb.calc) })).filter((x) => x.state !== 'selesai');
  return {
    dp: liveInvoices(pb.invoices).filter((i) => isDpInvoice(i) && has(i)).reduce((n, i) => n + advanceLeft(i, pb), 0),
    kredit: open.reduce((n, x) => n + returnCreditLeft(x.ret, pb.calc), 0),
    refund: open.filter((x) => x.state === 'menunggu_refund').reduce((n, x) => n + returnGross(x.ret, pb.invoices), 0),
    openReturns: open,
  };
}

// Hutang usaha per vendor, terbesar di atas.
export function debtByVendor(pb, has = every) {
  const map = {};
  for (const i of pb.invoices.filter(has)) {
    const bal = invTotals(i, pb.calc).balance;
    if (bal <= 0) continue;
    map[i.vendorId] = map[i.vendorId] ?? { id: i.vendorId, name: pb.vendorsById[i.vendorId]?.name ?? 'Vendor', value: 0, count: 0 };
    map[i.vendorId].value += bal;
    map[i.vendorId].count += 1;
  }
  return Object.values(map).sort((a, b) => b.value - a.value);
}

// Nilai pembelian (DPP faktur, tanpa faktur uang muka dan pelepasan retensi) pada satu periode.
export function purchasesIn(pb, has) {
  return liveInvoices(pb.invoices)
    .filter((i) => !isExpense(i) && !isDpInvoice(i) && !isRetentionRelease(i) && !i.opening && has(i))
    .reduce((n, i) => n + invTotals(i, pb.calc).dpp, 0);
}

// Faktur yang jatuh tempo dalam n hari ke depan (belum lewat), untuk rencana kas.
export function dueSoon(pb, n = 7, has = every) {
  const until = addDays(TODAY, n);
  return pb.invoices
    .filter(has)
    .map((i) => ({ i, bal: invTotals(i, pb.calc).balance }))
    .filter((x) => x.bal > 0 && x.i.dueDate >= TODAY && x.i.dueDate <= until)
    .sort((a, b) => a.i.dueDate.localeCompare(b.i.dueDate));
}

// Permintaan yang masih berjalan menurut jalurnya. Vendor tunggal disimpan sebagai route
// 'bidding' + single.on, jadi bidding murni = route bidding tanpa single.on.
export function procurementMix(pb, has = every) {
  const aktif = pb.fppbj.filter((f) => has(f) && ['diajukan', 'diverifikasi', 'dalam_pengadaan', 'dikembalikan'].includes(f.status) && !pb.pos.some((p) => p.fppbjId === f.id));
  return {
    aktif: aktif.length,
    bidding: aktif.filter((f) => f.route === 'bidding' && !f.single?.on).length,
    single: aktif.filter((f) => f.single?.on).length,
    belumJalur: aktif.filter((f) => !f.route && !f.single?.on).length,
    late: aktif.filter((f) => f.neededBy && f.neededBy < TODAY).sort((a, b) => a.neededBy.localeCompare(b.neededBy)),
  };
}

export { receiptsOf };

// Menu sidebar tempat tiap tugas "Perlu tindakan" dikerjakan. Dipetakan dari awalan id
// tugas di actionsFor, supaya badge angka di sidebar menunjuk ke daftar yang benar.
const ACTION_MENU = {
  v: 'fppbj', j: 'fppbj', p: 'fppbj', g: 'fppbj', ap: 'fppbj', k: 'fppbj', dr: 'fppbj',
  s: 'orders', d: 'orders', dw: 'orders', rl: 'orders', rb: 'orders',
  r: 'receipts', ba: 'receipts', rt: 'receipts',
  f: 'bills', fo: 'bills', b: 'bills',
  ar: 'payments', fp: 'payments', av: 'payments', iv: 'payments', pv: 'payments',
  xv: 'expenses', xk: 'expenses', xc: 'expenses', xp: 'expenses',
};
// Dokumen yang dikerjakan satu tugas; id tugas = awalan + id dokumennya.
const DOC_KINDS = ['fppbj', 'pos', 'receipts', 'invoices', 'prs', 'vouchers'];
export function actionsInPeriod(actions, pb, has) {
  const ids = new Set(DOC_KINDS.flatMap((k) => pb[k].filter(has).map((d) => d.id)));
  return actions.filter((a) => ids.has(a.id.slice(a.id.indexOf('-') + 1)));
}
// Tugas "Perlu tindakan" peran ini yang dikerjakan di satu menu (urutannya sama dengan Ringkasan).
export const actionsForMenu = (role, pb, menu) => actionsFor(role, pb).filter((a) => ACTION_MENU[a.id.split('-')[0]] === menu);
// Jumlah tugas peran ini per menu Pembelian: { fppbj: 2, receipts: 1, ... }.
export function actionCountsByMenu(role, pb) {
  const out = {};
  for (const a of actionsFor(role, pb)) {
    const m = ACTION_MENU[a.id.split('-')[0]];
    if (m) out[m] = (out[m] ?? 0) + 1;
  }
  return out;
}
