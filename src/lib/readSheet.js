// Pembaca file Excel (.xlsx) dan CSV tanpa pustaka luar, pasangan dari lib/xlsx.js.
// Hasilnya sama untuk kedua format: [{ name, rows: [{ n, cells }] }], dengan n = nomor baris di file
// dan cells[i] = teks, angka, atau { bad: alasan } untuk sel yang tidak boleh diimpor (rumus, #REF!).

const MAX_XML = 60_000_000; // batas isi setelah diekstrak, supaya file rusak tidak menghabiskan memori

export class SheetError extends Error {}

// ---- ZIP ----
async function inflate(bytes, method) {
  if (method === 0) return bytes;
  if (method !== 8) throw new SheetError('Kompresi file Excel ini tidak didukung. Simpan ulang sebagai .xlsx.');
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_XML) {
      await reader.cancel();
      throw new SheetError('Isi file terlalu besar. Pecah menjadi beberapa file.');
    }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

function openZip(buffer) {
  const view = new DataView(buffer);
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new SheetError('File Excel rusak atau tidak lengkap.');
  const entries = new Map();
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new SheetError('File Excel rusak atau tidak lengkap.');
    const nameLen = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(new Uint8Array(buffer, at + 46, nameLen));
    entries.set(name, {
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      offset: view.getUint32(at + 42, true),
    });
    at += 46 + nameLen + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return async (path) => {
    const entry = entries.get(path);
    if (!entry) return null;
    const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
    const xml = new TextDecoder().decode(await inflate(new Uint8Array(buffer, start, entry.size), entry.method));
    return new DOMParser().parseFromString(xml, 'application/xml');
  };
}

// ---- XLSX ----
const tags = (node, name) => [...node.getElementsByTagNameNS('*', name)];
const child = (node, name) => [...node.children].find((c) => c.localName === name);
// Teks sel berlapis gaya terpecah di beberapa <t>; bacaan fonetik (rPh) bukan bagian isinya.
const textOf = (node) =>
  tags(node, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('');

const columnIndex = (ref) => {
  let n = 0;
  for (const ch of ref.replace(/[^A-Z]/g, '')) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
};

function cellValue(cell, shared) {
  if (child(cell, 'f')) return { bad: 'berisi rumus, ganti dengan nilainya' };
  const type = cell.getAttribute('t');
  if (type === 'inlineStr') return textOf(cell);
  const v = child(cell, 'v')?.textContent ?? '';
  if (v === '') return '';
  if (type === 's') return shared[Number(v)] ?? '';
  if (type === 'e') return { bad: `berisi galat ${v}` };
  if (type === 'b') return v === '1' ? 'Ya' : 'Tidak';
  if (type === 'str' || type === 'd') return v;
  return Number(v);
}

async function readXlsx(buffer) {
  const read = openZip(buffer);
  const book = await read('xl/workbook.xml');
  const rels = await read('xl/_rels/workbook.xml.rels');
  if (!book || !rels) throw new SheetError('File ini bukan lembar kerja Excel (.xlsx).');
  const targets = new Map(tags(rels, 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
  const strings = await read('xl/sharedStrings.xml');
  const shared = strings ? tags(strings, 'si').map(textOf) : [];

  const sheets = [];
  for (const sheet of tags(book, 'sheet')) {
    const id = [...sheet.attributes].find((a) => a.localName === 'id' && a.name !== 'id')?.value;
    const target = targets.get(id) ?? '';
    const doc = await read(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
    if (!doc) continue;
    let last = 0;
    const rows = tags(doc, 'row').map((row) => {
      last = Number(row.getAttribute('r')) || last + 1;
      const cells = [];
      [...row.children].forEach((cell, i) => {
        const ref = cell.getAttribute('r');
        cells[ref ? columnIndex(ref) : i] = cellValue(cell, shared);
      });
      return { n: last, cells };
    });
    sheets.push({ name: sheet.getAttribute('name'), rows });
  }
  return sheets;
}

// ---- CSV ----
export function parseCsv(text) {
  const src = text.replace(/^\uFEFF/, '');
  // Pemisah ditebak dari baris pertama yang berisi: Excel berbahasa Indonesia menyimpan dengan titik koma.
  const first = src.split(/\r?\n/).find((l) => /[;,\t]/.test(l)) ?? '';
  const sep = [';', '\t', ','].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const rows = [];
  let cells = [];
  let value = '';
  let quoted = false;
  const endRow = () => {
    cells.push(value);
    rows.push({ n: rows.length + 1, cells });
    cells = [];
    value = '';
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch !== '"') value += ch;
      else if (src[i + 1] === '"') value += src[++i];
      else quoted = false;
    } else if (ch === '"' && value === '') quoted = true;
    else if (ch === sep) {
      cells.push(value);
      value = '';
    } else if (ch === '\n') endRow();
    else if (ch !== '\r') value += ch;
  }
  if (value !== '' || cells.length) endRow();
  return rows;
}

const decodeText = (buffer) => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer); // "CSV" biasa dari Excel Windows
  }
};

/** @returns {Promise<{ name: string, rows: { n: number, cells: any[] }[] }[]>} */
export async function readSheets(file) {
  const buffer = await file.arrayBuffer();
  const head = new Uint8Array(buffer.slice(0, 4));
  if (head[0] === 0x50 && head[1] === 0x4b) {
    try {
      return await readXlsx(buffer);
    } catch (e) {
      throw e instanceof SheetError ? e : new SheetError('File Excel rusak atau tidak bisa dibaca.');
    }
  }
  if (head[0] === 0xd0 && head[1] === 0xcf)
    throw new SheetError('File ini berformat .xls lama atau diberi kata sandi. Simpan ulang sebagai .xlsx tanpa kata sandi.');
  if (/\.csv$/i.test(file.name)) return [{ name: file.name, rows: parseCsv(decodeText(buffer)) }];
  throw new SheetError('File ini bukan Excel (.xlsx) atau CSV.');
}
