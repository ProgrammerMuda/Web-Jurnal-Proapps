// Pembaca file ekspor Mekari: mencari baris judul kolom, mengenali jenis filenya, lalu mengubah
// tiap sel ke bentuk yang dipakai Jurnal ProApps. Angka Indonesia ("1.700.314,18") dan
// Inggris ("1,700,314.18") sama-sama dibaca; nilai yang tidak pasti ditandai, bukan ditebak.
import { keyOf } from '@/lib/importSheet.js';
import { KINDS } from './kinds.js';

const HEAD_ROWS = 15;
const cents = (n) => Math.round(n * 100) / 100;
const plain = (v) => (v && typeof v === 'object' ? '' : String(v ?? '').replace(/\s+/g, ' ').trim());

function parseNumber(v) {
  if (typeof v === 'number') return v;
  let s = plain(v).replace(/^(-?)\s*(rp\.?|idr)\s*/i, '$1');
  if (s === '' || s === '-') return 0;
  const negative = /^\(.*\)$/.test(s) || s.startsWith('-');
  s = s.replace(/^-|[()]/g, '').trim();
  let n = NaN;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^\d+,\d+$/.test(s)) n = Number(s.replace(/\./g, '').replace(',', '.'));
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) n = Number(s.replace(/,/g, ''));
  else if (/^\d+(\.\d+)?$/.test(s)) n = Number(s);
  return Number.isNaN(n) ? null : negative ? -n : n;
}
export const parseMoney = (v) => {
  const n = parseNumber(v);
  return n === null ? null : cents(n);
};

export function parseDate(v) {
  let iso;
  if (typeof v === 'number') {
    if (v < 20000 || v > 80000) return null;
    iso = new Date((Math.floor(v) - 25569) * 86400000).toISOString().slice(0, 10);
  } else {
    const s = plain(v);
    const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    iso = dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : s.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  }
  const d = new Date(`${iso}T00:00:00Z`);
  return iso && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'mei|may', 'jun', 'jul', 'agu|aug', 'sep', 'okt|oct', 'nov', 'des|dec'].map((m) => new RegExp(`^(${m})`, 'i'));
/**
 * Tanggal data dari baris di atas judul kolom: "Per 31/10/2026" atau "1 Okt 2026 s/d 31 Okt 2026".
 * Untuk rentang dipakai tanggal akhirnya. Tanggal cetak diabaikan. null = tidak tertulis.
 */
export function dateAbove(rows) {
  const found = rows.flatMap((r) => {
    const text = r.cells.map(plain).join(' ');
    if (/cetak|print|ekspor|export|unduh|download|dibuat|generated|created/i.test(text)) return [];
    const serial = /\b(per|periode|period|tanggal|date|as of)\b/i.test(text) ? r.cells.filter((c) => typeof c === 'number') : [];
    const digits = text.match(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{4}\b|\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
    const words = [...text.matchAll(/\b(\d{1,2}) ([a-z]{3,9})\.? (\d{4})\b/gi)].map(([, d, m, y]) => `${d}/${MONTHS.findIndex((x) => x.test(m)) + 1}/${y}`);
    return [...serial, ...digits, ...words].map(parseDate).filter(Boolean);
  });
  return found.sort().at(-1) ?? null;
}

// "1 Per Bulan" -> { qty: 1, unit: 'Per Bulan' }
export function parseQty(v) {
  if (typeof v === 'number') return { qty: v, unit: '' };
  const m = plain(v).match(/^([\d.,]+)\s*(.*)$/);
  const qty = m && parseMoney(m[1]);
  return qty ? { qty, unit: m[2] } : null;
}

const has = (heads, f) => f.from.map(keyOf).map((h) => heads.indexOf(h)).find((i) => i >= 0) ?? -1;

// Laporan stok yang menulis tiap gudang sebagai kolom diubah jadi satu baris per gudang, supaya dibaca
// dengan cara yang sama. Hanya kolom yang isinya angka semua yang dianggap gudang.
const NOT_WAREHOUSE = /^(no|total.*|batas.*|minimum.*|kategori.*|category.*)?$/i;
function spread(sheets, part) {
  if (!part.across) return sheets;
  const field = (k) => part.fields.find((f) => f.key === k);
  const { field: name, into } = part.across;
  return sheets.map((sheet) => {
    const i = sheet.rows.slice(0, HEAD_ROWS).findIndex((r) => has(Array.from(r.cells, (c) => keyOf(plain(c))), field(part.key)) >= 0);
    if (i < 0) return sheet;
    const titles = Array.from(sheet.rows[i].cells, plain);
    const heads = titles.map(keyOf);
    if (has(heads, field(name)) >= 0 || has(heads, field(into)) >= 0) return sheet;
    const kept = part.fields.filter((f) => f.key !== name && f.key !== into && has(heads, f) >= 0);
    const at = kept.map((f) => has(heads, f));
    const body = sheet.rows.slice(i + 1).filter((r) => plain(r.cells[at[kept.indexOf(field(part.key))]]) && !r.cells.some((c) => /^(grand )?total/i.test(plain(c))));
    const columns = titles.map((t, x) => x).filter((x) => !at.includes(x) && !NOT_WAREHOUSE.test(titles[x]) && body.length && body.every((r) => parseNumber(r.cells[x]) !== null));
    if (!columns.length) return sheet;
    const head = { n: sheet.rows[i].n, cells: [field(name).from[0], field(into).from[0], ...at.map((x) => titles[x])] };
    return { ...sheet, rows: [...sheet.rows.slice(0, i), head, ...body.flatMap((r) => columns.filter((x) => parseNumber(r.cells[x])).map((x) => ({ n: r.n, cells: [titles[x], r.cells[x], ...at.map((y) => r.cells[y])] })))] };
  });
}

// Baris judul terbaik untuk satu bagian: yang memuat semua kolom wajib dan paling banyak kolom lainnya.
function findHead(all, part) {
  const sheets = spread(all, part);
  let best = null;
  for (const sheet of sheets)
    for (const [i, r] of sheet.rows.slice(0, HEAD_ROWS).entries()) {
      const heads = Array.from(r.cells, (c) => keyOf(plain(c)));
      const at = part.fields.map((f) => has(heads, f));
      const missing = part.fields.filter((f, x) => f.required && at[x] < 0);
      const found = at.filter((x) => x >= 0).length;
      if (!best || missing.length < best.missing.length || (missing.length === best.missing.length && found > best.found))
        best = { sheet, i, at, missing, found, heads: Array.from(r.cells, plain) };
    }
  return best;
}

const titleText = (sheets, fileName) =>
  [fileName, ...sheets.flatMap((s) => [s.name, ...s.rows.slice(0, 4).filter((r) => r.cells.filter((c) => plain(c)).length <= 2).flatMap((r) => r.cells.map(plain))])].join(' | ');

/**
 * File ini cocok untuk pilihan `kind`? parts = bagian yang kolom wajibnya lengkap.
 * other = jenis lain yang lebih mungkin, dipakai untuk peringatan "File ini sepertinya ...".
 */
export function recognise(sheets, fileName, kind) {
  const title = titleText(sheets, fileName.replace(/[_-]+/g, ' '));
  // Bagian yang punya `title` hanya dipilih kalau judul filenya cocok, karena kolomnya mirip bagian lain.
  const fits = (k) => {
    const special = k.parts.filter((p) => p.title?.test(title));
    return (special.length ? special : k.parts.filter((p) => !p.title)).filter((p) => {
      const found = findHead(sheets, p);
      return found?.missing.length === 0 && !(p.without && has(found.heads.map(keyOf), { from: p.without }) >= 0);
    });
  };
  const own = fits(kind);
  const named = KINDS.filter((k) => k.title.test(title));
  const others = KINDS.filter((k) => k !== kind);
  let other = null;
  if (!own.length) other = others.find((k) => named.includes(k) && fits(k).length) ?? others.find((k) => fits(k).length);
  else if (!named.includes(kind)) other = named.find((k) => fits(k).length);
  const missing = own.length ? [] : findHead(sheets, kind.parts[0])?.missing.map((f) => f.from[0]) ?? [];
  return { parts: own, other: other ?? null, missing };
}

/** Isi satu bagian. rows: { n, v (nilai siap pakai), s (tulisan asli di file), e? (galat) } */
export function readPart(sheets, part) {
  const { sheet, i, at, heads } = findHead(sheets, part);
  const rows = [];
  let printed = null;
  let skipped = 0;
  for (const r of sheet.rows.slice(i + 1)) {
    if (!r.cells.some((c) => plain(c) || c?.bad)) continue;
    const keyAt = at[part.fields.findIndex((f) => f.key === part.key)];
    // Harus persis "Total", supaya pelanggan bernama "Total Bangun" tidak ikut terbuang.
    const isTotal = r.cells.some((c) => /^(grand )?total( keseluruhan)?\s*(\(.*\))?:?$/i.test(plain(c)));
    if (isTotal || !plain(r.cells[keyAt])) {
      // Baris total tercetak: dipakai untuk membuktikan tidak ada baris yang terlewat.
      if (isTotal && part.sum) printed = Object.fromEntries(part.sum.map((k) => [k, parseMoney(r.cells[at[part.fields.findIndex((f) => f.key === k)]])]));
      else skipped++;
      continue;
    }
    const v = {};
    const s = {};
    const e = [];
    part.fields.forEach((f, x) => {
      if (at[x] < 0) return;
      const cell = r.cells[at[x]];
      s[f.key] = plain(cell);
      if (cell?.bad) e.push(`${f.label} ${cell.bad}`);
      else if (f.type === 'money') {
        v[f.key] = parseMoney(cell);
        if (v[f.key] === null) e.push(`${f.label} "${plain(cell)}" bukan angka`);
      } else if (f.type === 'count') {
        const n = parseNumber(cell);
        v[f.key] = n === null ? null : cents(n);
        if (n === null) e.push(`${f.label} "${plain(cell)}" bukan angka`);
        else if (Math.abs(n - cents(n)) > 1e-9) e.push(`${f.label} "${plain(cell)}" lebih dari 2 angka desimal`);
      } else if (f.type === 'date') {
        v[f.key] = plain(cell) ? parseDate(cell) : '';
        if (v[f.key] === null) e.push(`${f.label} "${plain(cell)}" bukan tanggal`);
        else if (!v[f.key] && f.required) e.push(`${f.label} kosong`);
      } else if (f.type === 'qty') {
        const q = parseQty(cell);
        v.qty = q?.qty ?? null;
        v.unit = q?.unit ?? '';
        if (!q) e.push(`${f.label} "${plain(cell)}" tidak terbaca`);
      } else {
        v[f.key] = plain(cell);
        if (!v[f.key] && f.required) e.push(`${f.label} kosong`);
      }
    });
    rows.push(e.length ? { n: r.n, v, s, e } : { n: r.n, v, s });
  }
  const columns = part.fields.map((f, x) => ({ to: f.label, from: at[x] < 0 ? null : heads[at[x]] }));
  return { rows, columns, printed, skipped, asOf: dateAbove(sheet.rows.slice(0, i)) };
}

/**
 * Beberapa file untuk bagian yang sama (dipecah per periode atau per jenis tagihan) dibaca sebagai satu.
 * `f` di tiap baris = nama file asalnya, supaya nomor barisnya tetap bisa ditelusuri.
 */
export function joinFiles(files) {
  if (files.length === 1) return files[0];
  return {
    ...files[0],
    name: files.map((x) => x.name).join(' + '),
    rows: files.flatMap((x) => x.rows.map((r) => (r.f ? r : { ...r, f: x.name }))),
    printed: null,
    skipped: files.reduce((t, x) => t + x.skipped, 0),
    asOf: files.map((x) => x.asOf).filter(Boolean).sort().at(-1) ?? null,
  };
}

export const sumOf = (rows, key) => cents(rows.reduce((t, r) => t + (r.v[key] || 0), 0));
export { cents };
