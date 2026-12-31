// Kop Excel laporan keuangan, seragam dengan kop PDF (reportPdf.js): nama perusahaan dan alamat,
// garis tipis, judul kapital biru dan periode rata tengah, lalu garis biru tebal. Tanpa logo:
// Excel dipakai untuk mengolah angka, dan gambar mengambang mengganggu sisip/salin baris.
import { COMPANY } from '@/lib/company.js';

const PRIMARY = '053079';
const INK = '0F172A';
const LABEL = '64748B';
const BORDER = 'E2E8F0';

const colName = (i) => {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

// Baris kop untuk lembar selebar `ncol` kolom. Mengembalikan { rows, merges }; tabel ditaruh
// langsung sesudahnya (baris kosong pemisah sudah termasuk).
//
// `frozen`: lembar dengan kolom beku (per bulan / per tahun). Sel gabung yang melintasi batas beku
// terpotong di Excel, jadi kopnya rata kiri tanpa gabung; teksnya meluber ke kolom Akun.
export function reportHeadRows({ company = COMPANY.name, title, period, ncol, section = 'Laporan keuangan', frozen = false }) {
  const last = colName(ncol - 1);
  const rows = [];
  const merges = [];
  const full = (v, s, height) => {
    if (frozen) {
      const { align, ...rest } = s; // eslint-disable-line no-unused-vars
      rows.push({ height, cells: [{ v, s: rest }] });
      return;
    }
    rows.push({ height, cells: [{ v, s }, ...Array.from({ length: ncol - 1 }, () => ({ s }))] });
    merges.push(`A${rows.length}:${last}${rows.length}`);
  };
  const rule = (style, color) => rows.push({ height: 6, cells: Array.from({ length: ncol }, () => ({ s: { border: { bottom: style }, borderColor: color } })) });

  full(company, { bold: true, size: 13, color: PRIMARY }, 22);
  full(`${COMPANY.address} · ${section}`, { size: 9, color: LABEL }, 16);
  rule('thin', BORDER);
  rows.push({ height: 8, cells: [] });
  full(String(title).toUpperCase(), { bold: true, size: 15, color: PRIMARY, align: 'center' }, 26);
  const lines = frozen ? 1 : Math.ceil(String(period).length / 90);
  full(period, { bold: true, size: 10, color: INK, align: 'center', ...(lines > 1 ? { wrap: true } : {}) }, 5 + lines * 13);
  rule('medium', PRIMARY);
  rows.push({ height: 10, cells: [] });
  return { rows, merges };
}
