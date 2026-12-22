import { checkCells, importTemplate } from '@/lib/importSheet.js';
import { nextJournalNumber } from '@/pages/KasBank/journals.js';
import { formatDate, nowIso, rupiah } from '@/pages/Penjualan/utils.js';
import { lockedMessage, periodLocked } from '@/pages/Penjualan/data.js';
import { cleanTags } from '@/pages/Pembelian/TagField.jsx';
import { accountData, cents, equityChoices, MAX_AMOUNT, newId } from './journalRules.js';

const EQUITY = [
  'Penutupan laba rugi', 'Koreksi laba rugi', 'Alokasi baru dari operasional', 'Pemindahan hasil sinking fund yang sudah ditutup',
  'Penggunaan cadangan', 'Pembalikan pemindahan hasil sinking fund', 'Setoran atau penarikan pemilik / dividen', 'Penyesuaian saldo laba',
];

function journalFields() {
  const accounts = accountData.flatMap((g) => g.items);
  const shared = 'Cukup diisi di baris pertama jurnal, atau ulangi isian yang sama.';
  return [
    { key: 'group', label: 'Kode Jurnal', max: 50, group: 'JURNAL', width: 18, required: true, rule: 'Maksimal 50 karakter. Hanya untuk mengelompokkan baris di file ini, bukan nomor jurnal. Ulangi kode yang sama untuk satu jurnal, pakai kode berbeda untuk jurnal berbeda. Huruf besar dan kecil dibedakan.', example: 'J1' },
    { key: 'date', label: 'Tanggal Transaksi', date: true, group: 'JURNAL', width: 20, required: true, rule: 'DD/MM/YYYY, YYYY-MM-DD, atau tanggal Excel. Isi di setiap baris dan samakan untuk satu jurnal. Tanggal di periode terkunci ditolak.', example: '04/11/2026' },
    { key: 'reference', label: 'Nomor Referensi', max: 100, group: 'JURNAL', width: 22, rule: `Nomor bukti Anda sendiri, maksimal 100 karakter. ${shared}`, example: 'BKK-2026-001' },
    { key: 'tags', label: 'Tag', group: 'JURNAL', width: 22, rule: `Pisahkan dengan koma bila lebih dari satu. ${shared}`, example: 'Lantai 3, Renovasi lobby' },
    {
      key: 'account', label: 'Nomor Akun', group: 'AKUN & KETERANGAN', width: 44, required: true, byCode: true,
      options: accounts.map((a) => a.label), ref: { sheet: 'Referensi Akun', label: 'Akun' },
      unknown: 'tidak ada di lembar Referensi Akun, atau merupakan akun induk',
      rule: 'Pilih akun dari lembar Referensi Akun. Boleh ditulis nomornya saja. Akun induk tidak bisa dipakai.', example: accounts[0]?.label,
    },
    { key: 'memo', label: 'Deskripsi', max: 255, group: 'AKUN & KETERANGAN', width: 34, rule: 'Keterangan untuk baris ini, maksimal 255 karakter.', example: 'Penerimaan kas' },
    { key: 'debit', label: 'Debit', money: true, group: 'NOMINAL', width: 20, rule: 'Isi Debit atau Kredit saja di tiap baris, dengan angka tanpa Rp dan pemisah ribuan. Paling banyak 2 angka desimal.', example: '1500000' },
    { key: 'credit', label: 'Kredit', money: true, group: 'NOMINAL', width: 20, rule: 'Isi Debit atau Kredit saja di tiap baris. Total debit harus sama dengan total kredit dalam satu jurnal.', example: '1500000' },
    { key: 'note', label: 'Catatan', max: 500, group: 'CATATAN', width: 34, rule: `Memo untuk seluruh jurnal, maksimal 500 karakter. ${shared}`, example: 'Penerimaan IPL November' },
    {
      key: 'equity', label: 'Jenis Mutasi Ekuitas', group: 'CATATAN', width: 38, options: EQUITY, ref: { sheet: 'Referensi Mutasi Ekuitas', label: 'Jenis Mutasi Ekuitas' },
      rule: `Hanya untuk jurnal yang memindahkan saldo laba, cadangan, atau menutup laba rugi. Kosongkan untuk jurnal biasa. ${shared}`, example: '—',
    },
  ];
}

const template = (fields) =>
  importTemplate({
    noun: 'TRANSAKSI JURNAL',
    title: 'Template impor transaksi jurnal',
    sheet: 'Template Jurnal',
    intro: 'Isi mulai baris 6. Kolom (*) wajib. Baris dengan Kode Jurnal yang sama = satu jurnal. Minimal 2 akun berbeda, total debit = kredit. Nomor jurnal dibuat otomatis saat disimpan.',
    fields,
    notes: [
      ['Keseimbangan', 'Minimal 2 baris per jurnal dan total debit sama dengan total kredit. Akun yang sama tidak boleh ada di sisi debit dan kredit sekaligus.'],
      ['Jurnal yang sama', 'Jurnal yang isinya sama persis dengan jurnal tersimpan ditolak supaya tidak tercatat dua kali. Jika memang transaksi berbeda, bedakan Nomor Referensi atau Catatannya.'],
      ['Saldo awal', 'Saldo awal akun tidak diimpor di sini. Gunakan menu Saldo Awal.'],
    ],
    examples: [
      ['J1 | 04/11/2026', '1-10003 · Bank Mandiri | Debit 1500000', 'Baris debit jurnal J1'],
      ['J1 | 04/11/2026', '4-10001 · Pendapatan IPL | Kredit 1500000', 'Baris kredit jurnal J1'],
      ['J2 | 04/11/2026', 'Kode baru berarti jurnal baru', 'Jurnal berikutnya'],
    ],
  });

const codeOf = (account) => account.split(' · ')[0];
const linesOf = (rows) =>
  rows.map(({ values: v }) => ({ code: codeOf(v.account), debit: v.debit ?? 0, credit: v.credit ?? 0, memo: v.memo || null }));
const groupsOf = (items) => {
  const groups = new Map();
  for (const it of items) if (it.values.group) groups.set(it.values.group, [...(groups.get(it.values.group) ?? []), it]);
  return groups;
};
// Isian tingkat jurnal: isian pertama yang tidak kosong.
const sharedValue = (rows, key) => rows.find((r) => r.values[key])?.values[key] ?? '';

// Sidik isi jurnal untuk menolak unggahan ulang; urutan baris tidak berpengaruh.
const fingerprint = ({ date, reference, memo, lines }) =>
  JSON.stringify([date, reference ?? '', memo ?? '', lines.map((l) => [l.code, cents(l.debit || 0), cents(l.credit || 0), l.memo ?? ''].join('|')).sort()]);

function checkJournal(code, rows, saved) {
  const first = rows[0];
  for (const [key, label, show] of [['date', 'Tanggal Transaksi', formatDate], ['reference', 'Nomor Referensi'], ['tags', 'Tag'], ['note', 'Catatan'], ['equity', 'Jenis Mutasi Ekuitas']]) {
    const source = rows.find((r) => r.values[key]);
    for (const r of rows)
      if (r.values[key] && r.values[key] !== source.values[key])
        r.errors.push(`${label} berbeda dengan baris ${source.n} (${show ? show(source.values[key]) : source.values[key]}), padahal sama-sama jurnal ${code}`);
  }
  const date = first.values.date;
  if (periodLocked(date)) first.errors.push(`${lockedMessage(date)}. Pakai tanggal lain`);

  // Jumlah dan akun baru bisa dinilai setelah tiap barisnya benar.
  if (rows.some((r) => r.errors.length)) return;
  if (rows.length < 2) return void first.errors.push(`Jurnal ${code} baru satu baris, minimal 2 baris`);
  const debits = new Map(rows.filter((r) => r.values.debit).map((r) => [r.values.account, r.n]));
  for (const r of rows)
    if (r.values.credit && debits.has(r.values.account)) r.errors.push(`Akun ini juga dipakai di sisi debit pada baris ${debits.get(r.values.account)}`);
  const sum = (key) => rows.reduce((n, r) => n + cents(r.values[key] ?? 0), 0);
  const [debit, credit] = [sum('debit'), sum('credit')];
  if (debit !== credit)
    first.errors.push(`Jurnal ${code} tidak seimbang: debit ${rupiah(debit / 100)}, kredit ${rupiah(credit / 100)}, selisih ${rupiah(Math.abs(debit - credit) / 100)}`);
  if (rows.some((r) => r.errors.length)) return;

  const lines = linesOf(rows);
  const labels = equityChoices(lines).map(([, label]) => label);
  const equity = sharedValue(rows, 'equity');
  if (labels.length && !labels.includes(equity)) first.errors.push(`Jenis Mutasi Ekuitas untuk jurnal ${code} harus diisi "${labels.join('" atau "')}"`);
  else if (!labels.length && equity) first.errors.push(`Jurnal ${code} tidak memerlukan Jenis Mutasi Ekuitas. Kosongkan kolomnya`);
  const same = saved.get(fingerprint({ date, reference: sharedValue(rows, 'reference'), memo: sharedValue(rows, 'note'), lines }));
  if (same) first.errors.push(`Jurnal ${code} sama persis dengan ${same} yang sudah tersimpan`);
}

/** Spesifikasi ImportModal untuk transaksi jurnal umum. `journals` = jurnal yang sudah tersimpan. */
export function journalImport(journals) {
  const fields = journalFields();
  const saved = new Map(journals.filter((j) => j.kind === 'umum' && !j.voidedAt).map((j) => [fingerprint(j), j.number]));

  return {
    noun: 'jurnal',
    title: 'Impor Transaksi Jurnal',
    file: 'template-impor-jurnal.xlsx',
    fields,
    template: () => template(fields),
    count: (items) => groupsOf(items).size,
    check(rows) {
      const items = rows.map(({ n, cells }) => {
        const { values, errors } = checkCells(cells, fields);
        const unread = ['debit', 'credit'].some((k) => values[k] === null && cells[k] !== '');
        if (!unread && values.debit && values.credit) errors.push('Isi salah satu saja, Debit atau Kredit');
        else if (!unread && !values.debit && !values.credit) errors.push('Isi Debit atau Kredit lebih dari 0');
        if (Math.max(values.debit, values.credit) > MAX_AMOUNT) errors.push(`Nominal paling besar ${rupiah(MAX_AMOUNT)} per baris`);
        values.tags = cleanTags(values.tags.split(/[,;]/)).join(', ');
        return { n, values, errors };
      });
      for (const [code, group] of groupsOf(items)) checkJournal(code, group, saved);
      return items;
    },
    build(items) {
      const numbered = [...journals];
      const createdAt = nowIso();
      return [...groupsOf(items).values()].map((rows) => {
        const { date } = rows[0].values;
        const lines = linesOf(rows);
        const equity = sharedValue(rows, 'equity');
        const tags = sharedValue(rows, 'tags');
        const journal = {
          id: newId(),
          kind: 'umum',
          imported: true,
          equityAction: equityChoices(lines).find(([, label]) => label === equity)?.[0],
          number: nextJournalNumber(numbered, 'umum', date),
          date,
          reference: sharedValue(rows, 'reference'),
          tags: tags ? tags.split(', ') : [],
          memo: sharedValue(rows, 'note'),
          files: [],
          createdAt,
          lines,
        };
        numbered.push(journal);
        return journal;
      });
    },
    columns: [
      { label: 'Jurnal', render: (v) => v.group, sub: (v) => v.date && formatDate(v.date), strong: true, nowrap: true },
      { label: 'Akun', render: (v) => v.account, sub: (v) => v.memo },
      { label: 'Debit', right: true, render: (v) => v.debit > 0 && rupiah(v.debit) },
      { label: 'Kredit', right: true, render: (v) => v.credit > 0 && rupiah(v.credit) },
    ],
  };
}
