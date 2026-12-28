// Impor Excel untuk Faktur Penjualan. Kolom dan aturan yang sama dengan penawaran dan pesanan ada
// di saleImport.js; di sini hanya yang khusus faktur.
//
// Faktur lama: faktur bertanggal sampai tanggal konversi di menu Saldo Awal. Piutangnya sudah
// tercatat di jurnal Saldo Awal, jadi faktur ini hanya rinciannya: tidak membuat jurnal dan tidak
// dihitung sebagai penjualan. Pelunasannya tetap dijurnal.
//   opening: { paid, date } paid = yang sudah dibayar sebelum pindah, date = tanggal konversi
import { exampleDate } from '@/lib/today.js';
import { formatAddress } from '@/pages/Kontak/utils.js';
import { isPublished, openingOf, valuesOf } from '@/pages/SaldoAwal/opening.js';
import { keyOf } from '@/lib/importSheet.js';
import { initialSale, lockedMessage, paymentTerms, periodLocked } from './data.js';
import { accountLabel, receivableBase } from './journal.js';
import { RECEIVABLE_ACCOUNTS } from './receivables.js';
import { refField, saleImport, termField } from './saleImport.js';
import { addDays, formatDate, rupiah } from './utils.js';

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
  const published = openingOf(journals);
  const conversion = isPublished(published) ? published.date : null;
  const isOld = (date) => !!conversion && !!date && date <= conversion;
  const scheduleOf = (s, customer) => {
    const chosen = paymentTerms.find((t) => (s.term ? t.label === s.term : t.value === customer?.term));
    const days = chosen ? chosen.days : s.term ? null : customer?.termDays;
    const due = days == null ? null : addDays(s.date, days);
    return { dueDate: s.due || due, term: chosen && (!s.due || s.due === due) ? chosen.value : 'custom' };
  };

  return saleImport({
    word: 'faktur',
    code: 'INV',
    title: 'Impor Faktur',
    file: 'template-impor-faktur-penjualan.xlsx',
    noun: 'Faktur Penjualan',
    sheet: 'Template Faktur',
    idPrefix: 's',
    // Faktur lama yang dibatalkan boleh diimpor ulang dengan nomor yang sama.
    taken: new Set(sales.filter((s) => !(s.opening && s.cancelledAt)).map((s) => keyOf(s.number))),
    contacts,
    companySettings,
    dateLabel: 'Tanggal Transaksi',
    dateRule: `Tanggal di periode yang sudah ditutup ditolak${conversion ? `, kecuali faktur lama bertanggal sampai ${formatDate(conversion)}` : ''}.`,
    general: (once) => [
      termField('Kosong berarti memakai termin pelanggan.', once),
      { key: 'due', label: 'Tanggal Jatuh Tempo', hint: 'DD/MM/YYYY', width: 24, date: true, rule: `Kosong berarti dihitung dari syarat pembayaran. ${once}`, example: exampleDate(30) },
      { key: 'unit', label: 'Unit / Tower', width: 22, max: 100, rule: `Unit yang ditagih. ${once}`, example: 'Tower A / Unit 12-03' },
      refField(once),
      { key: 'address', label: 'Alamat Penagihan', width: 36, max: 500, rule: `Kosong berarti memakai alamat penagihan di Kontak. ${once}`, example: 'Jl. TB Simatupang No. 21' },
    ],
    extras: (once) => [
      { key: 'taxNumber', label: 'Nomor Seri Faktur Pajak', width: 26, max: 50, rule: `Dari Coretax. ${once}`, example: '010.000-26.00000000' },
      { key: 'dppOther', label: 'DPP Nilai Lain', width: 20, money: true, rule: `Kosongkan bila sama dengan subtotal setelah diskon. ${once}` },
    ],
    status: ['Terbit', 'Draf'],
    statusRule: 'Kosong berarti Terbit. Draf belum menagih dan masih bisa diubah.',
    own: (once) => [
      { key: 'paid', label: 'Sudah Dibayar', group: 'KHUSUS FAKTUR LAMA', width: 38, money: true, rule: `Hanya untuk faktur lama yang sudah dibayar sebagian sebelum pindah ke Jurnal. Faktur lain dikosongkan; pembayarannya dicatat lewat Catat Pembayaran. ${once}` },
    ],
    notes: [
      ['Faktur lama', conversion
        ? `Faktur bertanggal sampai ${formatDate(conversion)} (tanggal konversi di menu Saldo Awal) dianggap faktur lama yang belum lunas. Piutangnya sudah tercatat di Saldo Awal, jadi tidak dijurnal lagi dan tidak menambah penjualan.`
        : 'Untuk memasukkan faktur lama yang belum lunas, isi dan publikasikan menu Saldo Awal lebih dulu.'],
    ],
    badge: (sale) => sale.opening && 'Faktur lama',
    verify({ s, customer, rows, errors }) {
      const old = isOld(s.date);
      if (!old && periodLocked(s.date))
        errors.push(`${lockedMessage(s.date)}${conversion ? `. Faktur lama hanya sampai tanggal konversi ${formatDate(conversion)}` : '. Untuk faktur lama, isi menu Saldo Awal lebih dulu'}`);
      if (old && s.status === 'Draf') errors.push('Faktur lama tidak bisa disimpan sebagai Draf');
      if (!old && s.date && s.paid) errors.push('Sudah Dibayar hanya untuk faktur lama. Catat pembayarannya setelah faktur disimpan');
      if (s.date && customer && !rows.some((r) => r.written.due && !r.values.due)) {
        const { dueDate } = scheduleOf(s, customer);
        if (!dueDate) errors.push('Isi Tanggal Jatuh Tempo, atau pilih Syarat Pembayaran selain Custom');
        else if (dueDate < s.date) errors.push('Tanggal Jatuh Tempo tidak boleh sebelum Tanggal Transaksi');
      }
      if (s.paid && !Number.isInteger(s.paid)) errors.push('Sudah Dibayar harus rupiah bulat, tanpa desimal');
    },
    verifyTotal({ s, total, errors }) {
      if (s.paid && s.paid >= total) errors.push(`Sudah Dibayar harus kurang dari total faktur ${rupiah(total)}. Faktur lunas tidak perlu diimpor`);
    },
    detail: (s, customer, common) => ({
      ...initialSale(),
      ...common,
      ...scheduleOf(s, customer),
      unit: s.unit,
      billingAddress: s.address || formatAddress(customer.billing),
      taxInvoiceNumber: s.taxNumber,
      dppOther: s.dppOther || 0,
      ...(isOld(s.date) && { opening: { paid: s.paid || 0, date: conversion } }),
    }),
  });
}
