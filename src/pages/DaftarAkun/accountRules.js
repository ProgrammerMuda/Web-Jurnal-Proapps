// Aturan akun baru, dipakai form Tambah Akun dan impor Excel supaya keduanya tidak berbeda.
import { buildLedger, INCOME_TAX_CODES, LABA_DITAHAN } from '@/pages/LaporanKeuangan/ledger.js';
import { defaultOpnameAccounts } from '@/pages/Gudang/opname.js';
import { DONATION_ACCOUNT, GAIN_LOSS_ACCOUNT, OPENING_EQUITY, defaultExpense } from '@/pages/Aset/data.js';
import { CATEGORIES, PPH_OPTIONS } from '@/pages/Pembelian/expenses.js';
import { AKUN, accountOf } from '@/pages/Pembelian/journal.js';
import { DISKON_PENJUALAN, PIUTANG_UMUM, PPN_KELUARAN, RETUR_PENJUALAN, WITHHOLDING_TYPES } from '@/pages/Penjualan/journal.js';
import { roles } from '@/pages/Pembelian/data.js';
import { initialTaxes } from '@/pages/Pembelian/itemTaxes.js';
import { accounts, parentCodes } from './accounts.js';

// Kode dan awalan dari Category Reference pada template impor ProApps.
export const categories = {
  'Kas & Bank': ['KB', '1', 'Debit'],
  'Akun Piutang': ['AR', '1', 'Debit'],
  Persediaan: ['PSD', '1', 'Debit'],
  'Aktiva Lancar Lainnya': ['ALL', '1', 'Debit'],
  'Aktiva Tetap': ['AT', '1', 'Debit'],
  'Depresiasi & Amortisasi': ['DA', '1', 'Kredit'],
  'Aktiva Lainnya': ['ALN', '1', 'Debit'],
  'Akun Hutang': ['AP', '2', 'Kredit'],
  'Kewajiban Lancar Lainnya': ['KLL', '2', 'Kredit'],
  'Kewajiban Jangka Panjang': ['KJP', '2', 'Kredit'],
  Ekuitas: ['EKU', '3', 'Kredit'],
  Pendapatan: ['PDP', '4', 'Kredit'],
  'Harga Pokok Penjualan': ['HPP', '5', 'Debit'],
  Beban: ['BOP', '6', 'Debit'],
  'Pendapatan Lainnya': ['PLN', '7', 'Kredit'],
  'Beban Lainnya': ['BLN', '8', 'Debit'],
};

export const activeTaxes = (taxes) => [...new Set((taxes ?? initialTaxes).filter((t) => t.active && t.name).map((t) => t.name))];

export const MAX_LEVEL = 5;
export const CODE = /^(\d-[A-Za-z0-9]{5}|\d{4,50})$/;

// Akun yang ditulis langsung di aturan jurnal otomatis. Kalau jadi induk, jurnalnya masuk ke akun
// yang seharusnya hanya menjumlahkan.
const systemCodes = () =>
  new Set(
    [
      ...Object.values(AKUN).map((k) => accountOf(k).code),
      ...Object.values(defaultOpnameAccounts),
      ...[...WITHHOLDING_TYPES, ...CATEGORIES, ...PPH_OPTIONS].map((t) => t.account),
      ...accounts.map((a) => defaultExpense(a.code)),
      ...INCOME_TAX_CODES,
      ...[LABA_DITAHAN, OPENING_EQUITY, GAIN_LOSS_ACCOUNT, DONATION_ACCOUNT, DISKON_PENJUALAN, RETUR_PENJUALAN, PIUTANG_UMUM, PPN_KELUARAN, '1-10099'],
    ].filter(Boolean),
  );

/** Pemeriksa apakah akun boleh menjadi induk. `data` = isi useData(). */
export function parentBlocker(data) {
  // Alasan akun yang sudah ada tidak bisa diberi sub-akun; akun yang memang sudah induk selalu bisa.
  let used = null;
  return (acc) => {
    if (parentCodes.has(acc.code)) return null;
    if (!used) {
      const { sales, salesReturns, orders, quotes, contacts, products, pb, aset, budgets, journals, companySettings, warehouses } = data;
      used = {
        posted: new Set(buildLedger(data).flatMap((e) => e.lines.map((l) => l.code))),
        system: systemCodes(),
        text: JSON.stringify([sales, salesReturns, orders, quotes, contacts, products, pb, aset, budgets, journals, companySettings, warehouses]),
      };
    }
    if (used.posted.has(acc.code)) return 'sudah punya transaksi';
    if (used.system.has(acc.code) || used.text.includes(`"${acc.code}"`)) return 'dipakai di pengaturan atau dokumen';
    return null;
  };
}

/** "Maya Sari, Dewi Lestari" atau "Accounting, Finance". */
export const accessText = (access) => (access.users ?? access.roles.map((r) => roles.find((x) => x.value === r)?.label ?? r)).join(', ');

export const normalOf = (category, contra) => ((categories[category]?.[2] === 'Kredit') !== !!contra ? 'kredit' : 'debit');

/** Isian form atau baris impor → akun yang siap disimpan. */
export function toAccount({ code, name, category, contra, tax, description, parent, header, access }) {
  const bankCash = category === 'Kas & Bank';
  return {
    code,
    // Rekening bank dikenali dari namanya, karena form dan template tidak menanyakannya. Menentukan
    // penyajian saldo minus (cerukan) di Neraca.
    ...(bankCash && !/^kas\b/i.test(name) && /\b(bank|rekening|giro|a\/c)\b/i.test(name) && { isBank: true }),
    name,
    category,
    normal: normalOf(category, contra),
    locked: false,
    allUsers: !access,
    ...(access && { access }),
    bankCash,
    contra: !!contra,
    tax: tax || null,
    balance: 0,
    parent: parent || null,
    ...(header && { header: true }),
    ...(description && { description }),
  };
}
