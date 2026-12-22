// Faktur saldo awal: faktur yang belum lunas saat perusahaan pindah ke Jurnal. Piutangnya sudah
// tercatat di jurnal Saldo Awal, jadi faktur ini hanya rinciannya: tidak membuat jurnal dan tidak
// dihitung sebagai penjualan. Pelunasannya mengurangi akun piutang di `opening.account`.
//   opening: { account, paid, date } paid = yang sudah dibayar sebelum pindah, date = tanggal konversi
import { accounts } from '@/pages/DaftarAkun/accounts.js';
import { MAX_AMOUNT } from '@/pages/DaftarAkun/journalRules.js';
import { canBeInvoiced, formatAddress } from '@/pages/Kontak/utils.js';
import { isPublished, openingOf, valuesOf } from '@/pages/SaldoAwal/opening.js';
import { checkCells, importTemplate, keyOf, uniqueChecker } from '@/lib/importSheet.js';
import { initialSale, TODAY } from './data.js';
import { RECEIVABLE_ACCOUNTS } from './receivables.js';
import { addDays, computeTotals, formatDate, logActivity, nowIso, rupiah } from './utils.js';

const nameOf = (code) => accounts.find((a) => a.code === code)?.name ?? '';
const labelOf = (code) => `${code} · ${nameOf(code)}`;
const slash = (iso) => iso.split('-').reverse().join('/');

/** Tanggal konversi dari menu Saldo Awal, atau null bila belum diisi. */
const conversionDate = (journals) => {
  const j = openingOf(journals);
  return isPublished(j) ? j.date : (j?.draft?.date ?? null);
};

/** Per akun piutang: nilai di Saldo Awal dibanding total sisa faktur saldo awal, termasuk `items` yang akan diimpor. */
export function openingMatch({ sales, journals }, items = []) {
  const j = openingOf(journals);
  const values = isPublished(j) ? valuesOf(j.lines) : {};
  const invoices = {};
  const add = (code, n) => { invoices[code] = (invoices[code] ?? 0) + n; };
  sales.filter((s) => s.opening && !s.cancelledAt).forEach((s) => add(s.opening.account, computeTotals(s).total - s.opening.paid));
  items.forEach(({ values: v }) => add(v.account.split(' · ')[0], v.balance));
  return RECEIVABLE_ACCOUNTS.filter((c) => values[c] || invoices[c]).map((code) => {
    const opening = (values[code]?.debit ?? 0) - (values[code]?.credit ?? 0);
    return { code, label: labelOf(code), opening, invoices: invoices[code] ?? 0, diff: opening - (invoices[code] ?? 0) };
  });
}

/** Spesifikasi ImportModal. build() mengembalikan faktur terbit yang siap disimpan. */
export function openingInvoiceImport({ sales, contacts, journals }) {
  const customers = contacts.filter(canBeInvoiced);
  const names = customers.map((c) => keyOf(c.displayName));
  // Nama kontak boleh sama asal emailnya beda, jadi yang kembar ditulis dengan emailnya.
  const customerLabel = (c) => (names.filter((n) => n === keyOf(c.displayName)).length > 1 ? `${c.displayName} · ${c.email}` : c.displayName);
  const byLabel = new Map(customers.map((c) => [customerLabel(c), c]));
  const conversion = conversionDate(journals);
  const limit = conversion ?? TODAY;
  const sample = addDays(limit, -45);

  const fields = [
    { key: 'number', label: 'Nomor Faktur', group: 'FAKTUR', width: 26, required: true, max: 50, rule: 'Nomor faktur asli dari pembukuan lama. Tidak boleh sama dengan faktur lain.', example: 'INV-0912' },
    { key: 'customer', label: 'Pelanggan', group: 'FAKTUR', width: 36, required: true, options: [...byLabel.keys()], ref: { sheet: 'Referensi Pelanggan', label: 'Pelanggan', extra: { label: 'Email', values: customers.map((c) => c.email ?? '') } }, unknown: 'tidak ada di lembar Referensi Pelanggan', rule: 'Pilih dari lembar Referensi Pelanggan. Pelanggan baru ditambahkan lebih dulu di menu Kontak.', example: byLabel.keys().next().value },
    { key: 'unit', label: 'Unit', group: 'FAKTUR', width: 18, max: 50, rule: 'Unit atau tower yang ditagih.', example: 'A-101' },
    { key: 'date', label: 'Tanggal Faktur', hint: 'DD/MM/YYYY', group: 'FAKTUR', width: 22, required: true, date: true, rule: `Tanggal di faktur asli, paling lambat ${formatDate(limit)}${conversion ? ' (tanggal konversi di menu Saldo Awal)' : ''}.`, example: slash(sample) },
    { key: 'due', label: 'Jatuh Tempo', hint: 'DD/MM/YYYY', group: 'FAKTUR', width: 22, required: true, date: true, rule: 'Tidak boleh sebelum tanggal faktur. Dipakai untuk menghitung umur piutang.', example: slash(addDays(sample, 30)) },
    { key: 'description', label: 'Keterangan', group: 'FAKTUR', width: 36, max: 200, rule: 'Apa yang ditagih. Kosong berarti "Saldo awal piutang".', example: 'IPL September' },
    { key: 'total', label: 'Total Faktur', group: 'NILAI', width: 22, required: true, money: true, rule: 'Nilai faktur asli termasuk pajak, dalam rupiah bulat tanpa Rp dan pemisah ribuan.', example: '20000000' },
    { key: 'balance', label: 'Sisa Tagihan', group: 'NILAI', width: 22, required: true, money: true, rule: 'Yang belum dibayar per tanggal konversi. Sama dengan Total Faktur bila belum pernah dibayar.', example: '15000000' },
    { key: 'account', label: 'Akun Piutang', group: 'NILAI', width: 40, required: true, byCode: true, options: RECEIVABLE_ACCOUNTS.map(labelOf), ref: { sheet: 'Referensi Akun', label: 'Akun Piutang' }, unknown: 'tidak ada di lembar Referensi Akun', rule: 'Akun tempat piutang ini dicatat di Saldo Awal. Boleh ditulis kodenya saja.', example: RECEIVABLE_ACCOUNTS[0] && labelOf(RECEIVABLE_ACCOUNTS[0]) },
  ];

  return {
    noun: 'faktur',
    title: 'Impor Faktur Saldo Awal',
    subtitle: 'Masukkan faktur lama yang belum lunas dari pembukuan sebelumnya',
    file: 'template-impor-faktur-saldo-awal.xlsx',
    fields,
    template: () =>
      importTemplate({
        noun: 'FAKTUR SALDO AWAL',
        title: 'Template impor faktur saldo awal',
        sheet: 'Template Faktur',
        intro: 'Isi mulai baris 6. Kolom (*) wajib. Satu baris = satu faktur penjualan lama yang belum lunas. Faktur baru dibuat lewat tombol Buat Faktur.',
        fields,
        notes: [
          ['Jurnal', 'Faktur ini tidak membuat jurnal dan tidak menambah penjualan, karena piutangnya sudah tercatat di menu Saldo Awal. Pembayarannya nanti dijurnal seperti biasa.'],
          ['Pencocokan', 'Jumlah Sisa Tagihan per akun piutang sebaiknya sama dengan nilai akun itu di menu Saldo Awal. Selisihnya ditampilkan di pratinjau.'],
          ['Faktur lunas', 'Faktur yang sudah lunas tidak perlu dimasukkan.'],
        ],
        examples: [
          ['INV-0912 | Unit A-101', 'Total 10000000 | Sisa 10000000', 'Belum pernah dibayar'],
          ['INV-0915 | Unit B-205', 'Total 20000000 | Sisa 15000000', 'Sudah dibayar sebagian'],
        ],
      }),
    check(rows) {
      // Faktur saldo awal yang dibatalkan boleh diimpor ulang dengan nomor yang sama.
      const unique = uniqueChecker('Nomor Faktur', sales.filter((s) => !(s.opening && s.cancelledAt)).map((s) => s.number), 'daftar faktur');
      return rows.map(({ n, cells }) => {
        const { values: v, errors } = checkCells(cells, fields);
        const twice = unique(v.number, n);
        if (twice) errors.push(twice);
        if (v.date > limit) errors.push(`Tanggal Faktur setelah ${conversion ? `tanggal konversi ${formatDate(limit)}. Faktur sesudahnya dibuat lewat Buat Faktur` : 'hari ini'}`);
        if (v.date && v.due && v.due < v.date) errors.push('Jatuh Tempo tidak boleh sebelum Tanggal Faktur');
        for (const [key, label] of [['total', 'Total Faktur'], ['balance', 'Sisa Tagihan']]) {
          if (v[key] === null) continue;
          if (v[key] === 0) errors.push(`${label} harus lebih dari 0`);
          else if (!Number.isInteger(v[key])) errors.push(`${label} harus rupiah bulat, tanpa desimal`);
          else if (v[key] > MAX_AMOUNT) errors.push(`${label} paling besar ${rupiah(MAX_AMOUNT)}`);
        }
        if (v.total && v.balance > v.total) errors.push('Sisa Tagihan lebih besar dari Total Faktur');
        return { n, values: v, errors };
      });
    },
    build(items) {
      const at = nowIso();
      const stamp = Date.now();
      return items.map(({ values: v }, i) => {
        const c = byLabel.get(v.customer);
        return logActivity(
          {
            ...initialSale(),
            id: `s${stamp}-${i}`,
            number: v.number,
            customerId: c.id,
            unit: v.unit,
            billingAddress: formatAddress(c.billing),
            date: v.date,
            dueDate: v.due,
            term: 'custom',
            items: [{ productId: null, description: v.description || 'Saldo awal piutang', qty: 1, price: v.total, tax: null }],
            opening: { account: v.account.split(' · ')[0], paid: v.total - v.balance, date: limit },
            createdAt: at,
            updatedAt: at,
          },
          'created',
          'Impor faktur saldo awal',
        );
      });
    },
    columns: [
      { label: 'Nomor faktur', render: (v) => v.number, strong: true },
      { label: 'Pelanggan', render: (v) => v.customer, sub: (v) => [v.unit, v.description].filter(Boolean).join(' · ') },
      { label: 'Tanggal', nowrap: true, render: (v) => v.date && formatDate(v.date), sub: (v) => v.due && `Tempo ${formatDate(v.due)}` },
      { label: 'Sisa tagihan', right: true, render: (v) => v.balance > 0 && rupiah(v.balance), sub: (v) => v.total > v.balance && `dari ${rupiah(v.total)}` },
      { label: 'Akun piutang', render: (v) => v.account },
    ],
  };
}
