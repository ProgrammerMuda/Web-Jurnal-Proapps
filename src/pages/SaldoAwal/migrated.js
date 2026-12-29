// Rincian yang masuk lewat Migrasi Data: faktur, tagihan, biaya, stok, dan aset lama, juga jurnal lama.
// Nilainya sudah termasuk di Saldo Awal, jadi tidak dijurnal lagi. Selama Saldo Awal belum ada, atau
// tanggal pindahnya setelah Saldo Awal, nilainya dijurnal ke Ekuitas Saldo Awal supaya laporan tetap cocok.
import { AKUN } from '@/pages/Pembelian/journal.js';
import { invTotals } from '@/pages/Pembelian/utils.js';
import { receivableBase } from '@/pages/Penjualan/journal.js';
import { acquisitionLines } from '@/pages/Aset/calc.js';
import { BALANCING, isPublished, openingOf } from './opening.js';

/** Pemeriksa: apakah nilai per tanggal ini sudah termasuk di Saldo Awal. */
export function coveredBy(journals = []) {
  const j = openingOf(journals);
  return (date) => isPublished(j) && date <= j.date;
}

/** Jurnal lama yang nilainya sudah ada di Saldo Awal tidak dibukukan lagi. */
export const bookable = (journals = []) => {
  const covered = coveredBy(journals);
  return journals.filter((j) => !(j.migration && covered(j.date)));
};

/** Jurnal untuk rincian yang belum termasuk di Saldo Awal, satu per migrasi. */
export function migratedEntries({ sales = [], pb, products = [], aset, journals = [] }, pricedMoves = []) {
  const covered = coveredBy(journals);
  const groups = new Map();
  const post = (no, date, title, code, amount) => {
    if (covered(date) || !amount) return;
    const id = `mig-${no}-${title}-${date}`;
    const g = groups.get(id) ?? { id, date, title, ref: no, net: {} };
    g.net[code] = (g.net[code] ?? 0) + amount;
    groups.set(id, g);
  };
  for (const s of sales)
    if (s.migration && !s.cancelledAt) for (const [code, n] of Object.entries(receivableBase(s))) post(s.migration.no, s.opening.date, 'Piutang dari migrasi', code, n);
  for (const i of pb?.invoices ?? [])
    if (i.migration && !i.cancelled) post(i.migration.no, i.opening.date, 'Hutang dari migrasi', AKUN.hutangUsaha, i.opening.paid - invTotals(i, { pos: [], prs: [], returns: [], invoices: [] }).total);
  const byId = new Map(products.map((p) => [p.id, p]));
  for (const m of pricedMoves) if (m.migration) post(m.migration.no, m.date, 'Stok dari migrasi', byId.get(m.productId)?.inventoryAccount || AKUN.persediaan, m.amount);
  for (const a of aset?.assets ?? [])
    if (a.migration && a.activatedAt && a.accounts)
      for (const l of acquisitionLines(a)) if (l.code !== BALANCING) post(a.migration.no, a.migration.date, 'Aset dari migrasi', l.code, l.debit - l.credit);
  return [...groups.values()].map(({ net, ...g }) => {
    const lines = Object.entries(net).map(([code, n]) => ({ code, debit: Math.max(n, 0), credit: Math.max(-n, 0), memo: g.title }));
    const diff = lines.reduce((t, l) => t + l.debit - l.credit, 0);
    return { ...g, module: 'Jurnal Umum', opening: true, href: null, lines: [...lines, { code: BALANCING, debit: Math.max(-diff, 0), credit: Math.max(diff, 0), memo: 'Ekuitas Saldo Awal' }] };
  });
}
