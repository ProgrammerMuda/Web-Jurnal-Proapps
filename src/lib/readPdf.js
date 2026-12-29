// Pembaca tabel dari PDF teks, dengan hasil yang sama seperti readSheets(). PDF tidak menyimpan
// tabel, hanya potongan teks dan posisinya, jadi baris dan kolomnya disusun ulang dari posisi itu.
import { SheetError } from './readSheet.js';

const MAX_PAGES = 300;
const norm = (s) => s.replace(/\s+/g, ' ').trim();

// Potongan teks satu halaman menjadi baris; potongan yang berdekatan digabung menjadi satu sel.
function linesOf(items) {
  const lines = [];
  for (const it of items.filter((i) => i.str?.trim()).sort((a, b) => b.transform[5] - a.transform[5])) {
    const h = Math.abs(it.height || it.transform[3]) || 8;
    const piece = { x: it.transform[4], end: it.transform[4] + it.width, h, text: it.str };
    const y = it.transform[5];
    const line = lines.at(-1);
    if (line && Math.abs(line.y - y) < h * 0.4) line.pieces.push(piece);
    else lines.push({ y, h, pieces: [piece] });
  }
  for (const line of lines) {
    line.cells = [];
    for (const p of line.pieces.sort((a, b) => a.x - b.x)) {
      const last = line.cells.at(-1);
      const gap = last ? p.x - last.end : 0;
      if (last && gap < p.h * 0.6) {
        last.text += (gap > p.h * 0.12 && !/\s$/.test(last.text) ? ' ' : '') + p.text;
        last.end = Math.max(last.end, p.end);
      } else line.cells.push({ x: p.x, end: p.end, text: p.text });
    }
  }
  return lines;
}

const overlap = (a, b) => Math.min(a.end, b.end) - Math.max(a.x, b.x);

// Kolom = rentang mendatar yang tidak pernah bersinggungan di semua baris tabel. Judul rata kiri
// dengan angka rata kanan menghasilkan dua rentang; rentang tanpa judul digabung ke judul di
// sebelahnya yang tidak pernah terisi bersamaan (kalau sama saja, ke kiri).
function columnsOf(lines) {
  const bands = [];
  for (const c of lines.flatMap((l) => l.cells).sort((a, b) => a.x - b.x)) {
    const last = bands.at(-1);
    if (last && c.x < last.end) last.end = Math.max(last.end, c.end);
    else bands.push({ x: c.x, end: c.end, lines: new Set() });
  }
  const most = Math.max(...lines.map((l) => l.cells.length));
  const head = lines.find((l) => l.cells.length === most && !l.cells.some((c) => /\d/.test(c.text))) ?? lines[0];
  for (const l of lines) for (const c of l.cells) for (const b of bands) if (overlap(b, c) > 0) b.lines.add(l);
  const clash = (a, b) => (b ? [...a.lines].filter((l) => l !== head && b.lines.has(l)).length : Infinity);
  let col = -1;
  for (const b of bands) b.col = b.lines.has(head) ? ++col : null;
  bands.forEach((b, i) => {
    if (b.col !== null) return;
    const left = bands.slice(0, i).findLast((x) => x.lines.has(head));
    const right = bands.slice(i + 1).find((x) => x.lines.has(head));
    b.col = (clash(b, left) <= clash(b, right) ? left : right)?.col ?? 0;
  });
  return bands;
}

/** @returns {Promise<{ name: string, rows: { n: number, cells: string[] }[] }[]>} n = urutan baris di PDF */
export async function readPdf(file) {
  const [pdfjs, { default: workerSrc }] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise;
    if (doc.numPages > MAX_PAGES) throw new SheetError(`PDF ini ${doc.numPages} halaman, maksimal ${MAX_PAGES}. Pakai ekspor Excel atau CSV.`);
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) pages.push(linesOf((await (await doc.getPage(i)).getTextContent()).items));
    if (!pages.some((p) => p.length)) throw new SheetError('PDF ini hasil scan atau foto, jadi teksnya tidak bisa dibaca. Pakai PDF yang diunduh langsung dari aplikasi lama, Excel, atau CSV.');

    const widest = Math.max(...pages.flat().map((l) => l.cells.length));
    const isRow = (l) => l.cells.length >= Math.max(2, widest / 2);
    const cols = columnsOf(pages.flat().filter(isRow));
    const seen = new Set();
    const rows = [];
    pages.forEach((lines, page) => {
      let above = null;
      let started = false; // sudah ada baris data di halaman ini
      for (const line of lines) {
        const text = norm(line.cells.map((c) => c.text).join(' '));
        if (/^(halaman|page|hal\.?)\s*\d+/i.test(text)) continue;
        // Judul dan kepala tabel yang dicetak lagi di halaman berikutnya bukan data.
        if (page === 0) seen.add(text);
        else if (!started && seen.has(text)) continue;
        started = true;
        const cells = [];
        const table = isRow(line);
        line.cells.forEach((c, i) => {
          let at = i;
          if (table || above) {
            const fit = cols.map((col) => overlap(col, c));
            at = cols[fit.indexOf(Math.max(...fit))].col;
          }
          cells[at] = norm(`${cells[at] ?? ''} ${c.text}`);
        });
        // Isi sel yang turun ke baris kedua: jaraknya rapat dan hanya mengisi sebagian kolom.
        if (above && !table && above.y - line.y < line.h * 1.7) {
          cells.forEach((v, i) => { above.row.cells[i] = norm(`${above.row.cells[i] ?? ''} ${v}`); });
          above.y = line.y;
          continue;
        }
        const row = { n: rows.length + 1, cells: Array.from(cells, (v) => v ?? '') };
        rows.push(row);
        above = table ? { y: line.y, row } : null;
      }
    });
    return [{ name: file.name, rows }];
  } catch (e) {
    if (e instanceof SheetError) throw e;
    throw new SheetError(e?.name === 'PasswordException' ? 'PDF ini diberi kata sandi. Simpan ulang tanpa kata sandi.' : 'File PDF rusak atau tidak bisa dibaca.');
  } finally {
    task.destroy();
  }
}
