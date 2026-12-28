// Impor massal lewat Excel: template dan pembaca barisnya dibuat dari satu daftar kolom, jadi
// keduanya tidak bisa berbeda. Bentuk dan warnanya mengikuti account-import-template.xlsx
// ProApps, teksnya bahasa Indonesia: pita LANGKAH di baris 4, judul kolom di baris 5, isian mulai
// baris 6, lalu lembar petunjuk dan lembar referensi.
//
// Kolom: { key, label, hint, group, width, required, money, options, ref, locked, rule, example }
//   locked: pesan penolakan bila options kosong dan kolomnya memang tidak boleh diisi.
//   multi: sel boleh berisi beberapa pilihan dipisah koma; nilainya jadi array. Tanpa dropdown,
//        karena dropdown Excel hanya menerima satu pilihan; daftarnya tetap ada di lembar ref.
//   numFmt: format angka Excel bila bukan nominal rupiah, mis. '0' untuk jumlah barang.
//   date: sel berisi tanggal; nilainya jadi YYYY-MM-DD. from: tahun paling awal, bawaan 2000.
//   lines: teks boleh beberapa baris dalam satu sel; ganti barisnya dipertahankan.
//   hint: keterangan dalam kurung di judul kolom; tidak ikut dicocokkan saat dibaca.
//   options: daftar teks yang boleh dipilih; menjadi dropdown di Excel dan diperiksa saat dibaca.
//   ref: { sheet, label, extra? } lembar tempat daftar pilihan ditulis; extra = { label, values }
//        (satu atau beberapa) kolom keterangan di sebelahnya. Tanpa ref, daftar pendek ditulis langsung di dropdown.
import { SheetError } from './readSheet.js';

export const MAX_ROWS = 5000;
const HEAD_ROW = 5;
const LAST_ROW = HEAD_ROW + MAX_ROWS;
const BLANK_ROWS = 100;

const NAVY = '002B7F';
const BLUE = '0284C7';
const TITLE = '1E3A8A';
const line = { border: { left: 'thin', right: 'thin', top: 'thin', bottom: 'thin' }, borderColor: 'E2E8F0' };
const head = (fill, size = 10, align = 'center') => ({ bold: true, size, color: 'FFFFFF', fill, align, wrap: true, ...line });
const body = (i, numFmt) => ({ size: 10, color: '0F172A', fill: i % 2 ? 'F8FAFC' : 'FFFFFF', wrap: true, ...(numFmt && { numFmt }), ...line });
const row = (values, s, height) => ({ height, cells: values.map((v) => ({ v, s })) });
const blank = { cells: [] };
const GUIDE = 'Petunjuk Pengisian';

const col = (i) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));

/**
 * Spesifikasi untuk downloadXlsx(). `noun` huruf kapital untuk judul, mis. 'PRODUK & JASA'.
 * `prefill`: baris yang sudah terisi (urut kolom) sebagai pengganti baris kosong; sertakan `howTo` dan
 * `result` bila petunjuk cara mengisi dan hasil impornya berbeda dari impor biasa.
 */
export function importTemplate({ noun, title, sheet, intro, fields, notes, examples, prefill, howTo, result }) {
  const last = col(fields.length - 1);

  // Pita LANGKAH: kolom bersebelahan dengan `group` sama digabung; warnanya berselang-seling.
  const bands = [];
  fields.forEach((f, i) => {
    if (bands.at(-1)?.group === f.group) bands.at(-1).to = i;
    else bands.push({ group: f.group, from: i, to: i, fill: bands.length % 2 ? BLUE : NAVY });
  });
  const bandOf = (i) => bands.find((b) => i >= b.from && i <= b.to);

  // Lembar referensi. Kolom dengan daftar yang sama (mis. satuan jual dan beli) menunjuk satu tempat.
  const refs = [];
  const place = ({ ref, options }) => {
    let target = refs.find((r) => r.sheet === ref.sheet);
    if (!target) refs.push((target = { sheet: ref.sheet, cols: [] }));
    let at = target.cols.findIndex((c) => c.label === ref.label);
    if (at < 0) {
      at = target.cols.push({ label: ref.label, values: options }) - 1;
      target.cols.push(...[ref.extra ?? []].flat());
    }
    return `'${ref.sheet}'!$${col(at)}$2:$${col(at)}$${options.length + 1}`;
  };
  const validations = fields.flatMap((f, i) =>
    f.multi
      ? (f.options.length && place(f), [])
      : f.options?.length
      ? [
          {
            range: `${col(i)}${HEAD_ROW + 1}:${col(i)}${LAST_ROW}`,
            source: f.ref ? place(f) : `"${f.options.join(',')}"`,
            required: f.required,
            error: f.ref ? `Pilih ${f.label} dari lembar ${f.ref.sheet}.` : `Pilih ${f.options.join(' atau ')}.`,
          },
        ]
      : f.locked
        ? // Menunjuk sel kosong di lembar petunjuk dan wajib cocok, jadi isian apa pun ditolak.
          [{ range: `${col(i)}${HEAD_ROW + 1}:${col(i)}${LAST_ROW}`, source: `'${GUIDE}'!$A$2:$A$2`, required: true, error: f.locked }]
        : [],
  );

  const guide = [
    ...fields.map((f) => [f.label, `${f.required ? 'Wajib' : 'Opsional'}. ${f.rule}`, f.example ?? '—']),
    ...notes.map(([a, b]) => [a, b, '—']),
    ['CSV', 'CSV UTF-8 juga diterima, dengan pemisah koma atau titik koma. Gunakan judul kolom yang sama pada baris pertama.', fields.slice(0, 3).map((f) => f.label).join(',')],
    ['Cara mengisi', howTo ?? `Lembar ${sheet} sengaja kosong. Isi mulai baris 6. Salin format baris jika memerlukan lebih dari ${BLANK_ROWS} baris. Gunakan nilai, bukan rumus Excel. Contoh di bawah tidak ikut diimpor.`, '—'],
    ['Hasil impor', result ?? `Maksimal ${MAX_ROWS} baris data. Periksa pratinjau sebelum menyimpan. Semua baris disimpan sekaligus; jika satu baris gagal, tidak ada yang tersimpan. Jangan unggah ulang file yang sudah berhasil.`, '—'],
  ];

  return {
    sheet,
    title,
    gridLines: true,
    freezeRows: HEAD_ROW,
    freezeCols: 1,
    autoFilter: `A${HEAD_ROW}:${last}${HEAD_ROW}`,
    landscape: true,
    fit: true,
    columns: fields.map((f) => ({ width: f.width ?? 24 })),
    merges: [
      `A1:${last}1`,
      `A2:${last}2`,
      ...bands.filter((b) => b.to > b.from).map((b) => `${col(b.from)}4:${col(b.to)}4`),
    ],
    rows: [
      row([`PROAPPS — TEMPLATE IMPOR ${noun}`], { bold: true, size: 14, color: TITLE }, 26),
      row([intro], { italic: true, size: 10, color: '64748B', wrap: true }, 30),
      blank,
      {
        height: 24,
        cells: fields.map((_, i) => {
          const b = bandOf(i);
          return { v: b.from === i ? `LANGKAH ${bands.indexOf(b) + 1}: ${b.group}` : '', s: head(b.fill, 11) };
        }),
      },
      {
        height: 32,
        cells: fields.map((f, i) => ({
          v: f.label + (f.required ? ' *' : '') + (f.hint ? ` (${f.hint})` : ''),
          s: head(bandOf(i).fill),
        })),
      },
      ...Array.from({ length: prefill?.length ?? BLANK_ROWS }, (_, i) => ({
        height: 24,
        cells: fields.map((f, c) => ({ v: prefill?.[i][c] ?? '', s: body(i, f.numFmt ?? (f.money ? '#,##0.00' : '@')) })),
      })),
    ],
    validations,
    extraSheets: [
      {
        sheet: GUIDE,
        tabColor: BLUE,
        gridLines: true,
        freezeRows: 3,
        fit: true,
        columns: [{ width: 27 }, { width: 96 }, { width: 35 }],
        merges: ['A1:C1', `A${guide.length + 6}:C${guide.length + 6}`],
        rows: [
          row([`PROAPPS — PETUNJUK PENGISIAN ${noun}`], { bold: true, size: 13, color: TITLE }, 26),
          blank,
          row(['Nama Kolom', 'Aturan Pengisian', 'Contoh Isian'], head(TITLE, 10, 'left'), 26),
          ...guide.map((values, i) => row(values, body(i), 56)),
          blank,
          blank,
          row(['CONTOH SAJA — ganti sesuai data Anda'], { bold: true, size: 10, color: TITLE }, 26),
          ...examples.map((values, i) => row(values, body(i), 30)),
        ],
      },
      ...refs.map(({ sheet: name, cols }) => ({
        sheet: name,
        gridLines: true,
        freezeRows: 1,
        autoFilter: `A1:${col(cols.length - 1)}1`,
        columns: cols.map(() => ({ width: 48 })),
        rows: [
          row(cols.map((c) => c.label), head(TITLE, 10, 'left'), 26),
          ...Array.from({ length: Math.max(...cols.map((c) => c.values.length)) }, (_, i) =>
            row(cols.map((c) => c.values[i] ?? ''), body(i, '@'), 24),
          ),
        ],
      })),
    ],
  };
}

const clean = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v);
const cleanLines = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').trim() : v);
export const keyOf = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const headKey = (v) => keyOf(typeof v === 'object' ? '' : v).replace(/\s*\(.*\)$/, '').replace(/\s*\*$/, '');

/**
 * Baris data dari hasil readSheets(). Kolom dikenali dari judulnya, bukan urutannya.
 * @returns {{ n: number, cells: Record<string, any> }[]}
 */
export function dataRows(sheets, fields) {
  const required = fields.filter((f) => f.required);
  let best = null;
  for (const sheet of sheets)
    for (const [i, r] of sheet.rows.slice(0, 10).entries()) {
      const heads = Array.from(r.cells, headKey);
      const missing = required.filter((f) => !heads.includes(keyOf(f.label)));
      if (missing.length < (best?.missing.length ?? required.length)) best = { sheet, i, heads, missing };
    }
  if (!best) throw new SheetError('Judul kolom tidak ditemukan. Gunakan template dari tombol Unduh template.');
  if (best.missing.length)
    throw new SheetError(`Kolom ${best.missing.map((f) => f.label).join(', ')} tidak ada di file. Unduh ulang template.`);
  const twice = fields.find((f) => best.heads.filter((h) => h === keyOf(f.label)).length > 1);
  if (twice) throw new SheetError(`Kolom ${twice.label} muncul lebih dari sekali di file.`);

  const at = fields.map((f) => [f.key, best.heads.indexOf(keyOf(f.label)), f.lines ? cleanLines : clean]);
  const rows = best.sheet.rows
    .slice(best.i + 1)
    .map((r) => ({ n: r.n, cells: Object.fromEntries(at.map(([key, i, tidy]) => [key, tidy(r.cells[i]) ?? ''])) }))
    .filter((r) => Object.values(r.cells).some((v) => v !== ''));
  if (!rows.length) throw new SheetError('Belum ada baris yang terisi di bawah judul kolom.');
  if (rows.length > MAX_ROWS)
    throw new SheetError(`File berisi ${rows.length.toLocaleString('id-ID')} baris, maksimal ${MAX_ROWS.toLocaleString('id-ID')}. Pecah menjadi beberapa file.`);
  return rows;
}

// Angka Excel, atau teks angka tanpa pemisah ribuan ("1.500" bisa berarti dua hal, jadi ditolak).
const amountOf = (v) => {
  if (typeof v === 'number') return Math.round(v * 100) / 100;
  return /^-?\d+([.,]\d{1,2})?$/.test(v) ? Number(v.replace(',', '.')) : NaN;
};

// Tanggal Excel (jumlah hari sejak 30 Des 1899), DD/MM/YYYY, atau YYYY-MM-DD. Null bila bukan tanggal.
const dateOf = (v, from = '2000') => {
  let iso;
  if (typeof v === 'number') {
    if (v < 1 || v > 100000) return null;
    iso = new Date((Math.floor(v) - 25569) * 86400000).toISOString().slice(0, 10);
  } else {
    const dmy = String(v).match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    iso = dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : String(v).match(/^(\d{4}-\d{2}-\d{2})(T[\d:.]+Z?)?$/)?.[1];
  }
  const d = new Date(`${iso}T00:00:00Z`);
  return iso >= from && iso < '2100' && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : null;
};

/**
 * Pemeriksaan yang berlaku untuk semua kolom: wajib, rumus, angka, tanggal, dan pilihan.
 * @returns {{ values: Record<string, any>, errors: string[] }} pilihan dikembalikan sesuai ejaan daftarnya
 */
export function checkCells(cells, fields) {
  const values = {};
  const errors = [];
  for (const f of fields) {
    const v = cells[f.key];
    values[f.key] = f.multi ? [] : f.money ? null : '';
    if (v?.bad) errors.push(`${f.label} ${v.bad}`);
    else if (v === '') {
      if (f.required) errors.push(`${f.label} wajib diisi`);
    } else if (f.money) {
      const n = amountOf(v);
      if (Number.isNaN(n)) errors.push(`${f.label} "${v}" bukan angka. Tulis tanpa Rp dan pemisah ribuan`);
      else if (n < 0) errors.push(`${f.label} tidak boleh negatif`);
      else values[f.key] = n;
    } else if (f.date) {
      values[f.key] = dateOf(v, f.from) ?? '';
      if (!values[f.key]) errors.push(`${f.label} "${v}" tidak dikenali. Tulis DD/MM/YYYY, misalnya ${f.example}`);
    } else if (f.multi) {
      const find = (t) => f.options.find((o) => keyOf(o) === keyOf(t));
      // Nama pilihan bisa mengandung koma, jadi seluruh isi sel dicocokkan lebih dulu.
      const parts = find(v) ? [v] : String(v).split(/[,;]/).map(clean).filter(Boolean);
      for (const t of parts) if (!find(t)) errors.push(`${f.label} "${t}" ${f.unknown ?? 'tidak ada di pilihan'}`);
      values[f.key] = [...new Set(parts.map(find).filter(Boolean))];
      if (f.required && !parts.length) errors.push(`${f.label} wajib diisi`);
    } else if (f.options) {
      const hit = f.options.find((o) => keyOf(o) === keyOf(v) || (f.byCode && o.split(' · ')[0] === String(v)));
      if (hit) values[f.key] = hit;
      else errors.push(`${f.label} "${v}" ${f.unknown ?? 'tidak ada di pilihan'}`);
    } else {
      values[f.key] = String(v);
      if (f.max && values[f.key].length > f.max) errors.push(`${f.label} maksimal ${f.max} karakter`);
    }
  }
  return { values, errors };
}

/** Pencatat nilai unik: pesan galat bila sudah ada di data atau di baris sebelumnya. */
export function uniqueChecker(label, existing, where) {
  const stored = new Set(existing.map(keyOf));
  const seen = new Map();
  return (value, n) => {
    const key = keyOf(value);
    if (!key) return null;
    if (stored.has(key)) return `${label} "${value}" sudah ada di ${where}`;
    if (seen.has(key)) return `${label} "${value}" sama dengan baris ${seen.get(key)}`;
    seen.set(key, n);
    return null;
  };
}
