import { computeCashFlow, cashAmount } from './cashFlow.js';
// Buku besar prototype: semua jurnal otomatis dari modul transaksi dikumpulkan di satu tempat,
// lalu dipakai laporan (Neraca, nanti Laba Rugi / Buku Besar).
//
// Jurnalnya tetap dibentuk oleh modul masing-masing — fungsi yang sama dengan yang tampil di
// kartu "Jurnal" tiap dokumen — supaya angka di laporan tidak pernah berbeda dengan angka di
// dokumennya. Modul ini hanya menyeragamkan bentuknya dan menjaga satu jurnal tidak terhitung dua kali.
import { accounts, fromAccounts } from '@/pages/DaftarAkun/accounts.js';
import { moveJournal } from '@/pages/Gudang/journal.js';
import { formatHash as gudangHash } from '@/pages/Gudang/routes.js';
import { listMoves, MOVE_TYPE } from '@/pages/Gudang/stock.js';
import { invoiceJournal as pbInvoiceJournal, invoiceReversal, priceAdjustJournals, receiptJournal, refundJournal, returnJournal, voucherJournal } from '@/pages/Pembelian/journal.js';
import { formatHash as pembelianHash } from '@/pages/Pembelian/routes.js';
import { isDpInvoice, isExpense, isPendingExpense, receiptConfirmed } from '@/pages/Pembelian/utils.js';
import { netTaxRate, taxRate, lineAmount } from '@/pages/Penjualan/utils.js';
import { deductPart } from '@/pages/Penjualan/returns.js';
import { productAccounts, saleJournals } from '@/pages/Penjualan/journal.js';
import { asetLedger } from '@/pages/Aset/calc.js';
import { formatHash as asetHash } from '@/pages/Aset/routes.js';
import { formatHash as penjualanHash } from '@/pages/Penjualan/routes.js';
import { cleanTags } from '@/lib/tags.js';
import { bookable, migratedEntries } from '@/pages/SaldoAwal/migrated.js';
import { JOURNAL_KIND } from '@/pages/KasBank/journals.js';

export const accountsByCode = fromAccounts(() => Object.fromEntries(accounts.map((a) => [a.code, a])));

// Satu bentuk baris: { code, debit, credit, memo }. Modul memberi nama field yang berbeda-beda.
const norm = (l) => ({
  code: l.code ?? l.account ?? null,
  name: l.name,
  ...(l.sourceCode ? { sourceCode: l.sourceCode } : {}),
  ...(l.sourceWeights ? { sourceWeights: l.sourceWeights } : {}),
  debit: cashAmount(l.debit || 0),
  credit: cashAmount(l.credit || 0),
  memo: l.memo ?? l.note ?? null,
  // Bagian baris ini yang membayar pembelian aset tetap (hanya di pelunasan PV), untuk Arus Kas.
  ...(l.invest ? { invest: cashAmount(l.invest) } : {}),
});
const entry = (e) => ({ ...e, date: (e.date ?? '').slice(0, 10), lines: e.lines.map(norm).filter((l) => l.debit || l.credit) });

// Beberapa produk dapat memakai piutang yang sama. Simpan bobot per sumber
// untuk arus kas tanpa memecah atau mengganti baris jurnal pelunasan.
function receiptSources(sale, returns, payment, line) {
  if (!line.credit) return line;
  const weights = new Map();
  const priorReturns = returns.filter((r) =>
    r.invoiceId === sale.id && !r.draft && !r.cancelledAt && r.date < payment.date && deductPart(r) > 0
  );
  sale.items.forEach((item, index) => {
    const { receivable, revenue } = productAccounts(item.productId);
    if (receivable !== line.code) return;
    const returned = priorReturns.reduce((total, r) =>
      total + r.lines.reduce((n, l) => n + (l.index === index ? Number(l.qty) : 0), 0), 0);
    const qty = Math.max(0, Number(item.qty) - returned);
    // Diskon faktur proporsional tidak mengubah perbandingan antaritem.
    const base = lineAmount({ ...item, qty }) / (sale.taxInclusive ? 1 + taxRate(item.tax) : 1);
    const value = base * (1 + netTaxRate(item.tax));
    if (value > 0) weights.set(revenue, (weights.get(revenue) || 0) + value);
  });
  if (!weights.size) return line;
  if (weights.size === 1) return { ...line, sourceCode: weights.keys().next().value };
  return { ...line, sourceWeights: Object.fromEntries(weights) };
}

// Tag jurnal mengikuti dokumen sumbernya. Dokumen yang menyelesaikan beberapa faktur sekaligus
// (penerimaan, PV) hanya membawa tag yang dimiliki semua fakturnya, supaya nilai faktur lain tidak
// ikut terhitung di tag itu.
const tagKey = (t) => t.toLocaleLowerCase('id-ID');
function sharedTags(invoices) {
  const [first, ...rest] = invoices;
  return (first?.tags ?? []).filter((t) => rest.every((i) => (i.tags ?? []).some((x) => tagKey(x) === tagKey(t))));
}

function penjualanEntries({ sales = [], salesReturns = [], contactsById }) {
  return sales.flatMap((sale) =>
    saleJournals(sale, salesReturns).map((j) => {
      const retur = j.id.startsWith('ret');
      const ret = retur ? salesReturns.find((r) => j.id.endsWith(r.id)) : null;
      const payment = j.id.match(/^(?:void-)?pay-.*-(\d+)$/);
      return entry({
        id: `pj-${j.id}`,
        tags: payment ? sale.payments[payment[1]]?.tags : sale.tags,
        module: 'Penjualan',
        party: contactsById?.[sale.customerId]?.displayName,
        date: j.date,
        title: j.title,
        ref: retur ? ret?.number ?? sale.number : sale.number,
        href: retur && ret ? penjualanHash({ name: 'return', id: ret.id }) : penjualanHash({ name: 'invoice', id: sale.id }),
        lines: j.id.startsWith('pay-')
          ? j.lines.map((line) => receiptSources(sale, salesReturns, j, line))
          : j.lines,
      });
    }),
  );
}

// Bentuk `pb` yang dibutuhkan fungsi jurnal Pembelian (sama dengan usePb, tanpa hook).
function pbContext(pb) {
  const byId = (list = []) => Object.fromEntries(list.map((d) => [d.id, d]));
  return {
    ...pb,
    vendorsById: byId([...(pb.invoices ?? []).map((i) => i.recipientSnapshot).filter(Boolean), ...(pb.vendors ?? [])]),
    posById: byId(pb.pos),
    receiptsById: byId(pb.receipts),
    invoicesById: byId(pb.invoices),
    prsById: byId(pb.prs),
  };
}

function pembelianEntries(rawPb, ctx) {
  if (!rawPb) return { list: [], receiptIds: new Set(), returnIds: new Set() };
  const pb = pbContext(rawPb);
  const receiptIds = new Set();
  const list = [];
  const billing = new Map();
  (pb.invoices ?? []).filter((i) => !i.cancelled).forEach((i) =>
    new Set((i.lines ?? []).map((l) => l.receiptId).filter(Boolean)).forEach((id) => billing.set(id, [...(billing.get(id) ?? []), i])));
  (pb.receipts ?? []).filter(receiptConfirmed).forEach((r) => {
    receiptIds.add(r.id);
    const tags = sharedTags(billing.get(r.id) ?? []);
    list.push(entry({
      id: `pb-rc-${r.id}`,
      tags,
      module: 'Pembelian',
      date: r.journalDate || r.date,
      title: r.kind === 'jasa' ? 'Penerimaan jasa' : 'Penerimaan barang',
      ref: r.number,
      href: pembelianHash({ name: 'receipt', id: r.id }),
      lines: receiptJournal(r, pb, ctx),
    }));
    // Penyesuaian harga sesudah penerimaan (ubah harga PO disetujui): jurnal terpisah
    // bertanggal approval, merujuk penerimaannya.
    priceAdjustJournals(r, pb, ctx).forEach((g, i) => {
      list.push(entry({
        id: `pb-adj-${r.id}-${i}`,
        tags,
        module: 'Pembelian',
        date: g.date,
        title: 'Penyesuaian harga penerimaan',
        ref: `${r.number} · ${g.ref}`,
        href: pembelianHash({ name: 'receipt', id: r.id }),
        lines: g.lines,
      }));
    });
  });
  // Faktur yang dibatalkan tetap dijurnal di tanggalnya, lalu dibalik di tanggal pembatalan,
  // supaya laporan periode sebelum pembatalan tidak berubah. Faktur batal lama yang tidak
  // menyimpan tanggal pembatalannya tidak bisa ditempatkan, jadi keduanya tidak ikut.
  // Biaya yang belum disetujui belum berjurnal; biaya yang ditolak tidak pernah berjurnal.
  // Tagihan dari aplikasi lama dibukukan lewat Saldo Awal (SaldoAwal/migrated.js).
  (pb.invoices ?? []).filter((i) => (!i.cancelled || i.cancelledAt) && !isPendingExpense(i) && !i.opening).forEach((inv) => {
    list.push(entry({
      id: `pb-inv-${inv.id}`,
      tags: inv.tags,
      module: 'Pembelian',
      date: inv.date,
      title: isExpense(inv) ? 'Biaya' : isDpInvoice(inv) ? 'Faktur uang muka' : 'Faktur pembelian',
      ref: inv.number,
      party: pb.vendorsById[inv.vendorId]?.name,
      href: pembelianHash({ name: isExpense(inv) ? 'expense' : 'invoice', id: inv.id }),
      lines: pbInvoiceJournal(inv, pb, ctx),
    }));
    if (inv.cancelled) {
      list.push(entry({
        id: `pb-invx-${inv.id}`,
        tags: inv.tags,
        module: 'Pembelian',
        date: inv.cancelledAt,
        title: isExpense(inv) ? 'Pembatalan biaya' : 'Pembatalan faktur',
        ref: inv.number,
        href: pembelianHash({ name: isExpense(inv) ? 'expense' : 'invoice', id: inv.id }),
        lines: invoiceReversal(inv, pb, ctx),
      }));
    }
  });
  // Retur pembelian: satu jurnal per dokumen retur, termasuk barang yang tidak dilacak stoknya.
  // Mutasi retur di Gudang tidak dihitung lagi (lihat gudangEntries).
  const returnIds = new Set();
  (pb.returns ?? []).forEach((ret) => {
    returnIds.add(ret.id);
    const lines = returnJournal(ret, pb, ctx);
    if (!lines.length) return;
    const { tags } = pb.invoicesById[ret.invoiceId] ?? {};
    list.push(entry({
      id: `pb-rt-${ret.id}`,
      tags,
      module: 'Pembelian',
      date: ret.date,
      title: 'Retur pembelian',
      ref: ret.number,
      href: pembelianHash({ name: 'return', id: ret.id }),
      lines,
    }));
    const refund = refundJournal(ret, pb);
    if (refund.length) {
      list.push(entry({
        id: `pb-rf-${ret.id}`,
        tags,
        module: 'Pembelian',
        date: ret.refund.date,
        title: 'Refund retur pembelian',
        ref: ret.number,
        href: pembelianHash({ name: 'return', id: ret.id }),
        lines: refund,
      }));
    }
  });
  // PV baru berjurnal saat pembayarannya dicatat; voucherJournal mengembalikan [] sebelum itu.
  // Baris pelunasan faktur ditandai bagian asetnya, supaya Arus Kas bisa memisahkan pembayaran
  // aset tetap (investasi) dari pembayaran pemasok biasa (operasi).
  const invByNumber = Object.fromEntries((pb.invoices ?? []).map((i) => [i.number, i]));
  const shares = new Map();
  const shareOf = (inv) => {
    if (!shares.has(inv.id)) shares.set(inv.id, investShare(inv, pb, ctx));
    return shares.get(inv.id);
  };
  (pb.vouchers ?? []).forEach((v) => {
    const lines = voucherJournal(v, pb).map((l) => {
      const inv = l.debit && invByNumber[(l.memo ?? '').match(/^Pelunasan (\S+)$/)?.[1]];
      const {share, account} = inv ? shareOf(inv) : {share:0};
      const sourceCode = account;
      return { ...l, sourceCode, invest: l.debit * share };
    });
    if (!lines.length) return;
    const request = pb.prsById[v.prIds?.[0]];
    list.push(entry({
      id: `pb-pv-${v.id}`,
      tags: sharedTags(lines.map((l) => l.debit && invByNumber[(l.memo ?? '').match(/^(?:Pelunasan|Uang muka) (\S+)$/)?.[1]]).filter(Boolean)),
      module: 'Pembelian',
      date: v.journalPostedAt || v.paidAt || v.date,
      title: request?.kind === 'refund' ? 'Refund kredit pelanggan' : 'Pembayaran vendor',
      party: request?.recipientSnapshot?.name ?? pb.vendorsById[v.vendorId]?.name,
      ref: v.number,
      href: pembelianHash({ name: 'voucher', id: v.id }),
      lines,
    }));
  });
  return { list, receiptIds, returnIds };
}

// Porsi faktur (0–1) yang berasal dari penerimaan aset tetap / aset lainnya: nilai DPP baris
// faktur yang penerimaannya didebit ke akun aset, dibagi DPP seluruh baris. PPN ikut proporsional.
// Faktur uang muka dan pelepasan retensi dianggap pembayaran pemasok biasa.
const INVEST_CATS = ['Aktiva Tetap', 'Aktiva Lainnya'];
function investShare(inv, pb, ctx) {
  if (isDpInvoice(inv) || !inv.lines?.length) return {share:0};
  const sources = new Set();
  let all = 0;
  let aset = 0;
  for (const l of inv.lines) {
    const dpp = (l.qty ?? 0) * (l.price ?? 0);
    all += dpp;
    const receipt = l.receiptId ? pb.receiptsById?.[l.receiptId] : null;
    const rl = receipt?.lines.find((x) => x.itemId === l.itemId);
    if (!rl) {
      sources.add(l.account);
      if (INVEST_CATS.includes(accountsByCode[l.account]?.category)) aset += dpp;
      continue;
    }
    const debit = receiptJournal({ ...receipt, lines: [rl] }, pb, ctx).filter((x) => x.debit > 0);
    sources.add(debit[0]?.code ?? debit[0]?.account);
    if (debit.some((x) => INVEST_CATS.includes(accountsByCode[x.code ?? x.account]?.category))) aset += dpp;
  }
  return {share: all > 0 ? aset / all : 0, account: sources.size === 1 ? [...sources][0] : null};
}

// Mutasi stok. Penerimaan barang dan retur pembelian yang sudah dijurnal lewat dokumennya di
// Pembelian tidak dihitung lagi di sini: jurnal itu memakai mutasi yang sama (lihat Pembelian/journal.js).
function gudangEntries({ products = [] }, pricedMoves, skipReceipts, skipReturns) {
  const byId = Object.fromEntries(products.map((p) => [p.id, p]));
  return pricedMoves
    .filter((m) => !(m.type === 'receipt' && skipReceipts.has(m.sourceId)))
    .filter((m) => !(m.type === 'purchase_return' && skipReturns.has(m.sourceId)))
    .filter((m) => !m.migration) // lihat SaldoAwal/migrated.js
    .map((m) => entry({
      id: `gd-${m.id}`,
      module: 'Gudang',
      ...(m.type === 'opening' ? { opening: true } : {}),
      date: m.date,
      title: MOVE_TYPE[m.type]?.label ?? m.type,
      ref: m.sourceNo,
      href: gudangHash({ name: 'journal', moveId: m.id }),
      lines: moveJournal(m, byId[m.productId], m.amount, { residual: m.residual }),
    }))
    .filter((e) => e.lines.length);
}

// Jurnal yang dicatat langsung: Transaksi Jurnal manual, Kas & Bank, dan saldo awal.
// `opening`: saldo awal bukan transaksi, jadi di Arus Kas ia menjadi kas awal, bukan setoran.
function manualEntries(journals = []) {
  return journals
    .filter((j) => !j.voidedAt)
    .map((j) => entry({
      id: `ju-${j.id}`,
      tags: j.tags,
      module: JOURNAL_KIND[j.kind]?.module ?? 'Jurnal Umum',
      date: j.date,
      title: j.memo ? `${JOURNAL_KIND[j.kind]?.label ?? 'Transaksi jurnal'} · ${j.memo}` : JOURNAL_KIND[j.kind]?.label ?? 'Transaksi jurnal',
      ref: j.number,
      href: null,
      manual: true,
      equityAction: j.equityAction,
      closing: j.closing,
      memo: j.memo,
      reference: j.reference,
      ...(j.kind === 'saldo-awal' ? { opening: true } : {}),
      lines: j.lines,
    }));
}

export function buildLedger(data) {
  if (data.postedLedger) return data.postedLedger;

  const pricedMoves = listMoves(data.stockMoves ?? []);
  const ctx = { stockMoves: data.stockMoves, products: data.products, pricedMoves };
  const pb = pembelianEntries(data.pb, ctx);
  const aset = asetLedger(data.aset, asetHash).map(entry);
  const list = [...manualEntries(bookable(data.journals)), ...migratedEntries(data, pricedMoves).map(entry), ...penjualanEntries(data), ...pb.list, ...gudangEntries(data, pricedMoves, pb.receiptIds, pb.returnIds), ...aset]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  // Nomor jurnal ("Jurnal Transaksi #17001") berurutan menurut tanggal jurnal, seperti nomor urut
  // di aplikasi produksi. Tautan memakai `id` (tetap), bukan nomor ini, karena dokumen bertanggal
  // mundur menggeser urutannya.
  return list.map((e, i) => ({ ...e, tags: cleanTags(e.tags), no: JOURNAL_NO_START + i, journalHref: journalPage(e) }));
}

const JOURNAL_NO_START = 17001;
// Halaman detail jurnal: modul yang punya halaman Jurnal Transaksi sendiri membukanya di sana,
// selebihnya (Penjualan) di halaman jurnal Daftar Akun. Bentuk halamannya sama (JournalView).
function journalPage(e) {
  const pb = e.id.match(/^pb-(rc|inv|pv)-(.+)$/);
  if (pb) return pembelianHash({ name: 'journal', kind: { rc: 'receipt', inv: 'invoice', pv: 'pv' }[pb[1]], id: pb[2] });
  if (e.id.startsWith('gd-')) return gudangHash({ name: 'journal', moveId: e.id.slice(3) });
  return `#daftar-akun/jurnal/${encodeURIComponent(e.id)}`;
}

// --- Neraca -------------------------------------------------------------------------------------
// Pemetaan kategori akun (Daftar Akun) ke pos neraca. Kategori laba rugi tidak tampil per akun:
// selisihnya masuk Ekuitas sebagai Laba Tahun Berjalan (tahun ini) dan Laba Ditahan (tahun lalu).
export const BS_SECTIONS = [
  {
    key: 'aset',
    label: 'Aset (Aktiva)',
    sign: 1,
    groups: [
      { key: 'lancar', label: 'Aset Lancar', cats: ['Kas & Bank', 'Akun Piutang', 'Persediaan', 'Aktiva Lancar Lainnya'] },
      { key: 'tidakLancar', label: 'Aset Tidak Lancar', cats: ['Aktiva Tetap', 'Aktiva Lainnya'] },
      { key: 'penyusutan', label: 'Akumulasi Penyusutan', cats: ['Depresiasi & Amortisasi'] },
    ],
  },
  {
    key: 'liabilitas',
    label: 'Liabilitas (Kewajiban)',
    sign: -1,
    groups: [
      { key: 'pendek', label: 'Jangka Pendek', cats: ['Akun Hutang', 'Kewajiban Lancar Lainnya', 'Cerukan Bank'] },
      { key: 'panjang', label: 'Jangka Panjang', cats: ['Kewajiban Jangka Panjang'] },
    ],
  },
  {
    key: 'ekuitas',
    label: 'Ekuitas (Modal)',
    sign: -1,
    groups: [{ key: 'modal', label: 'Ekuitas', cats: ['Ekuitas'] }],
  },
];
export const PL_CATS = ['Pendapatan', 'Harga Pokok Penjualan', 'Beban', 'Pendapatan Lainnya', 'Beban Lainnya'];
export const LABA_DITAHAN = '3-10002';
// Hanya rekening bank yang dapat berpindah ke pos cerukan.
export const OVERDRAFT_CAT = 'Cerukan Bank';

const groupOfCat = Object.fromEntries(
  BS_SECTIONS.flatMap((s) => s.groups.flatMap((g) => g.cats.map((c) => [c, { section: s, group: g }]))),
);

export function balanceSheet(ledger, asOf) {
  const yearStart = `${asOf.slice(0, 4)}-01-01`;
  const sums = new Map();
  let labaBerjalan = 0;
  let labaLalu = 0;
  let count = 0;
  const modules = {};
  for (const e of ledger) {
    if (!e.date || e.date > asOf) continue;
    count += 1;
    modules[e.module] = (modules[e.module] ?? 0) + 1;
    for (const l of e.lines) {
      const a = accountsByCode[l.code];
      if (a && PL_CATS.includes(a.category)) {
        const laba = l.credit - l.debit;
        if (e.date >= yearStart) labaBerjalan += laba;
        else labaLalu += laba;
        continue;
      }
      const key = l.code ?? `?${l.name}`;
      const cur = sums.get(key) ?? { code: l.code, name: a?.name ?? l.name ?? 'Akun tidak dikenal', category: a?.category ?? null, debit: 0, credit: 0, n: 0 };
      cur.debit += l.debit;
      cur.credit += l.credit;
      cur.n += 1;
      sums.set(key, cur);
    }
  }

  const rows = [...sums.values()].map((r) => (
    accountsByCode[r.code]?.isBank && cashAmount(r.debit - r.credit) < 0 ? { ...r, category: OVERDRAFT_CAT, overdraft: true } : r
  ));
  const unmapped = rows.filter((r) => !groupOfCat[r.category]).map((r) => ({ ...r, balance: r.debit - r.credit }));
  const sections = BS_SECTIONS.map((s) => {
    const groups = s.groups.map((g) => {
      let accts = rows
        .filter((r) => g.cats.includes(r.category))
        .map((r) => ({ ...r, balance: s.sign * (r.debit - r.credit) }));
      if (g.key === 'modal') {
        // Laba Ditahan = saldo akunnya + laba rugi tahun-tahun sebelumnya yang belum ditutup.
        const ld = accts.find((r) => r.code === LABA_DITAHAN);
        accts = accts.filter((r) => r.code !== LABA_DITAHAN);
        accts.push({ code: LABA_DITAHAN, name: accountsByCode[LABA_DITAHAN]?.name ?? 'Laba Ditahan', category: 'Ekuitas', balance: (ld?.balance ?? 0) + labaLalu, derived: !ld, n: ld?.n ?? 0, extra: labaLalu });
        accts.push({ code: null, name: 'Laba Tahun Berjalan', category: 'Ekuitas', balance: labaBerjalan, derived: true, n: 0 });
      }
      accts.sort((a, b) => (a.code ?? '9').localeCompare(b.code ?? '9'));
      return { ...g, accounts: accts, total: accts.reduce((n, r) => n + r.balance, 0) };
    });
    return { ...s, groups, total: groups.reduce((n, g) => n + g.total, 0) };
  });
  const by = Object.fromEntries(sections.map((s) => [s.key, s]));
  const g = (s, k) => by[s].groups.find((x) => x.key === k).total;
  const aset = by.aset.total;
  const liab = by.liabilitas.total;
  const ekuitas = by.ekuitas.total;
  return {
    asOf,
    sections,
    unmapped,
    labaBerjalan,
    labaLalu,
    negativeCash: rows.filter((r) => r.category === 'Kas & Bank' && cashAmount(r.debit - r.credit) < 0),
    overdrafts: rows.filter((r) => r.overdraft).map((r) => ({ code: r.code, name: r.name, balance: r.credit - r.debit })),
    count,
    modules,
    totals: {
      aset,
      asetLancar: g('aset', 'lancar'),
      asetTidakLancar: g('aset', 'tidakLancar'),
      penyusutan: g('aset', 'penyusutan'),
      liab,
      liabPendek: g('liabilitas', 'pendek'),
      liabPanjang: g('liabilitas', 'panjang'),
      ekuitas,
      selisih: aset - (liab + ekuitas),
    },
  };
}

// Mutasi satu akun sampai tanggal laporan, dengan saldo berjalan menurut sisi pos neracanya.
// `from` (opsional) membatasi ke satu rentang, dipakai Laba Rugi: mutasi sebelum `from` dilewati
// dan saldo berjalan mulai dari 0. Neraca tidak mengisinya, jadi tetap menjumlah sejak awal.
export function accountMutations(ledger, code, asOf, sign = 1, from = null) {
  let saldo = 0;
  const out = [];
  for (const e of ledger) {
    if (!e.date || e.date > asOf || (from && e.date < from)) continue;
    for (const l of e.lines) {
      if (l.code !== code) continue;
      saldo += sign * (l.debit - l.credit);
      out.push({ entry: e, line: l, saldo });
    }
  }
  return out;
}

// Rincian laba rugi per akun (untuk menjelaskan baris Laba Tahun Berjalan / Laba Ditahan).
export function profitBreakdown(ledger, from, to) {
  const map = new Map();
  for (const e of ledger) {
    if (!e.date || e.date > to || (from && e.date < from)) continue;
    for (const l of e.lines) {
      const a = accountsByCode[l.code];
      if (!a || !PL_CATS.includes(a.category)) continue;
      const cur = map.get(l.code) ?? { code: l.code, name: a.name, category: a.category, amount: 0 };
      cur.amount += l.credit - l.debit;
      map.set(l.code, cur);
    }
  }
  return [...map.values()].sort((a, b) => a.code.localeCompare(b.code));
}

// --- Laba Rugi ----------------------------------------------------------------------------------
// Satu seksi per kategori laba rugi. `normal` menentukan cara tampil: akun bersaldo normal kredit
// (pendapatan) tampil apa adanya, akun bersaldo normal debit (HPP, beban) dibalik tandanya, jadi
// "Beban gaji 5.000.000" dan bukan "(5.000.000)". Angka dalam kurung berarti saldo berlawanan.
export const PL_SECTIONS = [
  { key: 'pendapatan', label: 'Pendapatan usaha', cats: ['Pendapatan'], normal: 'credit' },
  { key: 'hpp', label: 'Harga pokok penjualan', cats: ['Harga Pokok Penjualan'], normal: 'debit' },
  { key: 'beban', label: 'Beban operasional', cats: ['Beban'], normal: 'debit' },
  { key: 'lainMasuk', label: 'Pendapatan lain-lain', cats: ['Pendapatan Lainnya'], normal: 'credit' },
  { key: 'lainKeluar', label: 'Beban lain-lain', cats: ['Beban Lainnya'], normal: 'debit' },
  { key: 'pajak', label: 'Beban pajak penghasilan', cats: ['Beban Lainnya'], normal: 'debit', codes: ['8-20002', '8-20003'] },
];
// Beban pajak penghasilan badan (PSAK 46): pajak kini dan pajak tangguhan. Di Daftar Akun keduanya
// sub-akun Beban Lainnya, tapi di laba rugi disajikan sesudah "Laba sebelum pajak", bukan di
// beban lain-lain. PPh final (8-20004) dan pajak lain bukan pajak penghasilan menurut PSAK 46,
// jadi tetap di beban.
export const INCOME_TAX_CODES = PL_SECTIONS.find((s) => s.key === 'pajak').codes;

export function closingAccounts(lines) {
  const target = (l) => l.code === LABA_DITAHAN || l.code === '3-10001';
  return lines.some(target) && lines.some((l) => !target(l)) &&
    lines.every((l) => target(l) || PL_CATS.includes(accountsByCode[l.code]?.category));
}

// Jurnal lama belum menyimpan jenis mutasi. Hanya terima judul penutup yang eksplisit.
export function isProfitClosing(e) {
  if (!closingAccounts(e.lines)) return false;
  if (e.equityAction) return e.equityAction === 'closing';
  if (e.closing != null) return e.closing === true;
  const title = (e.memo || e.title || '').replace(/^Transaksi jurnal\s*·\s*/i, '').trim();
  return /^(?:jurnal\s+)?(?:penutup(?:an)?|tutup buku|closing)\b/i.test(title) &&
    !/\b(koreksi|pembetulan|penyesuaian|revisi|pembatalan)\b/i.test(title);
}

// Neraca tetap membaca pemindahan ke laba ditahan. Laba Rugi menampilkan hasil sebelum penutupan.
export function incomeStatement(ledger, from, to, includeLine) {
  const activity = [];
  const modules = {};
  for (const e of ledger) {
    if (!e.date || e.date > to || (from && e.date < from) || isProfitClosing(e)) continue;
    const lines = e.lines.filter(l =>
      PL_CATS.includes(accountsByCode[l.code]?.category) && l.credit !== l.debit &&
      (!includeLine || includeLine(e, l)));
    if (!lines.length) continue;
    activity.push({ ...e, lines });
    const source = e.module || 'Jurnal Umum';
    modules[source] = (modules[source] ?? 0) + 1;
  }
  const count = activity.length;
  const rows = profitBreakdown(activity, from, to);
  const sections = PL_SECTIONS.map((s) => {
    const sign = s.normal === 'credit' ? 1 : -1;
    const accounts = rows
      .filter((r) => (s.codes ? s.codes.includes(r.code) : s.cats.includes(r.category) && !INCOME_TAX_CODES.includes(r.code)))
      .map((r) => ({ ...r, balance: sign * r.amount }));
    return { ...s, sign, accounts, total: accounts.reduce((n, a) => n + a.balance, 0) };
  });
  const t = Object.fromEntries(sections.map((s) => [s.key, s.total]));
  const labaKotor = t.pendapatan - t.hpp;
  const labaOperasional = labaKotor - t.beban;
  const labaSebelumPajak = labaOperasional + t.lainMasuk - t.lainKeluar;
  const labaBersih = labaSebelumPajak - t.pajak;
  const totalBeban = t.hpp + t.beban + t.lainKeluar + t.pajak;
  return {
    from,
    to,
    sections,
    count,
    modules,
    totals: { ...t, totalBeban, labaKotor, labaOperasional, labaSebelumPajak, labaBersih },
  };
}

// --- Neraca Saldo -------------------------------------------------------------------------------
// Urutan kategori mengikuti Daftar Akun (Kas & Bank … Beban Lainnya).
export const CATEGORY_ORDER = [...new Set(accounts.map((a) => a.category))];
const sideOf = (net) => (net >= 0 ? { debit: net, credit: 0 } : { debit: 0, credit: -net });

// Saldo awal, mutasi, dan saldo akhir setiap akun untuk satu rentang tanggal.
// Saldo awal = semua jurnal sebelum `from`. Akun laba rugi hanya membawa saldo sejak 1 Januari
// tahun `from`; laba rugi tahun-tahun sebelumnya belum ditutup, jadi dipindah ke saldo awal
// Laba Ditahan, sama seperti di Neraca. Saldo awal dan akhir ditulis bersih di satu sisi.
// `all` = tampilkan juga akun Daftar Akun yang tidak punya saldo maupun mutasi.
export function trialBalance(ledger, from, to, { all = false } = {}) {
  const yearStart = `${from.slice(0, 4)}-01-01`;
  const map = new Map();
  const get = (code, name) => {
    const key = code ?? `?${name}`;
    let r = map.get(key);
    if (!r) {
      const a = accountsByCode[code];
      r = { key, code, name: a?.name ?? name ?? 'Akun tidak dikenal', category: a?.category ?? null, open: 0, debit: 0, credit: 0, n: 0 };
      map.set(key, r);
    }
    return r;
  };
  let count = 0;
  const modules = {};
  for (const e of ledger) {
    if (!e.date || e.date > to) continue;
    const inRange = e.date >= from;
    if (inRange) {
      count += 1;
      modules[e.module] = (modules[e.module] ?? 0) + 1;
    }
    for (const l of e.lines) {
      const net = l.debit - l.credit;
      if (inRange) {
        const r = get(l.code, l.name);
        r.debit += l.debit;
        r.credit += l.credit;
        r.n += 1;
      } else if (PL_CATS.includes(accountsByCode[l.code]?.category) && e.date < yearStart) {
        get(LABA_DITAHAN, 'Laba Ditahan').open += net;
      } else {
        get(l.code, l.name).open += net;
      }
    }
  }
  if (all) accounts.forEach((a) => get(a.code, a.name));

  const rank = (c) => { const i = CATEGORY_ORDER.indexOf(c); return i < 0 ? CATEGORY_ORDER.length : i; };
  const rows = [...map.values()]
    .map((r) => {
      const close = r.open + r.debit - r.credit;
      const o = sideOf(r.open);
      const c = sideOf(close);
      return { ...r, close, openDebit: o.debit, openCredit: o.credit, closeDebit: c.debit, closeCredit: c.credit };
    })
    .sort((a, b) => rank(a.category) - rank(b.category) || String(a.code ?? '~').localeCompare(String(b.code ?? '~')));

  const sum = (list) => {
    const t = { openDebit: 0, openCredit: 0, debit: 0, credit: 0, closeDebit: 0, closeCredit: 0 };
    list.forEach((r) => { Object.keys(t).forEach((k) => { t[k] += r[k]; }); });
    return t;
  };
  const groups = [];
  rows.forEach((r) => {
    const label = r.category ?? 'Tanpa kategori';
    let g = groups[groups.length - 1];
    if (!g || g.label !== label) { g = { key: label, label, rows: [] }; groups.push(g); }
    g.rows.push(r);
  });
  groups.forEach((g) => Object.assign(g, sum(g.rows)));
  const totals = sum(rows);
  return {
    from,
    to,
    groups,
    totals,
    count,
    modules,
    selisih: {
      open: totals.openDebit - totals.openCredit,
      move: totals.debit - totals.credit,
      close: totals.closeDebit - totals.closeCredit,
    },
  };
}

// --- Detail akun --------------------------------------------------------------------------------
// Kode akun beserta seluruh sub-akunnya (akun induk menjumlah jurnal anak-anaknya).
export function accountFamily(code) {
  const out = [code];
  for (let i = 0; i < out.length; i += 1) accounts.forEach((a) => { if (a.parent === out[i]) out.push(a.code); });
  return out;
}

// Buku besar satu akun untuk satu rentang: saldo awal, baris mutasi dengan saldo berjalan, dan
// saldo akhir. Saldo mengikuti saldo normal akunnya (kredit untuk kewajiban, ekuitas, pendapatan).
// Akun laba rugi memulai saldo dari 1 Januari tahun `from`, sama seperti Neraca Saldo.
export function accountLedger(ledger, code, from, to) {
  const a = accountsByCode[code];
  const codes = new Set(accountFamily(code));
  const sign = a?.normal === 'kredit' ? -1 : 1;
  const yearStart = `${from.slice(0, 4)}-01-01`;
  const isPL = PL_CATS.includes(a?.category);
  let opening = 0;
  let debit = 0;
  let credit = 0;
  const rows = [];
  const entries = new Set();
  for (const e of ledger) {
    if (!e.date || e.date > to) continue;
    for (const l of e.lines) {
      if (!codes.has(l.code)) continue;
      if (e.date < from) {
        if (!isPL || e.date >= yearStart) opening += sign * (l.debit - l.credit);
        continue;
      }
      debit += l.debit;
      credit += l.credit;
      entries.add(e.id);
      rows.push({ entry: e, line: l });
    }
  }
  let saldo = opening;
  rows.forEach((r) => { saldo += sign * (r.line.debit - r.line.credit); r.saldo = saldo; });
  return { account: a, sign, opening, closing: saldo, debit, credit, rows, count: entries.size, family: codes.size };
}

// --- Buku Besar ---------------------------------------------------------------------------------
// Per akun (urut kategori dan kode, sama dengan Neraca Saldo): saldo awal, setiap baris jurnal di
// rentang tanggal dengan saldo berjalan, dan saldo akhir. Saldo ditulis menurut saldo normal akun
// (akun kredit seperti hutang dan pendapatan bertambah saat dikredit), sama dengan detail akun.
// Saldo awal dan akhir diambil dari trialBalance, jadi selalu sama dengan Neraca Saldo.
export function generalLedger(ledger, from, to) {
  const tb = trialBalance(ledger, from, to);
  const lines = new Map();
  for (const e of ledger) {
    if (!e.date || e.date < from || e.date > to) continue;
    e.lines.forEach((l) => {
      const key = l.code ?? `?${l.name}`;
      if (!lines.has(key)) lines.set(key, []);
      lines.get(key).push({ entry: e, line: l });
    });
  }
  const groups = tb.groups.map((g) => ({
    key: g.key,
    label: g.label,
    accounts: g.rows.map((r) => {
      const sign = accountsByCode[r.code]?.normal === 'kredit' ? -1 : 1;
      let saldo = sign * r.open;
      const rows = (lines.get(r.key) ?? []).map(({ entry, line }) => {
        saldo += sign * (line.debit - line.credit);
        return { entry, line, saldo };
      });
      return { key: r.key, code: r.code, name: r.name, category: r.category, sign, opening: sign * r.open, debit: r.debit, credit: r.credit, closing: sign * r.close, rows };
    }),
  }));
  return { from, to, groups, totals: { debit: tb.totals.debit, credit: tb.totals.credit }, count: tb.count, modules: tb.modules };
}

// --- Saldo Daftar Akun --------------------------------------------------------------------------
// Saldo setiap akun per `asOf`, menurut saldo normalnya (sama dengan saldo akhir di Neraca Saldo
// dan detail akun): akun neraca dari seluruh jurnal, akun laba rugi sejak 1 Januari, laba rugi
// tahun-tahun sebelumnya masuk Laba Ditahan. Akun induk menjumlah semua sub-akunnya.
export function accountBalances(ledger, asOf) {
  const tb = trialBalance(ledger, `${asOf.slice(0, 4)}-01-01`, asOf, { all: true });
  const close = {};
  tb.groups.forEach((g) => g.rows.forEach((r) => { if (r.code) close[r.code] = r.close; }));
  const out = {};
  accounts.forEach((a) => {
    const sign = a.normal === 'kredit' ? -1 : 1;
    const v = sign * accountFamily(a.code).reduce((n, c) => n + (close[c] ?? 0), 0);
    out[a.code] = Math.round(v * 100) / 100 || 0; // || 0: tanpa -0
  });
  return out;
}


export const isCashAccount = code => code !== '1-10099' && accountsByCode[code]?.category === 'Kas & Bank';
export function cashFlow(ledger,from,to,settings = {}) {
  return computeCashFlow(ledger,from,to,{accountsByCode,isCashAccount,PL_CATS,INCOME_TAX_CODES,settings});
}
export { CF_SECTIONS } from './cashFlow.js';
