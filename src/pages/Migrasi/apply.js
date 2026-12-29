// Memasukkan migrasi yang sudah disetujui ke menu aslinya. Fungsi murni: masukannya satu migrasi (`p`, lihat
// engine.js) dan data ProApps saat ini, keluarannya data ProApps yang baru. Tiap data baru diberi tanda
// `migration: { no, date }`. Nilai yang sudah termasuk di Saldo Awal tidak dijurnal lagi (SaldoAwal/migrated.js).
import { keyOf } from '@/lib/importSheet.js';
import { nowLocal } from '@/lib/today.js';
import { toAccount } from '@/pages/DaftarAkun/accountRules.js';
import { accounts } from '@/pages/DaftarAkun/accounts.js';
import { defaultStart, nextAssetCode, ym } from '@/pages/Aset/data.js';
import { emptyWarehouse, nextWarehouseCode } from '@/pages/Gudang/data.js';
import { nextOpeningNo, openingMoves } from '@/pages/Gudang/openingStock.js';
import { nextJournalNumber } from '@/pages/KasBank/journals.js';
import { contactTypes, emptyContact } from '@/pages/Kontak/data.js';
import { formatAddress, generateContactNumber } from '@/pages/Kontak/utils.js';
import { payableAccounts } from '@/pages/LaporanKeuangan/aging.js';
import { uid } from '@/pages/Pembelian/utils.js';
import { initialSale } from '@/pages/Penjualan/data.js';
import { RECEIVABLE_ACCOUNTS } from '@/pages/Penjualan/receivables.js';
import { addDays, computeTotals, nowIso } from '@/pages/Penjualan/utils.js';
import { emptyProduct, generateSku } from '@/pages/Produk/catalog.js';
import { openingOf, publish, valuesOf } from '@/pages/SaldoAwal/opening.js';
import { coveredBy } from '@/pages/SaldoAwal/migrated.js';
import { categoryFor, contactLabel, finalInvoices, freeCode, NEW, questionsOf, rowsOf, stockLines, targetAccount } from './engine.js';

const named = (list, name, get = (x) => x.name) => list.find((x) => keyOf(get(x)) === keyOf(name));
const digits = (text, max) => String(text ?? '').replace(/\D/g, '').slice(0, max);
const cents = (n) => Math.round(n * 100) / 100;

// ---- Akun ----
// Akun hutang dan piutang baru masuk ke induknya, supaya ikut di laporan umur hutang dan piutang.
const OWED_PARENT = { 'Akun Piutang': '1-10100', 'Akun Hutang': '2-10000' };
/** Akun baru yang harus dibuat sebelum datanya masuk. */
export function newAccounts(p) {
  if (!['akun', 'saldo', 'jurnal'].includes(p.kind)) return [];
  const made = [];
  for (const q of questionsOf(p, p.kind)) {
    if (q.chosen !== NEW || named([...accounts, ...made], q.name)) continue;
    const code = freeCode(String(q.value).trim(), made);
    const category = categoryFor(q.category, code);
    made.push(toAccount({ code, name: q.name, category, parent: OWED_PARENT[category] }));
  }
  return made;
}

// ---- Data master ----
const typeOf = (word) => {
  const w = keyOf(word);
  if (/pelanggan|customer/.test(w)) return 'customer';
  if (/pemasok|vendor|supplier/.test(w)) return 'supplier';
  if (/karyawan|pegawai|employee/.test(w)) return 'employee';
  return contactTypes.find((t) => keyOf(t.label) === w)?.value ?? 'other';
};
const typesOf = (text) => [...new Set(String(text ?? '').split(/[,/;]/).filter((x) => x.trim()).map(typeOf))];

function addContact(app, v, name, types, tag) {
  const at = nowIso();
  const contact = {
    ...emptyContact(), id: uid('kontak'), number: generateContactNumber(), displayName: name, types: types.length ? types : ['other'],
    company: v.company ?? '', email: v.email ?? '', mobile: digits(v.phone, 15), npwp: digits(v.npwp, 16), billing: { ...emptyContact().billing, address: v.address ?? '' },
    createdAt: at, updatedAt: at, migration: tag,
  };
  app.contacts = [contact, ...app.contacts];
  return contact;
}
/** Kontak pilihan Finance. Yang belum ada dibuat di sini, supaya dokumennya tidak pernah tanpa kontak. */
function contactFor(app, p, { chosen, value }, type, tag) {
  const live = app.contacts.filter((c) => !c.archived);
  if (chosen === NEW) return live.find((c) => c.migration && keyOf(c.displayName) === keyOf(value)) ?? addContact(app, {}, value, [type], tag);
  const label = (c) => contactLabel({ v: { name: c.displayName, company: c.company, address: formatAddress(c.billing), email: c.email } });
  const found = named(live, chosen, label) ?? named(live, chosen, (c) => c.displayName);
  if (found) return found;
  const row = rowsOf(p, 'kontak').find((r) => r.v.name === chosen || contactLabel(r) === chosen);
  return addContact(app, row?.v ?? {}, chosen, [...new Set([type, ...typesOf(row?.v.type)])], tag);
}

function masterFor(app, field, name, tag, description = '') {
  const text = String(name ?? '').trim();
  if (!text) return null;
  const found = named(app[field], text);
  if (found) return found;
  let id = text;
  if (field === 'productCategories') {
    const base = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'kategori';
    id = base;
    for (let i = 2; app[field].some((x) => x.id === id); i++) id = `${base}-${i}`;
  }
  const made = { id, name: text, description: description ?? '', createdAt: nowIso(), migration: tag };
  app[field] = [...app[field], made];
  return made;
}

function addProduct(app, v, more, tag) {
  const taken = new Set(app.products.map((x) => keyOf(x.sku)));
  let { sku } = v;
  while (!sku || taken.has(keyOf(sku))) sku = generateSku();
  const unit = masterFor(app, 'productUnits', v.unit, tag);
  const at = nowIso();
  const product = {
    ...emptyProduct(), id: uid('produk'), sku, name: v.name, categoryId: masterFor(app, 'productCategories', v.category || 'Lainnya', tag).id,
    sellable: true, salePrice: v.price ?? 0, saleUnitId: unit?.id ?? null, baseUnitId: unit?.id ?? null, ...more, createdAt: at, updatedAt: at, migration: tag,
  };
  app.products = [product, ...app.products];
  return product;
}
const productFor = (app, p, name, v, more, tag) => {
  const live = app.products.filter((x) => !x.archived);
  return named(live, name) ?? addProduct(app, { ...v, ...rowsOf(p, 'produk').find((r) => keyOf(r.v.name) === keyOf(name))?.v, name }, more, tag);
};

function warehouseFor(app, v, tag, by) {
  const found = named(app.warehouses, v.name);
  if (found) return found;
  const code = String(v.code ?? '').toUpperCase();
  const at = nowLocal();
  const made = {
    ...emptyWarehouse(), id: uid('wh'), name: v.name, address: v.address ?? '',
    code: code && !named(app.warehouses, code, (w) => w.code) ? code : nextWarehouseCode(app.warehouses), isDefault: !app.warehouses.length,
    createdBy: by, createdAt: at, updatedAt: at, migration: tag,
  };
  app.warehouses = [...app.warehouses, made];
  return made;
}

// ---- Dokumen ----
const RUN = {
  akun() {},
  kontak(app, p, { tag }) {
    const rows = rowsOf(p, 'kontak');
    for (const r of rows) {
      const twins = rows.filter((x) => keyOf(x.v.name) === keyOf(r.v.name));
      const name = twins.length > 1 ? contactLabel(r) : r.v.name;
      if (!app.contacts.some((c) => !c.archived && keyOf(c.displayName) === keyOf(name))) addContact(app, r.v, name, typesOf(r.v.type), tag);
    }
  },
  kategori(app, p, { tag }) { for (const r of rowsOf(p, 'kategori')) masterFor(app, 'productCategories', r.v.name, tag, r.v.description); },
  satuan(app, p, { tag }) { for (const r of rowsOf(p, 'satuan')) masterFor(app, 'productUnits', r.v.name, tag, r.v.description); },
  produk(app, p, { tag }) { for (const r of rowsOf(p, 'produk')) if (!named(app.products.filter((x) => !x.archived), r.v.name)) addProduct(app, r.v, {}, tag); },
  gudang(app, p, { tag, by }) { for (const r of rowsOf(p, 'gudang')) warehouseFor(app, r.v, tag, by); },

  saldo(app, p, { by }) {
    const target = accountsOf(p);
    const lines = rowsOf(p, 'saldo').map((r) => ({ code: target.get(keyOf(r.v.code)).code, debit: r.v.debit, credit: r.v.credit }));
    app.journals = publish(app.journals, p.cutoff, valuesOf(lines), by);
  },

  faktur(app, p, { tag }) {
    const names = questionsOf(p, 'faktur');
    const products = new Map(names.filter((q) => q.type === 'produk').map((q) => [keyOf(q.value), q]));
    const customers = new Map(names.filter((q) => q.type === 'pelanggan').map((q) => [keyOf(q.value), q]));
    const taken = new Set(app.sales.filter((s) => !s.cancelledAt).map((s) => keyOf(s.number)));
    const made = finalInvoices(p).filter((i) => !i.skipped && i.open > 0 && !taken.has(keyOf(i.number))).map((i) => {
      const customer = contactFor(app, p, customers.get(keyOf(i.contact)), 'customer', tag);
      const items = i.items.map((l) => {
        const q = products.get(keyOf(l.product)); // baris selisih dan tagihan umum tidak punya produk
        const product = q && productFor(app, p, q.chosen === NEW ? l.product : q.chosen, { unit: l.unit, price: l.price }, {}, tag);
        const exact = Math.abs(l.qty * l.price - l.amount) < 0.005;
        return { productId: product?.id ?? null, description: [l.product, l.ref].filter(Boolean).join(' · '), qty: l.qty || 1, price: exact ? l.price : l.amount / (l.qty || 1), tax: null };
      });
      const at = nowIso();
      const sale = {
        ...initialSale(), id: uid('mig'), number: i.number, customerId: customer.id, billingAddress: formatAddress(customer.billing), unit: customer.unit ?? '',
        date: i.date, dueDate: i.due || i.date, term: 'custom', items, createdAt: at, updatedAt: at,
        migration: { ...tag, party: i.contact, ...(i.sources && { sources: i.sources.map(({ number, contact, date, total }) => ({ number, contact, date, total })) }) },
        activity: [{ at, type: 'created', text: `Dari migrasi ${tag.no}` }],
      };
      return { ...sale, opening: { date: p.cutoff, paid: cents(computeTotals(sale).total - i.open) } };
    });
    app.sales = [...made, ...app.sales];
  },
  pembelian: bills,
  biaya: bills,

  aset(app, p, { tag, by }) {
    const recordDate = addDays(p.cutoff, 1); // penyusutan sampai tanggal pindah sudah ada di akumulasinya
    for (const { v } of rowsOf(p, 'aset')) {
      const start = defaultStart(v.acquired);
      const prior = v.accumulated || 0;
      const asset = {
        id: uid('ast'), code: nextAssetCode(app.aset.assets, null), name: v.name, category: null, source: 'saldo_awal', acqDate: v.acquired, cost: v.cost, location: '', pic: '', brand: '', model: '', serial: '',
        condition: 'Baik', warrantyUntil: '', tag: '', vendorName: '', note: `Dari migrasi ${tag.no}`, files: [], accounts: null,
        dep: { method: 'garis_lurus', life: 4, residual: 0, start: prior > 0 || start > ym(recordDate) ? start : ym(recordDate), prior, recordDate },
        createdBy: by, createdAt: nowIso().slice(0, 10), migration: tag,
      };
      app.aset = { ...app.aset, assets: [...app.aset.assets, asset] };
    }
  },

  stok(app, p, { tag, by }) {
    const docs = new Map();
    for (const l of stockLines(p)) {
      if (l.skipped || !(l.qty > 0)) continue;
      const wRow = rowsOf(p, 'gudang').find((r) => keyOf(r.v.name) === keyOf(l.warehouse.name));
      const warehouse = warehouseFor(app, { ...wRow?.v, name: l.warehouse.name }, tag, by);
      const found = productFor(app, p, l.product.name, { sku: l.src.sku, unit: l.unit }, { sellable: false, tracked: true, kind: 'barang' }, tag);
      // Produk dari migrasi belum menyebut stoknya dilacak atau tidak; punya stok berarti dilacak.
      if (!found.tracked) {
        const baseUnitId = found.baseUnitId ?? masterFor(app, 'productUnits', l.unit, tag)?.id ?? null;
        app.products = app.products.map((x) => (x.id === found.id ? { ...x, tracked: true, kind: 'barang', baseUnitId } : x));
      }
      const lines = docs.get(warehouse.id) ?? [];
      lines.push({ productId: found.id, qty: l.qty, unitCost: l.amount / l.qty });
      docs.set(warehouse.id, lines);
    }
    const at = nowLocal();
    for (const [warehouseId, lines] of docs) {
      const doc = { id: uid('sa'), no: nextOpeningNo(p.cutoff, app.stockOpenings, app.stockMoves), warehouseId, date: p.cutoff, notes: `Dari migrasi ${tag.no}`, lines, status: 'disetujui', createdBy: by, createdAt: at, approvedBy: by, approvedAt: at, migration: tag };
      app.stockOpenings = [doc, ...app.stockOpenings];
      app.stockMoves = [...app.stockMoves, ...openingMoves(doc, by).map((m) => ({ ...m, migration: tag }))];
    }
  },

  jurnal(app, p, { tag }) {
    const target = accountsOf(p);
    const createdAt = nowIso();
    for (const rows of Map.groupBy(rowsOf(p, 'jurnal'), (r) => keyOf(r.v.group)).values()) {
      const { group, date } = rows[0].v;
      app.journals = [...app.journals, {
        id: uid('mig'), kind: 'umum', number: nextJournalNumber(app.journals, 'umum', date), date, reference: group, tags: [], memo: `Dari migrasi ${tag.no}`, files: [], createdAt,
        lines: rows.map((r) => ({ code: target.get(keyOf(r.v.code)).code, debit: r.v.debit || 0, credit: r.v.credit || 0, memo: '' })), migration: { ...tag, group },
      }];
    }
  },
};
const accountsOf = (p) => new Map(questionsOf(p, p.kind).map((q) => [keyOf(q.value), targetAccount(q)]));

// Faktur pembelian dan biaya: satu baris sebesar totalnya, karena rinciannya tidak ikut dipindah.
function bills(app, p, { tag, by }) {
  const cost = p.kind === 'biaya';
  const vendors = new Map(questionsOf(p, p.kind).map((q) => [keyOf(q.value), q]));
  const made = finalInvoices(p).filter((i) => !i.skipped && i.open > 0).map((i) => {
    const c = contactFor(app, p, vendors.get(keyOf(i.contact)), 'supplier', tag);
    const vendorId = `contact:${c.id}`;
    const account = cost ? named(accounts, i.account)?.code ?? null : null;
    return {
      id: uid('mig'), ...(cost && { type: 'biaya', stage: 'dibukukan', bookedAt: p.cutoff, bookedBy: by, paidDirect: null, note: '' }),
      number: i.number, vendorNo: i.number, taxNo: '', vendorId, recipientSnapshot: { id: vendorId, contactId: c.id, source: 'contact', name: c.displayName, company: c.company, bank: c.banks?.[0] ?? null, email: c.email },
      date: i.date, dueDate: i.due || i.date, pphPct: 0, files: [], taxFiles: [], tags: [], createdBy: by, createdAt: nowIso(),
      lines: [{ id: uid('ln'), name: cost ? i.account || 'Biaya dari aplikasi lama' : undefined, desc: 'Tagihan dari aplikasi lama', kind: 'jasa', unit: '', qty: 1, price: i.total, ppnRate: 0, account, received: true }],
      opening: { date: p.cutoff, paid: cents(i.total - i.open) }, migration: { ...tag, party: i.contact },
    };
  });
  app.pb = { ...app.pb, invoices: [...made, ...app.pb.invoices] };
}

/**
 * Akun piutang, hutang, dan persediaan data lama mengikuti isi Saldo Awal, supaya pelunasan mengurangi akun yang
 * benar. Dihitung ulang tiap Saldo Awal berubah. Kalau akunnya lebih dari satu, dibagi menurut saldonya.
 */
export function relink(app) {
  if (![...app.sales, ...app.pb.invoices, ...app.products].some((x) => x.migration)) return app;
  const opening = openingOf(app.journals);
  const covered = coveredBy(app.journals);
  const values = opening ? valuesOf(opening.lines) : {};
  const weights = (codes, side) => {
    const list = codes.filter((c) => values[c]?.[side] > 0).map((c) => [c, values[c][side]]);
    return list.length ? Object.fromEntries(list) : undefined;
  };
  const owed = { sales: weights(RECEIVABLE_ACCOUNTS, 'debit'), bills: weights(payableAccounts, 'credit') };
  const link = (doc, accountsIn) => (doc.migration ? { ...doc, opening: { ...doc.opening, accounts: covered(doc.opening.date) ? accountsIn : undefined } } : doc);
  const stock = accounts.filter((a) => a.category === 'Persediaan' && values[a.code]?.debit > 0);
  return {
    ...app,
    sales: app.sales.map((s) => link(s, owed.sales)),
    pb: { ...app.pb, invoices: app.pb.invoices.map((i) => link(i, owed.bills)) },
    products: stock.length === 1 ? app.products.map((x) => (x.migration && x.tracked && !x.inventoryAccount ? { ...x, inventoryAccount: stock[0].code } : x)) : app.products,
  };
}

const EMPTY = { contacts: [], products: [], productCategories: [], productUnits: [], warehouses: [], stockMoves: [], stockOpenings: [], sales: [], journals: [], aset: { assets: [], bas: [] }, pb: { invoices: [] } };
/** Data ProApps setelah satu migrasi masuk. `p` harus lolos semua pemeriksaan engine.js. */
export function applyMigration(p, data, by) {
  const app = { ...EMPTY, ...data };
  RUN[p.kind](app, p, { tag: { no: p.no, date: p.cutoff }, by });
  return relink(app);
}

/** Menyimpan hasilnya ke data prototipe. `data` = isi useData(). */
export function saveApp(data, next) {
  const put = (key, setter) => next[key] !== data[key] && data[setter](next[key]);
  put('contacts', 'setContacts');
  put('productCategories', 'setProductCategories');
  put('productUnits', 'setProductUnits');
  put('products', 'setProducts');
  put('warehouses', 'setWarehouses');
  put('sales', 'setSales');
  put('journals', 'setJournals');
  put('aset', 'setAset');
  put('pb', 'setPb');
  const old = new Set(data.stockMoves.map((m) => m.id));
  const docs = new Set(data.stockOpenings.map((d) => d.id));
  const moves = next.stockMoves.filter((m) => !old.has(m.id));
  if (moves.length) data.postStock({ moves, openings: next.stockOpenings.filter((d) => !docs.has(d.id)) });
}
