import { isRestrictedIncomeLine } from './equity.js';
import { incomeStatement } from './ledger.js';

export const fundChoices = [
  { value: 'total', label: 'Total' },
  { value: 'operating', label: 'Tanpa pembatasan' },
  { value: 'restricted', label: 'Dengan pembatasan' },
];

// Satu akun bisa menerima bunga dari dua jenis dana. Pisahkan tiap baris jurnal
// sebelum menggabungkannya per akun, sama seperti Perubahan Aset Neto.
export function incomeByFund(ledger, from, to) {
  function statement(includeLine) {
    const report = incomeStatement(ledger, from, to, includeLine);
    const sections = [
      { key: 'income', label: 'Pendapatan', sign: 1 },
      { key: 'expense', label: 'Beban', sign: -1 },
    ].map((section) => {
      const accounts = report.sections
        .filter((s) => s.sign === section.sign)
        .flatMap((s) =>
          s.accounts.map((a) => {
            return { ...a, category: s.key === 'hpp' ? 'Beban langsung' : s.label };
          }),
        );
      return { ...section, accounts, total: accounts.reduce((sum, a) => sum + a.balance, 0) };
    });
    const [income, expense] = sections.map((s) => s.total);
    return {
      count: report.count,
      modules: report.modules,
      sections,
      totals: { income, expense, surplus: income - expense },
    };
  }
  const total = statement();
  const restricted = statement(isRestrictedIncomeLine);
  const operating = statement((e, l) => !isRestrictedIncomeLine(e, l));
  return { active: restricted.count > 0, total, operating, restricted };
}

export function commercialIncome(ledger, from, to) {
  const report = incomeStatement(ledger, from, to);
  const direct = report.sections.find((s) => s.key === 'hpp');
  direct.label = 'Beban langsung';
  direct.accounts = direct.accounts.map((a) => ({ ...a, category: direct.label }));
  return report;
}
