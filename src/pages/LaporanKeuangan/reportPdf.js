// Kerangka PDF laporan keuangan: kop dan kaki halaman.
//
// Kop dan kakinya mengikuti PDF Payment Request / Payment Voucher (src/pages/Pembelian): logo
// di kiri, identitas perusahaan rata kanan, judul biru di bawah garis tipis, garis biru tebal,
// dan kaki "Jurnal Accounting · Halaman x dari y". Tabel tetap bergaya laporan masing-masing. Laporan
// A4 tegak; laporan per bulan (banyak kolom angka) memakai A4 mendatar (`LANDSCAPE`).
import { COMPANY, companyInitials } from '@/lib/company.js';
import { image, line, PAGE, rect, registerImage, roundRect, text, wrap } from '@/lib/pdf.js';

if (COMPANY.logo) registerImage('Logo', COMPANY.logo);

export const MARGIN = 40;
export const RIGHT = PAGE.w - MARGIN;
export const W = RIGHT - MARGIN;
// Batas bawah isi: di atas garis kaki halaman.
export const BOTTOM = 60;
export const LANDSCAPE = { w: PAGE.h, h: PAGE.w };

// Warna sama dengan C di Pembelian/docPdf.js.
export const R = {
  primary: '#053079',
  onPrimary: '#ffffff',
  ink: '#0f172a',
  label: '#64748b',
  muted: '#94a3b8',
  border: '#e2e8f0',
  rule: '#cbd5e1',
  panel: '#f1f5f9',
  panelSoft: '#f8fafc',
  negative: '#b91c1c',
};

// Kop laporan di setiap halaman. Mengembalikan { c, y } dengan y = baris pertama di bawah kop.
export function reportHead({ title, period, page = PAGE, section = 'Laporan keuangan' }) {
  const top = page.h - 38;
  const RIGHT = page.w - MARGIN;
  const W = RIGHT - MARGIN;
  let c = '';
  if (COMPANY.logo) {
    c += image('Logo', MARGIN, top - 40, 40).c;
    c += text(COMPANY.name, RIGHT, top - 10, { size: 11, bold: true, align: 'right', color: R.primary });
    c += text(COMPANY.address, RIGHT, top - 23, { size: 8, align: 'right', color: R.label });
    c += text(section, RIGHT, top - 34, { size: 8, align: 'right', color: R.label });
  } else {
    c += roundRect(MARGIN, top - 36, 36, 36, 6, R.primary);
    c += text(companyInitials(), MARGIN + 18, top - 23, { size: 12, bold: true, align: 'center', color: R.onPrimary });
    c += text(COMPANY.name, MARGIN + 49, top - 11, { size: 12, bold: true, color: R.ink });
    c += text(COMPANY.address, MARGIN + 49, top - 24, { size: 8, color: R.label });
    c += text(section, MARGIN + 49, top - 35, { size: 8, color: R.label });
  }
  c += line(MARGIN, RIGHT, top - 54, R.border);
  // Judul dan periode di tengah, seperti kebiasaan laporan keuangan formal. PR/PV rata kiri
  // karena dokumen transaksi bernomor; laporan tidak punya nomor dokumen.
  const center = MARGIN + W / 2;
  c += text(String(title).toUpperCase(), center, top - 80, { size: 16, bold: true, align: 'center', color: R.primary });
  // Periode bisa panjang (pembanding, modul, tag): turun ke baris berikutnya.
  const rows = wrap(period || '', W, 10).slice(0, 5);
  rows.forEach((row, i) => { c += text(row, center, top - 98 - i * 13, { size: 10, bold: true, align: 'center', color: R.ink }); });
  const ruleY = top - 113 - Math.max(0, rows.length - 1) * 13;
  c += rect(MARGIN, ruleY, W, 1.6, R.primary);
  return { c, y: ruleY - 26 };
}

// Kaki halaman, sama dengan PR/PV.
export function reportFooter(title, page, count, pg = PAGE) {
  const RIGHT = pg.w - MARGIN;
  return line(MARGIN, RIGHT, 40, R.border)
    + text('Jurnal Accounting', MARGIN, 27, { size: 7.5, color: R.muted })
    + text(`${title} - Halaman ${page} dari ${count}`, RIGHT, 27, { size: 7.5, align: 'right', color: R.muted });
}
