// Kerangka bersama PDF dokumen pembelian: kepala surat, pita data, panel, kepala tabel,
// blok tanda tangan, dan kaki halaman.
//
// Dikumpulkan di sini karena PO/SPK dan FPPBJ memakai tata letak yang sama persis. Saat
// geometrinya masih disalin per dokumen, satu cacat jarak baris ikut tersalin ke tiga
// berkas sekaligus — itu yang ingin dicegah file ini.
import { COMPANY, companyInitials } from '@/lib/company.js';
import { framedRect, image, line, PAGE, rect, registerImage, roundRect, signaturePath, text, textWidth, wrap } from '@/lib/pdf.js';
import { qrMatrix } from '@/lib/qr.js';
import { exportDate, formatDate } from './utils.js';


if (COMPANY.logo) registerImage('Logo', COMPANY.logo);

export const M = 48; // margin kiri/kanan
export const RIGHT = PAGE.w - M;
export const W = RIGHT - M;
export const TOP = PAGE.h - 44;

// Warna mengikuti tema aplikasi (src/theme/colors.js) supaya cetakan sewarna layar.
export const C = {
  primary: '#053079',
  onPrimary: '#ffffff',
  ink: '#0f172a',
  label: '#64748b',
  muted: '#94a3b8',
  border: '#e2e8f0',
  rule: '#cbd5e1',
  panel: '#f1f5f9',
  panelSoft: '#f8fafc',
  warnBg: '#fef3c7',
  warnInk: '#92400e',
  okBg: '#dcfce7',
  okInk: '#166534',
  stopBg: '#fee2e2',
  stopInk: '#991b1b',
};

// Rupiah tanpa angka di belakang koma. Nilai dokumen pembelian selalu rupiah bulat,
// jadi ",00" hanya menambah panjang kolom tanpa menambah informasi.
export const rp = (n) => {
  const bulat = Math.round(Number(n) || 0);
  return `${bulat < 0 ? '-' : ''}Rp ${Math.abs(bulat).toLocaleString('id-ID')}`;
};

// --- kepala surat ---------------------------------------------------------------------
// Identitas perusahaan di atas, lalu nama dokumen dan nomornya turun di bawahnya, rata kiri.
// Status sengaja tidak dicetak: kertas yang ditandatangani tidak ikut berubah saat status
// di aplikasi berubah, jadi lencana status di PDF cepat basi. title boleh string atau array
// (array digabung jadi satu judul). Mengembalikan { c, y } dengan y = alas garis pemisah.
export function docHeader({ title, number, subtitle }) {
  const judul = wrap((Array.isArray(title) ? title : [title]).join(' '), W, 16);
  let c = '';
  const tinggi = 40;

  if (COMPANY.logo) {
    // Logo di kiri, identitas perusahaan rata kanan di seberangnya, seperti kop surat.
    c += image('Logo', M, TOP - tinggi, tinggi).c;
    c += text(COMPANY.name, RIGHT, TOP - 10, { size: 11, bold: true, align: 'right', color: C.primary });
    c += text(COMPANY.address, RIGHT, TOP - 23, { size: 8, align: 'right', color: C.label });
    c += text(subtitle, RIGHT, TOP - 34, { size: 8, align: 'right', color: C.label });
  } else {
    // Tanpa logo: kotak inisial, nama dan alamat di sebelahnya.
    const sisi = 36;
    c += roundRect(M, TOP - sisi, sisi, sisi, 8, C.primary);
    c += text(companyInitials(), M + sisi / 2, TOP - 23, { size: 13, bold: true, align: 'center', color: C.onPrimary });
    const kiri = M + sisi + 12;
    c += text(COMPANY.name, kiri, TOP - 12, { size: 12.5, bold: true, color: C.ink });
    c += text(COMPANY.address, kiri, TOP - 25, { size: 8, color: C.label });
    c += text(subtitle, kiri, TOP - 36, { size: 8, color: C.label });
  }

  // Garis tipis menutup blok perusahaan; nama dokumen + nomor turun di bawahnya.
  let y = TOP - tinggi - 14;
  c += line(M, RIGHT, y, C.border);
  y -= 26;
  judul.forEach((baris, i) => {
    c += text(baris, M, y - i * 20, { size: 16, bold: true, color: C.primary });
  });
  y -= (judul.length - 1) * 20 + 17;
  c += text(number, M, y, { size: 10.5, bold: true, color: C.ink });

  const alas = y - 14;
  c += rect(M, alas, W, 1.6, C.primary);
  return { c, y: alas };
}

// --- pita data ringkas ---------------------------------------------------------------
// cells: [{ label, value, sub, muted }]. y = tepi atas pita, kembaliannya tepi bawah.
export function metaStrip(cells, y) {
  const w = W / cells.length;
  // Isi dibungkus mengikuti lebar selnya. Tanpa ini, nilai panjang seperti nama termin
  // meluber ke sel sebelahnya dan menimpa isinya.
  const isi = cells.map((cell) => {
    // 28.5, bukan 28: pembulatan tidak boleh membuat huruf terakhir turun baris.
    const size = Math.min(10, Math.max(8, (w - 28.5) / textWidth(cell.value, 1.07)));
    return {
      ...cell, size,
      nilai: wrap(cell.value, w - 28, size * 1.07),
      sub: cell.sub ? wrap(cell.sub, w - 28, 7.5) : [],
    };
  });
  const barisNilai = Math.max(...isi.map((x) => x.nilai.length));
  const barisSub = Math.max(...isi.map((x) => x.sub.length));
  const tinggi = 35 + (barisNilai - 1) * 13 + (barisSub ? barisSub * 11 : 0) + 10;

  let c = framedRect(M, y - tinggi, W, tinggi, { r: 6, border: C.border, fill: C.panelSoft });
  isi.forEach((cell, i) => {
    const x = M + i * w;
    if (i) c += rect(x, y - tinggi + 10, 0.6, tinggi - 20, C.border);
    c += text(cell.label, x + 14, y - 19, { size: 7, bold: true, color: C.label });
    cell.nilai.forEach((baris, n) => {
      c += text(baris, x + 14, y - 35 - n * 13, {
        size: cell.size,
        bold: true,
        color: cell.muted ? C.muted : C.ink,
      });
    });
    const subY = y - 35 - (barisNilai - 1) * 13 - 11;
    cell.sub.forEach((baris, n) => {
      c += text(baris, x + 14, subY - n * 11, { size: 7.5, color: C.muted });
    });
  });
  return { c, y: y - tinggi };
}

// --- panel berisi label/nilai ----------------------------------------------------------
// Tinggi dihitung dulu tanpa menggambar, supaya dua panel bersebelahan bisa disamakan.
const panelLines = ({ title, rows }, w) => ({
  judul: wrap(title ?? '-', w - 32, 13.5),
  baris: (rows ?? []).filter(([, v]) => v).map(([k, v]) => [k, wrap(v, w - 32 - 68, 8.5)]),
});

export function panelHeight(isi, w) {
  const { judul, baris } = panelLines(isi, w);
  const tinggiBaris = baris.reduce((n, [, b]) => n + b.length * 12 + 2, 0);
  return 40 + judul.length * 15 + (tinggiBaris ? tinggiBaris + 8 : 0) + 12;
}

export function panelBox(x, y, w, h, isi) {
  const { judul, baris } = panelLines(isi, w);
  let c = roundRect(x, y - h, w, h, 8, C.panel);
  c += text(isi.label, x + 16, y - 20, { size: 7, bold: true, color: C.label });
  judul.forEach((row, i) => {
    c += text(row, x + 16, y - 38 - i * 15, { size: 12.5, bold: true, color: C.ink });
  });
  let ry = y - 40 - judul.length * 15 - 2;
  baris.forEach(([k, isiBaris]) => {
    c += text(k, x + 16, ry, { size: Math.min(8.5, 64 / textWidth(k, 1)), color: C.label });
    isiBaris.forEach((row, n) => {
      c += text(row, x + 16 + 68, ry - n * 12, { size: 8.5, color: C.ink });
    });
    ry -= isiBaris.length * 12 + 2;
  });
  return c;
}

// Dua panel bersebelahan dengan tinggi sama; satu panel memakai lebar penuh.
export function panels(daftar, y) {
  const gap = 15;
  const w = daftar.length > 1 ? (W - gap) / daftar.length : W;
  const h = Math.max(...daftar.map((isi) => panelHeight(isi, w)));
  let c = '';
  daftar.forEach((isi, i) => { c += panelBox(M + i * (w + gap), y, w, h, isi); });
  return { c, y: y - h };
}

// --- tabel ------------------------------------------------------------------------------
// cols: [{ label, x, align }]. Mengembalikan garis alas baris pertama isi tabel.
export function tableHead(cols, y) {
  let c = '';
  cols.forEach((col) => {
    c += text(col.label, col.x, y, { size: 7, bold: true, color: C.label, align: col.align });
  });
  c += line(M, RIGHT, y - 10, C.rule);
  return { c, y: y - 26 };
}

// --- tanda tangan elektronik (QR) ---------------------------------------------------------
// Setiap verifikasi / persetujuan yang dibubuhkan di web dicetak sebagai QR di kolom tanda
// tangannya. Isi QR teks biasa — terbaca kamera mana pun tanpa jaringan: dokumen, tindakan,
// nama, jabatan, tanggal dan jam. stamp = { verb, by: 'Nama · Jabatan', at: 'YYYY-MM-DDTHH:MM' }.
const waktu = (at) => {
  if (!at) return '';
  const jam = at.length > 10 ? at.slice(11, 16) : '';
  return jam ? `${formatDate(at.slice(0, 10))}, ${jam} WIB` : formatDate(at.slice(0, 10));
};

export const stampPayload = (stamp, docNumber) => {
  const [nama, jabatan] = String(stamp.by ?? '').split(' · ');
  return [
    'TANDA TANGAN ELEKTRONIK',
    `Perusahaan: ${COMPANY.name}`,
    `Dokumen: ${docNumber}`,
    `Tindakan: ${stamp.verb}`,
    `Oleh: ${nama || '-'}`,
    jabatan ? `Jabatan: ${jabatan}` : null,
    `Waktu: ${waktu(stamp.at) || '-'}${stamp.at && stamp.at.length <= 10 ? ' (jam tidak tercatat)' : ''}`,
    'Dibubuhkan lewat Jurnal Accounting',
  ].filter(Boolean).join('\n');
};

// QR sebagai kotak-kotak vektor; modul gelap sebaris digabung jadi satu persegi panjang.
export function qrBlock(payload, x, y, size) {
  const m = qrMatrix(payload);
  const n = m.length;
  const u = size / n;
  let c = '';
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; ) {
      if (!m[r][col]) { col++; continue; }
      let end = col;
      while (end < n && m[r][end]) end++;
      c += rect(x + col * u, y + size - (r + 1) * u, (end - col) * u, u + 0.05, C.ink);
      col = end;
    }
  }
  return c;
}

// Stempel dari log dokumen: entri terakhir dengan tindakan (dan langkah) tersebut.
export function logStamp(log, action, verb, step) {
  const e = [...(log ?? [])].reverse().find((x) => x.action === action && (!step || (x.step ?? x.role) === step));
  return e ? { verb, by: e.by, at: e.at } : null;
}
// Stempel dari tanda tangan approval berjenjang (doc.approvals[peran]).
export const approvalStamp = (doc, role, verb = 'Disetujui') => {
  const a = doc?.approvals?.[role];
  return a && a.by && a.by !== '—' ? { verb, by: a.by, at: a.at } : null;
};
// Stempel pencatat dokumen. Dokumen lama tidak menyimpan jamnya, jadi yang dicetak tanggal
// dokumennya dan isi QR menyebut "jam tidak tercatat".
export const creatorStamp = (doc, verb = 'Dicatat') =>
  doc?.createdBy ? { verb, by: doc.createdBy, at: doc.createdAt ?? doc.date } : null;
// Kolom tanda tangan dari stempel; nama & jabatan diambil dari stempelnya bila ada.
export const stampColumn = (label, stamp, fallback = {}) => {
  const [nama, jabatan] = String(stamp?.by ?? '').split(' · ');
  return { label, stamp, name: stamp ? nama : fallback.name ?? '', role: stamp ? jabatan ?? fallback.role : fallback.role ?? '' };
};

// --- tanda tangan & kaki halaman ---------------------------------------------------------
// Dipaku di bawah halaman supaya posisinya sama di tiap dokumen. Kolom ber-stamp mendapat QR
// tanda tangan elektronik, atau "Belum ditandatangani" selama tindakannya belum ada. Garis
// kosong hanya untuk pihak luar yang tidak memakai aplikasi (kolom tanpa kunci `stamp`).
export function signatures(kolom, { y = 196, doc = '' } = {}) {
  const gap = 20;
  const w = (W - gap * (kolom.length - 1)) / kolom.length;
  let c = '';
  kolom.forEach((k, i) => {
    const x = M + i * (w + gap);
    c += text(k.label, x, y, { size: 7.5, bold: true, color: C.label });
    if (k.stamp) {
      const sisi = 42;
      c += qrBlock(stampPayload(k.stamp, doc), x, y - 51, sisi);
      const tx = x + sisi + 7;
      c += text(k.stamp.verb, tx, y - 19, { size: 7, bold: true, color: C.okInk });
      c += text('secara elektronik', tx, y - 28, { size: 7, color: C.label });
      c += text(formatDate(k.stamp.at?.slice(0, 10)), tx, y - 40, { size: 7.5, bold: true, color: C.ink });
      if (k.stamp.at?.length > 10) c += text(`${k.stamp.at.slice(11, 16)} WIB`, tx, y - 49, { size: 7.5, color: C.ink });
    } else if (k.sign) {
      // Tanda tangan digital (bila ada) duduk tepat di atas garis.
      c += signaturePath(k.sign, x, y - 52, w - 10, 40);
    } else if ('stamp' in k) {
      c += text('Belum ditandatangani', x, y - 30, { size: 8, italic: true, color: C.muted });
    }
    c += line(x, x + w - 10, y - 54, 0.65);
    c += text(k.name || '', x, y - 68, { size: 9.5, bold: true, color: C.ink });
    c += text(k.role || '', x, y - 80, { size: 8, color: C.label });
    if (k.stamp || !('stamp' in k)) c += text(k.stamp ? `Tgl: ${waktu(k.stamp.at)}` : 'Tgl: ____________', x, y - 92, { size: 8, color: C.label });
  });
  return c;
}

export function pageFooter(number, page = 1, total = 1, printedAt = exportDate()) {
  let c = line(M, RIGHT, 70, C.border);
  c += text(`Dicetak ${formatDate(printedAt)} dari Jurnal Accounting`, M, 56, { size: 8, color: C.muted });
  c += text(`${number} - Halaman ${page} dari ${total}`, RIGHT, 56, { size: 8, align: 'right', color: C.muted });
  return c;
}
