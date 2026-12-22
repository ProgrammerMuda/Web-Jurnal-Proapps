// Saldo Awal akun: satu jurnal pembuka per perusahaan, dikelola dari menu Saldo Awal.
// Merevisi saldo awal MENGGANTI isi jurnal yang sama, bukan menambah jurnal pembalik, supaya
// mutasi di Neraca Saldo dan Buku Besar tidak menggelembung. Jejaknya ada di `history`.
//   draft   : { date, lines, at } isian yang disimpan tetapi belum masuk pembukuan
//   voidedAt: terisi bila saldo awal dikosongkan; jurnalnya tetap ada tetapi tidak dibukukan
import { accounts } from '@/pages/DaftarAkun/accounts.js';
import { cents, postable } from '@/pages/DaftarAkun/journalRules.js';
import { nextJournalNumber } from '@/pages/KasBank/journals.js';
import { CLOSED_BEFORE, periodLocked } from '@/pages/Penjualan/data.js';
import { addDays, formatDate, nowIso } from '@/pages/Penjualan/utils.js';

const OPENING_ID = 'sa-kas-2025';
export const BALANCING = '3-10000'; // Ekuitas Saldo Awal

export const CLASSES = [
  ['1', 'Aset'], ['2', 'Kewajiban'], ['3', 'Ekuitas'], ['4', 'Pendapatan'],
  ['5', 'Harga Pokok Penjualan'], ['6', 'Beban'], ['7', 'Pendapatan Lain-lain'], ['8', 'Beban Lain-lain'],
];

export const openingOf = (journals) => journals.find((j) => j.id === OPENING_ID);
export const isPublished = (journal) => !!journal && !journal.voidedAt && journal.lines.length > 0;

/** Nilai per akun: { [kode]: { debit, credit } }, selalu bersih di satu sisi. */
export function valuesOf(lines = []) {
  const net = {};
  for (const l of lines) net[l.code] = (net[l.code] ?? 0) + cents(l.debit || 0) - cents(l.credit || 0);
  return Object.fromEntries(
    Object.entries(net).filter(([, n]) => n).map(([code, n]) => [code, { debit: Math.max(n, 0) / 100, credit: Math.max(-n, 0) / 100 }]),
  );
}

export function totalsOf(values) {
  const list = Object.values(values).filter((v) => v.debit || v.credit);
  const debit = list.reduce((n, v) => n + cents(v.debit), 0);
  const credit = list.reduce((n, v) => n + cents(v.credit), 0);
  return { count: list.length, debit: debit / 100, credit: credit / 100, diff: (debit - credit) / 100 };
}

const linesOf = (values) =>
  Object.entries(values)
    .filter(([, v]) => v.debit || v.credit)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, v]) => ({ code, debit: v.debit, credit: v.credit, memo: 'Saldo awal' }));

// Selisih debit dan kredit ditampung di Ekuitas Saldo Awal, digabung dengan isian akun itu sendiri.
const balance = (values) => {
  const { diff } = totalsOf(values);
  return diff ? valuesOf([...linesOf(values), { code: BALANCING, debit: Math.max(-diff, 0), credit: Math.max(diff, 0) }]) : values;
};

/** Akun yang bisa diisi, ditambah akun yang sudah terlanjur punya saldo awal. */
export const openingAccounts = (values) =>
  accounts.filter((a) => postable(a) || values[a.code]).sort((a, b) => a.code.localeCompare(b.code));

export const dateError = (date) =>
  !date
    ? 'Pilih tanggal konversi'
    : periodLocked(date)
      ? `Tanggal konversi harus setelah tutup buku terakhir (${formatDate(addDays(CLOSED_BEFORE, -1))}).`
      : null;

const upsert = (list, journal) =>
  list.some((j) => j.id === OPENING_ID) ? list.map((j) => (j.id === OPENING_ID ? journal : j)) : [...list, journal];
const blank = (date) => ({ id: OPENING_ID, kind: 'saldo-awal', number: null, date, memo: 'Saldo awal akun', createdAt: nowIso(), lines: [], voidedAt: nowIso() });

export const saveDraft = (list, date, values) =>
  upsert(list, { ...(openingOf(list) ?? blank(date)), draft: { date, lines: linesOf(values), at: nowIso() } });

export const dropDraft = (list) => upsert(list, { ...openingOf(list), draft: undefined });

export function publish(list, newDate, values, by) {
  const old = openingOf(list) ?? blank(newDate);
  const lines = linesOf(balance(values));
  const { count, debit, credit } = totalsOf(valuesOf(lines));
  const date = count ? newDate : old.date;
  const type = !count ? 'Dikosongkan' : isPublished(old) ? 'Pembaruan' : 'Publikasi';
  const sameMonth = old.number && old.date.slice(0, 7) === date.slice(0, 7);
  return upsert(list, {
    ...old,
    date,
    lines,
    memo: 'Saldo awal akun',
    number: sameMonth ? old.number : nextJournalNumber(list.filter((j) => j.id !== OPENING_ID), 'saldo-awal', date),
    createdAt: nowIso(),
    draft: undefined,
    voidedAt: count ? undefined : nowIso(),
    history: [{ type, at: nowIso(), by, date, count, debit, credit }, ...historyOf(old)],
  });
}

/** Riwayat publikasi, terbaru di atas. Jurnal contoh belum punya riwayat, jadi dibuat dari jurnalnya. */
export function historyOf(journal) {
  if (journal?.history) return journal.history;
  if (!isPublished(journal)) return [];
  const { count, debit, credit } = totalsOf(valuesOf(journal.lines));
  return [{ type: 'Publikasi', at: journal.createdAt, by: 'Data contoh', date: journal.date, count, debit, credit }];
}
