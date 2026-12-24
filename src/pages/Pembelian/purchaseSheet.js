// Tata letak dokumen pembelian untuk Excel (.xlsx) dan CSV, mengikuti PDF-nya.
//
// Satu model dokumen (dibuat purchaseDocs.js) berisi blok berurutan seperti halaman PDF:
//   kop → strip (pita data) → panels → table → totals → hero → cards → note → signatures → kaki.
// Excel dan CSV dirender dari model yang sama, jadi isi keduanya tidak bisa saling berbeda.
//
//   Excel: lembar dengan 24 kolom rapat; tiap blok menggabung sel sesuai lebarnya. Warna, urutan,
//          dan huruf mengikuti docPdf.js (kop biru, pita abu muda, panel abu, pita total biru).
//          Angka tetap angka (format Rp), jadi bisa dijumlah dan disalin.
//   CSV:   blok disusun ke bawah, tiap blok memakai kolomnya sendiri. Angka polos tanpa "Rp".
//
// Yang sengaja tidak ikut dari PDF: logo (sama seperti kop laporan keuangan, lihat reportXlsx.js)
// dan gambar QR. Tanda tangan elektronik tetap tercetak sebagai teks: tindakan, tanggal, jam,
// nama, dan jabatannya.
//
// Bentuk model:
//   { title, number, subtitle, filename, sheet?, orientation?: 'portrait'|'landscape', widths?, footerRight?, blocks }
//   strip      { cells: [{ label, value, sub?, muted? }] }
//   panels     { panels: [{ label, title, rows: [[kunci, nilai]] }] }
//   table      { title?, head?: 'plain'|'fill', cols: [{ label, span, align?, fmt?, bold?, subLabel? }],
//                rows: [[sel]], foot?: [[sel]], empty? }
//                sel = nilai | { v, sub?, bold?, color?, muted?, fmt?, align? }
//                fmt: 'text' | 'rp' | 'qty' | 'date' (teks ISO)
//   totals     { left: [{ label, lines: [{ text, value?, bold?, italic?, color?, size? }] }],
//                right: [[label, nilai]], band?: [label, nilai] }
//   hero       { label, value, rightLabel, rightValue, rows?: [[label, nilai]] }
//   cards      { cards: [{ title, span?, cols?, fill?, fields: [{ label, value, sub?, tone? }] }] }
//   note       { text, title?, tone: 'info'|'stop'|'hint' }
//   signatures { title?, columns: [{ label, name, role, electronic, stamp: { verb, when } | null }] }
import { COMPANY } from '@/lib/company.js';
import { csvValue } from '@/lib/csv.js';
import { exportDate, formatDate } from './utils.js';

// Warna sama dengan C di docPdf.js (tanpa tanda #).
const K = {
  primary: '053079',
  ink: '0F172A',
  label: '64748B',
  muted: '94A3B8',
  border: 'E2E8F0',
  rule: 'CBD5E1',
  panel: 'F1F5F9',
  soft: 'F8FAFC',
  white: 'FFFFFF',
  ok: '166534',
  stop: '991B1B',
  onDim: 'CBDCF6', // teks redup di atas pita biru, seperti #cbdcf6 di PDF
};

const FMT = {
  rp: '"Rp "#,##0;-"Rp "#,##0',
  rpDec: '"Rp "#,##0.00;-"Rp "#,##0.00',
  int: '#,##0',
  dec: '#,##0.00',
  date: 'd mmm yyyy',
};

const GRID = 24; // jumlah kolom lembar dokumen
const GUTTER = 1.6; // lajur kosong di kiri dan kanan, seperti margin kertas
const X0 = 1; // kolom A dipakai lajur kiri

const round2 = (n) => Math.round(n * 100) / 100;
const numOrText = (v) => (typeof v === 'number' ? round2(v) : v ?? '');
const distribute = (n, k) => Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
const starts = (spans) => spans.map((_, i) => spans.slice(0, i).reduce((a, b) => a + b, 0));
const colName = (i) => {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

// Bagi deret kolom berlebar-beda menjadi k kelompok berurutan dengan lebar semirip mungkin.
// Untuk kolom berlebar sama hasilnya sama dengan distribute().
function partition(widths, k) {
  const total = widths.reduce((a, b) => a + b, 0);
  const spans = Array(k).fill(0);
  let acc = 0;
  let group = 0;
  widths.forEach((w, i) => {
    const left = widths.length - i; // kolom yang tersisa, termasuk ini
    const needed = k - group - 1; // kelompok yang masih harus terisi setelah kelompok ini
    // Pindah ke kelompok berikutnya bila batas ideal sudah terlewati (atau sisa kolom hanya cukup untuk sisa kelompok).
    if (group < k - 1 && spans[group] > 0 && (acc + w / 2 > (total * (group + 1)) / k || left <= needed)) group++;
    spans[group] += 1;
    acc += w;
  });
  return spans;
}

// Tanggal ISO → nomor seri tanggal Excel.
const serial = (iso) => {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 864e5) + 25569;
};

const titleOf = (model) => [].concat(model.title).join(' ');
const exportedLine = (model) => `Diekspor ${formatDate(model.exportedAt ?? exportDate())} dari Jurnal Accounting`;

// --- ukuran teks ---------------------------------------------------------------------------
// Excel tidak mengukur tinggi sel gabungan, jadi tinggi baris dihitung di sini. Lebar huruf
// Calibri diperkirakan relatif terhadap lebar satu angka, yaitu satuan lebar kolom Excel.
// Perkiraan ini sengaja diberi sisa (lihat PAD di toXlsx) supaya teks tidak terpotong.
const glyph = (ch) => {
  if (ch === ' ') return 0.45;
  if ("ijl.,:;!|'".includes(ch)) return 0.5;
  if ('Itfr()[]/\\-\u2013\u2014\u00b7'.includes(ch)) return 0.62;
  if (ch === 's') return 0.78;
  if ('mMW'.includes(ch)) return 1.6;
  if (ch === 'w') return 1.4;
  if (ch >= 'A' && ch <= 'Z') return 1.15;
  return 1;
};
const measure = (text, size = 10, bold = false) =>
  [...text].reduce((w, ch) => w + glyph(ch), 0) * (size / 10) * (bold ? 1.06 : 1);

// Bungkus per kata sesuai lebar yang tersedia. Kata yang lebih panjang dari satu baris (nomor
// rekening, nama berkas) dipecah Excel di tengah kata; kelebihannya dicatat di `extra`.
function wrapMeasured(text, size, bold, avail) {
  const space = measure(' ', size, bold);
  const out = [];
  String(text ?? '').split('\n').forEach((para) => {
    let line = '';
    let used = 0;
    let extra = 0;
    para.split(/\s+/).filter(Boolean).forEach((word) => {
      const w = measure(word, size, bold);
      if (line && used + space + w > avail) {
        out.push({ text: line, extra });
        line = '';
        extra = 0;
      }
      if (line) {
        line += ` ${word}`;
        used += space + w;
      } else {
        line = word;
        used = w;
      }
      if (w > avail) extra += Math.ceil(w / avail) - 1;
    });
    out.push({ text: line, extra });
  });
  return out;
}
const wrapCount = (text, size, bold, avail) => wrapMeasured(text, size, bold, avail).reduce((n, l) => n + 1 + l.extra, 0);

const lineH = (size) => size * 1.3;
const heightOf = (parts, pad = 6) =>
  Math.max(16, Math.ceil(parts.reduce((h, [count, size]) => h + count * lineH(size), 0) + pad));

// ============================================================================================
// Excel
// ============================================================================================
export function toXlsx(model) {
  const landscape = model.orientation === 'landscape';
  const widths = model.widths ?? Array(GRID).fill(landscape ? 6.5 : 5.5);
  const n = widths.length;
  const columns = [{ width: GUTTER }, ...widths.map((width) => ({ width })), { width: GUTTER }];
  const rows = [];
  const merges = [];

  const widthOf = (c, k) => widths.slice(c, c + k).reduce((a, b) => a + b, 0);
  // Ruang tulis sebuah sel dikurangi PAD untuk jarak tepi dan indent.
  const PAD = 2.2;
  const room = (c, k) => Math.max(3, widthOf(c, k) - PAD);
  const count = (text, c, k, size = 10, bold = false) => wrapCount(text, size, bold, room(c, k));

  const row = (height) => {
    rows.push({ height, cells: [] });
    return rows.length - 1;
  };
  // Isi sel [c, c+k) pada baris r (dan rowSpan baris ke bawah); nilai di sel pertama.
  // Semua sel dalam gabungan membawa gaya yang sama supaya isi warna dan garisnya ikut.
  const put = (r, c, k, cell, s = {}, rowSpan = 1) => {
    const width = Math.max(1, Math.min(k, n - c));
    for (let dr = 0; dr < rowSpan; dr++) {
      for (let i = 0; i < width; i++) rows[r + dr].cells[X0 + c + i] = dr === 0 && i === 0 ? { ...cell, s } : { s };
    }
    if (width > 1 || rowSpan > 1) merges.push(`${colName(X0 + c)}${r + 1}:${colName(X0 + c + width - 1)}${r + rowSpan}`);
  };
  const one = (height, c, k, cell, s) => {
    const r = row(height);
    put(r, c, k, cell, s);
    return r;
  };

  // --- kop ---------------------------------------------------------------------------------
  const head = () => {
    one(24, 0, n, { v: COMPANY.name }, { bold: true, size: 13, color: K.primary });
    one(15, 0, n, { v: COMPANY.address }, { size: 9, color: K.label });
    if (model.subtitle) one(15, 0, n, { v: model.subtitle }, { size: 9, color: K.label });
    one(7, 0, n, { v: null }, { border: { bottom: 'thin' }, borderColor: K.border });
    row(12);
    one(30, 0, n, { v: titleOf(model) }, { bold: true, size: 16, color: K.primary });
    one(20, 0, n, { v: model.number }, { bold: true, size: 10.5, color: K.ink });
    one(6, 0, n, { v: null }, { border: { bottom: 'medium' }, borderColor: K.primary });
    row(14);
  };

  // --- pita data ---------------------------------------------------------------------------
  const strip = ({ cells }) => {
    const spans = partition(widths, cells.length);
    const at = starts(spans);
    const valueLines = Math.max(...cells.map((c, i) => count(c.value, at[i], spans[i], 10, true)));
    const subLines = Math.max(...cells.map((c, i) => (c.sub ? count(c.sub, at[i], spans[i], 8) : 0)));
    const rLabel = row(22);
    const rValue = row(heightOf([[valueLines, 10]], 6));
    const rSub = subLines ? row(heightOf([[subLines, 8]], 8)) : null;
    const last = rSub ?? rValue;
    cells.forEach((c, i) => {
      const edge = (r) => ({
        fill: K.soft,
        borderColor: K.border,
        indent: 1,
        border: {
          left: 'thin',
          ...(i === cells.length - 1 && { right: 'thin' }),
          ...(r === rLabel && { top: 'thin' }),
          ...(r === last && { bottom: 'thin' }),
        },
      });
      put(rLabel, at[i], spans[i], { v: c.label }, { ...edge(rLabel), size: 8, bold: true, color: K.label, valign: 'bottom' });
      put(rValue, at[i], spans[i], { v: c.value }, { ...edge(rValue), size: 10, bold: true, color: c.muted ? K.muted : K.ink, wrap: true, valign: 'top' });
      if (rSub != null) put(rSub, at[i], spans[i], { v: c.sub ?? '' }, { ...edge(rSub), size: 8, color: K.muted, wrap: true, valign: 'top' });
    });
    row(14);
  };

  // --- panel -------------------------------------------------------------------------------
  const panels = ({ panels: list }) => {
    const spans = list.length === 1 ? [n] : distribute(n, list.length);
    const at = starts(spans);
    const specs = list.map((p, i) => {
      const keyK = Math.max(4, Math.round(spans[i] * 0.3));
      const out = [{ kind: 'label', text: p.label, h: 26 }];
      out.push({ kind: 'title', text: p.title ?? '-', h: heightOf([[count(p.title ?? '-', at[i], spans[i] - 2, 12, true), 12]], 4) });
      (p.rows ?? []).filter(([, v]) => v).forEach(([key, v]) => {
        out.push({ kind: 'kv', key, text: v, keyK, h: heightOf([[count(v, at[i] + keyK, spans[i] - keyK, 9), 9]], 4) });
      });
      out.push({ kind: 'pad', h: 12 });
      return out;
    });
    const total = Math.max(...specs.map((s) => s.length));
    for (let idx = 0; idx < total; idx++) {
      const r = row(Math.max(...specs.map((s) => s[idx]?.h ?? 0)));
      specs.forEach((spec, pi) => {
        const c0 = at[pi];
        const k = spans[pi];
        const item = spec[idx];
        // Garis putih tebal di sisi kiri panel kedua jadi jarak antar panel.
        const edge = pi ? { border: { left: 'thick' }, leftColor: K.white } : {};
        const base = { fill: K.panel };
        if (!item || item.kind === 'pad') put(r, c0, k, { v: null }, { ...base, ...edge });
        else if (item.kind === 'label') put(r, c0, k, { v: item.text }, { ...base, ...edge, size: 8, bold: true, color: K.label, indent: 1, valign: 'bottom' });
        else if (item.kind === 'title') put(r, c0, k, { v: item.text }, { ...base, ...edge, size: 12, bold: true, color: K.ink, indent: 1, wrap: true, valign: 'top' });
        else {
          put(r, c0, item.keyK, { v: item.key }, { ...base, ...edge, size: 9, color: K.label, indent: 1, valign: 'top' });
          put(r, c0 + item.keyK, k - item.keyK, { v: item.text }, { ...base, size: 9, color: K.ink, wrap: true, valign: 'top' });
        }
      });
    }
    row(16);
  };

  // --- tabel -------------------------------------------------------------------------------
  const alignOf = (col, fmt) => col.align ?? (['rp', 'qty'].includes(fmt ?? col.fmt) ? 'right' : 'left');

  // Satu sel tabel: isi, gaya, dan tinggi yang dibutuhkan.
  const cellPlan = (raw, col, c0, k, pad) => {
    const o = raw !== null && typeof raw === 'object' ? raw : { v: raw };
    const fmt = o.fmt ?? col.fmt ?? 'text';
    const bold = o.bold ?? col.bold ?? false;
    const color = o.muted ? K.muted : o.color ?? col.color ?? K.ink;
    const style = { size: 10, bold, color, align: o.align ?? alignOf(col, fmt), wrap: true, valign: 'top', ...(pad && { indent: 1 }) };
    if (typeof o.v === 'number') {
      const value = round2(o.v);
      // Harga hasil bagi (mis. harga neto setelah diskon) ditampilkan dengan desimalnya, sama dengan PDF.
      const whole = Number.isInteger(value);
      const numFmt = fmt === 'rp' ? (whole ? FMT.rp : FMT.rpDec) : whole ? FMT.int : FMT.dec;
      return { cell: { v: value }, style: { ...style, numFmt }, parts: [[1, 10]] };
    }
    if (fmt === 'date' && o.v) return { cell: { v: serial(o.v) }, style: { ...style, numFmt: FMT.date, align: o.align ?? 'left' }, parts: [[1, 10]] };
    const text = o.v == null ? '' : String(o.v);
    const main = count(text, c0, k, 10, bold);
    if (o.sub) {
      return {
        cell: { rich: [{ t: text, bold: true, size: 10, color }, { t: `\n${o.sub}`, size: 8.5, color: K.label }] },
        style,
        parts: [[main, 10], [count(o.sub, c0, k, 8.5), 8.5]],
      };
    }
    return { cell: { v: text }, style, parts: [[main, 10]] };
  };

  const table = ({ title, cols, rows: data, foot = [], head: headStyle = 'plain', empty }) => {
    const spans = cols.map((c) => c.span ?? 1);
    const at = starts(spans);
    const fill = headStyle === 'fill';
    // Kolom rata kanan yang disusul kolom rata kiri (QTY lalu SATUAN) diberi jarak lewat indent,
    // kalau tidak angkanya menempel ke teks di sebelahnya.
    const gap = cols.map((c, i) => alignOf(c) === 'right' && cols[i + 1] && alignOf(cols[i + 1]) !== 'right');
    if (title) one(26, 0, n, { v: title }, { size: 11, bold: true, color: K.ink, valign: 'bottom' });
    const salesList = model.section === 'Penjualan' && fill;
    const rh = row(fill ? 28 : 24);
    cols.forEach((c, i) => {
      put(rh, at[i], spans[i], { v: c.label }, {
        size: 8,
        bold: true,
        color: salesList ? K.white : K.label,
        align: alignOf(c),
        wrap: true,
        ...(fill ? { fill: salesList ? '1B4399' : K.panel, indent: 1 } : { border: { bottom: 'thin' }, borderColor: K.rule, valign: 'bottom', ...(gap[i] && { indent: 1 }) }),
      });
    });
    const numbered = cols[0]?.label === 'NO';
    const body = (cells, { total = false } = {}) => {
      const plans = cols.map((c, i) => cellPlan(cells[i], c, at[i], spans[i], fill || gap[i]));
      const r = row(Math.max(...plans.map((p) => heightOf(p.parts, 9))));
      plans.forEach((p, i) => {
        put(r, at[i], spans[i], p.cell, {
          ...p.style,
          ...(total ? { bold: true, border: { top: 'thin' }, borderColor: K.rule } : { border: { bottom: 'thin' }, borderColor: K.border }),
          ...(numbered && i === 0 && !total && { color: K.label }),
        });
      });
    };
    if (!data.length && empty) one(26, 0, n, { v: empty }, { size: 9, color: K.label, indent: 1 });
    data.forEach((cells) => body(cells));
    foot.forEach((cells) => body(cells, { total: true }));
    row(16);
  };

  // --- ringkasan biaya + terbilang ----------------------------------------------------------
  const totals = ({ left = [], right = [], band, title }) => {
    if (title && !band && !left.length) {
      const base = { fill: K.panel, indent: 1 };
      one(26, 0, n, { v: title }, { ...base, bold: true, size: 8, color: K.label });
      for (const [label, value] of right) {
        const r = row(19);
        put(r, 0, n - 6, { v: label }, { ...base, size: 9, color: K.label });
        put(r, n - 6, 6, { v: value }, { ...base, size: 9.5, color: K.ink, align: 'right', numFmt: FMT.rp });
      }
      row(14);
      return;
    }
    const LS = 12; // lebar kolom kiri
    const GAP = 1;
    const RS = n - LS - GAP;
    const labelK = RS - 4;
    const valueW = 5; // lebar kolom nilai di sisi kiri (daftar pembayaran)
    const L = [];
    left.forEach((sec, si) => {
      if (si) L.push({ kind: 'gap' });
      L.push({ kind: 'label', text: sec.label });
      sec.lines.forEach((ln) => {
        const k = ln.value != null ? LS - valueW : LS;
        // Satu baris Excel per baris teks: sel gabungan tidak menyesuaikan tingginya sendiri.
        wrapMeasured(ln.text, ln.size ?? 9, ln.bold, room(0, k)).forEach((line, i) => L.push({ kind: 'text', text: line.text, ln, k, first: i === 0 }));
      });
    });
    const bandAt = right.length;
    const total = Math.max(L.length, right.length + (band ? 2 : 0));
    // Semua baris dibuat dulu: pita total menggabung dua baris sekaligus.
    const at = Array.from({ length: total }, () => row(17));
    for (let idx = 0; idx < total; idx++) {
      const r = at[idx];
      const l = L[idx];
      if (l?.kind === 'label') put(r, 0, LS, { v: l.text }, { size: 8, bold: true, color: K.label, valign: 'bottom' });
      else if (l?.kind === 'text') {
        const { ln } = l;
        put(r, 0, l.k, { v: l.text }, { size: ln.size ?? 9, bold: !!ln.bold, italic: !!ln.italic, color: ln.color ?? K.ink });
        if (ln.value != null && l.first) {
          put(r, LS - valueW, valueW, { v: numOrText(ln.value) }, {
            size: ln.size ?? 9,
            bold: !!ln.bold,
            color: ln.color ?? K.ink,
            align: 'right',
            numFmt: FMT.rp,
          });
        }
      }
      if (idx < right.length) {
        const [label, value] = right[idx];
        put(r, LS + GAP, labelK, { v: label }, { size: 9, color: K.label });
        put(r, LS + GAP + labelK, 4, { v: numOrText(value) }, { size: 9, color: K.ink, align: 'right', numFmt: FMT.rp });
      } else if (band && idx === bandAt) {
        const [label, value] = band;
        put(r, LS + GAP, labelK, { v: label }, { fill: K.primary, size: 10.5, bold: true, color: K.white, indent: 1 }, 2);
        put(r, LS + GAP + labelK, 4, { v: numOrText(value) }, { fill: K.primary, size: 12, bold: true, color: K.white, align: 'right', indent: 1, numFmt: FMT.rp }, 2);
      }
    }
    row(14);
  };

  // --- pita total biru (Payment Request / Voucher) --------------------------------------------
  const hero = ({ label, value, rightLabel, rightValue, rows: extra = [] }) => {
    const half = Math.floor(n / 2);
    const fill = { fill: K.primary };
    const rightLines = count(rightValue ?? '', half, n - half, 11, true);
    put(row(10), 0, n, { v: null }, fill);
    const r1 = row(18);
    put(r1, 0, half, { v: label }, { ...fill, size: 8, bold: true, color: K.onDim, indent: 1, valign: 'bottom' });
    put(r1, half, n - half, { v: rightLabel ?? '' }, { ...fill, size: 8, bold: true, color: K.onDim, indent: 1, valign: 'bottom' });
    const r2 = row(Math.max(34, heightOf([[rightLines, 11]], 10)));
    put(r2, 0, half, { v: numOrText(value) }, { ...fill, size: 18, bold: true, color: K.white, indent: 1, align: 'left', numFmt: FMT.rp });
    put(r2, half, n - half, { v: rightValue ?? '' }, { ...fill, size: 11, bold: true, color: K.white, indent: 1, wrap: true, valign: 'center' });
    extra.forEach(([k, v]) => {
      const r = row(17);
      if (v == null) put(r, 0, half, { v: k }, { ...fill, size: 8.5, color: K.onDim, indent: 1 });
      else {
        put(r, 0, half - 4, { v: k }, { ...fill, size: 9, color: K.onDim, indent: 1 });
        put(r, half - 4, 4, { v: numOrText(v) }, { ...fill, size: 9, bold: true, color: K.white, align: 'right', numFmt: FMT.rp });
      }
      put(r, half, n - half, { v: null }, fill);
    });
    put(row(12), 0, n, { v: null }, fill);
    row(16);
  };

  // --- kartu ringkas ---------------------------------------------------------------------------
  const cards = ({ cards: list }) => {
    const avail = n - (list.length - 1); // satu kolom kosong di antara kartu
    const auto = distribute(avail, list.length);
    const spans = list.map((c, i) => c.span ?? auto[i]);
    const at = spans.map((_, i) => spans.slice(0, i).reduce((a, b) => a + b, 0) + i);
    const innerOf = (card) => card.cols ?? 1;
    const part = (ci, j) => {
      const inner = innerOf(list[ci]);
      const kin = Math.floor(spans[ci] / inner);
      return { c0: at[ci] + j * kin, w: j === inner - 1 ? spans[ci] - kin * (inner - 1) : kin };
    };
    const specs = list.map((card, ci) => {
      const inner = innerOf(card);
      const out = [{ kind: 'title', text: card.title, h: 28 }];
      for (let g = 0; g < card.fields.length; g += inner) {
        const fields = card.fields.slice(g, g + inner);
        const lines = (pick, size, bold) =>
          Math.max(1, ...fields.map((f, j) => (pick(f) ? count(String(pick(f)), part(ci, j).c0, part(ci, j).w - 1, size, bold) : 1)));
        out.push({ kind: 'label', fields, first: g === 0, h: heightOf([[lines((f) => f.label, 8.5), 8.5]], 6) });
        out.push({ kind: 'value', fields, h: heightOf([[lines((f) => (typeof f.value === 'number' ? 'Rp 0.000.000.000' : f.value), 12, true), 12]], 10) });
        const anySub = fields.some((f) => f.sub);
        out.push({ kind: 'sub', fields, h: anySub ? heightOf([[lines((f) => f.sub, 8), 8]], 4) : 4 });
      }
      out.push({ kind: 'pad', h: 8 });
      return out;
    });
    const total = Math.max(...specs.map((s) => s.length));
    // Kartu yang lebih pendek diberi baris kosong sebelum penutupnya supaya tingginya sama.
    specs.forEach((spec) => {
      while (spec.length < total) spec.splice(spec.length - 1, 0, { kind: 'pad', h: 8 });
    });
    for (let idx = 0; idx < total; idx++) {
      const r = row(Math.max(...specs.map((s) => s[idx].h)));
      list.forEach((card, ci) => {
        const item = specs[ci][idx];
        const inner = innerOf(card);
        const fillColor = card.fill === 'white' ? K.white : card.fill === 'soft' ? K.soft : K.panel;
        // Satu bingkai tipis mengelilingi kartu: kiri/kanan di ujung baris, atas di judul, bawah di penutup.
        const frame = (isFirst, isLast) => ({
          fill: fillColor,
          borderColor: K.border,
          border: {
            ...(isFirst && { left: 'thin' }),
            ...(isLast && { right: 'thin' }),
            ...(idx === 0 && { top: 'thin' }),
            ...(idx === total - 1 && { bottom: 'thin' }),
            ...(item.kind === 'label' && !item.first && { top: 'thin' }),
          },
        });
        if (item.kind === 'pad') {
          put(r, at[ci], spans[ci], { v: null }, frame(true, true));
          return;
        }
        if (item.kind === 'title') {
          put(r, at[ci], spans[ci], { v: item.text }, { ...frame(true, true), size: 10, bold: true, color: K.ink, indent: 1, valign: 'center' });
          return;
        }
        for (let j = 0; j < inner; j++) {
          const f = item.fields[j];
          const { c0, w } = part(ci, j);
          const text = item.kind === 'label' ? f?.label : item.kind === 'value' ? f?.value : f?.sub;
          const look =
            item.kind === 'label'
              ? { size: 8.5, color: K.label, valign: 'bottom', wrap: true }
              : item.kind === 'value'
                ? { size: 12, bold: true, color: f?.tone === 'primary' ? K.primary : f?.tone === 'muted' ? K.muted : K.ink, valign: 'center', wrap: true, numFmt: FMT.rp, align: 'left' }
                : { size: 8, color: K.label, valign: 'top', wrap: true };
          put(r, c0, w, { v: numOrText(text) }, { ...frame(j === 0, j === inner - 1), ...look, indent: 1 });
        }
      });
    }
    row(16);
  };

  // --- catatan ---------------------------------------------------------------------------------
  const note = ({ title, text, tone = 'info' }) => {
    if (tone === 'hint') {
      one(16, 0, n, { v: text }, { size: 8, color: K.muted, align: 'right' });
      row(8);
      return;
    }
    if (tone === 'stop') {
      if (title) one(18, 0, n, { v: title }, { size: 8, bold: true, color: K.stop, valign: 'bottom' });
      one(heightOf([[count(text, 0, n, 9), 9]], 6), 0, n, { v: text }, { size: 9, color: K.stop, wrap: true, valign: 'top' });
      row(12);
      return;
    }
    one(heightOf([[count(text, 1, n - 1, 9), 9]], 12), 0, n, { v: text }, {
      fill: K.soft,
      border: { left: 'thick' },
      leftColor: K.primary,
      size: 9,
      color: K.ink,
      wrap: true,
      indent: 1,
      valign: 'center',
    });
    row(12);
  };

  // --- tanda tangan ----------------------------------------------------------------------------
  const signatures = ({ title, columns: sig }) => {
    row(8);
    if (title) one(28, 0, n, { v: title }, { size: 11, bold: true, color: K.ink, valign: 'bottom' });
    const k = Math.floor(n / sig.length);
    const used = k - 1; // satu kolom sisa jadi jarak antar tanda tangan
    const at = (i) => i * k;
    const anyElectronic = sig.some((c) => c.electronic);
    const nameLines = Math.max(...sig.map((c, i) => count(c.name || '', at(i), used, 10, true)));
    const roleLines = Math.max(...sig.map((c, i) => count(c.role || '', at(i), used, 9)));
    const rLabel = row(22);
    // Baris stempel hanya ada bila ada kolom tanda tangan elektronik; tanpa itu tidak ada isinya.
    const rVerb = anyElectronic ? row(16) : null;
    const rVia = anyElectronic ? row(14) : null;
    const rWhen = anyElectronic ? row(17) : null;
    const rName = row(heightOf([[nameLines, 10]], 14));
    const rRole = row(heightOf([[roleLines, 9]], 6));
    sig.forEach((c, i) => {
      const st = c.stamp;
      put(rLabel, at(i), used, { v: c.label }, { size: 8, bold: true, color: K.label, valign: 'bottom' });
      if (anyElectronic) {
        put(rVerb, at(i), used, { v: st ? st.verb : c.electronic ? 'Belum ditandatangani' : '' }, { size: 9, bold: !!st, italic: !st, color: st ? K.ok : K.muted });
        put(rVia, at(i), used, { v: st ? 'secara elektronik' : '' }, { size: 8, color: K.label });
        put(rWhen, at(i), used, { v: st ? st.when : '' }, { size: 9, bold: true, color: K.ink });
      }
      // Garis di atas nama hanya untuk kolom elektronik, tempat stempelnya berada.
      put(rName, at(i), used, { v: c.name || '' }, { size: 10, bold: true, color: K.ink, wrap: true, valign: 'center', ...(c.electronic && { border: { top: 'thin' }, borderColor: K.rule }) });
      put(rRole, at(i), used, { v: c.role || '' }, { size: 9, color: K.label, wrap: true, valign: 'top' });
    });
  };

  const footer = () => {
    row(12);
    const r = row(18);
    const right = Math.min(8, Math.max(1, Math.floor(n / 3)));
    const edge = { size: 8, color: K.muted, border: { top: 'thin' }, borderColor: K.border };
    put(r, 0, n - right, { v: exportedLine(model) }, edge);
    put(r, n - right, right, { v: model.footerRight ?? model.number }, { ...edge, align: 'right' });
  };

  const draw = { strip, panels, table, totals, hero, cards, note, signatures };
  head();
  model.blocks.forEach((block) => draw[block.type](block));
  footer();

  const name = titleOf(model);
  return { title: name, sheet: model.sheet ?? name, columns, rows, merges, landscape, fit: true };
}

// ============================================================================================
// CSV
// ============================================================================================
// Aturan sel CSV (nomor berawalan nol, awalan rumus) ada di lib/csv.js, dipakai bersama laporan umur.
const rawOf = (cell) => (cell !== null && typeof cell === 'object' ? cell : { v: cell });

export function toCsv(model) {
  const out = [];
  const add = (...r) => out.push(r.map(csvValue));
  let width = 2; // lebar tabel terakhir, tempat label dan nilai ringkasan disejajarkan

  add(COMPANY.name);
  add(COMPANY.address);
  if (model.subtitle) add(model.subtitle);
  add();
  add(titleOf(model));
  add(model.number);
  add();

  model.blocks.forEach((b) => {
    switch (b.type) {
      case 'strip':
        add(...b.cells.map((c) => c.label));
        add(...b.cells.map((c) => c.value));
        if (b.cells.some((c) => c.sub)) add(...b.cells.map((c) => c.sub ?? ''));
        break;
      case 'panels':
        b.panels.forEach((p, i) => {
          if (i) add();
          add(p.label);
          add(p.title);
          (p.rows ?? []).filter(([, v]) => v).forEach(([k, v]) => add(k, v));
        });
        break;
      case 'table': {
        const rawRows = [...b.rows, ...(b.foot ?? [])].map((r) => r.map(rawOf));
        // Kolom yang punya baris kedua (spesifikasi, nama bank) dipecah jadi dua kolom CSV.
        const withSub = b.cols.map((_, i) => rawRows.some((r) => r[i]?.sub));
        if (b.title) add(b.title);
        add(...b.cols.flatMap((c, i) => (withSub[i] ? [c.label, c.subLabel ?? 'SPESIFIKASI'] : [c.label])));
        const line = (cells) => add(...b.cols.flatMap((c, i) => {
          const o = rawOf(cells[i]);
          return withSub[i] ? [o.v, o.sub ?? ''] : [o.v];
        }));
        if (!b.rows.length && b.empty) add(b.empty);
        b.rows.forEach(line);
        (b.foot ?? []).forEach(line);
        width = b.cols.length + withSub.filter(Boolean).length;
        break;
      }
      case 'totals': {
        if (b.title) add(b.title);
        const pad = Array(Math.max(0, width - 2)).fill('');
        b.right.forEach(([label, value]) => add(...pad, label, value));
        if (b.band) add(...pad, ...b.band);
        b.left.forEach((sec) => {
          add();
          add(sec.label);
          sec.lines.forEach((ln) => add(ln.text, ln.value ?? ''));
        });
        break;
      }
      case 'hero':
        add(b.label, b.value);
        (b.rows ?? []).forEach(([k, v]) => add(k, v ?? ''));
        add(b.rightLabel, b.rightValue);
        break;
      case 'cards':
        b.cards.forEach((card, i) => {
          if (i) add();
          add(card.title);
          card.fields.forEach((f) => add(f.label, f.value, f.sub ?? ''));
        });
        break;
      case 'note':
        if (b.title) add(b.title);
        add(b.text);
        break;
      case 'signatures':
        if (b.title) add(b.title);
        add(...b.columns.map((c) => c.label));
        add(...b.columns.map((c) => (c.stamp ? `${c.stamp.verb} secara elektronik` : c.electronic ? 'Belum ditandatangani' : '')));
        add(...b.columns.map((c) => c.stamp?.when ?? ''));
        add(...b.columns.map((c) => c.name || ''));
        add(...b.columns.map((c) => c.role || ''));
        break;
      default:
    }
    add();
  });

  add(exportedLine(model));
  add(model.footerRight ?? model.number);
  return out;
}
