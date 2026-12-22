// Aturan impor Excel untuk Faktur Penjualan. Kolomnya mengikuti tiga langkah form Buat Faktur
// (SaleForm). Satu baris = satu produk; baris dengan Nomor Faktur yang sama = satu faktur.
//
// Faktur lama: faktur bertanggal sampai tanggal konversi di menu Saldo Awal. Piutangnya sudah
// tercatat di jurnal Saldo Awal, jadi faktur ini hanya rinciannya: tidak membuat jurnal dan tidak
// dihitung sebagai penjualan. Pelunasannya tetap dijurnal.
//   opening: { paid, date } paid = yang sudah dibayar sebelum pindah, date = tanggal konversi
import { MAX_AMOUNT } from '@/pages/DaftarAkun/journalRules.js';
import { canBeInvoiced, formatAddress } from '@/pages/Kontak/utils.js';
import { initialTaxes, taxLabel as parameterLabel } from '@/pages/Pembelian/itemTaxes.js';
import { isPublished, openingOf, valuesOf } from '@/pages/SaldoAwal/opening.js';
import { checkCells, importTemplate, keyOf } from '@/lib/importSheet.js';
import { initialSale, lockedMessage, paymentTerms, periodLocked, products } from './data.js';
import { accountLabel, receivableBase } from './journal.js';
import { RECEIVABLE_ACCOUNTS } from './receivables.js';
import { addDays, computeTotals, formatDate, lineAmount, logActivity, nowIso, productTaxes, rupiah, taxLabel } from './utils.js';

const UMUM = 'INFORMASI UMUM';
const RINCIAN = 'RINCIAN PRODUK & JASA';
const TAMBAHAN = 'DISKON & TAMBAHAN';
const LAMA = 'KHUSUS FAKTUR LAMA';
const NO_TAX = 'Tanpa Pajak';
const PERCENT = 'Persentase (%)';
const DISCOUNTS = [PERCENT, 'Nominal (Rp)'];

// Isian tingkat faktur: cukup ditulis di baris pertama, dan tidak boleh berbeda antarbaris.
const SHARED = ['customer', 'date', 'term', 'due', 'unit', 'ref', 'address', 'inclusive', 'discountType', 'discountValue', 'taxNumber', 'dppOther', 'message', 'memo', 'status', 'paid'];
const filled = (v) => v !== '' && v !== null && v !== undefined;
const sharedOf = (rows) => Object.fromEntries(SHARED.map((k) => [k, rows.find((r) => filled(r.values[k]))?.values[k] ?? '']));
const groupsOf = (items) => {
  const groups = new Map();
  for (const it of items) {
    const key = keyOf(it.values.number);
    if (key) groups.set(key, [...(groups.get(key) ?? []), it]);
  }
  return groups;
};

/** Per akun piutang: nilai di Saldo Awal dibanding total sisa faktur lama, termasuk `incoming` yang akan diimpor. */
export function openingMatch({ sales, journals }, incoming = []) {
  const old = incoming.filter((s) => s.opening);
  if (!old.length) return null;
  const j = openingOf(journals);
  const values = isPublished(j) ? valuesOf(j.lines) : {};
  const invoices = {};
  for (const s of [...sales.filter((x) => x.opening && !x.cancelledAt), ...old])
    for (const [code, n] of Object.entries(receivableBase(s))) invoices[code] = (invoices[code] ?? 0) + n;
  const codes = new Set([...RECEIVABLE_ACCOUNTS.filter((c) => values[c]), ...Object.keys(invoices)]);
  return [...codes].sort().map((code) => {
    const opening = (values[code]?.debit ?? 0) - (values[code]?.credit ?? 0);
    return { code, label: accountLabel(code), opening, invoices: invoices[code] ?? 0, diff: opening - (invoices[code] ?? 0) };
  });
}

/** Spesifikasi ImportModal. build() mengembalikan faktur lengkap yang siap disimpan. */
export function invoiceImport({ sales, contacts, journals, companySettings }) {
  const customers = contacts.filter(canBeInvoiced);
  const names = customers.map((c) => keyOf(c.displayName));
  // Nama kontak boleh sama asal emailnya beda, jadi yang kembar ditulis dengan emailnya.
  const customerLabel = (c) => (names.filter((n) => n === keyOf(c.displayName)).length > 1 ? `${c.displayName} · ${c.email}` : c.displayName);
  const customerOf = new Map(customers.map((c) => [customerLabel(c), c]));
  const catalog = [...products];
  const productOf = new Map(catalog.map((p) => [p.name, p]));
  const taxes = (companySettings.taxes ?? initialTaxes).filter((t) => t.active);
  const defaultTax = (p) => productTaxes(p.tax, companySettings);
  const published = openingOf(journals);
  const conversion = isPublished(published) ? published.date : null;
  const isOld = (date) => !!conversion && !!date && date <= conversion;

  // Pilihan pajak memuat nama dan tarif seperti di form. Namanya saja tetap diterima, supaya CSV mudah ditulis.
  const taxOf = new Map(taxes.map((t) => [parameterLabel(t), t]));
  const taxCell = (v) => taxes.filter((t) => keyOf(t.name) === keyOf(v)).map(parameterLabel)[0] ?? v;
  const taxInfo = { label: 'Sifat', values: ['', ...taxes.map((t) => (t.effect === 'add' ? 'Menambah tagihan' : 'Memotong pembayaran'))] };
  const once = 'Cukup diisi di baris pertama faktur.';
  const fields = [
    { key: 'number', label: 'Nomor Faktur', group: UMUM, width: 24, required: true, max: 50, rule: 'Ulangi nomor yang sama di setiap baris produk dalam satu faktur. Nomor yang sudah dipakai ditolak.', example: 'INV-2026-001' },
    { key: 'customer', label: 'Pelanggan', group: UMUM, width: 32, required: true, options: [...customerOf.keys()], ref: { sheet: 'Referensi Pelanggan', label: 'Pelanggan', extra: { label: 'Email', values: customers.map((c) => c.email ?? '') } }, unknown: 'tidak ada di lembar Referensi Pelanggan', rule: `Pilih dari lembar Referensi Pelanggan. ${once}`, example: customerOf.keys().next().value },
    { key: 'date', label: 'Tanggal Transaksi', hint: 'DD/MM/YYYY', group: UMUM, width: 22, required: true, date: true, rule: `Tanggal di periode yang sudah ditutup ditolak${conversion ? `, kecuali faktur lama bertanggal sampai ${formatDate(conversion)}` : ''}. ${once}`, example: '04/11/2026' },
    { key: 'term', label: 'Syarat Pembayaran', group: UMUM, width: 22, options: paymentTerms.map((t) => t.label), rule: `Kosong berarti memakai termin pelanggan. ${once}`, example: 'Net 30' },
    { key: 'due', label: 'Tanggal Jatuh Tempo', hint: 'DD/MM/YYYY', group: UMUM, width: 24, date: true, rule: `Kosong berarti dihitung dari syarat pembayaran. ${once}`, example: '04/12/2026' },
    { key: 'unit', label: 'Unit / Tower', group: UMUM, width: 22, max: 100, rule: `Unit yang ditagih. ${once}`, example: 'Tower A / Unit 12-03' },
    { key: 'ref', label: 'Nomor Referensi Pelanggan', hint: 'PO / Ref', group: UMUM, width: 30, max: 100, rule: once, example: 'PO-2026/05' },
    { key: 'address', label: 'Alamat Penagihan', group: UMUM, width: 36, max: 500, rule: `Kosong berarti memakai alamat penagihan di Kontak. ${once}`, example: 'Jl. TB Simatupang No. 21' },

    { key: 'product', label: 'Produk / Jasa', group: RINCIAN, width: 34, required: true, options: catalog.map((p) => p.name), ref: { sheet: 'Referensi Produk', label: 'Produk / Jasa', extra: [{ label: 'Harga Bawaan', values: catalog.map((p) => p.price ?? '') }, { label: 'Pajak Bawaan', values: catalog.map((p) => taxLabel(defaultTax(p) ?? []) ?? NO_TAX) }] }, unknown: 'tidak ada di lembar Referensi Produk', rule: 'Pilih dari lembar Referensi Produk. Satu baris untuk satu produk atau jasa.', example: catalog[0]?.name },
    { key: 'description', label: 'Deskripsi', group: RINCIAN, width: 32, max: 255, rule: 'Kosong berarti memakai deskripsi produk.', example: 'Periode November 2026' },
    { key: 'qty', label: 'Qty', group: RINCIAN, width: 12, required: true, money: true, numFmt: '0', rule: 'Bilangan bulat, minimal 1.', example: '1' },
    { key: 'price', label: 'Harga Satuan', group: RINCIAN, width: 20, money: true, rule: 'Angka tanpa Rp dan pemisah ribuan. Kosong berarti memakai harga produk.', example: '1500000' },
    { key: 'tax', label: 'Pajak', group: RINCIAN, width: 28, options: [NO_TAX, ...taxOf.keys()], ref: { sheet: 'Referensi Pajak', label: 'Pajak', extra: taxInfo }, unknown: 'tidak ada di lembar Referensi Pajak', rule: `Pilih dari daftar, yang isinya pajak aktif di Parameter Pajak. Kosong berarti memakai pajak produk. Pilih ${NO_TAX} bila tidak kena pajak.`, example: [...taxOf.keys()][0] ?? NO_TAX },
    { key: 'tax2', label: 'Pajak Kedua', group: RINCIAN, width: 28, options: [...taxOf.keys()], ref: { sheet: 'Referensi Pajak', label: 'Pajak Kedua' }, unknown: 'tidak ada di lembar Referensi Pajak', rule: 'Hanya bila satu baris kena dua pajak, misalnya PPN dan PPh.', example: [...taxOf.keys()][1] },
    { key: 'inclusive', label: 'Harga Termasuk Pajak', group: RINCIAN, width: 20, options: ['Ya', 'Tidak'], rule: `Kosong berarti Tidak. ${once}`, example: 'Tidak' },

    { key: 'discountType', label: 'Tipe Diskon', group: TAMBAHAN, width: 20, options: DISCOUNTS, rule: `Diskon memotong subtotal satu faktur. Wajib bila Nilai Diskon diisi. ${once}`, example: PERCENT },
    { key: 'discountValue', label: 'Nilai Diskon', group: TAMBAHAN, width: 18, money: true, rule: `Persentase 0 sampai 100, atau nominal rupiah, sesuai Tipe Diskon. ${once}`, example: '10' },
    { key: 'taxNumber', label: 'Nomor Seri Faktur Pajak', group: TAMBAHAN, width: 26, max: 50, rule: `Dari Coretax. ${once}`, example: '010.000-26.00000000' },
    { key: 'dppOther', label: 'DPP Nilai Lain', group: TAMBAHAN, width: 20, money: true, rule: `Kosongkan bila sama dengan subtotal setelah diskon. ${once}` },
    { key: 'message', label: 'Pesan di Faktur', group: TAMBAHAN, width: 32, max: 500, rule: `Tercetak di faktur. ${once}`, example: 'Terima kasih atas kerja sama Anda' },
    { key: 'memo', label: 'Memo Internal', group: TAMBAHAN, width: 32, max: 500, rule: `Tidak terlihat oleh pelanggan. ${once}` },
    { key: 'status', label: 'Simpan Sebagai', group: TAMBAHAN, width: 18, options: ['Terbit', 'Draf'], rule: `Kosong berarti Terbit. Draf belum menagih dan masih bisa diubah. ${once}`, example: 'Terbit' },

    { key: 'paid', label: 'Sudah Dibayar', group: LAMA, width: 38, money: true, rule: `Hanya untuk faktur lama yang sudah dibayar sebagian sebelum pindah ke Jurnal. Faktur lain dikosongkan; pembayarannya dicatat lewat Catat Pembayaran. ${once}` },
  ];
  const labels = Object.fromEntries(fields.map((f) => [f.key, f.label]));
  // Kolom tingkat faktur boleh kosong di baris kedua dan seterusnya, jadi wajibnya diperiksa per faktur.
  const cellFields = fields.map((f) => (SHARED.includes(f.key) ? { ...f, required: false } : f));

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
  const scheduleOf = (s, customer) => {
    const chosen = paymentTerms.find((t) => (s.term ? t.label === s.term : t.value === customer?.term));
    const days = chosen ? chosen.days : s.term ? null : customer?.termDays;
    const due = days == null ? null : addDays(s.date, days);
    return { dueDate: s.due || due, term: chosen && (!s.due || s.due === due) ? chosen.value : 'custom' };
  };
  const saleOf = (rows) => {
    const s = sharedOf(rows);
    const customer = customerOf.get(s.customer);
    return {
      ...initialSale(),
      number: rows[0].values.number,
      customerId: customer.id,
      ...scheduleOf(s, customer),
      date: s.date,
      unit: s.unit,
      ref: s.ref,
      billingAddress: s.address || formatAddress(customer.billing),
      items: rows.map((r) => itemOf(r.values)),
      taxInclusive: s.inclusive === 'Ya',
      discountType: s.discountType && s.discountType !== PERCENT ? 'nominal' : 'percent',
      discountValue: s.discountValue || 0,
      taxInvoiceNumber: s.taxNumber,
      dppOther: s.dppOther || 0,
      message: s.message,
      memo: s.memo,
      draft: s.status === 'Draf',
      ...(isOld(s.date) && { opening: { paid: s.paid || 0, date: conversion } }),
    };
  };

  // Faktur lama yang dibatalkan boleh diimpor ulang dengan nomor yang sama.
  const taken = new Set(sales.filter((s) => !(s.opening && s.cancelledAt)).map((s) => keyOf(s.number)));

  function checkInvoice(rows) {
    const first = rows[0];
    const { errors } = first;
    const s = sharedOf(rows);
    if (taken.has(keyOf(first.values.number))) errors.push(`Nomor Faktur "${first.values.number}" sudah ada di daftar faktur`);
    for (const key of SHARED) {
      const source = rows.find((r) => filled(r.values[key]));
      if (!source) continue;
      for (const r of rows)
        if (filled(r.values[key]) && r.values[key] !== source.values[key]) r.errors.push(`${labels[key]} berbeda dengan baris ${source.n}, padahal nomor fakturnya sama`);
    }
    // Yang terisi tapi salah sudah dilaporkan di barisnya, jadi tidak dilaporkan lagi sebagai kosong.
    const empty = (key) => !s[key] && rows.every((r) => !r.written[key]);
    if (empty('customer')) errors.push('Pelanggan wajib diisi');
    if (empty('date')) errors.push('Tanggal Transaksi wajib diisi');

    const old = isOld(s.date);
    if (!old && periodLocked(s.date))
      errors.push(`${lockedMessage(s.date)}${conversion ? `. Faktur lama hanya sampai tanggal konversi ${formatDate(conversion)}` : '. Untuk faktur lama, isi menu Saldo Awal lebih dulu'}`);
    if (old && s.status === 'Draf') errors.push('Faktur lama tidak bisa disimpan sebagai Draf');
    if (!old && s.date && s.paid) errors.push('Sudah Dibayar hanya untuk faktur lama. Catat pembayarannya setelah faktur disimpan');
    if (s.date && s.customer && !rows.some((r) => r.written.due && !r.values.due)) {
      const { dueDate } = scheduleOf(s, customerOf.get(s.customer));
      if (!dueDate) errors.push('Isi Tanggal Jatuh Tempo, atau pilih Syarat Pembayaran selain Custom');
      else if (dueDate < s.date) errors.push('Tanggal Jatuh Tempo tidak boleh sebelum Tanggal Transaksi');
    }
    if (s.discountValue && empty('discountType')) errors.push('Pilih Tipe Diskon untuk Nilai Diskon yang diisi');
    if (s.discountType === PERCENT && s.discountValue > 100) errors.push('Diskon persentase paling besar 100');
    if (s.paid && !Number.isInteger(s.paid)) errors.push('Sudah Dibayar harus rupiah bulat, tanpa desimal');

    // Nilai faktur baru bisa dihitung setelah semua barisnya benar.
    if (rows.some((r) => r.errors.length)) return;
    const sale = saleOf(rows);
    const { subtotal, total } = computeTotals(sale);
    rows.forEach((r, i) => { r.values.item = sale.items[i]; });
    Object.assign(first.values, { total, old, draft: sale.draft });
    if (total <= 0) errors.push('Total faktur masih Rp 0. Isi harga atau kurangi diskon');
    else if (total > MAX_AMOUNT) errors.push(`Total faktur paling besar ${rupiah(MAX_AMOUNT)}`);
    if (sale.discountType === 'nominal' && sale.discountValue > subtotal) errors.push(`Diskon lebih besar dari subtotal ${rupiah(subtotal)}`);
    if (s.paid && s.paid >= total) errors.push(`Sudah Dibayar harus kurang dari total faktur ${rupiah(total)}. Faktur lunas tidak perlu diimpor`);
  }

  return {
    noun: 'faktur',
    title: 'Impor Faktur',
    subtitle: 'Buat banyak faktur sekaligus dari file Excel',
    file: 'template-impor-faktur-penjualan.xlsx',
    fields,
    template: () =>
      importTemplate({
        noun: 'FAKTUR PENJUALAN',
        title: 'Template impor faktur penjualan',
        sheet: 'Template Faktur',
        intro: 'Isi mulai baris 6. Kolom (*) wajib. Satu baris = satu produk atau jasa. Baris dengan Nomor Faktur yang sama = satu faktur.',
        fields,
        notes: [
          ['Faktur dengan beberapa produk', 'Tulis satu produk per baris dan ulangi Nomor Faktur. Kolom lain di Informasi Umum serta Diskon & Tambahan cukup diisi di baris pertama.'],
          ['Faktur lama', conversion
            ? `Faktur bertanggal sampai ${formatDate(conversion)} (tanggal konversi di menu Saldo Awal) dianggap faktur lama yang belum lunas. Piutangnya sudah tercatat di Saldo Awal, jadi tidak dijurnal lagi dan tidak menambah penjualan.`
            : 'Untuk memasukkan faktur lama yang belum lunas, isi dan publikasikan menu Saldo Awal lebih dulu.'],
        ],
        examples: [
          [`INV-001 | ${catalog[0]?.name ?? 'Produk A'}`, 'Qty 1 | Harga 1500000 | Diskon Persentase (%) 10', 'Produk pertama, lengkap dengan pelanggan dan tanggal'],
          [`INV-001 | ${catalog[1]?.name ?? 'Produk B'}`, 'Qty 2 | Harga 250000', 'Produk kedua di faktur yang sama'],
          [`INV-002 | ${catalog[0]?.name ?? 'Produk A'}`, 'Nomor baru berarti faktur baru', 'Faktur berikutnya'],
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
        return { n, values, errors, written: Object.fromEntries(SHARED.map((k) => [k, cells[k] !== ''])) };
      });
      for (const group of groupsOf(items).values()) checkInvoice(group);
      return items;
    },
    build(items) {
      const at = nowIso();
      const stamp = Date.now();
      return [...groupsOf(items).values()].map((rows, i) => {
        const sale = { ...saleOf(rows), id: `s${stamp}-${i}`, createdAt: at, updatedAt: at };
        return logActivity(sale, sale.draft ? 'created' : 'issued', 'Impor Excel');
      });
    },
    columns: [
      { label: 'Faktur', nowrap: true, strong: true, render: (v) => v.number, sub: (v) => [v.date && formatDate(v.date), v.old && 'Faktur lama', v.draft && 'Draf'].filter(Boolean).join(' · ') },
      { label: 'Pelanggan', render: (v) => v.customer, sub: (v) => v.unit },
      { label: 'Produk / jasa', render: (v) => v.product, sub: (v) => v.item && (taxLabel(v.item.tax) ?? NO_TAX) },
      { label: 'Jumlah', right: true, render: (v) => v.item && rupiah(lineAmount(v.item)), sub: (v) => v.item && `${v.item.qty} × ${rupiah(v.item.price)}` },
      { label: 'Total faktur', right: true, strong: true, render: (v) => v.total > 0 && rupiah(v.total), sub: (v) => v.total > 0 && v.discountValue > 0 && `Diskon ${v.discountType === PERCENT ? `${String(v.discountValue).replace('.', ',')}%` : rupiah(v.discountValue)}` },
    ],
  };
}
