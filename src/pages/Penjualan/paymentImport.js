// Impor Excel untuk Pembayaran Masuk. Satu baris = satu pembayaran pada satu faktur, dengan aturan
// yang sama seperti form Catat Pembayaran (PaymentModal). Pemakaian kredit pelanggan tidak bisa
// diimpor karena harus memilih returnya.
import { exampleDate } from '@/lib/today.js';
import { checkCells, importTemplate, keyOf } from '@/lib/importSheet.js';
import { paymentMethodsOf } from '@/pages/Pengaturan/transactionMaster.js';
import { toCustomer } from '@/pages/Kontak/utils.js';
import { depositAccounts, lockedMessage, periodLocked } from './data.js';
import { WITHHOLDING_TYPES } from './journal.js';
import { activePayments, canPay, computeTotals, formatDate, logActivity, nowIso, rupiah, STATUS, statusOf } from './utils.js';

const FAKTUR = 'FAKTUR';
const BAYAR = 'PEMBAYARAN';
const TAMBAHAN = 'TAMBAHAN';

/** Spesifikasi ImportModal. build() mengembalikan daftar { saleId, payment } untuk applyPayments(). */
export function paymentImport({ sales, contactsById, companySettings }) {
  const nameOf = (sale) => toCustomer(contactsById[sale.customerId])?.name ?? '';
  const open = sales.filter(canPay);
  // Nomor yang sama bisa dipakai lagi setelah faktur lamanya dibatalkan, jadi yang masih menagih didahulukan.
  const saleOf = new Map([...sales.filter((s) => s.number && !canPay(s)), ...open].map((s) => [keyOf(s.number), s]));
  const methods = paymentMethodsOf(companySettings);
  const accounts = depositAccounts.map((a) => ({ value: a.value, label: a.label.replace(' - ', ' · ') }));
  const accountOf = (label) => accounts.find((a) => a.label === label);
  const defaultAccount = (method) => accounts.find((a) => a.value === methods.find((m) => m.name === method)?.account);
  const cuts = WITHHOLDING_TYPES.map((t) => t.label);

  const fields = [
    { key: 'number', label: 'Nomor Faktur', group: FAKTUR, width: 32, required: true, options: open.map((s) => s.number), ref: { sheet: 'Referensi Faktur', label: 'Nomor Faktur', extra: [{ label: 'Pelanggan', values: open.map(nameOf) }, { label: 'Tanggal Faktur', values: open.map((s) => formatDate(s.date)) }, { label: 'Sisa Tagihan', values: open.map((s) => computeTotals(s).balance) }] }, rule: 'Pilih dari lembar Referensi Faktur, yang isinya faktur belum lunas beserta sisa tagihannya. Untuk cicilan, tulis nomor yang sama di baris lain.', example: open[0]?.number ?? 'INV-2026-001' },

    { key: 'date', label: 'Tanggal Pembayaran', hint: 'DD/MM/YYYY', group: BAYAR, width: 24, required: true, date: true, rule: 'Tidak boleh sebelum tanggal faktur atau di periode yang sudah ditutup.', example: exampleDate() },
    { key: 'amount', label: 'Jumlah Pembayaran', group: BAYAR, width: 24, required: true, money: true, rule: 'Angka tanpa Rp dan pemisah ribuan, paling besar sebesar sisa tagihan. Bila pelanggan memotong PPh, tulis jumlah sebelum dipotong.', example: '1500000' },
    { key: 'method', label: 'Cara Pembayaran', group: BAYAR, width: 26, required: true, options: methods.map((m) => m.name), ref: { sheet: 'Referensi Pembayaran', label: 'Cara Pembayaran', extra: { label: 'Akun Bawaan', values: methods.map((m) => defaultAccount(m.name)?.label ?? '') } }, unknown: 'belum ada di menu Metode Pembayaran', rule: 'Pilih dari daftar, yang isinya menu Metode Pembayaran.', example: methods[0]?.name },
    { key: 'account', label: 'Setor ke Akun', group: BAYAR, width: 38, byCode: true, options: accounts.map((a) => a.label), ref: { sheet: 'Referensi Akun', label: 'Setor ke Akun' }, unknown: 'tidak ada di lembar Referensi Akun', rule: 'Rekening bank atau kas penerima. Boleh kosong bila cara pembayarannya punya akun bawaan. Nomor akunnya saja juga diterima.', example: accounts[0]?.label },

    { key: 'withholding', label: 'Potongan Pajak Pelanggan', group: TAMBAHAN, width: 34, options: cuts, ref: { sheet: 'Referensi Potongan', label: 'Potongan Pajak Pelanggan' }, unknown: 'tidak ada di lembar Referensi Potongan', rule: 'Isi bila pelanggan memotong PPh saat membayar. Kosong berarti tidak dipotong.', example: cuts[1] },
    { key: 'tags', label: 'Tag', group: TAMBAHAN, width: 24, max: 200, rule: 'Untuk mengelompokkan pembayaran di laporan. Pisahkan dengan koma bila lebih dari satu.', example: 'Tower A' },
    { key: 'memo', label: 'Catatan', group: TAMBAHAN, width: 36, max: 500, rule: 'Kosong berarti "Pembayaran faktur" diikuti nomornya.', example: 'Transfer lewat BCA' },
  ];
  // Nomor fakturnya dicari sendiri supaya faktur yang lunas atau masih draf punya alasan yang jelas.
  const cellFields = fields.map((f) => (f.key === 'number' ? { ...f, options: undefined } : f));

  const refuse = (sale) => {
    const s = statusOf(sale);
    if (s === 'draft') return 'masih draf, terbitkan dulu';
    return s === 'paid' ? 'sudah lunas' : `berstatus ${STATUS[s].label.toLowerCase()}, tidak bisa dibayar`;
  };

  return {
    noun: 'pembayaran',
    title: 'Impor Pembayaran',
    subtitle: 'Catat banyak pembayaran pelanggan sekaligus dari file Excel',
    file: 'template-impor-pembayaran-masuk.xlsx',
    fields,
    template: () =>
      importTemplate({
        noun: 'PEMBAYARAN MASUK',
        title: 'Template impor pembayaran masuk',
        sheet: 'Template Pembayaran',
        intro: 'Isi mulai baris 6. Kolom (*) wajib. Satu baris = satu pembayaran untuk satu faktur.',
        fields,
        notes: [
          ['Satu transfer untuk beberapa faktur', 'Tulis satu baris untuk setiap faktur, dengan jumlah sesuai bagian masing-masing.'],
          ['Pembayaran yang sama', 'Baris dengan faktur, tanggal, dan jumlah yang sama dengan pembayaran yang sudah tercatat akan ditolak, supaya tidak tercatat dua kali.'],
          ['Kredit pelanggan dan bukti transfer', 'Pembayaran memakai kredit retur, atau yang perlu lampiran bukti, dicatat lewat Catat Pembayaran di faktur.'],
        ],
        examples: [
          [`INV-001 | ${exampleDate(-6)}`, 'Jumlah 1500000', 'Lunas bila sama dengan sisa tagihan'],
          [`INV-002 | ${exampleDate(-6)}`, 'Jumlah 500000', 'Kurang dari sisa tagihan, jadi dibayar sebagian'],
          [`INV-002 | ${exampleDate()}`, 'Jumlah 250000', 'Cicilan berikutnya untuk faktur yang sama'],
        ],
      }),
    check(rows) {
      const used = new Map(); // id faktur → jumlah di baris-baris sebelumnya
      const seen = new Map();
      return rows.map(({ n, cells }) => {
        const { values, errors } = checkCells(cells, cellFields);
        const v = values;
        const sale = saleOf.get(keyOf(v.number));
        if (v.number && !sale) errors.push(`Nomor Faktur "${v.number}" tidak ditemukan`);
        if (sale) v.customer = nameOf(sale);
        if (sale && !canPay(sale)) errors.push(`Faktur ${sale.number} ${refuse(sale)}`);
        if (periodLocked(v.date)) errors.push(lockedMessage(v.date));
        else if (sale && v.date && v.date < sale.date) errors.push(`Tanggal Pembayaran tidak boleh sebelum tanggal faktur (${formatDate(sale.date)})`);
        if (v.amount === 0) errors.push('Jumlah Pembayaran harus lebih dari 0');
        if (v.method && cells.account === '') {
          v.account = defaultAccount(v.method)?.label ?? '';
          if (!v.account) errors.push(`Setor ke Akun wajib diisi, karena ${v.method} belum punya akun bawaan`);
        }
        if (!sale || !canPay(sale)) return { n, values, errors };

        const { balance, taxRows } = computeTotals(sale);
        const cut = WITHHOLDING_TYPES.find((t) => t.label === v.withholding);
        if (cut?.rate && taxRows.some((t) => t.effect === 'deduct' && t.amount > 0)) errors.push('PPh sudah dipotong di faktur ini, jadi Potongan Pajak Pelanggan dikosongkan');
        if (v.amount > 0) {
          const before = used.get(sale.id) ?? 0;
          const left = balance - before;
          const key = `${sale.id}|${v.date}|${v.amount}`;
          const twin = v.date && seen.get(key);
          const recorded = v.date && activePayments(sale).some((p) => p.date === v.date && p.amount === v.amount);
          if (twin) errors.push(`Faktur, tanggal, dan jumlahnya sama dengan baris ${twin}`);
          else if (recorded) errors.push('Pembayaran ini sudah tercatat di faktur. Kalau memang berbeda, catat lewat fakturnya');
          else if (v.amount > left) errors.push(before ? `Melebihi sisa tagihan setelah baris sebelumnya (${rupiah(left)})` : `Melebihi sisa tagihan (${rupiah(balance)})`);
          else {
            // Baris yang ditolak tidak ikut mengurangi sisa tagihan baris berikutnya.
            used.set(sale.id, before + v.amount);
            seen.set(key, n);
            v.left = left - v.amount;
          }
        }
        v.saleId = sale.id;
        v.cut = cut;
        return { n, values, errors };
      });
    },
    build: (items) =>
      items.map(({ values: v }) => ({
        saleId: v.saleId,
        payment: {
          account: accountOf(v.account).value,
          method: v.method,
          date: v.date,
          amount: v.amount,
          memo: v.memo || `Pembayaran faktur ${v.number}`,
          proofs: [],
          tags: [...new Set(v.tags.split(',').map((t) => t.trim()).filter(Boolean))],
          withholdingType: v.cut?.value ?? 'none',
        },
      })),
    columns: [
      { label: 'Faktur', nowrap: true, strong: true, render: (v) => v.number, sub: (v) => v.customer },
      { label: 'Tanggal', nowrap: true, render: (v) => v.date && formatDate(v.date) },
      { label: 'Cara bayar', render: (v) => v.method, sub: (v) => v.account },
      { label: 'Dibayar', right: true, strong: true, render: (v) => v.amount > 0 && rupiah(v.amount), sub: (v) => v.cut?.rate && `${v.cut.label.split(' (')[0]} -${rupiah(Math.round(v.amount * v.cut.rate))}` },
      { label: 'Sisa tagihan', right: true, render: (v) => v.left !== undefined && (v.left === 0 ? 'Lunas' : rupiah(v.left)) },
    ],
  };
}

/** Faktur setelah pembayaran hasil impor ditempelkan, lengkap dengan jejak aktivitasnya. */
export function applyPayments(sales, list) {
  const at = nowIso();
  return sales.map((sale) => {
    const mine = list.filter((x) => x.saleId === sale.id);
    if (!mine.length) return sale;
    return mine.reduce(
      (s, { payment }) => logActivity({ ...s, payments: [...(s.payments ?? []), payment], updatedAt: at }, 'paid', `${rupiah(payment.amount)} · ${payment.method} · Impor Excel`),
      sale,
    );
  });
}
