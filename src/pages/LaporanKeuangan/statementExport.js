// Ekspor laporan keuangan (Neraca, Laba Rugi, Neraca Saldo) ke PDF, Excel (.xlsx), dan CSV.
// Ketiganya memakai baris yang sama dengan layar, jadi isi file selalu sama dengan yang tampil.
// Judul laporan datang dari `title`.
//
// Kolom angka: bawaannya satu nilai (`a`) atau, dengan pembanding, nilai + pembanding +
// perubahan + %. Laporan dengan kolom angka sendiri (Neraca Saldo) mengisi `vals` di setiap
// baris dan boleh memberi `groups` (judul di atas beberapa kolom, mis. "Saldo awal") serta
// `pdfWidths` / `xlsxWidths`.
//
// `monthly`: laporan per bulan (kolom `vals` = tiap bulan, lalu Total bila ada). PDF-nya A4
// mendatar dengan lebar kolom dibagi rata; angka yang tetap tidak muat diperkecil hurufnya.
// Warna mengikuti tema biru ProApps: primary-9 #053079, primary-8 #1B4399, primary-0/1.

import { buildPdf, line, PAGE, rect, saveBlob, text, textWidth, wrap } from '@/lib/pdf.js';
import { BOTTOM, LANDSCAPE, MARGIN, reportFooter, reportHead } from './reportPdf.js';
import { downloadXlsx } from '@/lib/xlsx.js';
import { reportHeadRows } from './reportXlsx.js';
import { downloadCsv } from '@/pages/Kontak/utils.js';

const NAVY = '053079';
const BLUE = '1B4399';
const TINT = 'D9E5FB';
const PALE = 'EEF4FF';
const INK = '0F172A';
const MUTED = '64748B';

// Baris laporan → bentuk netral yang dipakai ketiga format.
// type: section | group | account | total | result | grand
// `grand` opsional: baris penutup Neraca (Total liabilitas + ekuitas).
export function statementLines(rows, grand) {
  const out = [];
  rows.forEach((r) => {
    if (r.type === 'section') out.push({ type: 'section', label: r.label });
    else if (r.type === 'group') out.push({ type: 'group', label: r.label, a: r.a, b: r.b, vals: r.vals });
    else if (r.type === 'account') out.push({ type: 'account', code: r.row.code ?? '', label: r.row.name, sub: r.row.category ?? '', a: r.row.a, b: r.row.b, vals: r.row.vals });
    else if (r.type === 'cat-sum') out.push({ type: 'account', code: '', label: r.label, sub: `${r.count} akun`, a: r.a, b: r.b, vals: r.vals });
    else if (r.type === 'total') out.push({ type: 'total', label: r.label, a: r.a, b: r.b, vals: r.vals });
    else if (r.type === 'result') out.push({ type: 'result', label: r.label, a: r.a, b: r.b, vals: r.vals });
    else if (r.type === 'grand') out.push({ type: 'grand', label: r.label, a: r.a, b: r.b, vals: r.vals });
  });
  if (grand) out.push({ type: 'grand', label: grand.label ?? 'Total liabilitas + ekuitas', a: grand.a, b: grand.b, vals: grand.vals });
  return out;
}

const round2 = (n) => Math.round((n ?? 0) * 100) / 100;
const diffOf = (l) => round2((l.a ?? 0) - (l.b ?? 0));
const ratioOf = (l) => (l.b ? diffOf(l) / Math.abs(l.b) : null);

// ---------------- Excel ----------------
export function exportStatementXlsx({ filename, title, company, period, headers, groups, compare, monthly, lines, footnote, xlsxWidths, extraSheets, sheetName }) {
  const ncol = headers.length;
  const last = String.fromCharCode(64 + ncol);
  const NUM = '#,##0.00;[Red](#,##0.00);"-"';
  const PCT = '+0%;[Red]-0%;"-"';

  const fillRow = (cells, base) => Array.from({ length: ncol }, (_, i) => cells[i] ?? { s: base });

  // Kop seragam dengan PDF (lihat reportXlsx.js).
  const kop = reportHeadRows({ company, title, period, ncol, frozen: monthly });
  const rows = [...kop.rows];

  const hs = (align) => ({ fill: BLUE, color: 'FFFFFF', bold: true, align, border: { bottom: 'medium' }, borderColor: NAVY });
  const merges = [...kop.merges];
  if (groups) {
    // Judul kelompok kolom di atas kepala tabel, digabung selebar kolomnya.
    const cells = [{ s: hs('left') }, { s: hs('left') }];
    let col = 3;
    groups.forEach((g) => {
      cells.push({ v: g.label, s: hs('center') });
      for (let k = 1; k < g.span; k += 1) cells.push({ s: hs('center') });
      if (g.span > 1) merges.push(`${String.fromCharCode(64 + col)}${rows.length + 1}:${String.fromCharCode(64 + col + g.span - 1)}${rows.length + 1}`);
      col += g.span;
    });
    rows.push({ height: 20, cells });
  }
  // Laporan berkelompok kolom (Neraca Saldo): judul Debit/Kredit rata tengah dan garis tegak di
  // kiri setiap kolom angka, lebih tegas di awal kelompok.
  const starts = new Set();
  if (groups) groups.reduce((col, g) => { starts.add(col); return col + g.span; }, 2);
  const colLine = (i, s) => (groups && i >= 2
    ? { ...s, border: { ...(s.border ?? {}), left: 'thin' }, leftColor: starts.has(i) ? '94A3B8' : 'CBD5E1' }
    : s);
  rows.push({ height: 22, cells: headers.map((h, i) => ({ v: h, s: colLine(i, hs(i < 2 ? 'left' : groups ? 'center' : 'right')) })) });
  const headRows = rows.length;

  const nums = (l, s) => {
    if (l.vals) return l.vals.map((v, i) => ({ v: round2(v), s: colLine(i + 2, { ...s, numFmt: NUM, align: 'right' }) }));
    const cells = [{ v: round2(l.a), s: { ...s, numFmt: NUM, align: 'right' } }];
    if (compare) {
      cells.push({ v: round2(l.b), s: { ...s, numFmt: NUM, align: 'right' } });
      cells.push({ v: diffOf(l), s: { ...s, numFmt: NUM, align: 'right' } });
      const r = ratioOf(l);
      cells.push({ v: r == null ? '' : r, s: { ...s, numFmt: PCT, align: 'right', color: s.color ?? MUTED } });
    }
    return cells;
  };

  lines.forEach((l) => {
    if (l.type === 'section') {
      const s = { fill: TINT, color: NAVY, bold: true, size: 11 };
      rows.push({ height: 22, cells: fillRow([{ v: l.label, s }], s) });
    } else if (l.type === 'group') {
      const s = { fill: PALE, color: NAVY, bold: true };
      rows.push({ height: 20, cells: [{ v: l.label, s }, { s }, ...nums(l, s)] });
    } else if (l.type === 'account') {
      const s = { color: INK, border: { bottom: 'thin' }, borderColor: 'E2E8F0' };
      rows.push({
        cells: [
          { v: l.code, s: { ...s, color: MUTED } },
          { v: l.label, s: { ...s, indent: 1 } },
          ...nums(l, s),
        ],
      });
    } else if (l.type === 'detail') {
      const s = { color: MUTED, fill: 'F8FAFC', border: { bottom: 'thin' }, borderColor: 'E2E8F0' };
      rows.push({
        height: Math.min(72, Math.max(22, Math.ceil(l.label.length / 72) * 17)),
        cells: [
          { v: l.date, s },
          { v: l.label, s: { ...s, color: INK, indent: 2, wrap: true } },
          ...l.detailVals.map((v) => ({ v: v == null ? null : round2(v), s: { ...s, color: v < 0 ? 'B91C1C' : INK, numFmt: NUM, align: 'right' } })),
        ],
      });
    } else if (l.type === 'total') {
      const s = { bold: true, color: NAVY, fill: PALE, border: { top: 'thin', bottom: 'thin' }, borderColor: BLUE };
      rows.push({ height: 20, cells: [{ v: l.label, s }, { s }, ...nums(l, s)] });
      rows.push({ height: 8, cells: [] });
    } else if (l.type === 'result') {
      // Baris hasil (laba kotor, laba operasional): seperti total, garis atasnya lebih tegas.
      const s = { bold: true, color: NAVY, fill: PALE, border: { top: 'medium', bottom: 'thin' }, borderColor: NAVY };
      rows.push({ height: 22, cells: [{ v: l.label, s }, { s }, ...nums(l, s)] });
      rows.push({ height: 8, cells: [] });
    } else if (l.type === 'grand') {
      const s = { bold: true, color: 'FFFFFF', fill: NAVY, border: { bottom: 'double' }, borderColor: NAVY };
      rows.push({ height: 22, cells: [{ v: l.label, s }, { s }, ...nums(l, s)] });
    }
  });

  rows.push({ height: 8, cells: [] });
  rows.push({ cells: [{ v: footnote, s: { italic: true, color: MUTED, size: 9 } }] });

  // Judul, tanggal, dan baris pos digabung melintasi semua kolom; kelompok & total di A:B.
  rows.forEach((row, i) => {
    const first = row.cells[0]?.s;
    if (!first || i < headRows) return;
    if (first.fill === TINT) merges.push(`A${i + 1}:${last}${i + 1}`);
    else if (first.fill === PALE || first.fill === NAVY) merges.push(`A${i + 1}:B${i + 1}`);
  });

  downloadXlsx(filename, {
    sheet: sheetName ?? title,
    extraSheets,
    title: `${title} ${company}`,
    columns: (xlsxWidths ?? (monthly ? [12, 40, ...headers.slice(2).map(() => 16)] : [12, 46, 20, ...(compare ? [20, 20, 9] : [])])).map((width) => ({ width })),
    rows,
    merges,
    freezeRows: headRows,
    // Per bulan / per tahun: kolom Kode dan Akun ikut dibekukan, seperti di layar.
    freezeCols: monthly ? 2 : 0,
  });
}

// ---------------- PDF ----------------
const ROW = 17;

export function exportStatementPdf({ filename, title, company, period, headers, groups, compare, monthly, lines, footnote, num, pdfWidths }) {
  const pg = monthly ? LANDSCAPE : PAGE;
  const W = pg.w - MARGIN * 2;
  // Lebar kolom: kode, akun, lalu angka; tanpa pembanding akun mendapat ruang lebih. Per bulan:
  // kolom angka dibagi rata (maks. 80pt), sisanya untuk nama akun.
  const nVals = headers.length - 2;
  const monthW = Math.min(80, (W - 40 - 150) / nVals);
  const widths = pdfWidths ?? (monthly ? [40, W - 40 - monthW * nVals, ...headers.slice(2).map(() => monthW)]
    : compare ? [48, 177, 84, 84, 84, 38] : [60, 305, 150]);
  // Kolom angka yang banyak memakai huruf sedikit lebih kecil supaya angka jutaan tetap muat;
  // angka yang masih lebih lebar dari kolomnya diperkecil lagi sampai muat.
  const valSize = (size) => (widths.length > 6 ? size - 1.5 : size);
  const fitSize = (s, size, i) => Math.min(size, (widths[i] - 8) / Math.max(textWidth(s, 1), 0.001));
  const xs = widths.reduce((acc, w, i) => [...acc, acc[i] + w], [MARGIN]);
  const right = (i) => xs[i + 1] - 6;

  const pct = (l) => {
    const r = ratioOf(l);
    if (r == null) return '';
    const v = Math.round(r * 100);
    return v === 0 ? '0%' : `${v > 0 ? '+' : '-'}${Math.abs(v)}%`;
  };
  const fit = (s, width, size) => {
    let t = String(s ?? '');
    if (textWidth(t, size) <= width) return t;
    while (t.length > 1 && textWidth(`${t}...`, size) > width) t = t.slice(0, -1);
    return `${t}...`;
  };

  const pages = [];
  let c = '';
  let y = 0;

  const tableHead = () => {
    if (groups) {
      c += rect(MARGIN, y - 6, W, ROW, `#${NAVY}`);
      let i = 2;
      groups.forEach((g) => {
        c += rect(xs[i], y - 6, 0.8, ROW, '#5b7bc4');
        const x0 = xs[i];
        const x1 = xs[i + g.span];
        c += text(g.label, (x0 + x1) / 2, y, { size: 8, bold: true, color: '#ffffff', align: 'center' });
        i += g.span;
      });
      y -= ROW;
    }
    c += rect(MARGIN, y - 6, W, ROW + 2, `#${BLUE}`);
    if (groups) for (let i = 2; i < headers.length; i += 1) c += rect(xs[i], y - 6, 0.6, ROW + 2, '#5b7bc4');
    headers.forEach((h, i) => {
      const opt = { size: 8, bold: true, color: '#ffffff' };
      if (i < 2) c += text(h, xs[i] + 6, y, opt);
      else if (groups) c += text(h, (xs[i] + xs[i + 1]) / 2, y, { ...opt, align: 'center' });
      else c += text(h, right(i), y, { ...opt, align: 'right' });
    });
    y -= ROW + 4;
  };

  const newPage = () => {
    if (c) pages.push(c);
    c = '';
    // Kop sama di setiap halaman, seperti PDF PR/PV. Tabel tetap bergaya laporan.
    const head = reportHead({ title, period, page: pg });
    c += head.c;
    y = head.y;
    tableHead();
  };
  const ensure = (h) => { if (y - h < BOTTOM) newPage(); };

  // Garis tegak di kiri setiap kolom angka untuk satu baris setinggi `h` (laporan berkelompok kolom).
  const starts = new Set();
  if (groups) groups.reduce((col, g) => { starts.add(col); return col + g.span; }, 2);
  const colLines = (top, h) => {
    if (!groups) return;
    for (let i = 2; i < widths.length; i += 1) c += rect(xs[i], top, starts.has(i) ? 0.8 : 0.5, h, starts.has(i) ? '#94a3b8' : '#cbd5e1');
  };
  const numbers = (l, opt) => {
    if (l.vals) {
      l.vals.forEach((v, i) => {
        const s = l.type === 'cash-detail' && v == null ? '' : num(v);
        // Kolom Total laporan per bulan ditebalkan.
        const bold = opt.bold || (monthly && headers[2 + i] === 'Total');
        c += text(s, right(2 + i), y, { ...opt, bold, size: fitSize(s, valSize(opt.size), 2 + i), align: 'right', color: opt.color ?? ((v ?? 0) < -0.005 ? '#b91c1c' : undefined) });
      });
      return;
    }
    c += text(num(l.a), right(2), y, { ...opt, align: 'right', color: opt.color ?? ((l.a ?? 0) < -0.005 ? '#b91c1c' : undefined) });
    if (compare) {
      c += text(num(l.b), right(3), y, { ...opt, align: 'right', color: opt.color ?? ((l.b ?? 0) < -0.005 ? '#b91c1c' : undefined) });
      c += text(num(diffOf(l)), right(4), y, { ...opt, align: 'right' });
      c += text(pct(l), right(5), y, { ...opt, size: 7, align: 'right', color: opt.color ?? `#${MUTED}` });
    }
  };

  newPage();
  lines.forEach((l) => {
    if (l.type === 'section') {
      ensure(ROW * 3);
      y -= 4;
      c += rect(MARGIN, y - 6, W, ROW + 2, `#${TINT}`);
      colLines(y - 6, ROW + 2);
      c += text(l.label, MARGIN + 6, y, { size: 9, bold: true, color: `#${NAVY}` });
      y -= ROW + 2;
    } else if (l.type === 'group') {
      ensure(ROW * 2);
      c += rect(MARGIN, y - 6, W, ROW, `#${PALE}`);
      c += text(l.label, MARGIN + 6, y, { size: 8.5, bold: true, color: `#${NAVY}` });
      numbers(l, { size: 8.5, bold: true, color: `#${NAVY}` });
      y -= ROW;
    } else if (l.type === 'cash-detail') {
      const detail = wrap(l.label, widths[0] + widths[1] - 22, 8);
      const height = ROW + 11 * (detail.length - 1);
      ensure(height);
      numbers(l, { size: 8 });
      detail.forEach((part, index) => {
        c += text(part, MARGIN + 8, y - index * 11, { size: 8, color: index ? '#475569' : '#0f172a' });
      });
      y -= height;
      c += line(MARGIN, MARGIN + W, y + 11, '#e2e8f0');
    } else if (l.type === 'account') {
      ensure(ROW);
      colLines(y - 6, ROW);
      c += text(l.code, xs[0] + 6, y, { size: 8, color: `#${MUTED}` });
      c += text(fit(l.label, widths[1] - 16, 8.5), xs[1] + 10, y, { size: 8.5, color: `#${INK}` });
      numbers(l, { size: 8.5 });
      c += line(MARGIN, MARGIN + W, y - 6, '#e2e8f0');
      y -= ROW;
    } else if (l.type === 'total') {
      ensure(ROW);
      c += rect(MARGIN, y - 6, W, ROW, `#${PALE}`);
      colLines(y - 6, ROW);
      c += rect(MARGIN, y - 6 + ROW - 0.8, W, 0.8, `#${BLUE}`);
      c += text(l.label, MARGIN + 6, y, { size: 8.5, bold: true, color: `#${NAVY}` });
      numbers(l, { size: 8.5, bold: true, color: `#${NAVY}` });
      y -= ROW + 8;
    } else if (l.type === 'result') {
      ensure(ROW + 4);
      c += rect(MARGIN, y - 7, W, ROW + 2, `#${PALE}`);
      c += rect(MARGIN, y - 7 + ROW + 2 - 1.2, W, 1.2, `#${NAVY}`);
      c += text(l.label, MARGIN + 6, y, { size: 9, bold: true, color: `#${NAVY}` });
      numbers(l, { size: 9, bold: true, color: `#${NAVY}` });
      y -= ROW + 10;
    } else if (l.type === 'grand') {
      ensure(ROW + 4);
      c += rect(MARGIN, y - 7, W, ROW + 2, `#${NAVY}`);
      c += rect(MARGIN, y - 10, W, 0.8, `#${NAVY}`);
      c += text(l.label, MARGIN + 6, y, { size: 9, bold: true, color: '#ffffff' });
      numbers(l, { size: 9, bold: true, color: '#ffffff' });
      y -= ROW + 10;
    }
  });
  ensure(ROW);
  c += text(footnote, MARGIN, y, { size: 7.5, italic: true, color: `#${MUTED}` });
  pages.push(c);

  // Nomor halaman di kaki setiap halaman.
  const total = pages.length;
  const done = pages.map((p, i) => p + reportFooter(title, i + 1, total, pg));
  saveBlob(buildPdf(done, { title: `${title} ${company}`, page: pg }), filename);
}

// ---------------- CSV ----------------
export function exportStatementCsv({ filename, title, company, period, headers, groups, compare, lines }) {
  const row = (code, label, l) => (l.vals
    ? [code, label, ...l.vals.map(round2)]
    : [code, label, round2(l.a), ...(compare ? [round2(l.b), diffOf(l), ratioOf(l) == null ? '' : `${Math.round(ratioOf(l) * 100)}%`] : [])]);
  // Judul kelompok kolom ikut ke nama kolom: "Saldo awal - Debit".
  let gi = 0;
  const groupOf = (groups ?? []).flatMap((g) => Array.from({ length: g.span }, () => g.label));
  const head = groups ? headers.map((h, i) => (i < 2 ? h : `${groupOf[gi++]} - ${h}`)) : headers;
  const body = lines.map((l) => {
    if (l.type === 'section') return ['', l.label];
    if (l.type === 'account') return row(l.code, `    ${l.label}`, l);
    return row('', l.label, l);
  });
  downloadCsv(filename, [[company], [title], [period], [], head, ...body]);
}
