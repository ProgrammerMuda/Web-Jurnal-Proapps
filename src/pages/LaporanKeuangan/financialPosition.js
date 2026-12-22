import { fromAccounts } from '@/pages/DaftarAkun/accounts.js';
import { accountsByCode, balanceSheet } from './ledger.js';
import { equityBlock, netAssetBlock } from './equity.js';

export const fundLabels = {
  operating: 'Aset neto tanpa pembatasan',
  restricted: 'Aset neto dengan pembatasan',
};

export const bankOptions = fromAccounts(() => Object.values(accountsByCode).filter(
  (a) => a.isBank,
));
export const depositOptions = fromAccounts(() => Object.values(accountsByCode).filter(
  (a) =>
    a.category.startsWith('Kewajiban') &&
    /^(deposit |uang jaminan)/i.test(a.name) &&
    a.code !== '2-30005',
));
export const defaultMapping = { banks: { '1-10003': 'operating' }, longTerm: ['2-30001'] };

// Hanya mengatur penyajian. Satu akun masuk tepat satu kelompok per tanggal.
function positionSections(bs, mapping) {
  const [assets, liabilities, equity] = bs.sections;
  const [liquid, fixed, depreciation] = assets.groups;
  const [short, long] = liabilities.groups;
  const deposits = new Set(depositOptions.map((a) => a.code));
  const debt = liabilities.groups.flatMap((g) =>
    g.accounts.map((account) => ({
      account,
      longTerm:
        mapping && deposits.has(account.code)
          ? mapping.longTerm.includes(account.code)
          : g.key === 'panjang',
    })),
  );
  const group = (base, accounts) => ({
    ...base,
    accounts: accounts.map((a) => ({ ...a, category: positionCategory(a, mapping) })),
    cats: [...new Set(accounts.map((a) => positionCategory(a, mapping)))],
    total: accounts.reduce((sum, a) => sum + a.balance, 0),
  });
  const byTerm = (term) => debt.filter((d) => d.longTerm === term).map((d) => d.account);
  const current = group(liquid, liquid.accounts);
  const noncurrent = group(fixed, [...fixed.accounts, ...depreciation.accounts]);
  const near = group(short, byTerm(false));
  const later = group(long, byTerm(true));
  return {
    ...bs,
    sections: [
      { ...assets, groups: [current, noncurrent] },
      { ...liabilities, groups: [near, later] },
      equity,
    ],
    totals: {
      ...bs.totals,
      asetTidakLancar: noncurrent.total,
      liabPendek: near.total,
      liabPanjang: later.total,
    },
  };
}

export function positionCategory({ code, category }, mapping) {
  if (category === 'Kas & Bank') {
    if (!mapping) return 'Kas dan setara kas';
    if (mapping.banks[code] === 'restricted') return 'Bank / deposito khusus sinking fund';
    if (mapping.banks[code] === 'operating') return 'Bank operasional';
    return /^1-1000[12]$/.test(code) ? 'Kas kecil' : 'Kas dan bank lainnya';
  }
  if (category === 'Cerukan Bank') return category;
  if (category === 'Depresiasi & Amortisasi') return 'Akumulasi penyusutan dan amortisasi';
  if (category === 'Akun Piutang') return 'Piutang';
  if (category === 'Akun Hutang') return 'Utang usaha dan utang lainnya';
  if (category === 'Aktiva Tetap') return 'Aset tetap';
  if (/^1-104/.test(code)) return 'Biaya dan pajak dibayar di muka';
  if (/^2-200/.test(code)) return 'Pendapatan diterima di muka';
  if (/^2-3000[0-4]$/.test(code)) return 'Uang jaminan dan deposit';
  if (/^2-3000[67]$/.test(code)) return 'Pendapatan ditangguhkan';
  if (/^2-400/.test(code)) return 'Biaya yang masih harus dibayar';
  if (/^2-500/.test(code)) return 'Utang pajak';
  return category;
}

// Gunakan rentang yang sama dengan Perubahan Aset Neto untuk rincian saldo.
// Pos aset dan liabilitas tetap memakai posisi kumulatif sampai tanggal akhir.
export function financialPosition(ledger, from, to, nonprofit, mapping = defaultMapping) {
  const bs = positionSections(balanceSheet(ledger, to), nonprofit ? mapping : null);
  if (!nonprofit) return bs;
  const funds = netAssetBlock(ledger, equityBlock(ledger, from, to));
  const accounts = Object.entries(fundLabels).map(([fund, name]) => ({
    fund,
    name,
    category: 'Aset neto',
    code: null,
    derived: true,
    balance: funds.closing[fund],
  }));
  const total = funds.closing.operating + funds.closing.restricted;
  const sections = bs.sections.map((section) => {
    if (section.key === 'ekuitas') {
      return {
        ...section,
        label: 'Aset neto',
        total,
        groups: [{ key: 'funds', label: 'Aset neto', cats: ['Aset neto'], accounts, total }],
      };
    }
    return { ...section, label: section.key === 'aset' ? 'Aset' : 'Liabilitas' };
  });
  return {
    ...bs,
    sections,
    funds,
    totals: { ...bs.totals, ekuitas: total, selisih: bs.totals.aset - (bs.totals.liab + total) },
  };
}

export function hasRestrictedFunds(cols) {
  return cols.some(
    ({ funds }) =>
      funds &&
      [
        funds.opening.restricted,
        funds.closing.restricted,
        ...funds.rows.map((r) => r.vals.restricted),
      ].some((value) => Math.round(value * 100) !== 0),
  );
}
