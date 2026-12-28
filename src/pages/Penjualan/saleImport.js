// Aturan impor Excel yang sama untuk Faktur, Penawaran, dan Pesanan Penjualan. Kolomnya mengikuti
// tiga langkah SaleForm. Satu baris = satu produk; baris bernomor sama = satu dokumen.
// Kolom dan aturan khusus tiap dokumen ada di invoiceImport.js, quoteImport.js, dan orderImport.js.
import { exampleDate } from '@/lib/today.js';
import { MAX_AMOUNT } from '@/pages/DaftarAkun/journalRules.js';
import { canBeInvoiced } from '@/pages/Kontak/utils.js';
import { initialTaxes, taxLabel as parameterLabel } from '@/pages/Pembelian/itemTaxes.js';
import { checkCells, importTemplate, keyOf } from '@/lib/importSheet.js';
import { paymentTerms, products } from './data.js';
import { computeTotals, formatDate, lineAmount, logActivity, nowIso, productTaxes, rupiah, taxLabel } from './utils.js';

const UMUM = 'INFORMASI UMUM';
const RINCIAN = 'RINCIAN PRODUK & JASA';
const TAMBAHAN = 'DISKON & TAMBAHAN';
const NO_TAX = 'Tanpa Pajak';
const PERCENT = 'Persentase (%)';
const DISCOUNTS = [PERCENT, 'Nominal (Rp)'];

// Isian per baris. Selain ini isian tingkat dokumen: cukup ditulis di baris pertama, dan tidak
// boleh berbeda antarbaris.
const PER_ROW = ['number', 'product', 'description', 'qty', 'price', 'tax', 'tax2'];
const filled = (v) => v !== '' && v !== null && v !== undefined;
const groupsOf = (items) => {
  const groups = new Map();
  for (const it of items) {
    const key = keyOf(it.values.number);
    if (key) groups.set(key, [...(groups.get(key) ?? []), it]);
  }
  return groups;
};

/**
 * Spesifikasi ImportModal. build() mengembalikan dokumen lengkap yang siap disimpan.
 *   word: 'faktur'; code: awalan nomor di contoh; taken: nomor yang sudah dipakai
 *   general, extras: (once) => kolom khusus dokumen ini di Informasi Umum dan Diskon & Tambahan
 *   own: kolom di luar tiga langkah itu; status: [terbit, draf] pilihan Simpan Sebagai
 *   verify({ s, customer, rows, errors, empty }): pemeriksaan khusus; s = isian tingkat dokumen
 *   detail(s, customer): isian dokumen selain yang sama di semua jenis
 */
export function saleImport({
  word, code, title, file, noun, sheet, idPrefix, taken, contacts, companySettings, dateLabel, dateRule, dateExample = exampleDate(),
  general, extras, own = () => [], status, statusRule, notes = [], verify, verifyTotal, detail, badge = () => null,
}) {
  const Word = word[0].toUpperCase() + word.slice(1);
  const customers = contacts.filter(canBeInvoiced);
  const names = customers.map((c) => keyOf(c.displayName));
  // Nama kontak boleh sama asal emailnya beda, jadi yang kembar ditulis dengan emailnya.
  const customerLabel = (c) => (names.filter((n) => n === keyOf(c.displayName)).length > 1 ? `${c.displayName} · ${c.email}` : c.displayName);
  const customerOf = new Map(customers.map((c) => [customerLabel(c), c]));
  const catalog = [...products];
  const productOf = new Map(catalog.map((p) => [p.name, p]));
  const taxes = (companySettings.taxes ?? initialTaxes).filter((t) => t.active);
  const defaultTax = (p) => productTaxes(p.tax, companySettings);

  // Pilihan pajak memuat nama dan tarif seperti di form. Namanya saja tetap diterima, supaya CSV mudah ditulis.
  const taxOf = new Map(taxes.map((t) => [parameterLabel(t), t]));
  const taxCell = (v) => taxes.filter((t) => keyOf(t.name) === keyOf(v)).map(parameterLabel)[0] ?? v;
  const taxInfo = { label: 'Sifat', values: ['', ...taxes.map((t) => (t.effect === 'add' ? 'Menambah tagihan' : 'Memotong pembayaran'))] };
  const once = `Cukup diisi di baris pertama ${word}.`;
  const inGroup = (group) => (f) => ({ ...f, group });
  const fields = [
    { key: 'number', label: `Nomor ${Word}`, group: UMUM, width: 24, required: true, max: 50, rule: `Ulangi nomor yang sama di setiap baris produk dalam satu ${word}. Nomor yang sudah dipakai ditolak.`, example: `${code}-2026-001` },
    { key: 'customer', label: 'Pelanggan', group: UMUM, width: 32, required: true, options: [...customerOf.keys()], ref: { sheet: 'Referensi Pelanggan', label: 'Pelanggan', extra: { label: 'Email', values: customers.map((c) => c.email ?? '') } }, unknown: 'tidak ada di lembar Referensi Pelanggan', rule: `Pilih dari lembar Referensi Pelanggan. ${once}`, example: customerOf.keys().next().value },
    { key: 'date', label: dateLabel, hint: 'DD/MM/YYYY', group: UMUM, width: 22, required: true, date: true, rule: `${dateRule} ${once}`, example: dateExample },
    ...general(once).map(inGroup(UMUM)),

    { key: 'product', label: 'Produk / Jasa', group: RINCIAN, width: 34, required: true, options: catalog.map((p) => p.name), ref: { sheet: 'Referensi Produk', label: 'Produk / Jasa', extra: [{ label: 'Harga Bawaan', values: catalog.map((p) => p.price ?? '') }, { label: 'Pajak Bawaan', values: catalog.map((p) => taxLabel(defaultTax(p) ?? []) ?? NO_TAX) }] }, unknown: 'tidak ada di lembar Referensi Produk', rule: 'Pilih dari lembar Referensi Produk. Satu baris untuk satu produk atau jasa.', example: catalog[0]?.name },
    { key: 'description', label: 'Deskripsi', group: RINCIAN, width: 32, max: 255, rule: 'Kosong berarti memakai deskripsi produk.', example: 'Periode November 2026' },
    { key: 'qty', label: 'Qty', group: RINCIAN, width: 12, required: true, money: true, numFmt: '0', rule: 'Bilangan bulat, minimal 1.', example: '1' },
    { key: 'price', label: 'Harga Satuan', group: RINCIAN, width: 20, money: true, rule: 'Angka tanpa Rp dan pemisah ribuan. Kosong berarti memakai harga produk.', example: '1500000' },
    { key: 'tax', label: 'Pajak', group: RINCIAN, width: 28, options: [NO_TAX, ...taxOf.keys()], ref: { sheet: 'Referensi Pajak', label: 'Pajak', extra: taxInfo }, unknown: 'tidak ada di lembar Referensi Pajak', rule: `Pilih dari daftar, yang isinya pajak aktif di Parameter Pajak. Kosong berarti memakai pajak produk. Pilih ${NO_TAX} bila tidak kena pajak.`, example: [...taxOf.keys()][0] ?? NO_TAX },
    { key: 'tax2', label: 'Pajak Kedua', group: RINCIAN, width: 28, options: [...taxOf.keys()], ref: { sheet: 'Referensi Pajak', label: 'Pajak Kedua' }, unknown: 'tidak ada di lembar Referensi Pajak', rule: 'Hanya bila satu baris kena dua pajak, misalnya PPN dan PPh.', example: [...taxOf.keys()][1] },
    { key: 'inclusive', label: 'Harga Termasuk Pajak', group: RINCIAN, width: 20, options: ['Ya', 'Tidak'], rule: `Kosong berarti Tidak. ${once}`, example: 'Tidak' },

    { key: 'discountType', label: 'Tipe Diskon', group: TAMBAHAN, width: 20, options: DISCOUNTS, rule: `Diskon memotong subtotal satu ${word}. Wajib bila Nilai Diskon diisi. ${once}`, example: PERCENT },
    { key: 'discountValue', label: 'Nilai Diskon', group: TAMBAHAN, width: 18, money: true, rule: `Persentase 0 sampai 100, atau nominal rupiah, sesuai Tipe Diskon. ${once}`, example: '10' },
    ...extras(once).map(inGroup(TAMBAHAN)),
    { key: 'message', label: `Pesan di ${Word}`, group: TAMBAHAN, width: 32, max: 500, rule: `Tercetak di ${word}. ${once}`, example: 'Terima kasih atas kerja sama Anda' },
    { key: 'memo', label: 'Memo Internal', group: TAMBAHAN, width: 32, max: 500, rule: `Tidak terlihat oleh pelanggan. ${once}` },
    { key: 'status', label: 'Simpan Sebagai', group: TAMBAHAN, width: status[0].length + 12, options: status, rule: `${statusRule} ${once}`, example: status[0] },
    ...own(once),
  ];
  const shared = fields.filter((f) => !PER_ROW.includes(f.key));
  const sharedOf = (rows) => Object.fromEntries(shared.map(({ key }) => [key, rows.find((r) => filled(r.values[key]))?.values[key] ?? '']));
  // Kolom tingkat dokumen boleh kosong di baris kedua dan seterusnya, jadi wajibnya diperiksa per dokumen.
  const cellFields = fields.map((f) => (shared.includes(f) ? { ...f, required: false } : f));

  const itemOf = (v) => {
    const p = productOf.get(v.product);
    const chosen = [v.tax, v.tax2].filter((t) => t && t !== NO_TAX).map((name) => ({ ...taxOf.get(name) }));
    return {
      productId: p.id,
      description: v.description || p.description || '',
      qty: v.qty,
      price: v.price ?? p.price ?? 0,
      tax: v.tax ? (chosen.length ? chosen : null) : defaultTax(p),
    };
  };
  const documentOf = (rows) => {
    const s = sharedOf(rows);
    const customer = customerOf.get(s.customer);
    const common = {
      number: rows[0].values.number,
      customerId: customer.id,
      date: s.date,
      ref: s.ref,
      items: rows.map((r) => itemOf(r.values)),
      taxInclusive: s.inclusive === 'Ya',
      discountType: s.discountType && s.discountType !== PERCENT ? 'nominal' : 'percent',
      discountValue: s.discountValue || 0,
      message: s.message,
      memo: s.memo,
      draft: s.status === status[1],
    };
    return { ...common, ...detail(s, customer, common) };
  };

  function checkDocument(rows) {
    const first = rows[0];
    const { errors } = first;
    const s = sharedOf(rows);
    if (taken.has(keyOf(first.values.number))) errors.push(`Nomor ${Word} "${first.values.number}" sudah ada di daftar ${word}`);
    for (const { key, label } of shared) {
      const source = rows.find((r) => filled(r.values[key]));
      if (!source) continue;
      for (const r of rows)
        if (filled(r.values[key]) && r.values[key] !== source.values[key]) r.errors.push(`${label} berbeda dengan baris ${source.n}, padahal nomor ${word}nya sama`);
    }
    // Yang terisi tapi salah sudah dilaporkan di barisnya, jadi tidak dilaporkan lagi sebagai kosong.
    const empty = (key) => !s[key] && rows.every((r) => !r.written[key]);
    for (const f of shared) if (f.required && empty(f.key)) errors.push(`${f.label} wajib diisi`);
    verify({ s, customer: customerOf.get(s.customer), rows, errors });
    if (s.discountValue && empty('discountType')) errors.push('Pilih Tipe Diskon untuk Nilai Diskon yang diisi');
    if (s.discountType === PERCENT && s.discountValue > 100) errors.push('Diskon persentase paling besar 100');

    // Nilai dokumen baru bisa dihitung setelah semua barisnya benar.
    if (rows.some((r) => r.errors.length)) return;
    const made = documentOf(rows);
    const { subtotal, total } = computeTotals(made);
    rows.forEach((r, i) => { r.values.item = made.items[i]; });
    Object.assign(first.values, { total, draft: made.draft, badge: badge(made) });
    if (total <= 0) errors.push(`Total ${word} masih Rp 0. Isi harga atau kurangi diskon`);
    else if (total > MAX_AMOUNT) errors.push(`Total ${word} paling besar ${rupiah(MAX_AMOUNT)}`);
    if (made.discountType === 'nominal' && made.discountValue > subtotal) errors.push(`Diskon lebih besar dari subtotal ${rupiah(subtotal)}`);
    verifyTotal?.({ s, total, errors });
  }

  return {
    noun: word,
    title,
    subtitle: `Buat banyak ${word} sekaligus dari file Excel`,
    file,
    fields,
    template: () =>
      importTemplate({
        noun: noun.toUpperCase(),
        title: `Template impor ${noun.toLowerCase()}`,
        sheet,
        intro: `Isi mulai baris 6. Kolom (*) wajib. Satu baris = satu produk atau jasa. Baris dengan Nomor ${Word} yang sama = satu ${word}.`,
        fields,
        notes: [
          [`${Word} dengan beberapa produk`, `Tulis satu produk per baris dan ulangi Nomor ${Word}. Kolom lain di Informasi Umum serta Diskon & Tambahan cukup diisi di baris pertama.`],
          ...notes,
        ],
        examples: [
          [`${code}-001 | ${catalog[0]?.name ?? 'Produk A'}`, 'Qty 1 | Harga 1500000 | Diskon Persentase (%) 10', 'Produk pertama, lengkap dengan pelanggan dan tanggal'],
          [`${code}-001 | ${catalog[1]?.name ?? 'Produk B'}`, 'Qty 2 | Harga 250000', `Produk kedua di ${word} yang sama`],
          [`${code}-002 | ${catalog[0]?.name ?? 'Produk A'}`, `Nomor baru berarti ${word} baru`, `${Word} berikutnya`],
        ],
      }),
    count: (items) => groupsOf(items).size,
    check(rows) {
      const items = rows.map(({ n, cells }) => {
        const { values, errors } = checkCells({ ...cells, tax: taxCell(cells.tax), tax2: taxCell(cells.tax2) }, cellFields);
        if (values.qty !== null && !(Number.isInteger(values.qty) && values.qty >= 1)) errors.push('Qty harus bilangan bulat, minimal 1');
        if (values.tax2 && cells.tax === '') errors.push('Isi kolom Pajak dulu sebelum Pajak Kedua');
        else if (values.tax2 && values.tax === NO_TAX) errors.push(`Pajak Kedua dikosongkan bila Pajak diisi ${NO_TAX}`);
        else if (values.tax2 && values.tax2 === values.tax) errors.push('Pajak Kedua sama dengan Pajak');
        if (values.qty * values.price > MAX_AMOUNT) errors.push(`Jumlah per baris paling besar ${rupiah(MAX_AMOUNT)}`);
        return { n, values, errors, written: Object.fromEntries(shared.map(({ key }) => [key, cells[key] !== ''])) };
      });
      for (const group of groupsOf(items).values()) checkDocument(group);
      return items;
    },
    build(items) {
      const at = nowIso();
      const stamp = Date.now();
      return [...groupsOf(items).values()].map((rows, i) => {
        const made = { ...documentOf(rows), id: `${idPrefix}${stamp}-${i}`, createdAt: at, updatedAt: at };
        return logActivity(made, made.draft ? 'created' : 'issued', 'Impor Excel');
      });
    },
    columns: [
      { label: Word, nowrap: true, strong: true, render: (v) => v.number, sub: (v) => [v.date && formatDate(v.date), v.badge, v.draft && 'Draf'].filter(Boolean).join(' · ') },
      { label: 'Pelanggan', render: (v) => v.customer, sub: (v) => v.unit },
      { label: 'Produk / jasa', render: (v) => v.product, sub: (v) => v.item && (taxLabel(v.item.tax) ?? NO_TAX) },
      { label: 'Jumlah', right: true, render: (v) => v.item && rupiah(lineAmount(v.item)), sub: (v) => v.item && `${v.item.qty} × ${rupiah(v.item.price)}` },
      { label: `Total ${word}`, right: true, strong: true, render: (v) => v.total > 0 && rupiah(v.total), sub: (v) => v.total > 0 && v.discountValue > 0 && `Diskon ${v.discountType === PERCENT ? `${String(v.discountValue).replace('.', ',')}%` : rupiah(v.discountValue)}` },
    ],
  };
}

// ---- Kolom yang dipakai lebih dari satu jenis dokumen ----
export const termField = (rule, once) => ({ key: 'term', label: 'Syarat Pembayaran', width: 22, options: paymentTerms.map((t) => t.label), rule: `${rule} ${once}`, example: 'Net 30' });
export const refField = (once) => ({ key: 'ref', label: 'Nomor Referensi Pelanggan', hint: 'PO / Ref', width: 30, max: 100, rule: once, example: 'PO-2026/05' });
export const termsField = (once) => ({ key: 'terms', label: 'Syarat & Ketentuan', width: 40, max: 2000, lines: true, rule: `Tercetak di dokumen. Boleh lebih dari satu baris dalam satu sel. ${once}`, example: 'Pembayaran 50% di muka' });
/** Penawaran dan pesanan tidak menagih, jadi syarat pembayarannya tidak mengubah tanggal lain. */
export const termOf = (s, customer) => paymentTerms.find((t) => (s.term ? t.label === s.term : t.value === customer.term))?.value ?? 'custom';
