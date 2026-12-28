// Data Anggaran satu tahun beserta realisasinya dari buku besar bersama. Dipakai halaman
// Anggaran dan laporan Laba Rugi Anggaran supaya angkanya selalu sama.
import { useMemo } from 'react';
import { useData } from '@/lib/store.jsx';
import { buildLedger } from '@/pages/LaporanKeuangan/ledger.js';
import { everyDay, TODAY } from '@/lib/today.js';
import { actualsByMonth } from './budget.js';

export let THIS_YEAR;
everyDay(() => {
  THIS_YEAR = Number(TODAY.slice(0, 4));
});

// Bulan berjalan untuk tahun anggaran: tahun lalu = Desember, tahun depan = -1 (belum mulai).
export const currentMonthOf = (year) => (year < THIS_YEAR ? 11 : year > THIS_YEAR ? -1 : Number(TODAY.slice(5, 7)) - 1);

export function useBudget(year) {
  const data = useData();
  const ledger = useMemo(
    () => buildLedger(data),
    [data.sales, data.salesReturns, data.pb, data.stockMoves, data.products, data.aset, data.journals, data.postedLedger], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const actuals = useMemo(() => actualsByMonth(ledger, year, TODAY), [ledger, year]);
  const budget = data.budgets.find((b) => b.year === year) ?? null;
  // fn menerima anggaran tahun ini (atau null) dan mengembalikan versi baru (null = hapus).
  const update = (fn) =>
    data.setBudgets((list) => {
      const next = fn(list.find((b) => b.year === year) ?? null);
      const rest = list.filter((b) => b.year !== year);
      return next ? [...rest, next].sort((a, b) => a.year - b.year) : rest;
    });
  const years = [...new Set([...data.budgets.map((b) => b.year), THIS_YEAR, THIS_YEAR + 1])].sort();
  return { data, role: data.pbRole, ledger, actuals, budget, update, years, budgets: data.budgets };
}
