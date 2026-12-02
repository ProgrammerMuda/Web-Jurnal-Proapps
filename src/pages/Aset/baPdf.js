// Berita Acara aset sebagai PDF satu halaman, disusun dari data BA di aplikasi.
// Kerangkanya sama dengan dokumen pembelian dan berita acara stok opname (docPdf.js).
//
// Tanda tangan pengaju dan penyetuju diambil dari log persetujuan di aplikasi: nama dan
// waktunya tercetak, jadi tidak perlu tanda tangan gambar di layar. Penanda tangan tambahan
// (saksi, mengetahui) mengikuti Pengaturan BA dan diisi tangan setelah dicetak.
import { buildPdf, roundRect, saveBlob, text, wrap } from '@/lib/pdf.js';
import { C, docHeader, M, metaStrip, pageFooter, panels, rp, signatures, W } from '@/pages/Pembelian/docPdf.js';
import { COMPANY } from '@/lib/company.js';
import { personTitle } from '@/pages/Pembelian/data.js';
import { stampLabel } from '@/pages/Pembelian/ApprovalLog.jsx';
import { formatDate } from '@/pages/Pembelian/utils.js';
import { accountLabel, BA_TYPES, categoryOf, EXTRA_SIGNERS } from './data.js';
import { disposalValues } from './calc.js';

const nameOnly = (label = '') => label.split(' · ')[0];

export function baPdfBlob(ba, asset, settings) {
  const t = BA_TYPES[ba.type];
  const approved = ba.status === 'disetujui';
  const v = t.journal ? disposalValues(asset, { journalDate: ba.journalDate ?? ba.eventDate, cutoff: ba.cutoff, proceeds: ba.proceeds, type: ba.type }) : null;
  let c = '';

  const head = docHeader({
    title: ['BERITA ACARA', `${t.title} ASET`],
    number: ba.number,
    subtitle: `NPWP ${COMPANY.npwp} - Telp ${COMPANY.phone}`,
    status: approved
      ? { label: 'Disetujui', bg: C.okBg, ink: C.okInk }
      : ba.status === 'diajukan'
        ? { label: 'Menunggu persetujuan', bg: C.warnBg, ink: C.warnInk }
        : { label: ba.status === 'ditolak' ? 'Ditolak' : 'Dibatalkan', bg: C.stopBg, ink: C.stopInk },
  });
  c += head.c;
  let y = head.y - 18;

  const strip = metaStrip(
    [
      { label: 'TANGGAL KEJADIAN', value: formatDate(ba.eventDate) },
      { label: 'JENIS', value: t.label },
      { label: 'ASET', value: asset.name, sub: asset.code },
      { label: 'LOKASI', value: asset.location || '-', sub: asset.pic ? `PIC ${asset.pic}` : undefined },
    ],
    y,
  );
  c += strip.c;
  y = strip.y - 18;

  const left = {
    label: 'DATA ASET',
    title: categoryOf(asset.category)?.label ?? 'Aset tetap',
    rows: [
      ['Merek / tipe', [asset.brand, asset.model].filter(Boolean).join(' ') || '-'],
      ['Nomor seri', asset.serial || '-'],
      ['Diperoleh', formatDate(asset.acqDate)],
      ['Nilai perolehan', rp(asset.cost)],
    ],
  };
  const right = t.journal
    ? {
        label: approved ? 'NILAI SAAT DILEPAS' : 'NILAI (PERKIRAAN)',
        title: v.result >= 0 ? `Laba ${rp(v.result)}` : ba.type === 'hibah' ? `Beban hibah ${rp(v.nbv)}` : `Rugi ${rp(-v.result)}`,
        rows: [
          ['Akumulasi', rp(v.accum)],
          ['Nilai buku', rp(v.nbv)],
          [t.proceedsLabel ?? 'Uang diterima', v.proceeds ? `${rp(v.proceeds)} ke ${accountLabel(ba.receiptAccount)}` : 'Tidak ada'],
        ],
      }
    : {
        label: 'SERAH TERIMA',
        title: ba.mutasi?.location || asset.location || '-',
        rows: [
          ['Lokasi lama', ba.mutasi?.fromLocation || '-'],
          ['PIC lama', ba.mutasi?.fromPic || '-'],
          ['PIC baru', ba.mutasi?.pic || '-'],
        ],
      };
  const box = panels([left, right], y);
  c += box.c;
  y = box.y - 24;

  // Kronologi
  c += text('KRONOLOGI', M, y, { size: 7.5, bold: true, color: C.label });
  y -= 14;
  const rows = wrap(ba.story || '-', W - 36, 9);
  const h = rows.length * 13 + 18;
  c += roundRect(M, y - h + 13, W, h, 4, C.panelSoft);
  c += roundRect(M, y - h + 13, 3, h, 1.5, C.primary);
  rows.forEach((r, n) => {
    c += text(r, M + 18, y - n * 13, { size: 9, color: C.ink });
  });
  y -= h + 10;
  if (ba.clientNo) {
    c += text(`No. BA perusahaan: ${ba.clientNo}`, M, y, { size: 8, color: C.label });
    y -= 14;
  }

  // Tanda tangan: pengaju, tambahan dari pengaturan, lalu penyetuju.
  const appr = ba.approvals?.cfo;
  const kolom = [
    { label: 'DIAJUKAN OLEH', name: nameOnly(ba.createdBy), role: ba.log?.[0] ? `Diajukan di aplikasi ${stampLabel(ba.log[0].at)}` : '' },
    ...(settings?.signers ?? []).map((s) => ({
      label: (EXTRA_SIGNERS.find((x) => x.value === s)?.label ?? s).toUpperCase().replace(' (BUILDING MANAGER)', ''),
      name: '',
      role: s === 'mengetahui' ? personTitle('bm') : '',
    })),
    { label: 'DISETUJUI OLEH', name: appr ? nameOnly(appr.by) : '', role: appr ? `Disetujui di aplikasi ${stampLabel(appr.at)}` : personTitle('cfo') },
  ];
  c += signatures(kolom, { y: Math.max(172, Math.min(196, y - 22)) });
  c += pageFooter(ba.number);
  return buildPdf(c, { title: `Berita Acara ${t.label} ${ba.number}` });
}

export function downloadBa(ba, asset, settings) {
  saveBlob(baPdfBlob(ba, asset, settings), `${ba.number.replace(/\//g, '-')}.pdf`);
}
