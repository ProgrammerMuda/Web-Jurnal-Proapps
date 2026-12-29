// Store data prototype bersama (belum ada backend). Disimpan di memori selama app terbuka,
// sehingga perubahan di satu halaman (mis. kontak baru) langsung terlihat di halaman lain.
import { useToday } from './today.js';
import { demoOnly, isNewSite, siteKey } from './site.js';
import { moveSaved, saveSampleAnchor, shiftSample, shiftSince } from './sampleDates.js';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { seedContacts, seedGroups } from '@/pages/Kontak/data.js';
import { seedSales as salesWritten } from '@/pages/Penjualan/data.js';
import { seedOrders as ordersWritten } from '@/pages/Penjualan/orders.js';
import { seedQuotes as quotesWritten } from '@/pages/Penjualan/quotes.js';
import { loadCreditSales, saveCreditSales } from '@/pages/Penjualan/creditStorage.js';
import { seedReturns, withRefunds } from '@/pages/Penjualan/returns.js';
import { LATE_TERM_STARTERS, paymentTermsSeed } from '@/pages/Pembelian/paymentTerms.js';
import { warehouseLogsSeed, warehousesSeed } from '@/pages/Gudang/data.js';
import { defaultCompanySettings } from '@/pages/Pengaturan/settings.js';
import {
  stockMinimumsSeed,
  stockMovesSeed as movesWritten,
  stockTransfersSeed as transfersWritten,
} from '@/pages/Gudang/stock.js';
import { stockOpnamesSeed as opnamesWritten } from '@/pages/Gudang/opname.js';
import { assetsSeed as assetsWritten, basSeed as basWritten, defaultBaSettings } from '@/pages/Aset/data.js';
import { budgetsSeed } from '@/pages/Anggaran/seed.js';
import { syncNumberFormats } from './documentNumber.js';
import { journalsSeed as journalsWritten, equityExamples as equityWritten } from '@/pages/KasBank/journals.js';
import {
  productCategoriesSeed,
  productUnitsSeed,
  seedProducts,
  syncLegacyViews,
} from '@/pages/Produk/catalog.js';
import {
  fppbjSeed as fppbjWritten,
  invoicesSeed as invoicesWritten,
  posSeed as posWritten,
  prsSeed as prsWritten,
  receiptsSeed as receiptsWritten,
  returnsSeed as returnsWritten,
  seedAdditions as additionsWritten,
  vendorsSeed,
  vouchersSeed as vouchersWritten,
} from '@/pages/Pembelian/data.js';

const DataContext = createContext(null);

// Data contoh digeser ke bulan berjalan (lihat sampleDates.js). Setoran modal, saldo awal, stok awal,
// dan aset lama tetap di tanggalnya supaya laporan tahunannya tidak berubah.
const pbWritten = {
  fppbj: demoOnly(fppbjWritten), pos: demoOnly(posWritten), receipts: demoOnly(receiptsWritten), invoices: demoOnly(invoicesWritten),
  prs: demoOnly(prsWritten), returns: demoOnly(returnsWritten), vouchers: demoOnly(vouchersWritten),
};
const additions = isNewSite ? {} : additionsWritten;
const vendorsStart = demoOnly(vendorsSeed);
const { fppbj: fppbjSeed, pos: posSeed, receipts: receiptsSeed, invoices: invoicesSeed, prs: prsSeed, returns: returnsSeed, vouchers: vouchersSeed } = shiftSample(pbWritten);
const seedAdditions = shiftSample(additions);
// Dokumen tambahan ikut masuk data tersimpan saat halaman dimuat ulang, jadi ikut dikenali.
const samplePb = (today) => shiftSample(Object.fromEntries(Object.entries(pbWritten).map(([key, docs]) => {
  const have = new Set(docs.map((d) => d.id));
  return [key, [...docs, ...(additions[key] ?? []).filter((d) => !have.has(d.id))]];
})), today);
// Data Penjualan dibaca saat dipakai, bukan di sini: modulnya saling impor dengan store ini.
const sampleSales = (today) => ({ sales: shiftSample(demoOnly(salesWritten), today), salesReturns: demoOnly(seedReturns) });
const sampleJournals = shiftSince(demoOnly(journalsWritten), '2026-07-01');
const journalsSeed = sampleJournals();
const equityExamples = shiftSample(demoOnly(equityWritten));
const sampleStock = (today) => ({
  moves: shiftSince(demoOnly(movesWritten), '2026-07-01')(today),
  transfers: shiftSince(demoOnly(transfersWritten), '2026-07-01')(today),
  opnames: shiftSince(demoOnly(opnamesWritten), '2026-07-01')(today),
});
const { moves: stockMovesSeed, transfers: stockTransfersSeed, opnames: stockOpnamesSeed } = sampleStock();
const sampleAssets = (today) => ({
  assets: shiftSince(demoOnly(assetsWritten), '2026-10-01', (a) => a.acqDate)(today),
  bas: shiftSince(demoOnly(basWritten), '2026-10-01', (b) => b.eventDate)(today),
});
const { assets: assetsSeed, bas: basSeed } = sampleAssets();

// Jurnal manual, transaksi Kas & Bank, dan saldo awal (lihat pages/KasBank/journals.js).
// Jurnal contoh yang belum ada di data tersimpan ditambahkan; isian pengguna tidak ditimpa.
const JURNAL_KEY = siteKey('proapps.jurnal.v1');
const localJournalSeed = [...journalsSeed, ...equityExamples];
const exampleEntries = new Set(equityExamples);
function loadJournals() {
  try {
    const raw = JSON.parse(localStorage.getItem(JURNAL_KEY));
    if (Array.isArray(raw)) {
      const { saved } = moveSaved({ saved: raw.filter((j) => j.id !== 'sa-bank-uji-qa-2026') }, (day) => ({ saved: sampleJournals(day) }));
      const have = new Set(saved.map((j) => j.id));
      return [...localJournalSeed.filter((j) => !have.has(j.id)), ...saved];
    }
  } catch {
    /* abaikan: pakai data contoh */
  }
  return localJournalSeed;
}

// Master Produk & Jasa ikut disimpan di localStorage seperti data Pembelian, supaya
// produk yang ditambahkan pengguna tidak hilang saat halaman dimuat ulang.
const PRODUK_KEY = siteKey('proapps.produk.v2');
const produkSeed = {
  products: demoOnly(seedProducts),
  categories: demoOnly(productCategoriesSeed),
  units: demoOnly(productUnitsSeed),
};

// Master Gudang + saldo/riwayat stok. Saldo stok sengaja disimpan terpisah dari master
// produk maupun master gudang: ia milik Mutasi Stok, dan dua menu itu membacanya.
const SETTINGS_KEY = siteKey('proapps.settings.v1');

function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    if (raw && typeof raw === 'object') return { ...defaultCompanySettings, ...raw };
  } catch {
    /* abaikan: pakai kebijakan bawaan */
  }
  return defaultCompanySettings;
}

const GUDANG_KEY = siteKey('proapps.gudang.v6');
const gudangSeed = {
  warehouses: demoOnly(warehousesSeed),
  logs: demoOnly(warehouseLogsSeed),
  minimums: demoOnly(stockMinimumsSeed),
  moves: stockMovesSeed,
  opnames: stockOpnamesSeed,
  transfers: stockTransfersSeed,
  openings: [],
};

// Aset Tetap: register aset, berita acara, dan pengaturan dokumen BA.
const ASET_KEY = siteKey('proapps.aset.v1');
const asetSeed = { assets: assetsSeed, bas: basSeed, settings: defaultBaSettings };
function loadAset() {
  try {
    const raw = JSON.parse(localStorage.getItem(ASET_KEY));
    if (Array.isArray(raw?.assets)) return { ...asetSeed, ...moveSaved(raw, sampleAssets), settings: { ...defaultBaSettings, ...raw.settings } };
  } catch {
    /* abaikan: pakai data contoh */
  }
  return asetSeed;
}

// Anggaran laba rugi per tahun (Perencanaan Anggaran).
const ANGGARAN_KEY = siteKey('proapps.anggaran.v3');
function loadBudgets() {
  try {
    const raw = JSON.parse(localStorage.getItem(ANGGARAN_KEY));
    if (Array.isArray(raw)) return raw;
  } catch {
    /* abaikan: pakai data contoh */
  }
  return budgetsSeed;
}

const KONTAK_KEY = siteKey('proapps.kontak.v1');

function loadKontak() {
  try {
    const raw = JSON.parse(localStorage.getItem(KONTAK_KEY));
    if (Array.isArray(raw?.contacts) && Array.isArray(raw.groups)) return raw;
  } catch {
    /* abaikan: pakai data contoh */
  }
  return { contacts: demoOnly(seedContacts), groups: demoOnly(seedGroups) };
}

// Mutasi satu barang bergeser bersama, supaya stok tidak keluar sebelum masuk.
function loadGudang() {
  try {
    const raw = JSON.parse(localStorage.getItem(GUDANG_KEY));
    if (Array.isArray(raw?.warehouses) && (raw.warehouses.length || isNewSite))
      return { ...gudangSeed, ...moveSaved(raw, sampleStock, (d) => d.productId) };
  } catch {
    /* abaikan: pakai data contoh */
  }
  return gudangSeed;
}

// Katalog contoh lama mengisi akun pembelian peralatan kantor dengan 6-50002 (Biaya Penyusutan),
// sehingga pembelian meja/kursi tercatat sebagai beban penyusutan. Peralatan dicatat sebagai
// Aktiva Tetap 1-20004; produk contoh yang masih tersimpan dengan akun lama ikut dibetulkan.
const PERALATAN_LAMA = new Set(['printer-laser', 'meja-lipat', 'kursi-kantor', 'lemari-arsip']);
const fixBuyAccount = (p) => (PERALATAN_LAMA.has(p.id) && p.buyAccount === '6-50002' ? { ...p, buyAccount: '1-20004' } : p);

// Katalog contoh lama memberi empat produk jual akun yang berbeda dengan jurnal Penjualan (yang
// dulu memakai tabel akunnya sendiri). Kini jurnal membaca katalog, jadi produk contoh yang
// masih tersimpan dengan akun lama dibetulkan; akun yang sudah diubah pengguna tidak disentuh.
const AKUN_JUAL_LAMA = { pameran: '4-20013', sewa: '4-20013', fitout: '4-20001', denda: '4-20000' };
const AKUN_JUAL_BARU = { pameran: '4-20003', sewa: '2-20001', fitout: '2-30001', denda: '7-10002' };
const fixSaleAccount = (p) => (AKUN_JUAL_LAMA[p.id] && p.saleAccount === AKUN_JUAL_LAMA[p.id] ? { ...p, saleAccount: AKUN_JUAL_BARU[p.id] } : p);

function loadProduk() {
  try {
    const raw = JSON.parse(localStorage.getItem(PRODUK_KEY));
    if (Array.isArray(raw?.products) && (raw.products.length || isNewSite))
      return {
        products: raw.products.map(fixBuyAccount).map(fixSaleAccount),
        categories: Array.isArray(raw.categories) ? raw.categories : productCategoriesSeed,
        units: Array.isArray(raw.units) ? raw.units : productUnitsSeed,
      };
  } catch {
    /* abaikan: pakai katalog contoh */
  }
  return produkSeed;
}

// Data Pembelian disimpan di localStorage agar tidak hilang saat halaman dimuat ulang.
const PB_KEY = siteKey('proapps.pembelian.v21');
const pbSeed = {
  vendors: vendorsStart,
  paymentTerms: paymentTermsSeed,
  fppbj: fppbjSeed,
  pos: posSeed,
  receipts: receiptsSeed,
  invoices: invoicesSeed,
  prs: prsSeed,
  returns: returnsSeed,
  vouchers: vouchersSeed,
};
// Vendor tersimpan sering lebih tua dari seed dan belum punya kolom yang ditambahkan
// belakangan (mis. email). Kolom yang hilang diisi ulang dari seed tanpa menimpa isian
// pengguna, dan vendor contoh yang belum ada ikut ditambahkan.
function mergeVendors(saved) {
  if (!Array.isArray(saved)) return vendorsStart;
  const seed = Object.fromEntries(vendorsStart.map((v) => [v.id, v]));
  const merged = saved.map((v) => ({ ...seed[v.id], ...v }));
  const ids = new Set(merged.map((v) => v.id));
  return [...merged, ...vendorsStart.filter((v) => !ids.has(v.id))];
}

// PO riwayat contoh dulu tidak punya permintaan. Data tersimpan dilengkapi: FPPBJ contoh yang
// belum ada ditambahkan, dan PO contoh yang permintaannya kosong diisi dari seed. Dokumen
// buatan pengguna tidak disentuh.
function mergeSeedOrigins(raw) {
  const seedPo = Object.fromEntries(posSeed.map((p) => [p.id, p]));
  const pos = raw.pos.map((p) => (!p.fppbjId && seedPo[p.id]?.fppbjId ? { ...p, fppbjId: seedPo[p.id].fppbjId } : p));
  const have = new Set(raw.fppbj.map((f) => f.id));
  const needed = new Set(pos.map((p) => p.fppbjId));
  const fppbj = [...raw.fppbj, ...fppbjSeed.filter((f) => !have.has(f.id) && needed.has(f.id))];
  return { pos, fppbj };
}

// Dokumen contoh yang lahir sesudah data tersimpan (seedAdditions) ditambahkan bila id-nya belum
// ada. Dokumen yang sudah ada — termasuk yang diubah pengguna — tidak ditimpa.
function mergeSeedAdditions(raw) {
  const out = {};
  for (const [key, docs] of Object.entries(seedAdditions)) {
    const list = raw[key] ?? [];
    const have = new Set(list.map((d) => d.id));
    out[key] = [...list, ...docs.filter((d) => !have.has(d.id))];
  }
  return out;
}

// Termin awal yang baru ditambahkan: masuk sekali ke katalog tersimpan. Penanda
// `termStartersAdded` mencegahnya muncul lagi kalau pengguna sudah menghapusnya.
function mergeLateTerms(raw) {
  if (!raw.paymentTerms) return {};
  const done = new Set(raw.termStartersAdded ?? []);
  const todo = LATE_TERM_STARTERS.filter((id) => !done.has(id));
  if (!todo.length) return {};
  const have = new Set(raw.paymentTerms.map((t) => t.id));
  const add = paymentTermsSeed.filter((t) => todo.includes(t.id) && !have.has(t.id));
  return { paymentTerms: [...raw.paymentTerms, ...add], termStartersAdded: [...done, ...todo] };
}

// Dua kasus contoh lama menagih barang stok langsung dari PO (tanpa FPB), padahal barang stok
// wajib lewat gudang. Kasus 3 sudah punya FPB, jadi cukup ditandai memakai penerimaan. Kasus 9
// diganti barang non-stok, selama belum ada penerimaan atau faktur yang merujuk pesanannya.
function fixDirectStockSeed(raw) {
  const fppbjSeed = pbSeed.fppbj.find((f) => f.id === 'fppbj-uji-9');
  const poSeed = pbSeed.pos.find((p) => p.id === 'po-uji-9');
  const used9 = (raw.receipts ?? []).some((r) => r.poId === 'po-uji-9')
    || (raw.invoices ?? []).some((i) => i.poId === 'po-uji-9' || i.lines?.some((l) => l.poId === 'po-uji-9'));
  const old9 = (x) => x?.items?.some((i) => i.desc === 'Pipa PVC');
  const swap9 = !used9 && fppbjSeed && poSeed;
  return {
    fppbj: raw.fppbj.map((f) => {
      if (f.id === 'fppbj-uji-3' && f.quotes?.some((q) => q.withReceipt === false)) {
        return { ...f, quotes: f.quotes.map((q) => ({ ...q, withReceipt: true })) };
      }
      if (f.id === 'fppbj-uji-9' && swap9 && old9(f)) return { ...f, purpose: fppbjSeed.purpose, items: fppbjSeed.items, quotes: fppbjSeed.quotes };
      return f;
    }),
    pos: raw.pos.map((p) => {
      if (p.id === 'po-uji-3' && p.withReceipt === false) return { ...p, withReceipt: true };
      if (p.id === 'po-uji-9' && swap9 && old9(p)) return { ...p, items: poSeed.items };
      return p;
    }),
  };
}

// Dokumen contoh yang tersimpan sebelum jejak persetujuannya dicatat dilengkapi dari seed.
// Hanya yang sudah disetujui dan belum punya tanda tangan; dokumen buatan pengguna tidak disentuh.
function fillSeedApprovals(raw) {
  const fill = (docs, seeds, patch) => {
    const seed = Object.fromEntries(seeds.map((d) => [d.id, d]));
    return (docs ?? seeds).map((d) => (seed[d.id] ? patch(d, seed[d.id]) : d));
  };
  const logOf = (d, s) => (!d.log?.length && s.log ? { log: s.log } : {});
  const creatorOf = (d, s) => ({ ...d, createdBy: d.createdBy ?? s.createdBy, createdAt: d.createdAt ?? s.createdAt });
  const open = ['diajukan', 'ditolak', 'dibatalkan'];
  return {
    pos: fill(raw.pos, posSeed, (d, s) => (s.approvals ? { ...d, ...logOf(d, s), approvals: d.approvals ?? s.approvals } : d)),
    receipts: fill(raw.receipts, receiptsSeed, (d, s) =>
      s.approvals && (d.status ?? 'dikonfirmasi') === 'dikonfirmasi' ? { ...d, ...logOf(d, s), approvals: d.approvals ?? s.approvals } : d),
    invoices: fill(raw.invoices, invoicesSeed, creatorOf),
    returns: fill(raw.returns, returnsSeed, creatorOf),
    fppbj: fill(raw.fppbj, fppbjSeed, (d, s) => {
      const next = d.status === 'draf' ? d : { ...d, ...logOf(d, s) };
      const same = s.procurement?.log && d.procurement?.status === s.procurement.status;
      if (!same) return next;
      const approvals = d.procurement.approvals ?? s.procurement.approvals;
      return { ...next, procurement: { ...d.procurement, ...logOf(d.procurement, s.procurement), ...(approvals && { approvals }) } };
    }),
    prs: fill(raw.prs, prsSeed, (d, s) =>
      s.approvals && !d.approvals && !open.includes(d.status) ? { ...d, ...logOf(d, s), date: s.date, approvals: s.approvals } : d),
    vouchers: fill(raw.vouchers, vouchersSeed, (d, s) =>
      s.approvals && !d.approvals && !open.includes(d.status) ? { ...d, approvals: s.approvals } : d),
  };
}

function loadPb() {
  try {
    const found = JSON.parse(localStorage.getItem(PB_KEY));
    const stored = found && moveSaved(found, samplePb);
    // Gabung dengan seed supaya data lama yang belum punya koleksi baru tetap bisa dibuka.
    if (stored?.fppbj && stored?.pos) {
      const merged = { ...stored, ...mergeSeedAdditions(stored), ...mergeLateTerms(stored) };
      const raw = { ...merged, ...fixDirectStockSeed(merged) };
      const origins = mergeSeedOrigins(raw);
      return { ...pbSeed, ...raw, ...origins, ...fillSeedApprovals({ ...raw, ...origins }), vendors: mergeVendors(raw.vendors), paymentTerms: raw.paymentTerms ?? paymentTermsSeed };
    }
  } catch {
    /* abaikan: pakai data contoh */
  }
  return pbSeed;
}

export function DataProvider({ children }) {
  const [savedKontak] = useState(loadKontak);
  const [contacts, setContacts] = useState(savedKontak.contacts);
  const [groups, setGroups] = useState(savedKontak.groups);
  useEffect(() => {
    try {
      localStorage.setItem(KONTAK_KEY, JSON.stringify({ contacts, groups }));
    } catch {
      /* penyimpanan penuh / diblokir: abaikan */
    }
  }, [contacts, groups]);
  const [savedSales] = useState(() => {
    const found = loadCreditSales();
    return found && moveSaved(found, sampleSales);
  });
  const [sales, setSales] = useState(() => savedSales?.sales ?? sampleSales().sales);
  const [orders, setOrders] = useState(() => shiftSample(demoOnly(ordersWritten)));
  const [quotes, setQuotes] = useState(() => shiftSample(demoOnly(quotesWritten)));
  const [salesReturns, setSalesReturns] = useState(savedSales?.salesReturns ?? demoOnly(seedReturns));
  useEffect(() => saveCreditSales(sales, salesReturns), [sales, salesReturns]);
  // Modul Pembelian: semua dokumen dalam satu state agar tahap-tahapnya saling terhubung.
  const [pb, setPb] = useState(loadPb);
  const [produk, setProduk] = useState(loadProduk);
  const [gudang, setGudang] = useState(loadGudang);
  const [aset, setAset] = useState(loadAset);
  const [budgets, setBudgets] = useState(loadBudgets);
  const [journals, setJournals] = useState(loadJournals);
  // Hari berganti: buku besar dihitung ulang (penyusutan otomatis dan saldo per hari ini).
  const today = useToday();
  const [ledgerDay, setLedgerDay] = useState(today);
  if (ledgerDay !== today) {
    setLedgerDay(today);
    setJournals((list) => [...list]);
  }
  useEffect(() => {
    try {
      localStorage.setItem(JURNAL_KEY, JSON.stringify(journals.filter((j) => !exampleEntries.has(j))));
    } catch {
      /* penyimpanan penuh / diblokir: abaikan */
    }
  }, [journals]);
  useEffect(() => {
    try {
      localStorage.setItem(ANGGARAN_KEY, JSON.stringify(budgets));
    } catch {
      /* penyimpanan penuh / diblokir: abaikan */
    }
  }, [budgets]);
  // Kebijakan perusahaan: status PKP dan perlakuan ongkir pembelian.
  useEffect(saveSampleAnchor, []);
  const [companySettings, setCompanySettings] = useState(loadSettings);
  const [pbRole, setPbRole] = useState('accounting');

  useEffect(() => {
    try {
      localStorage.setItem(PB_KEY, JSON.stringify(pb));
    } catch {
      /* penyimpanan penuh / diblokir: abaikan */
    }
  }, [pb]);
  useEffect(() => {
    try {
      localStorage.setItem(PRODUK_KEY, JSON.stringify(produk));
    } catch {
      /* penyimpanan penuh / diblokir: abaikan */
    }
  }, [produk]);
  useEffect(() => {
    try {
      localStorage.setItem(GUDANG_KEY, JSON.stringify(gudang));
    } catch {
      /* penyimpanan penuh / diblokir: abaikan */
    }
  }, [gudang]);
  useEffect(() => {
    try {
      localStorage.setItem(ASET_KEY, JSON.stringify(aset));
    } catch {
      /* penyimpanan penuh / diblokir: abaikan */
    }
  }, [aset]);
  const resetPb = () => setPb(pbSeed);
  const resetProduk = () => setProduk(produkSeed);
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(companySettings));
    } catch {
      /* penyimpanan penuh / diblokir: abaikan */
    }
  }, [companySettings]);
  const resetGudang = () => setGudang(gudangSeed);

  const value = useMemo(() => {
    const contactsById = Object.fromEntries(contacts.map((c) => [c.id, c]));
    // Tampilan lama (`products` di Penjualan, `productCatalog` & `units` di Pembelian)
    // ditulis ulang di sini — saat render provider, sebelum halaman anak dirender —
    // supaya modul yang masih membacanya sebagai konstanta tetap melihat data terbaru.
    syncLegacyViews(produk.products, produk.units);
    syncNumberFormats(companySettings.numberFormats);
    return {
      contacts,
      setContacts,
      contactsById,
      groups,
      setGroups,
      sales,
      setSales,
      orders,
      setOrders,
      quotes,
      setQuotes,
      salesReturns: salesReturns.map((ret) => withRefunds(ret, pb.prs)),
      setSalesReturns,
      products: produk.products,
      productCategories: produk.categories,
      productUnits: produk.units,
      setProducts: (fn) =>
        setProduk((s2) => ({
          ...s2,
          products: typeof fn === 'function' ? fn(s2.products) : fn,
        })),
      setProductCategories: (fn) =>
        setProduk((s2) => ({
          ...s2,
          categories: typeof fn === 'function' ? fn(s2.categories) : fn,
        })),
      setProductUnits: (fn) =>
        setProduk((s2) => ({ ...s2, units: typeof fn === 'function' ? fn(s2.units) : fn })),
      resetProduk,
      warehouses: gudang.warehouses,
      warehouseLogs: gudang.logs,
      stockMinimums: gudang.minimums,
      stockMoves: gudang.moves,
      stockOpnames: gudang.opnames,
      stockTransfers: gudang.transfers,
      stockOpenings: gudang.openings,
      setWarehouses: (fn) =>
        setGudang((s2) => ({
          ...s2,
          warehouses: typeof fn === 'function' ? fn(s2.warehouses) : fn,
        })),
      setWarehouseLogs: (fn) =>
        setGudang((s2) => ({ ...s2, logs: typeof fn === 'function' ? fn(s2.logs) : fn })),
      setStockMinimums: (fn) =>
        setGudang((s2) => ({ ...s2, minimums: typeof fn === 'function' ? fn(s2.minimums) : fn })),
      setStockMoves: (fn) =>
        setGudang((s2) => ({ ...s2, moves: typeof fn === 'function' ? fn(s2.moves) : fn })),
      setStockTransfers: (fn) =>
        setGudang((s2) => ({ ...s2, transfers: typeof fn === 'function' ? fn(s2.transfers) : fn })),
      setStockOpnames: (fn) =>
        setGudang((s2) => ({ ...s2, opnames: typeof fn === 'function' ? fn(s2.opnames) : fn })),
      // Mencatat dokumen persediaan sekaligus mutasinya dalam satu perubahan state,
      // supaya saldo tidak pernah terlihat setengah jadi.
      postStock: ({ moves = [], transfer = null, updateTransfer = null, opname = null, updateOpname = null, openings = [], updateOpening = null }) =>
        setGudang((s2) => ({
          ...s2,
          moves: [...s2.moves, ...moves],
          transfers: transfer
            ? [transfer, ...s2.transfers]
            : updateTransfer
              ? s2.transfers.map((t) => (t.id === updateTransfer.id ? { ...t, ...updateTransfer } : t))
              : s2.transfers,
          opnames: opname
            ? [opname, ...s2.opnames]
            : updateOpname
              ? s2.opnames.map((o) => (o.id === updateOpname.id ? { ...o, ...updateOpname } : o))
              : s2.opnames,
          openings: [...openings, ...s2.openings.map((d) => (d.id === updateOpening?.id ? { ...d, ...updateOpening } : d))],
        })),
      resetGudang,
      aset,
      setAset,
      resetAset: () => setAset(asetSeed),
      budgets,
      setBudgets,
      journals,
      setJournals,
      addJournal: (j) => setJournals((list) => [...list, j]),
      addJournals: (added) => setJournals((list) => [...list, ...added]),
      resetJournals: () => setJournals(localJournalSeed),
      resetBudgets: () => setBudgets(budgetsSeed),
      companySettings,
      setCompanySettings,
      pb,
      setPb,
      pbRole,
      setPbRole,
      resetPb,
    };
  }, [contacts, groups, sales, orders, quotes, salesReturns, produk, gudang, aset, budgets, journals, companySettings, pb, pbRole]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function TeamLedgerProvider({ entries, children }) {
  const value = useMemo(() => ({ postedLedger: entries }), [entries]);
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  return useContext(DataContext);
}
