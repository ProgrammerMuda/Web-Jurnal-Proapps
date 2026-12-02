import { buildPdf, rect, saveBlob, signaturePath, text, wrap } from '@/lib/pdf.js';
import { C, M, rp, W } from '@/pages/Pembelian/docPdf.js';
import { personTitle } from '@/pages/Pembelian/data.js';
import { stampLabel } from '@/pages/Pembelian/ApprovalLog.jsx';
import { formatDate } from '@/pages/Pembelian/utils.js';
import { accountLabel, BA_TYPES, TODAY } from './data.js';
import { disposalValues } from './calc.js';

const RIGHT = M + W;
const nameOnly = (label = '') => label.split(' · ')[0];
const RUST = '#9a3412';

function rule(y, dashed = true) {
  if (!dashed) return rect(M, y, W, 0.8, C.rule);
  let c = '';
  for (let x = M; x < RIGHT; x += 6) c += rect(x, y, Math.min(3, RIGHT - x), 0.7, C.rule);
  return c;
}

function header(ba, type, continuation = false) {
  let c = rect(M, 793, W, 4, C.primary);
  c += text(`BERITA ACARA ${type.title} ASET`, M + W / 2, 749, { size: 17, bold: true, align: 'center', color: C.primary });
  c += text(`Nomor: ${ba.number}`, M + W / 2, 726, { size: 10, align: 'center', color: C.label });
  if (continuation) c += text('Lanjutan kronologi', M + W / 2, 712, { size: 8, align: 'center', color: C.label });
  c += rule(699, false);
  return c;
}

function section(label, y, note = '') {
  let c = text(label, M, y, { size: 9.5, bold: true, color: C.label });
  if (note) c += text(note, RIGHT, y, { size: 9, align: 'right', color: C.label });
  return c;
}

function field(label, value, x, y, width) {
  const rows = wrap(value || '-', width - 8, 10);
  let c = text(label, x, y, { size: 8.5, color: C.label });
  rows.forEach((row, i) => { c += text(row, x, y - 16 - i * 12, { size: 10, color: C.ink }); });
  return { c, height: 30 + (rows.length - 1) * 12 };
}

function assetBlock(ba, asset, type) {
  let y = 671;
  let c = section('ASET', y);
  y -= 26;
  c += text(asset.name, M, y, { size: 13, bold: true, color: C.ink });
  y -= 28;
  const pairs = [
    [['Kode', asset.code], ['Merek / tipe', [asset.brand, asset.model].filter(Boolean).join(' ') || '-']],
    [['Nomor seri', asset.serial || '-'], ['Lokasi', asset.location || '-']],
    [['Diperoleh', formatDate(asset.acqDate)], ['PIC saat ini', asset.pic || '-']],
  ];
  if (!type.journal) pairs.push([['Lokasi tujuan', ba.mutasi?.location || '-'], ['PIC baru', ba.mutasi?.pic || '-']]);
  for (const pair of pairs) {
    const left = field(pair[0][0], pair[0][1], M, y, W / 2 - 12);
    const right = field(pair[1][0], pair[1][1], M + W / 2 + 10, y, W / 2 - 10);
    c += left.c + right.c;
    y -= Math.max(left.height, right.height) + 7;
  }
  c += rule(y + 4);
  return { c, y: y - 22 };
}

function storyLines(story) {
  return (story || 'Kronologi akan tampil di sini.').split(/\r?\n/)
    .flatMap((paragraph) => paragraph.trim() ? wrap(paragraph, W, 10) : ['']);
}

function evidenceBlock(evidence, y) {
  const lines = wrap(evidence?.length ? evidence.join(', ') : 'Belum ada bukti.', W, 10);
  let c = section('BUKTI PENDUKUNG', y);
  y -= 20;
  lines.forEach((row) => { c += text(row, M, y, { size: 10, color: C.label }); y -= 13; });
  c += rule(y - 3);
  return { c, y: y - 25 };
}

function valueBlock(ba, asset, type, values, y) {
  let c = section(type.journal ? 'NILAI ASET' : 'SERAH TERIMA', y,
    type.journal ? (ba.status === 'disetujui' ? 'Nilai saat disetujui' : 'Perkiraan, angka final dihitung saat disetujui') : 'Lokasi dan PIC diperbarui setelah disetujui');
  y -= 25;
  if (!type.journal) {
    c += text('Tidak ada jurnal pelepasan.', M, y, { size: 10, color: C.label });
    return { c, y: y - 22 };
  }
  const rows = [
    ['Nilai perolehan', rp(asset.cost)],
    ['Akumulasi penyusutan', rp(values.accum)],
    ['Nilai buku', rp(values.nbv)],
    [type.proceedsLabel ?? 'Uang diterima', rp(values.proceeds)],
  ];
  rows.forEach(([label, amount]) => {
    c += text(label, M, y, { size: 9.5, color: C.label });
    c += text(amount, RIGHT, y, { size: 9.5, align: 'right', color: C.ink });
    y -= 21;
  });
  c += rule(y + 7, false);
  y -= 14;
  const label = ba.type === 'hibah' ? 'Beban hibah' : `${values.result >= 0 ? 'Laba' : 'Rugi'} pelepasan`;
  const amount = ba.type === 'hibah' ? values.nbv : Math.abs(values.result);
  c += text(label, M, y, { size: 10, bold: true, color: C.ink });
  c += text(rp(amount), RIGHT, y, { size: 10, bold: true, align: 'right', color: RUST });
  y -= 16;
  if (values.proceeds > 0 && ba.receiptAccount) {
    c += text(`Diterima di ${accountLabel(ba.receiptAccount)}`, RIGHT, y, { size: 8, align: 'right', color: C.label });
    y -= 13;
  }
  return { c, y };
}

function approvals(ba, y) {
  const gap = 15;
  const width = (W - gap * 2) / 3;
  const entries = [
    { label: 'Dibuat oleh', name: nameOnly(ba.createdBy), role: ba.createdRole ? personTitle(ba.createdRole) : 'Pengaju', stamp: ba.log?.[0] ? stampLabel(ba.log[0].at) : '', sign: ba.signature },
    ...['cfo', 'bm'].map((role) => {
      const a = ba.approvals?.[role];
      return { label: role === 'cfo' ? 'Disetujui Chief Finance' : 'Disetujui Building Manager', name: a ? nameOnly(a.by) : '-', role: personTitle(role), stamp: a ? stampLabel(a.at) : '', sign: a?.signature };
    }),
  ];
  let c = rule(y + 17);
  entries.forEach((e, i) => {
    const x = M + i * (width + gap);
    c += text(e.label, x + width / 2, y, { size: 8.5, align: 'center', color: C.label });
    if (e.sign?.strokes?.length) c += signaturePath(e.sign, x + 3, y - 58, width - 6, 39);
    else c += text(i === 0 ? 'Menunggu tanda tangan' : e.stamp ? 'Tercatat di aplikasi' : 'Menunggu persetujuan', x + width / 2, y - 48, { size: 7.2, align: 'center', color: C.label });
    for (let dx = 0; dx < width; dx += 5) c += rect(x + dx, y - 72, Math.min(2.5, width - dx), 0.7, C.rule);
    c += text(e.name || '-', x + width / 2, y - 87, { size: 9, bold: true, align: 'center', color: C.ink });
    c += text(e.role, x + width / 2, y - 100, { size: 8, align: 'center', color: C.label });
    if (e.stamp) c += text(e.stamp, x + width / 2, y - 112, { size: 7, align: 'center', color: C.label });
  });
  return c;
}

function footer(ba, page, total) {
  return text(`Dicetak ${formatDate(TODAY)} dari Jurnal Accounting`, M, 44, { size: 7.5, color: C.muted })
    + text(`${ba.number} - Halaman ${page} dari ${total}`, RIGHT, 44, { size: 7.5, align: 'right', color: C.muted });
}

export function baPdfBlob(ba, asset) {
  const type = BA_TYPES[ba.type];
  const values = type.journal ? disposalValues(asset, { journalDate: ba.journalDate ?? ba.eventDate, cutoff: ba.cutoff, proceeds: ba.proceeds, type: ba.type }) : null;
  const assetInfo = assetBlock(ba, asset, type);
  const rows = storyLines(ba.story);
  const pages = [];
  let remaining = rows;
  let first = true;
  while (remaining.length) {
    let c = header(ba, type, !first);
    let y = first ? assetInfo.y : 669;
    if (first) c += assetInfo.c;
    c += section(first ? 'KRONOLOGI' : 'KRONOLOGI (LANJUTAN)', y, first ? `Tanggal kejadian: ${ba.eventDate ? formatDate(ba.eventDate) : 'Belum diisi'}` : '');
    y -= 21;
    const evidenceLines = wrap(ba.evidence?.length ? ba.evidence.join(', ') : 'Belum ada bukti.', W, 10).length;
    const reserve = 34 + (45 + evidenceLines * 13) + (type.journal ? 139 : 42) + 33 + 165;
    const capacity = Math.max(1, Math.floor((y - reserve) / 13));
    const chunk = remaining.slice(0, capacity);
    remaining = remaining.slice(capacity);
    chunk.forEach((row) => { if (row) c += text(row, M, y, { size: 10, color: C.label }); y -= 13; });
    y -= 12;
    c += rule(y);
    y -= 22;
    if (!remaining.length) {
      const evidence = evidenceBlock(ba.evidence, y);
      c += evidence.c;
      const valuesBlock = valueBlock(ba, asset, type, values, evidence.y);
      c += valuesBlock.c;
      c += approvals(ba, Math.min(valuesBlock.y - 33, 184));
    }
    pages.push(c);
    first = false;
  }
  return buildPdf(pages.map((page, i) => page + footer(ba, i + 1, pages.length)), { title: `Berita Acara ${type.label} ${ba.number}` });
}

export function downloadBa(ba, asset) {
  saveBlob(baPdfBlob(ba, asset), `${ba.number.replace(/\//g, '-')}.pdf`);
}
