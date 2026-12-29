// Stok Awal: jumlah dan harga barang yang sudah ada di gudang sebelum aplikasi dipakai.
//
// Satu dokumen = satu gudang dan satu tanggal. Stok baru bertambah setelah disetujui, lewat
// mutasi `opening` yang berjurnal Persediaan pada Ekuitas Saldo Awal (lihat journal.js).
// Aturannya ditulis sekali di sini dan dipakai form, impor Excel, dan persetujuan.
import { CLOSED_BEFORE, periodLocked } from '@/pages/Penjualan/data.js';
import { formatDate } from '@/pages/Pembelian/utils.js';
import { isPublished, openingOf } from '@/pages/SaldoAwal/opening.js';
import { customNumber } from '@/lib/documentNumber.js';
import { buildMove, canIssue } from './stock.js';
import { frozenMessage } from './opname.js';
import { AKUN } from './journal.js';

export const SOURCE = 'stock_opening';
const number = new Intl.NumberFormat('id-ID');

/** Tanggal bawaan: tanggal konversi di menu Saldo Awal bila masih terbuka, selain itu hari ini. */
export function defaultOpeningDate(journals, today) {
  const journal = openingOf(journals);
  return isPublished(journal) && !periodLocked(journal.date) && journal.date <= today ? journal.date : today;
}

export const openingDateError = (date, today) =>
  (!date && 'Tanggal wajib diisi') ||
  (periodLocked(date) && `Tanggal paling awal ${formatDate(CLOSED_BEFORE)}, karena bulan sebelumnya sudah ditutup`) ||
  (date > today && 'Tanggal tidak boleh melewati hari ini') ||
  null;

/**
 * Alasan satu produk tidak bisa diberi stok awal di gudang dan tanggal ini, atau null.
 * `skipId`: dokumen yang sedang diperiksa sendiri (saat disetujui).
 */
export function openingConflict({ productId, warehouseId, date }, { moves, openings, opnames }, skipId) {
  const waiting = openings.find(
    (d) => d.id !== skipId && d.status === 'menunggu' && d.warehouseId === warehouseId && d.lines.some((l) => l.productId === productId),
  );
  if (waiting) return `Sudah diajukan di ${waiting.no}`;

  // Dokumen yang sudah dibatalkan dianggap tidak pernah ada, supaya bisa dibuat ulang.
  const cancelled = new Set(moves.filter((m) => m.type === 'opening' && m.reversalOfId).map((m) => m.sourceId));
  const here = moves.filter(
    (m) => m.productId === productId && m.warehouseId === warehouseId && !(m.type === 'opening' && cancelled.has(m.sourceId)),
  );
  const done = here.find((m) => m.type === 'opening');
  if (done)
    return openings.some((d) => d.id === done.sourceId)
      ? `Sudah punya stok awal di ${done.sourceNo}. Kalau salah, batalkan dokumen itu, atau perbaiki lewat Stok Opname bila barangnya sudah dipakai`
      : `Sudah punya stok awal di ${done.sourceNo}. Perbaiki jumlahnya lewat Stok Opname`;

  const first = here.reduce((min, m) => (!min || m.date < min.date ? m : min), null);
  if (first && first.date <= date)
    return `Sudah ada transaksi ${first.sourceNo} tanggal ${formatDate(first.date)}. Pakai tanggal sebelum itu, atau Stok Opname`;

  // Opname tanpa selisih tidak membuat mutasi, padahal barangnya sudah dihitung.
  const counted = (opnames ?? []).find(
    (o) => o.warehouseId === warehouseId && o.status === 'posted' && o.date >= date && (o.lines ?? []).some((l) => l.productId === productId),
  );
  return counted ? `Sudah dihitung di opname ${counted.number}. Tambahkan lewat Stok Opname` : null;
}

/** Yang menghalangi persetujuan. Diperiksa ulang karena data bisa berubah selama menunggu. */
export function approveOpeningProblems(doc, data) {
  const warehouse = data.warehouses.find((w) => w.id === doc.warehouseId);
  if (warehouse?.status !== 'active') return [`${warehouse?.name ?? 'Gudang'} sudah tidak aktif`];
  const general = [openingDateError(doc.date, data.today), frozenMessage(data.opnames, doc.warehouseId, warehouse.name)].filter(Boolean);
  return [
    ...general,
    ...doc.lines.flatMap((l) => {
      const p = data.products.find((x) => x.id === l.productId);
      const reason = p?.tracked
        ? openingConflict({ ...l, warehouseId: doc.warehouseId, date: doc.date }, data, doc.id)
        : 'Stoknya sudah tidak dilacak';
      return reason ? [`${p?.name ?? l.productId}: ${reason}`] : [];
    }),
  ];
}

/** Yang menghalangi pembatalan dokumen yang sudah disetujui: barangnya harus masih utuh. */
export function cancelOpeningProblems(doc, data) {
  if (doc.migration) return ['Stok dari migrasi nilainya sudah termasuk di Saldo Awal. Perbaiki jumlahnya lewat Stok Opname'];
  const name = data.warehouses.find((w) => w.id === doc.warehouseId)?.name ?? 'Gudang';
  const frozen = frozenMessage(data.opnames, doc.warehouseId, name);
  if (frozen) return [frozen];
  const date = reversalDate(doc, data.today);
  return doc.lines.flatMap((l) => {
    const cek = canIssue(data.moves, l.productId, doc.warehouseId, date, l.qty);
    if (cek.ok) return [];
    const p = data.products.find((x) => x.id === l.productId);
    return [`${p?.name ?? l.productId}: sisa ${number.format(Math.max(0, cek.available))} dari ${number.format(l.qty)}, sebagian sudah dipakai. Perbaiki jumlahnya lewat Stok Opname`];
  });
}

const reversalDate = (doc, today) => (periodLocked(doc.date) ? today : doc.date);

export const openingMoves = (doc, createdBy) =>
  doc.lines.map((l) =>
    buildMove({
      date: doc.date, type: 'opening', productId: l.productId, warehouseId: doc.warehouseId, qty: l.qty, unitCost: l.unitCost,
      sourceType: SOURCE, sourceId: doc.id, sourceNo: doc.no, createdBy,
    }),
  );

/** Pembalik tetap berjenis Saldo awal dan memakai harga aslinya, supaya jurnalnya saling menghapus. */
export const openingReversals = (doc, moves, today, createdBy) =>
  moves
    .filter((m) => m.sourceType === SOURCE && m.sourceId === doc.id && !m.reversalOfId)
    .map((m) => ({
      ...buildMove({
        date: reversalDate(doc, today), type: 'opening', productId: m.productId, warehouseId: m.warehouseId, qty: m.qtyIn, unitCost: m.unitCost,
        sourceType: SOURCE, sourceId: doc.id, sourceNo: doc.no, createdBy, reversalOfId: m.id,
      }),
      qtyIn: 0,
      qtyOut: m.qtyIn,
    }));

/** Nomor mengikuti bulan dokumen, melanjutkan nomor yang sudah dipakai di dokumen maupun mutasi. */
export function nextOpeningNo(date, openings, moves) {
  const custom = customNumber('stockOpening', openings);
  if (custom) return custom;
  const prefix = `SA/${date.slice(0, 4)}/${date.slice(5, 7)}/`;
  const last = [...openings.map((d) => d.no), ...moves.map((m) => m.sourceNo ?? '')]
    .filter((no) => no.startsWith(prefix))
    .reduce((max, no) => Math.max(max, Number(no.slice(prefix.length)) || 0), 0);
  return prefix + String(last + 1).padStart(4, '0');
}

export const openingTotal = (lines) => lines.reduce((n, l) => n + (Number(l.qty) || 0) * (Number(l.unitCost) || 0), 0);

/** Akun persediaan produk ini yang saldonya sudah diisi di menu Saldo Awal: nilainya bisa dobel. */
export function filledInSaldoAwal(journals, products) {
  const journal = openingOf(journals);
  if (!isPublished(journal)) return [];
  const used = new Set(products.map((p) => p?.inventoryAccount || AKUN.persediaan));
  return [...new Set(journal.lines.filter((l) => used.has(l.code) && (l.debit || l.credit)).map((l) => l.code))];
}
