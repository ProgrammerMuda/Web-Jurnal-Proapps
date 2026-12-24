import { buildPdf, line, roundRect, text, textWidth, wrap } from '@/lib/pdf.js';
import { C, docHeader, M, metaStrip, pageFooter, panels, RIGHT, rp, signatures, W } from './docPdf.js';

const bottom = 80;
const fit = (value, width, size) => Math.min(size, width / textWidth(value, 1.06));
function money(n) {
  if (typeof n !== 'number') return n;
  const amount = Math.abs(n);
  const value = Number.isInteger(amount) ? rp(amount)
    : 'Rp ' + amount.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n < 0 ? '-' + value : value;
}

const noteLines = ({ title, text: body }) => wrap([title, body].filter(Boolean).join(' — '), W - 24, 8.5);

// Tabel, nilai, dan tanda tangan memakai model yang sama dengan lembar Excel.
export function purchaseDetailPdf(model) {
  const header = docHeader(model);
  const pages = [];
  const top = header.y - 12;
  let y = top;
  let c = header.c;

  function next() {
    pages.push(c);
    c = header.c;
    y = top;
  }
  function reserve(height) {
    if (y - height < bottom && y < top) next();
  }

  function note(block) {
    const stop = block.tone === 'stop';
    const lines = noteLines(block);
    while (lines.length) {
      reserve(16 + Math.min(45, lines.length) * 12);
      const part = lines.splice(0, 45);
      const h = part.length * 12 + 16;
      c += roundRect(M, y - h, W, h, 5, stop ? C.stopBg : C.panelSoft);
      part.forEach((s, i) => {
        c += text(s, M + 12, y - 16 - i * 12, { size: 8.5, color: stop ? C.stopInk : C.ink });
      });
      y -= h + 12;
    }
  }

  function table(block) {
    let left = M;
    const cols = block.cols.map((col) => {
      const width = W * col.span / 24;
      const right = !!col.fmt;
      const x = right ? left + width - 8 : left;
      left += width;
      return { ...col, x, width: width - 9, align: right ? 'right' : 'left' };
    });
    function head() {
      for (const col of cols) {
        c += text(col.label, col.x, y - 10, {
          size: fit(col.label, col.width, 7), bold: true, align: col.align, color: C.label,
        });
      }
      y -= 19;
      c += line(M, RIGHT, y, C.rule);
    }
    let started = false;
    function row(values, foot) {
      const cells = cols.map((col, i) => {
        const raw = values[i] ?? '';
        const cell = typeof raw === 'object' ? raw : { v: raw };
        const value = col.fmt === 'rp' ? money(cell.v) : cell.v;
        const bold = foot || cell.bold || col.bold || i === 1;
        const size = col.fmt ? fit(value, col.width, 9) : 9;
        const main = wrap(value, col.width, size * (bold && !col.fmt ? 1.12 : 1));
        return [...main.map((s) => ({ s, size, bold, color: cell.color ? '#' + cell.color : C.ink })),
          ...wrap(cell.sub, col.width, 8).map((s) => ({ s, size: 8, color: C.label }))];
      });
      const count = Math.max(1, ...cells.map((cell) => cell.length));
      for (let offset = 0; offset < count; offset += 44) {
        const h = Math.min(44, count - offset) * 12 + 11;
        if (y - h - (started ? 0 : 19) < bottom) {
          next();
          started = false;
        }
        if (!started) head();
        started = true;
        if (foot) c += roundRect(M, y - h, W, h, 0, C.panelSoft);
        cells.forEach((cell, i) => {
          const { x, align } = cols[i];
          cell.slice(offset, offset + 44).forEach((item, j) => {
            c += text(item.s, x, y - 15 - j * 12, { ...item, align });
          });
        });
        y -= h;
        c += line(M, RIGHT, y, C.border);
      }
    }
    block.rows.forEach((values) => row(values, false));
    block.foot?.forEach((values) => row(values, true));
    y -= 14;
  }

  function totals({ left, right, band }, following) {
    const notesHeight = following.filter((b) => b.type === 'note')
      .reduce((sum, b) => sum + 28 + noteLines(b).length * 12, 0);
    const split = RIGHT - 225;
    const width = band ? split - M - 16 : W;
    const details = left.flatMap((group) => [
      { s: group.label, bold: true, size: 7, color: C.label, gap: 9 },
      ...group.lines.flatMap((item) => wrap(item.text, width - (item.value != null ? 95 : 0), 9)
        .map((s, i) => ({ s, size: item.size ?? 8.5, bold: item.bold, italic: item.italic,
          color: item.color ? '#' + item.color : C.ink, value: i ? null : item.value }))),
    ]);
    const amounts = [...right, ...(band ? [band] : [])];
    while (details.length || amounts.length) {
      const rows = amounts.splice(0, 28);
      const lines = details.splice(0, 42);
      // Judul kelompok diberi jarak dari kelompok di atasnya.
      let drop = 0;
      const drops = lines.map(({ gap = 0 }, i) => { drop += i ? 12 + gap : 0; return drop; });
      const height = Math.max(lines.length ? drop + 12 : 0, rows.length * 17 + 14);
      // Sisakan tempat tanda tangan agar tidak terpisah dari total.
      const withNotes = height + notesHeight + 115;
      reserve(!details.length && !amounts.length && withNotes <= top - bottom ? withNotes : height);
      lines.forEach(({ s, value, size, bold, italic, color }, i) => {
        const style = { size, bold, italic, color };
        const base = y - 10 - drops[i];
        c += text(s, M, base, style);
        if (value != null) c += text(money(value), M + width, base, { ...style, align: 'right' });
      });
      rows.forEach((entry, i) => {
        const [label, value] = entry;
        const total = entry === band;
        const base = y - 11 - i * 17 - (total ? 7 : 0);
        if (total) c += roundRect(split, base - 10, RIGHT - split, 28, 5, C.primary);
        const color = total ? C.onPrimary : C.ink;
        c += text(label, split + 9, base, { bold: total, color, size: fit(label, 108, total ? 9 : 8.5) });
        c += text(money(value), RIGHT - 9, base, {
          align: 'right', bold: true, color, size: fit(money(value), 95, total ? 11 : 9),
        });
      });
      y -= height + 9;
    }
  }

  for (const [index, block] of model.blocks.entries()) {
    if (block.type === 'strip' || block.type === 'panels') {
      const strip = block.type === 'strip';
      const render = () => strip ? metaStrip(block.cells, y) : panels(block.panels, y);
      let box = render();
      if (y - box.y > top - bottom) {
        // Catatan atau daftar lampiran yang panjang boleh melintasi halaman.
        for (const item of block.cells ?? block.panels) {
          const rows = (item.rows ?? []).filter(([, v]) => v).map(([k, v]) => k + ' ' + v);
          note({ title: item.label, text: [item.title, item.value, item.sub, ...rows].filter(Boolean).join(' · ') });
        }
        continue;
      }
      if (box.y < bottom) {
        next();
        box = render();
      }
      c += box.c;
      y = box.y - 11;
    } else if (block.type === 'table') table(block);
    else if (block.type === 'totals') totals(block, model.blocks.slice(index + 1));
    else if (block.type === 'note') note(block);
    else if (block.type === 'signatures') {
      reserve(106);
      c += signatures(block.pdfColumns, { y: Math.min(y - 10, 196), doc: model.number });
    }
  }
  pages.push(c);
  return buildPdf(pages.map((page, i) => page + pageFooter(model.number, i + 1, pages.length)),
    { title: [model.sheet, model.number].join(' ') });
}
