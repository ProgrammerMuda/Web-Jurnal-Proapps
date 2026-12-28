// Impor Excel untuk Biaya, dengan aturan yang sama seperti ExpenseForm. Satu baris = satu rincian
// biaya; baris dengan penerima, no. tagihan, dan tanggal tagihan yang sama = satu biaya. Bukti
// tagihan tidak bisa dibawa Excel, jadi hasilnya draf sampai buktinya dilampirkan dan diajukan.
import { exampleDate } from '@/lib/today.js';
import { checkCells, importTemplate, keyOf } from '@/lib/importSheet.js';
import { MAX_AMOUNT } from '@/pages/DaftarAkun/journalRules.js';
import { personLabel, TODAY } from './data.js';
import { defaultDue, EXPENSE_ACCOUNTS, expenseGross, expenseLineName, expenseLineValues, lineGross, nextExpenseNumber, recipientSnapshot } from './expenses.js';
import { amountTaxes, initialTaxes, taxLabel } from './itemTaxes.js';
import { SOURCE_ACCOUNTS } from './journal.js';
import { tagsOf } from './TagField.jsx';
import { formatDate, isExpense, rupiah, uid } from './utils.js';

const TAGIHAN = 'TAGIHAN';
const RINCIAN = 'RINCIAN BIAYA';
const TAMBAHAN = 'TAMBAHAN';
const UNPAID = 'Belum dibayar';
const PAID = 'Sudah dibayar';
const PER_ROW = ['recipient', 'vendorNo', 'date', 'name', 'desc', 'account', 'gross', 'tax', 'tax2'];

// Tanpa nomor tagihan tidak ada yang mengikat dua baris, jadi masing-masing jadi biaya sendiri.
const groupsOf = (items) => {
  const groups = new Map();
  for (const it of items) {
    const { recipient, vendorNo, date } = it.values;
    if (!recipient || !date) continue;
    const key = [keyOf(recipient), date, vendorNo ? keyOf(vendorNo) : `baris ${it.n}`].join('|');
    groups.set(key, [...(groups.get(key) ?? []), it]);
  }
  return [...groups.values()];
};
// Pengenal tagihan yang sama. No. tagihan bisa berupa nomor pelanggan yang tetap tiap bulan (mis.
// listrik), jadi tanggalnya ikut dilihat; tanpa nomor, isi rinciannya yang dibandingkan.
const fingerprint = (d) =>
  JSON.stringify([d.vendorId, d.date, d.vendorNo ? keyOf(d.vendorNo) : d.lines.map((l) => `${keyOf(expenseLineName(l))}|${keyOf(l.desc)}|${lineGross(l)}`).sort()]);

// Kontak dan vendor bisa bernama sama, jadi yang kembar diberi keterangan pembeda.
function recipientLabels(payees) {
  const count = new Map();
  for (const p of payees) count.set(keyOf(p.name), (count.get(keyOf(p.name)) ?? 0) + 1);
  const map = new Map();
  for (const p of payees) {
    const base = count.get(keyOf(p.name)) > 1 ? `${p.name} · ${p.source === 'vendor' ? 'Vendor pembelian' : p.email || 'Kontak'}` : p.name;
    let label = base;
    for (let n = 2; map.has(label); n += 1) label = `${base} (${n})`;
    map.set(label, p);
  }
  return map;
}

/** Spesifikasi ImportModal. build() mengembalikan dokumen Biaya berstatus draf. */
export function expenseImport({ pb, companySettings }) {
  const recipients = recipientLabels(pb.expensePayees);
  const accounts = [...EXPENSE_ACCOUNTS];
  const taxes = (companySettings.taxes ?? initialTaxes).filter((t) => t.active);
  const taxOf = new Map(taxes.map((t) => [taxLabel(t), t]));
  // Nama pajaknya saja tetap diterima, supaya CSV mudah ditulis.
  const taxCell = (v) => taxes.filter((t) => keyOf(t.name) === keyOf(v)).map(taxLabel)[0] ?? v;
  const taxInfo = { label: 'Sifat', values: taxes.map((t) => (t.effect === 'add' ? 'Menambah tagihan' : 'Memotong pembayaran')) };
  const recorded = new Map(pb.invoices.filter((d) => isExpense(d) && !d.cancelled && d.stage !== 'ditolak').map((d) => [fingerprint(d), d.number]));
  const once = 'Cukup diisi di baris pertama tagihan.';

  const fields = [
    { key: 'recipient', label: 'Penerima', group: TAGIHAN, width: 34, required: true, options: [...recipients.keys()], ref: { sheet: 'Referensi Penerima', label: 'Penerima' }, unknown: 'tidak ada di lembar Referensi Penerima', rule: 'Pilih dari lembar Referensi Penerima, yang isinya kontak aktif dan vendor.', example: recipients.keys().next().value },
    { key: 'vendorNo', label: 'No. Tagihan', group: TAGIHAN, width: 24, max: 50, rule: 'Nomor invoice atau nomor rekening pelanggan. Baris dengan Penerima, No. Tagihan, dan Tanggal Tagihan yang sama digabung menjadi satu biaya. Bila kosong, setiap baris menjadi biaya sendiri.', example: 'INV-0931' },
    { key: 'date', label: 'Tanggal Tagihan', hint: 'DD/MM/YYYY', group: TAGIHAN, width: 24, required: true, date: true, rule: 'Tidak boleh setelah hari ini.', example: exampleDate(-3) },
    { key: 'status', label: 'Status Pembayaran', group: TAGIHAN, width: 22, options: [UNPAID, PAID], rule: `Kosong berarti ${UNPAID}. Pilih ${PAID} bila sudah dibayar perusahaan, misalnya autodebet. ${once}`, example: UNPAID },
    { key: 'dueDate', label: 'Jatuh Tempo', hint: 'DD/MM/YYYY', group: TAGIHAN, width: 24, date: true, rule: `Untuk yang ${UNPAID.toLowerCase()}. Kosong berarti 14 hari setelah tanggal tagihan. ${once}`, example: exampleDate(11) },
    { key: 'source', label: 'Dibayar Dari', group: TAGIHAN, width: 36, options: SOURCE_ACCOUNTS.map((s) => s.label), ref: { sheet: 'Referensi Rekening', label: 'Dibayar Dari' }, unknown: 'tidak ada di lembar Referensi Rekening', rule: `Wajib bila ${PAID.toLowerCase()}. ${once}`, example: SOURCE_ACCOUNTS[0].label },
    { key: 'paidDate', label: 'Tanggal Dibayar', hint: 'DD/MM/YYYY', group: TAGIHAN, width: 24, date: true, rule: `Wajib bila ${PAID.toLowerCase()}. Tidak boleh setelah hari ini. ${once}`, example: exampleDate(-1) },

    { key: 'name', label: 'Nama Biaya', group: RINCIAN, width: 28, required: true, max: 100, rule: 'Satu baris untuk satu rincian biaya.', example: 'Listrik gedung' },
    { key: 'desc', label: 'Keterangan', group: RINCIAN, width: 34, required: true, max: 255, rule: 'Periode, lokasi, atau penjelasan singkat.', example: 'Tagihan periode Oktober 2026' },
    { key: 'account', label: 'Akun Beban', group: RINCIAN, width: 40, required: true, byCode: true, options: accounts.map((a) => a.label), ref: { sheet: 'Referensi Akun', label: 'Akun Beban' }, unknown: 'tidak ada di lembar Referensi Akun', rule: 'Pilih dari lembar Referensi Akun. Nomor akunnya saja juga diterima.', example: accounts[0]?.label },
    { key: 'gross', label: 'Harga pada Tagihan', group: RINCIAN, width: 22, required: true, money: true, rule: 'Angka tanpa Rp dan pemisah ribuan.', example: '1500000' },
    { key: 'tax', label: 'Pajak', group: RINCIAN, width: 28, options: [...taxOf.keys()], ref: { sheet: 'Referensi Pajak', label: 'Pajak', extra: taxInfo }, unknown: 'tidak ada di lembar Referensi Pajak', rule: 'Pilih dari daftar, yang isinya pajak aktif di Parameter Pajak. Kosong berarti tanpa pajak.', example: [...taxOf.keys()][0] },
    { key: 'tax2', label: 'Pajak Kedua', group: RINCIAN, width: 28, options: [...taxOf.keys()], ref: { sheet: 'Referensi Pajak', label: 'Pajak Kedua' }, unknown: 'tidak ada di lembar Referensi Pajak', rule: 'Hanya bila satu baris kena dua pajak, misalnya PPN dan PPh.', example: [...taxOf.keys()][1] },

    { key: 'inclusive', label: 'Harga Termasuk Pajak', group: TAMBAHAN, width: 20, options: ['Ya', 'Tidak'], rule: `Kosong berarti Tidak. ${once}`, example: 'Tidak' },
    { key: 'taxNo', label: 'No. Faktur Pajak', group: TAMBAHAN, width: 26, max: 50, rule: `Hanya bila ada pajaknya. ${once}`, example: '010.000-26.00000000' },
    { key: 'note', label: 'Catatan', group: TAMBAHAN, width: 34, max: 1000, lines: true, rule: once, example: 'Listrik Tower A dan B' },
    { key: 'tags', label: 'Tag', group: TAMBAHAN, width: 24, max: 200, rule: `Pisahkan dengan koma bila lebih dari satu. ${once}`, example: 'Tower A' },
  ];
  const shared = fields.filter((f) => !PER_ROW.includes(f.key));
  const sharedOf = (rows) => Object.fromEntries(shared.map(({ key }) => [key, rows.find((r) => r.values[key])?.values[key] ?? '']));

  const contentOf = (rows) => {
    const s = sharedOf(rows);
    const { recipient, vendorNo, date } = rows[0].values;
    const payee = recipients.get(recipient);
    const paid = s.status === PAID;
    const ppnIncluded = s.inclusive === 'Ya';
    const source = SOURCE_ACCOUNTS.find((a) => a.label === s.source);
    return {
      type: 'biaya',
      vendorId: payee.id,
      recipientSnapshot: recipientSnapshot(payee),
      vendorNo,
      date,
      dueDate: paid ? s.paidDate : s.dueDate || defaultDue(date),
      note: s.note,
      tags: tagsOf([{ tags: s.tags.split(',').map((t) => t.trim()).filter(Boolean) }]),
      files: [],
      lines: rows.map(({ values: v }) => {
        const taxDetails = [v.tax, v.tax2].filter(Boolean).map((t) => ({ ...taxOf.get(t) }));
        return {
          id: uid('ln'), name: v.name, desc: v.desc, account: accounts.find((a) => a.label === v.account).value,
          kind: 'jasa', unit: '', received: true,
          ...expenseLineValues({ gross: v.gross, taxDetails }, ppnIncluded),
        };
      }),
      adminFee: 0,
      paidDirect: paid ? { source: source.label, account: source.account, date: s.paidDate } : null,
      stage: 'draft',
      pphPct: 0,
      taxNo: s.taxNo,
      taxFiles: [],
    };
  };

  function checkExpense(rows, seen) {
    const { errors } = rows[0];
    const { date } = rows[0].values;
    const s = sharedOf(rows);
    for (const { key, label } of shared) {
      const source = rows.find((r) => r.values[key]);
      for (const r of rows)
        if (r.values[key] && r.values[key] !== source.values[key]) r.errors.push(`${label} berbeda dengan baris ${source.n}, padahal satu tagihan`);
    }
    // Yang terisi tapi salah sudah dilaporkan di barisnya, jadi tidak dilaporkan lagi sebagai kosong.
    const empty = (key) => rows.every((r) => !r.written[key]);
    if (s.status === PAID) {
      if (empty('source')) errors.push('Dibayar Dari wajib diisi bila sudah dibayar');
      if (empty('paidDate')) errors.push('Tanggal Dibayar wajib diisi bila sudah dibayar');
      if (s.paidDate > TODAY) errors.push('Tanggal Dibayar tidak boleh setelah hari ini');
      if (!empty('dueDate')) errors.push('Jatuh Tempo dikosongkan bila sudah dibayar');
    } else if (s.status || empty('status')) {
      if (!empty('source') || !empty('paidDate')) errors.push(`Pilih Status Pembayaran ${PAID} bila Dibayar Dari atau Tanggal Dibayar diisi`);
      if (s.dueDate && s.dueDate < date) errors.push('Jatuh Tempo tidak boleh sebelum Tanggal Tagihan');
    }
    if (s.taxNo && rows.every((r) => !r.written.tax && !r.written.tax2)) errors.push('No. Faktur Pajak hanya diisi bila ada pajaknya');

    const twins = new Map();
    for (const { n, values: v, errors: own } of rows) {
      const key = [keyOf(v.name), keyOf(v.desc), v.gross].join('|');
      if (twins.has(key)) own.push(`Rinciannya sama persis dengan baris ${twins.get(key)}`);
      else twins.set(key, n);
    }
    // Nilai tagihan baru bisa dihitung setelah semua barisnya benar.
    if (rows.some((r) => r.errors.length)) return;
    const made = contentOf(rows);
    const total = expenseGross(made);
    const net = total - amountTaxes(made.lines).deducted;
    if (net < 0) errors.push('Potongan pajak melebihi jumlah tagihan');
    if (total > MAX_AMOUNT) errors.push(`Jumlah tagihan paling besar ${rupiah(MAX_AMOUNT)}`);
    const print = fingerprint(made);
    if (recorded.has(print)) errors.push(`Tagihan yang sama sudah dicatat, yaitu ${recorded.get(print)}`);
    else if (seen.has(print)) errors.push(`Tagihannya sama dengan baris ${seen.get(print)}`);
    else seen.set(print, rows[0].n);
    Object.assign(rows[0].values, { net, due: made.paidDirect ? '' : made.dueDate, paidOn: made.paidDirect?.date });
  }

  return {
    noun: 'biaya',
    title: 'Impor Biaya',
    subtitle: 'Catat banyak biaya dari file Excel. Hasilnya draf sampai bukti tagihannya dilampirkan',
    file: 'template-impor-biaya.xlsx',
    fields,
    template: () =>
      importTemplate({
        noun: 'BIAYA',
        title: 'Template impor biaya',
        sheet: 'Template Biaya',
        intro: 'Isi mulai baris 6. Kolom (*) wajib. Satu baris = satu rincian biaya. Penerima, No. Tagihan, dan Tanggal Tagihan yang sama = satu biaya.',
        fields,
        notes: [
          ['Tagihan dengan beberapa rincian', 'Tulis satu rincian per baris dan ulangi Penerima, No. Tagihan, dan Tanggal Tagihan. Status pembayaran, jatuh tempo, dan kolom Tambahan cukup diisi di baris pertama.'],
          ['Status dan bukti tagihan', 'Semua biaya masuk sebagai draf. Buka drafnya untuk melampirkan bukti tagihan, lalu ajukan ke Building Manager.'],
          ['Penerima yang belum terdaftar', 'Tambahkan dulu di menu Kontak, lalu unduh ulang template.'],
        ],
        examples: [
          [`PLN | 5321-0098 | ${exampleDate(-3)}`, 'Listrik Tower A | 1500000', 'Rincian pertama'],
          [`PLN | 5321-0098 | ${exampleDate(-3)}`, 'Listrik Tower B | 1200000', 'Penerima, nomor, dan tanggalnya sama, jadi masuk biaya yang sama'],
          [`PDAM | 77-1201 | ${exampleDate(-2)}`, 'Air PAM | 800000', 'Tagihan lain, jadi biaya baru'],
        ],
      }),
    count: (items) => groupsOf(items).length,
    check(rows) {
      const items = rows.map(({ n, cells }) => {
        const { values, errors } = checkCells({ ...cells, tax: taxCell(cells.tax), tax2: taxCell(cells.tax2) }, fields);
        if (values.gross === 0) errors.push('Harga pada Tagihan harus lebih dari 0');
        if (values.date > TODAY) errors.push('Tanggal Tagihan tidak boleh setelah hari ini');
        if (values.tax2 && cells.tax === '') errors.push('Isi kolom Pajak dulu sebelum Pajak Kedua');
        else if (values.tax2 && values.tax2 === values.tax) errors.push('Pajak Kedua sama dengan Pajak');
        return { n, values, errors, written: Object.fromEntries(fields.map(({ key }) => [key, cells[key] !== ''])) };
      });
      const seen = new Map();
      for (const group of groupsOf(items)) checkExpense(group, seen);
      return items;
    },
    build(items) {
      const made = [];
      for (const rows of groupsOf(items)) {
        const content = contentOf(rows);
        const number = nextExpenseNumber([...made, ...pb.invoices], content.date);
        made.push({ id: `exp-${number.replaceAll('/', '-')}`, number, createdBy: personLabel(pb.role), ...content });
      }
      return made;
    },
    columns: [
      { label: 'Penerima', strong: true, render: (v) => v.recipient, sub: (v) => [v.vendorNo, v.date && formatDate(v.date)].filter(Boolean).join(' · ') },
      { label: 'Biaya', render: (v) => v.name, sub: (v) => v.desc },
      { label: 'Akun & pajak', render: (v) => v.account, sub: (v) => [v.tax, v.tax2].filter(Boolean).join(' · ') || 'Tanpa pajak' },
      { label: 'Harga', right: true, nowrap: true, render: (v) => v.gross > 0 && rupiah(v.gross) },
      { label: 'Dibayar ke penerima', right: true, nowrap: true, strong: true, render: (v) => v.net > 0 && rupiah(v.net), sub: (v) => (v.paidOn ? `Dibayar ${formatDate(v.paidOn)}` : v.due && `Jatuh tempo ${formatDate(v.due)}`) },
    ],
  };
}
