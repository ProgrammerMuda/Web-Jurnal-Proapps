// Aturan Transaksi Jurnal Umum yang dipakai bersama oleh form dan impor Excel.
import { accountSelectData } from '@/pages/KasBank/journals.js';
import { closingAccounts, LABA_DITAHAN } from '@/pages/LaporanKeuangan/ledger.js';
import { fromAccounts, parentCodes } from './accounts.js';

export const MAX_AMOUNT = 9_999_999_999_999;
export const newId = () => `j${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const cents = (n) => Math.round(n * 100);

// Akun induk yang punya sub-akun hanya menjumlahkan; jurnal dicatat ke sub-akunnya.
export const postable = (a) => !parentCodes.has(a.code) && !a.header;
export const accountData = fromAccounts(() => accountSelectData(postable));

// Mutasi ekuitas yang tidak bisa ditebak dari akunnya saja, supaya Laporan Perubahan Ekuitas benar.
export function equityChoices(lines) {
  const reserve = lines.find((l) => l.code === '3-10001');
  const retained = lines.find((l) => l.code === LABA_DITAHAN);
  if (closingAccounts(lines)) return [['closing', 'Penutupan laba rugi'], ['adjustment', 'Koreksi laba rugi']];
  if (reserve && retained && ((reserve.credit && retained.debit) || (reserve.debit && retained.credit)))
    return reserve.credit
      ? [['allocation', 'Alokasi baru dari operasional'], ['transfer', 'Pemindahan hasil sinking fund yang sudah ditutup']]
      : [['release', 'Penggunaan cadangan'], ['reverse', 'Pembalikan pemindahan hasil sinking fund']];
  if (retained && !reserve && lines.every((l) => l.code !== '3-10000'))
    return [['owner', 'Setoran atau penarikan pemilik / dividen'], ['equityCorrection', 'Penyesuaian saldo laba']];
  return [];
}
