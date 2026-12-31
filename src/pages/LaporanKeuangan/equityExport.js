// Ekspor Laporan Perubahan Ekuitas ke PDF, Excel, dan CSV.
//
// PDF tampilan Lengkap / Rincian akun: halaman 1 matriks resmi (pembanding ditumpuk di atas) dan
// kotak pemeriksaan silang; halaman lampiran berisi rincian per akun, sumber angka, dan hal yang
// perlu ditindaklanjuti. Tampilan Ringkas mengekspor tabel ringkasnya. Excel dan CSV mengikuti
// tampilan yang dipilih. Kop dan kaki sama dengan laporan keuangan lain (reportPdf.js).
import {
  buildPdf,
  line,
  PAGE,
  rect,
  roundRect,
  saveBlob,
  text,
  textWidth,
  wrap,
} from '@/lib/pdf.js';
import { downloadXlsx } from '@/lib/xlsx.js';
import { downloadCsv } from '@/pages/Kontak/utils.js';
import { formatDate } from '@/pages/Penjualan/utils.js';
import { TODAY } from '@/pages/Penjualan/data.js';
import { rangeText } from './PeriodFilter.jsx';
import { BOTTOM, LANDSCAPE, MARGIN, R, reportFooter, reportHead } from './reportPdf.js';
import { reportHeadRows } from './reportXlsx.js';
import { num, num0 } from './StatementParts.jsx';
import { fundReviewText, refText, SALDO_AWAL, summaryRows } from './equity.js';

const totalLabel = (net) => (net ? 'Total aset neto' : 'Total ekuitas');
const BLUE = '#1B4399';
const TINT = '#D9E5FB';
const PALE = '#EEF4FF';
const WHITE = '#ffffff';

// Angka sel PDF: muat di lebar kolom; huruf diperkecil bila angkanya terlalu panjang.
const fitText = (s, x, y, width, opt) =>
  text(s, x, y, {
    ...opt,
    size: Math.min(opt.size, (width - 10) / Math.max(textWidth(s, 1), 0.001)),
  });

const rowSub = (r, net) =>
  r.kind === 'subtotal'
    ? ''
    : r.kind === 'laba'
      ? (net ? 'Dari Laporan Penghasilan Komprehensif' : 'Dari Laporan Laba Rugi')
      : !r.refs.length
        ? 'Tidak ada transaksi'
        : `Jurnal ${refText(r.refs)}`;

// ---------------- PDF ----------------
function pdfWriter(page, title, net) {
  const pages = [];
  let c = '';
  let y = 0;
  const RIGHT = page.w - MARGIN;
  const W = RIGHT - MARGIN;
  const w = {
    page,
    RIGHT,
    net,
    W,
    get y() {
      return y;
    },
    set y(v) {
      y = v;
    },
    add(s) {
      c += s;
    },
    newPage(period, onTop) {
      if (c) pages.push(c);
      const h = reportHead({ title, period, page });
      c = h.c;
      y = h.y;
      onTop?.();
    },
    ensure(h, period, onTop) {
      if (y - h < BOTTOM) w.newPage(period, onTop);
    },
    done() {
      if (c) pages.push(c);
      return pages.map((pc, i) => pc + reportFooter(title, i + 1, pages.length, page));
    },
  };
  return w;
}

const numColor = (v) => (Math.round(v ?? 0) < 0 ? R.negative : R.ink);

function matrixHead(w, xs, cols, lead) {
  const h = 36;
  w.add(rect(MARGIN, w.y - h + 12, w.W, h, BLUE));
  w.add(text(lead, MARGIN + 7, w.y - 8, { size: 8, bold: true, color: WHITE }));
  cols.forEach((c, i) => {
    const right = xs[i + 2] - 7;
    const name = wrap(c.label, xs[i + 2] - xs[i + 1] - 10, 8).slice(0, 2);
    const y0 = name.length > 1 ? w.y - 1 : w.y - 6;
    name.forEach((n, k) =>
      w.add(text(n, right, y0 - k * 9, { size: 8, bold: true, color: WHITE, align: 'right' })),
    );
    w.add(text(c.code, right, w.y - 19, { size: 6.5, color: '#c7d4f0', align: 'right' }));
  });
  w.add(
    text(totalLabel(w.net), xs[xs.length - 1] - 7, w.y - 8, {
      size: 8,
      bold: true,
      color: WHITE,
      align: 'right',
    }),
  );
  w.y -= h + 4;
}

function matrixPages(w, { blocks, cols, period }) {
  const lead = Math.max(150, Math.min(190, w.W - (cols.length + 1) * 92));
  const cw = (w.W - lead) / (cols.length + 1);
  // Batas kolom: Uraian, tiap komponen, lalu Total ekuitas.
  const xs = [
    MARGIN,
    MARGIN + lead,
    ...Array.from({ length: cols.length + 1 }, (_, i) => MARGIN + lead + cw * (i + 1)),
  ];
  const top = () => matrixHead(w, xs, cols, 'Uraian');
  w.newPage(period, () => {
    w.add(
      text('(Dinyatakan dalam Rupiah)', MARGIN + w.W / 2, w.y + 8, {
        size: 8,
        color: R.label,
        align: 'center',
      }),
    );
    w.y -= 8;
    top();
  });
  const nums = (vals, total, bold) => {
    cols.forEach((c, i) => {
      const v = vals[c.key] ?? 0;
      w.add(
        fitText(num(v), xs[i + 2] - 7, w.y, cw, {
          size: 8.5,
          bold,
          color: numColor(v),
          align: 'right',
        }),
      );
    });
    w.add(
      fitText(num(total), xs[xs.length - 1] - 7, w.y, cw, {
        size: 8.5,
        bold: true,
        color: numColor(total),
        align: 'right',
      }),
    );
  };
  blocks.forEach((b, bi) => {
    const blk = b.block;
    w.ensure(76 + blk.rows.length * 26, period, top);
    if (blocks.length > 1) {
      if (bi > 0) w.y -= 6;
      w.add(
        text(b.title.toUpperCase(), MARGIN + 7, w.y, { size: 7.5, bold: true, color: R.primary }),
      );
      w.y -= 16;
    }
    w.add(rect(MARGIN, w.y - 6, w.W, 19, TINT));
    w.add(
      text(`Saldo awal · ${formatDate(blk.from)}`, MARGIN + 7, w.y, {
        size: 8.5,
        bold: true,
        color: R.primary,
      }),
    );
    nums(blk.opening, blk.total.opening, true);
    w.y -= 21;
    blk.rows.forEach((r) => {
      w.ensure(28, period, top);
      w.add(text(r.label, MARGIN + 16, w.y, { size: 8.5, color: r.empty ? R.label : R.ink }));
      w.add(text(rowSub(r, w.net), MARGIN + 16, w.y - 10, { size: 6.8, color: R.muted }));
      if (r.empty) {
        cols.forEach((_, i) =>
          w.add(text('-', xs[i + 2] - 7, w.y, { size: 8.5, color: R.muted, align: 'right' })),
        );
        w.add(text('-', xs[xs.length - 1] - 7, w.y, { size: 8.5, color: R.muted, align: 'right' }));
      } else nums(r.vals, r.total, false);
      w.y -= 24;
      w.add(line(MARGIN, w.RIGHT, w.y + 12, R.border));
    });
    w.add(rect(MARGIN, w.y + 11, w.W, 0.8, R.ink));
    w.add(
      text(`Saldo akhir · ${formatDate(blk.to)}`, MARGIN + 7, w.y, {
        size: 8.5,
        bold: true,
        color: R.ink,
      }),
    );
    nums(blk.closing, blk.total.closing, true);
    w.add(rect(MARGIN, w.y - 6, w.W, 0.6, R.ink));
    w.add(rect(MARGIN, w.y - 8.5, w.W, 0.6, R.ink));
    w.y -= 26;
  });
}

function checksBox(w, block, period, warning) {
  const ok = !warning && block.checks.every((c) => c.ok);
  const items = [
    [`${w.net ? 'Posisi Keuangan' : 'Neraca'} per ${formatDate(block.to)}`, block.checks[0]],
    [`${w.net ? 'Penghasilan Komprehensif' : 'Laba Rugi'} ${rangeText([block.from, block.to])}`, block.checks[1]],
    [`${w.net ? 'Posisi Keuangan' : 'Neraca'} per ${formatDate(block.before)} (saldo awal)`, block.checks[2]],
  ];
  const h = 22 + items.length * 14;
  w.ensure(h + 10, period);
  w.add(roundRect(MARGIN, w.y - h + 10, w.W, h, 6, ok ? '#f0fdf4' : '#fef2f2'));
  w.add(
    text(
      warning
        ? 'Periksa klasifikasi dana cadangan'
        : ok
          ? 'Cocok dengan laporan lain'
          : 'Ada yang tidak cocok',
      MARGIN + 12,
      w.y - 2,
      {
        size: 8.5,
        bold: true,
        color: ok ? '#166534' : R.negative,
      },
    ),
  );
  let yy = w.y - 17;
  items.forEach(([label, c]) => {
    w.add(roundRect(MARGIN + 13, yy + 1, 5, 5, 2.5, c.ok ? '#16a34a' : '#dc2626'));
    w.add(text(label, MARGIN + 24, yy, { size: 8, color: R.ink }));
    const v = c.ok ? `Rp ${num(c.expected)}` : `selisih Rp ${num(Math.abs(c.actual - c.expected))}`;
    w.add(
      text(v, w.RIGHT - 12, yy, {
        size: 8,
        bold: true,
        color: c.ok ? R.ink : R.negative,
        align: 'right',
      }),
    );
    yy -= 14;
  });
  w.y -= h + 12;
}

function appendixPage(w, { blocks, acc, range, tagText }) {
  const period = `Lampiran · ${rangeText(range)}${tagText}`;
  w.newPage(period);
  w.add(text('Rincian per akun ekuitas', MARGIN, w.y, { size: 11, bold: true, color: R.primary }));
  w.y -= 18;
  const widths = [62, w.W - 62 - 4 * 92, 92, 92, 92, 92];
  const xs = widths.reduce((a, x, i) => [...a, a[i] + x], [MARGIN]);
  const heads = [
    'Kode',
    'Akun',
    `Saldo ${formatDate(range[0])}`,
    'Debit',
    'Kredit',
    `Saldo ${formatDate(range[1])}`,
  ];
  w.add(rect(MARGIN, w.y - 6, w.W, 19, BLUE));
  heads.forEach((h, i) =>
    w.add(
      i < 2
        ? text(h, xs[i] + 7, w.y, { size: 8, bold: true, color: WHITE })
        : text(h, xs[i + 1] - 7, w.y, { size: 8, bold: true, color: WHITE, align: 'right' }),
    ),
  );
  w.y -= 20;
  acc.rows.forEach((r) => {
    w.add(text(r.code ?? '*', xs[0] + 7, w.y, { size: 8.5, color: R.label }));
    w.add(text(r.name, xs[1] + 7, w.y, { size: 8.5, color: R.ink }));
    [r.opening, r.debit, r.credit, r.closing].forEach((v, i) =>
      w.add(
        fitText(num(v), xs[i + 3] - 7, w.y, xs[i + 3] - xs[i + 2], {
          size: 8.5,
          color: numColor(v),
          bold: i === 3,
          align: 'right',
        }),
      ),
    );
    w.y -= 17;
    w.add(line(MARGIN, w.RIGHT, w.y + 11, R.border));
  });
  w.add(rect(MARGIN, w.y - 6, w.W, 19, TINT));
  w.add(text(totalLabel(w.net), xs[1] + 7, w.y, { size: 8.5, bold: true, color: R.primary }));
  [acc.total.opening, acc.total.debit, acc.total.credit, acc.total.closing].forEach((v, i) =>
    w.add(
      fitText(num(v), xs[i + 3] - 7, w.y, xs[i + 3] - xs[i + 2], {
        size: 8.5,
        bold: true,
        color: numColor(v),
        align: 'right',
      }),
    ),
  );
  w.y -= 22;
  w.add(
    text(
      '* Bukan akun buku besar: pendapatan dikurangi beban yang belum ditutup ke Laba Ditahan. Mutasinya ditulis bersih.',
      MARGIN,
      w.y,
      { size: 7, color: R.label },
    ),
  );
  w.y -= 26;

  w.add(text('Sumber angka', MARGIN, w.y, { size: 11, bold: true, color: R.primary }));
  w.y -= 16;
  const src = [
    [
      'Saldo awal dan akhir',
      'Total ekuitas di Neraca pada tanggal yang sama (akun 3-xxxxx ditambah laba rugi yang belum ditutup).',
    ],
    [
      w.net ? 'Surplus (defisit)' : 'Laba (rugi) periode',
      w.net ? 'Laporan Penghasilan Komprehensif untuk periode yang sama.' : 'Laporan Laba Rugi periode yang sama: jurnal Penjualan, Pembelian, Gudang, penyusutan Aset, dan jurnal umum.',
    ],
  ];
  if (w.net)
    src.push([
      'Dengan pembatasan',
      'Dana cadangan (3-10001), pendapatan dana cadangan (4-20012), jasa giro dan pajaknya yang ditandai sinking fund atau dana cadangan.',
    ]);
  blocks.forEach((b) =>
    b.block.rows
      .filter((r) => r.refs.length)
      .forEach((r) => {
        src.push([
          r.label,
          `${b.block === blocks[blocks.length - 1].block ? '' : `${rangeText([b.block.from, b.block.to])}: `}Jurnal ${refText(r.refs)} (${[...new Set(r.refs.map((e) => e.module))].join(', ')})`,
        ]);
      }),
  );
  src.forEach(([k, v]) => {
    const lines = wrap(v, w.W - 150, 8);
    w.ensure(lines.length * 11 + 6, period);
    w.add(fitText(k, MARGIN, w.y, 148, { size: 8, bold: true, color: R.ink }));
    lines.forEach((l, i) => w.add(text(l, MARGIN + 150, w.y - i * 11, { size: 8, color: R.ink })));
    w.y -= lines.length * 11 + 5;
  });

  const cur = blocks[blocks.length - 1].block;
  const todo = [];
  if (blocks.some((b) => b.block.rows.some((r) => r.kind === 'review')))
    todo.push(
      'Periksa transaksi pemilik pada baris Tinjau. Nilai ini disajikan terpisah dari surplus atau defisit.',
    );
  const sa = cur.closing[SALDO_AWAL] ?? 0;
  if (Math.round(sa) !== 0)
    todo.push(
      `Ekuitas Saldo Awal (3-10000) masih Rp ${num(sa)}. Pindahkan ke modal disetor atau saldo laba lewat jurnal reklasifikasi.`,
    );
  if (Math.round(cur.openingAdj) !== 0)
    todo.push(
      `Jurnal saldo awal di dalam periode ini (Rp ${num(cur.openingAdj)}): pastikan memang penyesuaian saldo awal, bukan setoran modal berupa aset.`,
    );
  if (todo.length) {
    const lines = todo.flatMap((t) => wrap(`• ${t}`, w.W - 24, 8));
    const h = lines.length * 11 + 28;
    w.y -= 8;
    w.ensure(h + 6, period);
    w.add(roundRect(MARGIN, w.y - h + 12, w.W, h, 6, '#fffbeb'));
    w.add(
      text('Perlu ditindaklanjuti', MARGIN + 12, w.y - 2, {
        size: 8.5,
        bold: true,
        color: '#92400e',
      }),
    );
    let yy = w.y - 17;
    lines.forEach((l) => {
      w.add(text(l, MARGIN + 12, yy, { size: 8, color: '#92400e' }));
      yy -= 11;
    });
    w.y -= h + 6;
  }
}

function summaryPdf(w, { summaryCols, period, multi }) {
  const amt = (v) => (multi && Number.isInteger(v) ? num0(v) : num(v));
  const n = summaryCols.length;
  const lead = 190;
  const cw = (w.W - lead) / n;
  const xs = [MARGIN, MARGIN + lead, ...summaryCols.map((_, i) => MARGIN + lead + cw * (i + 1))];
  const right = xs[xs.length - 1];
  const head = () => {
    w.add(rect(MARGIN, w.y - 6, right - MARGIN, 22, BLUE));
    w.add(text('Uraian', MARGIN + 7, w.y + 1, { size: 8, bold: true, color: WHITE }));
    summaryCols.forEach((c, i) => {
      const l = wrap(c.label, cw - 10, 7.5).slice(0, 2);
      l.forEach((t, k) =>
        w.add(
          text(t, xs[i + 2] - 7, w.y + 5 - k * 9, {
            size: 7.5,
            bold: true,
            color: WHITE,
            align: 'right',
          }),
        ),
      );
    });
    w.y -= 24;
  };
  w.newPage(period, head);
  const rows = summaryCols.map((c) => summaryRows(c.block));
  rows[0].forEach((r, i) => {
    if (r.strong) w.add(rect(MARGIN, w.y - 6, right - MARGIN, 19, r.grand ? TINT : PALE));
    w.add(
      text(r.label, MARGIN + (r.strong ? 7 : 16), w.y, {
        size: 8.5,
        bold: r.strong,
        color: r.strong ? R.primary : R.ink,
      }),
    );
    rows.forEach((col, k) =>
      w.add(
        fitText(amt(col[i].v), xs[k + 2] - 7, w.y, cw, {
          size: 8.5,
          bold: r.strong,
          color: numColor(col[i].v),
          align: 'right',
        }),
      ),
    );
    w.y -= 20;
  });
  w.y -= 8;
}

export function exportEquityPdf(spec) {
  const { blocks, cols, view, period, filename } = spec;
  const wide =
    view === 'akun' || (view === 'ringkas' ? spec.summaryCols.length > 3 : cols.length > 4);
  const page = wide ? LANDSCAPE : PAGE;
  const w = pdfWriter(page, spec.title, spec.net);
  if (view === 'ringkas') {
    for (let i = 0; i < spec.summaryCols.length; i += 6)
      summaryPdf(w, { ...spec, summaryCols: spec.summaryCols.slice(i, i + 6) });
  } else matrixPages(w, { blocks, cols, period });
  const warning = fundReviewText(blocks);
  checksBox(w, spec.report, period, warning);
  if (warning) {
    for (const line of wrap(warning, w.W, 8)) {
      w.ensure(22, period);
      w.add(text(line, MARGIN, w.y, { size: 8, color: R.negative }));
      w.y -= 12;
    }
  }
  w.add(
    text(
      `Dicetak ${formatDate(TODAY)}. Angka dalam kurung berarti minus, tanda - berarti nol.`,
      MARGIN,
      w.y,
      { size: 7, color: R.muted },
    ),
  );
  if (view !== 'ringkas') appendixPage(w, spec);
  saveBlob(buildPdf(w.done(), { title: `${spec.title} ${spec.company}`, page }), filename);
}

// ---------------- Excel & CSV ----------------
// Baris tabel netral untuk tampilan yang dipilih: { head: [..], rows: [{ cells, style }] }.
function tableOf({ net, view, blocks, cols, acc, range, summaryCols }) {
  if (view === 'ringkas') {
    const rows = summaryCols.map((c) => summaryRows(c.block));
    return {
      head: ['Uraian', ...summaryCols.map((c) => c.label)],
      widths: [40, ...summaryCols.map(() => 22)],
      rows: rows[0].map((r, i) => ({
        cells: [r.label, ...rows.map((col) => col[i].v)],
        style: r.grand ? 'grand' : r.strong ? 'strong' : 'line',
      })),
    };
  }
  if (view === 'akun') {
    return {
      head: [
        'Kode',
        'Akun',
        `Saldo ${formatDate(range[0])}`,
        'Debit',
        'Kredit',
        `Saldo ${formatDate(range[1])}`,
      ],
      widths: [12, 36, 20, 20, 20, 20],
      rows: [
        ...acc.rows.map((r) => ({
          cells: [r.code ?? '', r.name, r.opening, r.debit, r.credit, r.closing],
          style: 'line',
        })),
        {
          cells: [
            '',
            totalLabel(net),
            acc.total.opening,
            acc.total.debit,
            acc.total.credit,
            acc.total.closing,
          ],
          style: 'grand',
        },
      ],
    };
  }
  const rows = [];
  const vals = (o, total) => [...cols.map((c) => o[c.key] ?? 0), total];
  blocks.forEach((b) => {
    if (blocks.length > 1) rows.push({ cells: [b.title], style: 'section' });
    rows.push({
      cells: [
        `Saldo awal · ${formatDate(b.block.from)}`,
        '',
        ...vals(b.block.opening, b.block.total.opening),
      ],
      style: 'strong',
    });
    b.block.rows.forEach((r) =>
      rows.push({
        cells: [r.label, rowSub(r, net), ...vals(r.vals, r.total)],
        style: r.kind === 'subtotal' ? 'strong' : 'line',
      }),
    );
    rows.push({
      cells: [
        `Saldo akhir · ${formatDate(b.block.to)}`,
        '',
        ...vals(b.block.closing, b.block.total.closing),
      ],
      style: 'grand',
    });
  });
  return {
    head: ['Uraian', 'Sumber', ...cols.map((c) => `${c.label} (${c.code})`), totalLabel(net)],
    widths: [42, 30, ...cols.map(() => (net ? 32 : 22)), 22],
    rows,
  };
}

export function exportEquityXlsx(spec) {
  const t = tableOf(spec);
  const ncol = t.head.length;
  const NUM = '#,##0.00;[Red](#,##0.00);"-"';
  const kop = reportHeadRows({
    company: spec.company,
    title: spec.title,
    period: spec.period,
    ncol,
  });
  const rows = [...kop.rows];
  const merges = [...kop.merges];
  const hs = (align) => ({
    fill: '1B4399',
    color: 'FFFFFF',
    bold: true,
    align,
    wrap: true,
    border: { bottom: 'medium' },
    borderColor: '053079',
  });
  rows.push({
    height: 32,
    cells: t.head.map((h, i) => ({
      v: h,
      s: hs(
        typeof t.rows.find((r) => r.cells.length === ncol)?.cells[i] === 'number'
          ? 'right'
          : 'left',
      ),
    })),
  });
  const headRows = rows.length;
  t.rows.forEach((r) => {
    if (r.style === 'section') {
      rows.push({ height: 20, cells: [{ v: r.cells[0], s: { bold: true, color: '053079' } }] });
      return;
    }
    const base =
      r.style === 'grand'
        ? {
            bold: true,
            fill: 'D9E5FB',
            border: { top: 'thin', bottom: 'double' },
            borderColor: '0F172A',
          }
        : r.style === 'strong'
          ? { bold: true, fill: 'EEF4FF' }
          : {};
    rows.push({
      height: 18,
      cells: r.cells.map((v, i) =>
        typeof v === 'number'
          ? { v: Math.round(v * 100) / 100, s: { ...base, numFmt: NUM, align: 'right' } }
          : {
              v,
              s: {
                ...base,
                ...(i === 0 && r.style === 'line' && spec.view === 'lengkap' ? { indent: 1 } : {}),
                ...(i === 1 && spec.view === 'lengkap' ? { color: '64748B' } : {}),
              },
            },
      ),
    });
  });
  rows.push({ height: 8, cells: [] });
  const warning = fundReviewText(spec.blocks);
  if (warning) {
    merges.push(`A${rows.length + 1}:D${rows.length + 1}`);
    rows.push({ height: 36, cells: [{ v: warning, s: { wrap: true, color: 'B91C1C' } }] });
  }
  const last = spec.report;
  const checkText = spec.net ? {
    neraca: `Saldo akhir = aset neto per ${formatDate(last.to)}`,
    laba: `Surplus (defisit) = Penghasilan Komprehensif ${rangeText([last.from, last.to])}`,
    awal: `Saldo awal = aset neto per ${formatDate(last.before)}`,
  } : {
    neraca: `Saldo akhir = total ekuitas di Neraca per ${formatDate(last.to)}`,
    laba: `Laba (rugi) = Laba Rugi ${rangeText([last.from, last.to])}`,
    awal: `Saldo awal = total ekuitas di Neraca per ${formatDate(last.before)}`,
  };
  last.checks.forEach((c) =>
    rows.push({
      cells: [
        {
          v: `${c.ok ? 'Cocok' : 'TIDAK COCOK'}: ${checkText[c.key]}`,
          s: { italic: true, color: c.ok ? '166534' : 'B91C1C' },
        },
      ],
    }),
  );
  rows.push({
    cells: [
      {
        v: `Diekspor ${formatDate(TODAY)}. Angka dalam kurung berarti minus.`,
        s: { italic: true, color: '64748B' },
      },
    ],
  });
  downloadXlsx(spec.filename, {
    sheet: spec.net ? 'Perubahan Aset Neto' : 'Perubahan Modal',
    title: `${spec.title} ${spec.company}`,
    columns: t.widths.map((width) => ({ width })),
    rows,
    merges,
    freezeRows: headRows,
  });
}

export function exportEquityCsv(spec) {
  const t = tableOf(spec);
  const body = t.rows.map((r) =>
    r.cells.map((v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)),
  );
  const warning = fundReviewText(spec.blocks);
  if (warning) body.push([], [warning]);
  downloadCsv(spec.filename, [[spec.company], [spec.title], [spec.period], [], t.head, ...body]);
}
