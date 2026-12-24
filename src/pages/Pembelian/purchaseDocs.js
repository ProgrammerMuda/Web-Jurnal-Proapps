// Model dokumen pembelian untuk ekspor Excel dan CSV. Tiap pembuat di sini mengikuti PDF-nya
// (fppbjPdf, poPdf, receiptPdf, invoicePdf, prPdf, voucherPdf) blok demi blok: pita data,
// panel, kolom tabel, ringkasan, catatan, dan kolom tanda tangan yang sama dengan urutan yang
// sama. Kalau PDF-nya berubah (kolom baru, baris ringkasan baru), ubah juga pembuatnya di sini.
//
// Bentuk modelnya dijelaskan di purchaseSheet.js, yang merender model ke Excel dan CSV.
import { COMPANY } from '@/lib/company.js';
import { terbilang } from '@/lib/terbilang.js';
import { picName, warehouseById } from '@/pages/Gudang/data.js';
import { approvalStamp, creatorStamp, logStamp, stampColumn } from './docPdf.js';
import { personLabel, personName, personTitle, roleOf, TODAY } from './data.js';
import { amountTaxes, taxLabel } from './itemTaxes.js';
import { EXPENSE_ACCOUNTS, EXPENSE_STATUS, expenseLineName, lineGross } from './expenses.js';

import { SOURCE_ACCOUNTS } from './journal.js';
import { expenseDocument, paymentPdfRows } from './paymentPdfRows.js';
import { approvalState, hidesPrices, receiptName } from './permissions.js';
import {
  advancePct,
  bankLine,
  effectivePoTerm,
  formatDate,
  fppbjStatus,
  FPPBJ_STATUS,
  isDpInvoice,
  invLineDesc,
  isRetentionRelease,
  invStatus,
  INV_STATUS,
  invTotals,
  iomFiles,
  poAllJasa,
  poDocLabel,
  poDpAmount,
  poOriginFppbj,
  poPpn,
  poStatus,
  poStatusMap,
  poSubtotal,
  poTotal,
  ppnLabel,
  PR_STATUS,
  PV_STATUS,
  pvStatus,
  rupiah,
  exportDate,
  receiptUnits,
  receiptQuantity,
  pvPaid,
  rangeLabel,
  receiptConfirmed,
  receiptStatus,
  RECEIPT_STATUS,
  requesterOf,
  RETURN_STATUS,
  returnGross,
  returnLines,
  returnState,
  returnTotals,
  SETTLEMENT_LABEL,
  routeLabel,
  sum,
  termParts,
  vendorEmail,
} from './utils.js';

const NPWP_LINE = `NPWP ${COMPANY.npwp} - Telp ${COMPANY.phone}`;
const INK = '0F172A';
const LABEL = '64748B';
const STOP = '991B1B';
const OK = '166534';

const fileName = (number) => String(number).replace(/[\\/\s]+/g, '-');
const label = (map, key) => map[key]?.label ?? key;
const names = (values) => [...new Set(values.filter(Boolean))].join(', ');
const day = (value) => value?.slice(0, 10) ?? '';

// Kolom tabel dengan lebar (dari 24 kolom lembar) dan jenis isinya.
const col = (text, span, extra = {}) => ({ label: text, span, ...extra });
const NO = col('NO', 1);

// --- tanda tangan --------------------------------------------------------------------------
// Waktu stempel dicetak seperti di PDF: "12 Des 2026, 09:41 WIB" (tanpa jam bila tidak tercatat).
const when = (at) => {
  if (!at) return '';
  const jam = at.length > 10 ? at.slice(11, 16) : '';
  return jam ? `${formatDate(at.slice(0, 10))}, ${jam} WIB` : formatDate(at.slice(0, 10));
};
// Kolom hasil stampColumn() adalah tanda tangan elektronik (kunci `stamp` selalu ada, bisa null);
// kolom biasa tanpa kunci itu adalah nama yang dicetak apa adanya.
const sigColumn = (c) => ({
  label: c.label,
  name: c.name ?? '',
  role: c.role ?? '',
  electronic: 'stamp' in c,
  stamp: c.stamp ? { verb: c.stamp.verb, when: when(c.stamp.at) } : null,
});
const signatures = (columns, title) => ({ type: 'signatures', title, pdfColumns: columns, columns: columns.map(sigColumn) });

const personLines = (text) => String(text || '').split(/\s+·\s+/);
const note = (text) => ({ type: 'note', tone: 'info', text });
const hint = (text) => ({ type: 'note', tone: 'hint', text });

// ============================================================================================
// Permintaan (FPPBJ)
// ============================================================================================
function fppbjDoc(f) {
  const berkas = iomFiles(f.iom);
  const [pemintaNama, pemintaJabatan] = requesterOf(f).split(' · ');
  const adaJalur = !!(f.route || f.single?.on);
  const terverifikasi = ['diverifikasi', 'dalam_pengadaan', 'selesai'].includes(f.status);
  const diajukan = f.status !== 'draf' ? logStamp(f.log, 'ajukan', 'Diajukan') : null;
  const verifikasi = terverifikasi
    ? logStamp(f.log, 'verifikasi', 'Diverifikasi') ??
      (f.verifiedAt ? { verb: 'Diverifikasi', by: f.verifiedBy ?? personLabel('accounting'), at: f.verifiedAt } : null)
    : null;
  const stopNote = f.status === 'dikembalikan' ? f.returnNote : f.status === 'dibatalkan' ? f.cancelNote : null;

  return {
    title: ['FORMULIR PERMINTAAN', 'PEMBELIAN BARANG / JASA'],
    sheet: 'Permintaan Pembelian',
    number: f.number,
    subtitle: 'Dokumen internal',
    filename: fileName(f.number),
    blocks: [
      {
        type: 'strip',
        cells: [
          { label: 'TANGGAL PERMINTAAN', value: formatDate(f.date) },
          { label: 'DIBUTUHKAN PADA', value: f.neededBy ? formatDate(f.neededBy) : 'Belum ditentukan', muted: !f.neededBy },
          { label: 'JALUR PENGADAAN', value: adaJalur ? routeLabel(f) : 'Belum ditentukan', muted: !adaJalur },
          {
            label: 'INTERNAL OFFICE MEMO',
            value: f.iom?.no || 'Tidak ada',
            muted: !f.iom?.no,
            sub: f.iom?.date ? formatDate(f.iom.date) : '',
          },
        ],
      },
      {
        type: 'panels',
        panels: [
          { label: 'PEMINTA', title: pemintaNama || '-', rows: [['Jabatan', pemintaJabatan], ['Lampiran memo', berkas.join(', ')]] },
          { label: 'KEPERLUAN', title: f.purpose || '-', rows: [['Catatan', f.note?.trim() || '-']] },
        ],
      },
      {
        type: 'table',
        cols: [NO, col('BARANG ATAU JASA', 13), col('JENIS', 4), col('QTY', 3, { fmt: 'qty' }), col('SATUAN', 3)],
        rows: f.items.map((it, i) => [i + 1, { v: it.desc, sub: it.spec }, it.kind === 'jasa' ? 'Jasa' : 'Barang', it.qty, it.unit ?? '']),
        foot: [['', `${f.items.length} item diminta`, '', '', '']],
      },
      note('Harga belum ditentukan pada tahap permintaan. Nilainya mengikuti penawaran vendor saat pengadaan.'),
      ...(stopNote
        ? [{ type: 'note', tone: 'stop', title: f.status === 'dikembalikan' ? 'DIKEMBALIKAN OLEH ACCOUNTING' : 'PERMINTAAN DIBATALKAN', text: stopNote }]
        : []),
      signatures([
        stampColumn('DIAJUKAN OLEH', diajukan, { name: pemintaNama ?? '', role: pemintaJabatan ?? '' }),
        stampColumn('DIVERIFIKASI OLEH', verifikasi, { name: terverifikasi ? personName('accounting') : '', role: personTitle('accounting') }),
        ...['cfo', 'bm'].map((r) =>
          stampColumn('DISETUJUI OLEH', f.procurement?.status === 'ditolak' ? null : approvalStamp(f.procurement, r), { name: '', role: personTitle(r) }),
        ),
      ]),
    ],
  };
}

// ============================================================================================
// Pesanan (PO / SPK)
// ============================================================================================
const ketentuanFor = (isJasa, docLabel) => [
  `Cantumkan nomor ${docLabel} pada surat jalan dan faktur.`,
  isJasa
    ? 'Pekerjaan diselesaikan paling lambat pada tanggal target selesai di atas.'
    : 'Barang dikirim ke gudang tujuan di atas, paling lambat tanggal perkiraan tiba.',
  isJasa
    ? 'Pekerjaan yang tidak sesuai lingkup akan diperbaiki tanpa biaya tambahan.'
    : 'Barang yang tidak sesuai spesifikasi akan dikembalikan.',
  `Faktur pajak atas nama dan NPWP ${COMPANY.name}.`,
];

function poDoc(po, pb) {
  const docLabel = poDocLabel(po);
  const isJasa = poAllJasa(po);
  const vendor = pb.vendorsById[po.vendorId];
  const fppbj = poOriginFppbj(po, pb.posById, pb.fppbjById);
  const gudang = warehouseById(pb.warehouses ?? [], po.warehouseId);
  const warehouse = gudang && { ...gudang, picName: picName(gudang.picUserId) };
  const prices = !hidesPrices(pb.role);
  const taxes = po.items.some((i) => i.taxDetails) ? amountTaxes(po.items) : null;
  const pph = Math.round(po.items.reduce((n, i) => n + i.qty * i.price * (i.pphRate ?? 0), 0));
  const term = effectivePoTerm(po);
  const termin = termParts(term);
  const dpPct = advancePct(term);
  // Nama termin kadang memuat penjelasan ("CAD — bayar setelah diterima"): kata kuncinya jadi
  // nilai, sisanya keterangan. Dokumen lama memakai titik tengah; dua-duanya diterima.
  const [terminUtama, ...terminLain] = termin.label.split(/\s+[\u2014\u2013\u00b7]\s+/);
  const terminSisa = terminLain.join(' \u00b7 ');
  // Pesan ulang punya pengajuan dan persetujuan sendiri; selain itu ikut pengadaannya. SPK
  // contoh tanpa permintaan asal menyimpan persetujuannya di pesanan itu sendiri.
  const dasar = po.reorder ?? fppbj?.procurement ?? po;
  const ditolak = dasar?.status === 'ditolak';
  const kolomTtd = [
    stampColumn('DIBUAT OLEH', logStamp(dasar?.log, 'ajukan', 'Diajukan'), { name: personName('accounting'), role: personTitle('accounting') }),
    ...['cfo', 'bm'].map((r) =>
      stampColumn('DISETUJUI OLEH', ditolak ? null : approvalStamp(dasar, r), { name: '', role: personTitle(r) })),
  ];

  const panelKanan = isJasa
    ? {
        label: 'PEKERJAAN',
        title: `${po.items.length} lingkup pekerjaan`,
        rows: [['Target selesai', formatDate(po.expectedAt)], ['Termin', termin.label]],
      }
    : {
        label: 'KIRIM KE',
        title: warehouse?.name ?? 'Belum ditentukan',
        rows: [
          ['Kode gudang', warehouse?.code],
          ['Alamat', warehouse?.address],
          ['Kota', [warehouse?.city, warehouse?.postalCode].filter(Boolean).join(' ')],
          ['PIC gudang', warehouse?.picName],
          ['Telepon', warehouse?.phone],
          ['Tanggal', formatDate(po.expectedAt)],
        ],
      };

  const cols = prices
    ? [NO, col('BARANG ATAU JASA', 11), col('QTY', 2, { fmt: 'qty' }), col('SATUAN', 2), col('HARGA SATUAN', 4, { fmt: 'rp' }), col('JUMLAH', 4, { fmt: 'rp', bold: true })]
    : [NO, col('BARANG ATAU JASA', 17), col('QTY', 3, { fmt: 'qty' }), col('SATUAN', 3)];
  const items = po.items.map((it, i) => [
    i + 1,
    { v: it.desc, sub: it.spec },
    it.qty,
    it.unit ?? '',
    ...(prices ? [it.price, it.qty * it.price] : []),
  ]);

  const right = [
    ['DPP', poSubtotal(po)],
    ...(taxes
      ? taxes.rows.map((t) => [taxLabel(t), (t.effect === 'deduct' ? -1 : 1) * t.amount])
      : [[ppnLabel(po.items), poPpn(po)]]),
    ...(!taxes && pph > 0 ? [['Potongan PPh (saat bayar)', -pph]] : []),
    ...(dpPct > 0 ? [[dpPct >= 100 ? 'Dibayar di muka' : `Uang muka ${dpPct}%`, poDpAmount(po)]] : []),
  ];
  const ketentuan = ketentuanFor(isJasa, docLabel);

  return {
    title: docLabel === 'SPK' ? 'SURAT PERINTAH KERJA' : 'PURCHASE ORDER',
    sheet: docLabel === 'SPK' ? 'Surat Perintah Kerja' : 'Purchase Order',
    number: po.number,
    subtitle: NPWP_LINE,
    filename: fileName(po.number),
    blocks: [
      {
        type: 'strip',
        cells: [
          { label: `TANGGAL ${docLabel}`, value: formatDate(po.date) },
          { label: isJasa ? 'TARGET SELESAI' : 'PERKIRAAN TIBA', value: formatDate(po.expectedAt) },
          { label: 'TERMIN BAYAR', value: terminUtama, sub: [terminSisa, termin.detail].filter(Boolean).join(' \u00b7 ') },
          fppbj ? { label: 'NO. PERMINTAAN', value: fppbj.number } : { label: 'NO. PERMINTAAN', value: 'Tidak ada', muted: true },
        ],
      },
      {
        type: 'panels',
        panels: [
          {
            label: 'VENDOR',
            title: vendor?.name ?? '-',
            rows: [['PIC', vendor?.pic], ['Email', vendorEmail(vendor)], ['Telepon', vendor?.phone], ['NPWP', vendor?.npwp], ['Rekening', vendor && bankLine(vendor)]],
          },
          panelKanan,
        ],
      },
      { type: 'table', cols, rows: items },
      {
        type: 'totals',
        left: [
          ...(prices ? [{ label: 'TERBILANG', lines: [{ text: terbilang(poTotal(po)), italic: true }] }] : []),
          { label: 'KETENTUAN', lines: ketentuan.map((t, i) => ({ text: `${i + 1}. ${t}` })) },
        ],
        right: prices ? right : [],
        band: prices ? [`Total ${docLabel}`, poTotal(po)] : null,
      },
      ...(po.ppnIncluded && prices ? [hint('Harga penawaran sudah termasuk pajak.')] : []),
      ...(po.note ? [note(po.note)] : []),
      signatures(kolomTtd),
    ],
  };
}

// ============================================================================================
// Penerimaan (FPB / BAPP)
// ============================================================================================
function receiptDoc(r, pb) {
  const isJasa = receiptName(r) === 'BAPP';
  const vendor = pb.vendorsById[r.vendorId];
  const po = pb.posById[r.poId];
  const itemOf = (id) => po?.items.find((i) => i.id === id);
  const confirmed = receiptConfirmed(r);
  const prices = !hidesPrices(pb.role);
  const bedaJurnal = r.journalDate && r.journalDate !== r.date;
  const ap = approvalState(r, isJasa ? 'bapp' : 'fpb', { settled: confirmed });
  const penyetuju = ap.chain
    .map((peran) => (ap.got[peran] ? `${roleOf(peran)?.label} (sudah)` : `${roleOf(peran)?.label} (menunggu)`))
    .join(', ');
  const pemeriksa = (r.createdBy ?? '').split(' · ');
  // Termin berkala membawa rentang periodenya; lingkup biasa membawa spesifikasinya.
  const sub = (it) => (it?.periodFrom ? rangeLabel({ from: it.periodFrom, to: it.periodTo }) : it?.spec);

  let tabel;
  let nilaiTotal = 0;
  let ditolak = 0;
  if (isJasa) {
    const lines = r.lines.map((l, i) => {
      const it = itemOf(l.itemId);
      const nilai = (it?.qty ?? 0) * (it?.price ?? 0);
      nilaiTotal += nilai;
      return [i + 1, { v: it?.desc ?? l.itemId, sub: sub(it) }, ...(prices ? [nilai] : []), { v: 'Diterima', bold: true, color: OK }];
    });
    tabel = {
      type: 'table',
      cols: prices
        ? [NO, col('LINGKUP PEKERJAAN', 14), col('NILAI', 5, { fmt: 'rp' }), col('STATUS', 4)]
        : [NO, col('LINGKUP PEKERJAAN', 19), col('STATUS', 4)],
      rows: lines,
    };
  } else {
    const lines = r.lines.map((l, i) => {
      const it = itemOf(l.itemId);
      ditolak += l.rejected || 0;
      return [
        i + 1,
        { v: it?.desc ?? l.itemId, sub: sub(it) },
        it?.unit ?? '',
        { v: it?.qty ?? '-', color: LABEL },
        { v: l.qty, bold: true },
        { v: l.rejected || 0, color: l.rejected ? STOP : LABEL },
      ];
    });
    tabel = {
      type: 'table',
      cols: [NO, col('BARANG', 10), col('SATUAN', 3), col('DIPESAN', 4, { fmt: 'qty' }), col('DITERIMA', 4, { fmt: 'qty' }), col('DITOLAK', 2, { fmt: 'qty' })],
      rows: lines,
      foot: receiptUnits(r, po).map(({ unit, received, rejected }) =>
        ['', 'Total', unit, '', received, { v: rejected, color: rejected ? STOP : INK }]),
    };
  }

  // Tanda tangan approval berjenjang (Chief Finance lalu Building Manager) yang sudah dibubuhkan.
  const kolomSetuju = ap.chain.map((role) =>
    stampColumn('DISETUJUI OLEH', r.status === 'ditolak' ? null : approvalStamp(r, role), { name: '', role: personTitle(role) }),
  );

  return {
    title: isJasa ? ['BERITA ACARA', 'PEMERIKSAAN PEKERJAAN'] : 'FORMULIR PENERIMAAN BARANG',
    sheet: isJasa ? 'Berita Acara Pekerjaan' : 'Penerimaan Barang',
    number: r.number,
    subtitle: NPWP_LINE,
    filename: fileName(r.number),
    blocks: [
      {
        type: 'strip',
        cells: [
          { label: isJasa ? 'TANGGAL BAPP' : 'TANGGAL TERIMA', value: formatDate(r.date) },
          { label: isJasa ? 'NO. BAPP VENDOR' : 'NO. SURAT JALAN', value: r.doNumber || 'Tidak ada', muted: !r.doNumber },
          { label: 'DARI PESANAN', value: po?.number ?? 'Tidak ada', muted: !po },
          bedaJurnal
            ? { label: 'TANGGAL JURNAL', value: formatDate(r.journalDate), sub: 'Periode pengakuan beban' }
            : { label: 'DICATAT OLEH', value: (r.createdBy ?? '-').split(' · ')[0] },
        ],
      },
      {
        type: 'panels',
        panels: [
          { label: 'VENDOR', title: vendor?.name ?? '-', rows: [['PIC', vendor?.pic], ['Email', vendorEmail(vendor)], ['Telepon', vendor?.phone]] },
          {
            label: isJasa ? 'PEMERIKSAAN' : 'PENERIMAAN',
            title: `${r.lines.length} ${isJasa ? 'lingkup pekerjaan' : 'baris barang'}`,
            rows: [['Dicatat oleh', r.createdBy], ['Persetujuan', penyetuju], ['Berkas', r.file || (isJasa ? 'Belum dilampirkan' : 'Tidak ada')]],
          },
        ],
      },
      tabel,
      ...(isJasa && prices ? [{ type: 'totals', left: [], right: [], band: ['Nilai pekerjaan diterima', nilaiTotal] }] : []),
      ...(!isJasa && ditolak > 0 ? [hint('Qty ditolak tidak dihitung sebagai diterima; sisa pesanan tetap terbuka.')] : []),
      ...(r.note ? [note(r.note)] : []),
      signatures([
        stampColumn(
          isJasa ? 'DIPERIKSA OLEH' : 'DITERIMA OLEH',
          logStamp(r.log, 'ajukan', isJasa ? 'Diperiksa' : 'Diterima') ?? creatorStamp(r, isJasa ? 'Diperiksa' : 'Diterima'),
          { name: pemeriksa[0] ?? '', role: pemeriksa[1] ?? '' },
        ),
        ...kolomSetuju,
      ]),
    ],
  };
}

// ============================================================================================
// Tagihan vendor (faktur pembelian)
// ============================================================================================
const hariLewat = (iso) => Math.floor((Date.parse(TODAY) - Date.parse(iso)) / 864e5);

function invoiceDoc(inv, pb) {
  const po = pb.posById[inv.poId] ?? pb.posById[inv.lines[0]?.poId];
  const vendor = pb.vendorsById[inv.vendorId];
  const t = invTotals(inv, pb.calc);
  const prs = pb.prs.filter((p) => p.invoiceIds?.includes(inv.id) || (p.kind !== 'dp' && p.poId === inv.poId && !p.invoiceIds));
  // Chief Finance memeriksa faktur saat menyetujui Payment Request-nya; persetujuan pertama yang dicetak.
  const diperiksa = pb.prs
    .filter((p) => p.status !== 'ditolak' && p.invoiceIds?.includes(inv.id))
    .map((p) => approvalStamp(p, 'cfo', 'Disetujui bayar'))
    .filter(Boolean)
    .sort((a, b) => String(a.at).localeCompare(String(b.at)))[0] ?? null;
  const lewat = t.balance > 0 && inv.dueDate < TODAY ? hariLewat(inv.dueDate) : 0;
  const itemOf = (l) => (pb.posById[l.poId ?? inv.poId] ?? po)?.items.find((i) => i.id === l.itemId);
  const noPenerimaan = [...new Set(inv.lines.map((l) => pb.receiptsById[l.receiptId]?.number).filter(Boolean))];

  // Faktur yang dibatalkan bernilai nol di buku besar, tapi lembar cetaknya memuat nilai asal.
  const dp = isDpInvoice(inv);
  const release = isRetentionRelease(inv);
  const original = { ...inv, cancelled: false };
  const right = inv.cancelled
    ? [['Nilai sebelum dibatalkan', inv.originalTotal ?? invTotals(original, {
        ...pb.calc, invoices: (pb.calc.invoices ?? []).map((i) => i.id === inv.id ? original : i),
      }).total]]
    : [
        [release ? 'Retensi dilepas' : dp ? 'DPP uang muka' : t.dpDpp > 0 ? 'Nilai sebelum DP' : 'DPP', t.dpp],
        ...(t.dpDpp > 0 ? [['Potongan uang muka', -t.dpDpp], ['DPP', t.dpp - t.dpDpp]] : []),
        ...(t.taxRows
          ? t.taxRows.map((tax) => [taxLabel(tax), (tax.effect === 'deduct' ? -1 : 1) * tax.amount])
          : release ? [] : [[ppnLabel(inv.lines), t.ppn]]),
        ...(t.retensi > 0 ? [['Retensi ditahan', -t.retensi]] : []),
        ...(!t.taxRows && t.pph > 0 ? [[`Potongan PPh ${inv.pphPct}%`, -t.pph]] : []),
        ...(t.dp - (t.dpDpp ?? 0) > 0 ? [['Potongan uang muka', -(t.dp - (t.dpDpp ?? 0))]] : []),
        ...(t.ret > 0 ? [['Potongan retur', -t.ret]] : []),
        ...(t.credit > 0 ? [['Alokasi kredit vendor', -t.credit]] : []),
        ...(t.ship > 0 ? [['Ongkos kirim', t.ship]] : []),
        ['Nilai tagihan', t.total],
        ...(t.paid > 0 ? [['Sudah dibayar', -t.paid]] : []),
      ];

  const pembayaran = prs.length
    ? prs.flatMap((p) => [
        { text: p.number, bold: true, value: p.alloc?.[inv.id] ?? p.amount },
        { text: `${p.kind === 'dp' ? 'Di muka' : 'Pelunasan'} · ${PR_STATUS[p.status]?.label ?? p.status}`, size: 8, color: LABEL },
      ])
    : [{ text: 'Belum ada Payment Request atas faktur ini.', size: 8.5, color: '94A3B8' }];

  return {
    title: release ? 'PELEPASAN RETENSI' : dp ? 'FAKTUR UANG MUKA' : 'FAKTUR PEMBELIAN',
    sheet: 'Faktur Pembelian',
    number: inv.number,
    subtitle: NPWP_LINE,
    filename: fileName(inv.number),
    blocks: [
      {
        type: 'strip',
        cells: [
          { label: 'TANGGAL FAKTUR', value: formatDate(inv.date) },
          { label: 'JATUH TEMPO', value: formatDate(inv.dueDate), sub: lewat > 0 ? `Lewat ${lewat} hari` : '' },
          { label: 'NO. INVOICE VENDOR', value: inv.vendorNo || 'Tidak ada', muted: !inv.vendorNo },
          po
            ? { label: `NO. ${poDocLabel(po).toUpperCase()}`, value: po.number }
            : { label: 'NO. PESANAN', value: 'Tanpa pesanan', muted: true },
        ],
      },
      {
        type: 'panels',
        panels: [
          {
            label: 'VENDOR',
            title: vendor?.name ?? '-',
            rows: [['PIC', vendor?.pic], ['Email', vendorEmail(vendor)], ['Telepon', vendor?.phone], ['NPWP', vendor?.npwp], ['Rekening', vendor && bankLine(vendor)]],
          },
          {
            label: 'DASAR TAGIHAN',
            title: release ? 'Pelepasan retensi' : dp ? 'Uang muka' : `${inv.lines.length} baris difaktur`,
            rows: [
              ...(release || dp ? [['Pesanan', po?.number]] : [['Dari penerimaan', noPenerimaan.join(', ') || 'Tanpa penerimaan']]),
              ['Termin bayar', po ? termParts(effectivePoTerm(po)).label : ''],
              ['Berkas', (inv.files ?? []).join(', ')],
            ],
          },
        ],
      },
      release ? {
        type: 'table',
        cols: [NO, col('KETERANGAN', 12), col('TANGGAL PELEPASAN', 6), col('NILAI RETENSI', 5, { fmt: 'rp', bold: true })],
        rows: [[1, ['Pelepasan retensi', po?.number].filter(Boolean).join(' '), formatDate(inv.date), inv.amount ?? 0]],
      } : {
        type: 'table',
        cols: [NO, col(dp ? 'RINCIAN UANG MUKA' : 'BARANG ATAU JASA', 11), col('QTY', 2, { fmt: 'qty' }), col('SATUAN', 2), col('HARGA SATUAN', 4, { fmt: 'rp' }), col('JUMLAH', 4, { fmt: 'rp', bold: true })],
        rows: inv.lines.map((l, i) => {
          const it = itemOf(l);
          // Asal barisnya: nomor FPB/BAPP kalau lewat penerimaan, keterangan baris kalau manual.
          const asal = [l.spec, pb.receiptsById[l.receiptId]?.number].filter(Boolean).join(' · ');
          return [i + 1, { v: invLineDesc(l, it), sub: asal }, l.qty, it?.unit ?? l.unit ?? '', l.price, l.qty * l.price];
        }),
      },
      {
        type: 'totals',
        left: [
          ...(inv.cancelled ? [] : [{ label: 'TERBILANG NILAI TAGIHAN', lines: [{ text: terbilang(t.total), italic: true }] }]),
          { label: 'PEMBAYARAN', lines: pembayaran },
        ],
        right,
        band: ['Sisa hutang', inv.cancelled ? 'Dibatalkan' : t.balance],
      },
      ...(inv.cancelled
        ? [{ type: 'note', tone: 'stop', title: 'FAKTUR DIBATALKAN', text: [inv.cancelNote, inv.cancelledBy].filter(Boolean).join(' — ') || 'Tanpa alasan tercatat.' }]
        : []),
      signatures([
        stampColumn('DICATAT OLEH', creatorStamp(inv), { name: personName('accounting'), role: personTitle('accounting') }),
        // Faktur yang batal atau lunas tanpa Payment Request tidak pernah diperiksa Chief Finance.
        ...(diperiksa || (!inv.cancelled && t.balance > 0)
          ? [stampColumn('DIPERIKSA OLEH', diperiksa, { name: '', role: personTitle('cfo') })]
          : []),
      ]),
    ],
  };
}

// ============================================================================================
// Retur pembelian — returnPdf.js
// ============================================================================================
function returnDoc(ret, pb) {
  const inv = pb.invoicesById[ret.invoiceId];
  const po = pb.posById[inv?.poId];
  const vendor = pb.vendorsById[ret.vendorId ?? inv?.vendorId];
  const t = returnTotals(ret, inv);
  const pencatat = (ret.createdBy ?? '').split(' · ');
  return {
    title: 'RETUR PEMBELIAN',
    sheet: 'Retur Pembelian',
    number: ret.number,
    subtitle: NPWP_LINE,
    filename: fileName(ret.number),
    blocks: [
      {
        type: 'strip',
        cells: [
          { label: 'TANGGAL RETUR', value: formatDate(ret.date) },
          { label: 'FAKTUR ASAL', value: inv?.number ?? 'Tidak ada', muted: !inv },
          { label: 'NO. INVOICE VENDOR', value: inv?.vendorNo || 'Tidak ada', muted: !inv?.vendorNo },
          { label: po ? `NO. ${poDocLabel(po).toUpperCase()}` : 'NO. PESANAN', value: po?.number ?? 'Tidak ada', muted: !po },
        ],
      },
      {
        type: 'panels',
        panels: [
          { label: 'VENDOR', title: vendor?.name ?? '-', rows: [['PIC', vendor?.pic], ['Email', vendorEmail(vendor)], ['Telepon', vendor?.phone]] },
          {
            label: 'PENYELESAIAN',
            title: SETTLEMENT_LABEL[ret.settlement],
            rows: [['Alasan', ret.reason], ['Refund', ret.refund ? `${formatDate(ret.refund.date)}, ${ret.refund.ref}` : '']],
          },
        ],
      },
      {
        type: 'table',
        cols: [NO, col('BARANG', 9), col('QTY', 2, { fmt: 'qty' }), col('SATUAN', 2), col('HARGA SATUAN', 4, { fmt: 'rp' }), col('PAJAK', 2), col('JUMLAH', 4, { fmt: 'rp', bold: true })],
        rows: returnLines(ret, pb).map((l, i) => [i + 1, { v: l.desc, sub: l.receipt ? `Dari ${l.receipt.number}` : '' }, l.qty, l.unit, l.price, l.taxText, l.dpp]),
      },
      {
        type: 'totals',
        left: [],
        right: [
          ['Subtotal retur', t.dpp],
          ...(t.ppn > 0 ? [['Koreksi PPN', t.ppn]] : []),
          ...(t.freight > 0 ? [['Ongkir dikembalikan', t.freight]] : []),
        ],
        band: ['Total retur', t.total],
      },
      signatures([
        stampColumn('DICATAT OLEH', creatorStamp(ret), { name: pencatat[0], role: pencatat[1] ?? '' }),
        { label: 'DITERIMA VENDOR', name: '', role: vendor?.name ?? '' },
      ]),
    ],
  };
}

// ============================================================================================
// Pembayaran: Payment Request (prPdf.js) dan Payment Voucher (voucherPdf.js)
// ============================================================================================
// Enam kolom yang sama di kedua dokumen. Nomor rekening membawa nama banknya di baris kedua.
const PAYMENT_COLS = [
  NO,
  col('KONTAK', 5, { bold: true }),
  col('NO. REKENING', 4, { subLabel: 'BANK' }),
  col('BIAYA', 6),
  col('FAKTUR', 4),
  col('NOMINAL', 4, { fmt: 'rp', bold: true }),
];
const paymentRows = (list) =>
  list.map((row, i) => [i + 1, row.contact, { v: row.bank, sub: row.bankName }, row.cost, row.invoice, row.amount]);
const money = (value) => (value == null ? 'Tidak tersedia' : value);

function prDoc(pr, pb, meta = {}) {
  const rows = paymentPdfRows(pr, pb.invoicesById, pb.vendorsById, { posById: pb.posById });
  const documents = (pr.invoiceIds ?? []).map((id) => pb.invoicesById[id]).filter(Boolean);
  const hasExpense = documents.some(expenseDocument);
  const hasInvoice = documents.some((d) => !expenseDocument(d));
  const paymentType =
    pr.kind === 'refund'
      ? 'Refund kredit pelanggan'
      : pr.kind === 'dp'
        ? 'Uang muka'
        : hasExpense && hasInvoice
          ? 'Biaya dan faktur'
          : hasExpense
            ? 'Pembayaran biaya'
            : 'Pelunasan faktur';
  const orders = [...new Set(documents.map((d) => pb.posById[d.poId]?.number).filter(Boolean))];
  const poLabel = orders.length === 1 ? orders[0] : orders.length > 1 ? 'Beberapa pesanan' : pb.posById[pr.poId]?.number ?? 'Tanpa pesanan';
  // Tanpa meta dari halaman detail (mis. ekspor dari daftar), nama rekening diambil dari katalog
  // sumber dana dan saldonya dicetak "Tidak tersedia", sama seperti PDF yang saldonya belum tercatat.
  const source = SOURCE_ACCOUNTS.find((x) => x.account === pr.sourceAccount || x.label === pr.source);
  const sourceLabel = meta.sourceLabel ?? source?.label ?? pr.source;
  const { sourceBalance = null, transferAmount = 0, transferSourceBalance = null, transferRef } = meta;
  const hasTransfer = transferAmount > 0;
  const balanceBefore = sourceBalance == null ? null : sourceBalance - transferAmount;
  const balanceAfter = sourceBalance == null ? null : sourceBalance - pr.amount;
  const rejected = pr.status === 'ditolak';

  return {
    title: 'PAYMENT REQUEST',
    sheet: 'Payment Request',
    number: pr.number,
    subtitle: 'Permintaan pembayaran vendor',
    filename: fileName(pr.number),
    orientation: 'landscape',
    blocks: [
      {
        type: 'strip',
        cells: [
          { label: 'JENIS PEMBAYARAN', value: paymentType },
          { label: 'TANGGAL PENGAJUAN', value: formatDate(pr.date) },
          { label: 'JADWAL BAYAR', value: pr.scheduledPayDate ? formatDate(pr.scheduledPayDate) : 'Belum dicatat' },
          { label: 'PESANAN', value: poLabel },
        ],
      },
      { type: 'table', title: 'Rincian pembayaran', head: 'fill', cols: PAYMENT_COLS, rows: paymentRows(rows) },
      {
        type: 'hero',
        label: 'TOTAL PEMBAYARAN',
        value: pr.amount,
        rightLabel: 'DIBAYARKAN DARI',
        rightValue: sourceLabel || 'Rekening belum dicatat',
      },
      {
        type: 'cards',
        cards: [
          ...(hasTransfer
            ? [
                {
                  title: 'REKENING IN',
                  cols: 2,
                  fill: 'soft',
                  fields: [
                    { label: 'Pemindahan saldo rekening in', value: transferAmount, sub: transferRef },
                    { label: 'Balance saldo rekening in', value: money(transferSourceBalance), tone: 'primary' },
                  ],
                },
              ]
            : []),
          {
            title: 'REKENING OUT',
            cols: 2,
            fill: 'white',
            fields: [
              { label: hasTransfer ? 'Saldo rekening out sebelum transfer' : 'Saldo rekening out', value: money(balanceBefore) },
              { label: 'Balance saldo rekening out', value: money(balanceAfter), sub: 'Setelah pembayaran', tone: 'primary' },
            ],
          },
        ],
      },
      signatures(
        [
          stampColumn('DIAJUKAN OLEH', logStamp(pr.log, 'ajukan', 'Diajukan'), { name: personName('accounting'), role: personTitle('accounting') }),
          ...['cfo', 'bm'].map((role) => stampColumn('DISETUJUI OLEH', rejected ? null : approvalStamp(pr, role), { name: '', role: personTitle(role) })),
        ],
        'Tanda tangan dokumen',
      ),
    ],
  };
}

function voucherDoc(v, pb) {
  const prs = (v.prIds ?? []).map((id) => pb.prsById[id]).filter(Boolean);
  const rows = prs.flatMap((pr) => paymentPdfRows(pr, pb.invoicesById, pb.vendorsById, { vendorId: v.vendorId, posById: pb.posById }));
  const source = SOURCE_ACCOUNTS.find((x) => x.account === v.sourceAccount || x.label === v.source);
  const sourceLabel = source?.label ?? v.source;
  const fee = Math.max(0, Number(v.adminFee) || 0);
  const paid = pvPaid(v);
  const schedules = [...new Set(prs.map((pr) => pr.scheduledPayDate).filter(Boolean))];
  const scheduled = v.scheduledPayDate || (schedules.length === 1 ? schedules[0] : null);
  const [paidName, paidRole] = personLines(paid && v.paidBy);
  const [journalName, journalRole] = personLines(v.journalBy);
  const proofs = v.proofs ?? [];
  const firstProof = typeof proofs[0] === 'string' ? proofs[0] : proofs[0]?.name;
  const issuedAt = v.issuedAt ?? v.date;
  const issued = v.issuedBy && issuedAt ? { verb: 'Diterbitkan', by: v.issuedBy, at: issuedAt } : null;
  // Isian yang belum ada dicetak abu-abu, seperti di PDF.
  const field = (text, value, sub = '') => ({ label: text, value, sub, tone: String(value).startsWith('Belum') ? 'muted' : undefined });

  return {
    title: 'PAYMENT VOUCHER',
    sheet: 'Payment Voucher',
    number: v.number,
    subtitle: 'Bukti pembayaran',
    filename: fileName(v.number),
    orientation: 'landscape',
    blocks: [
      {
        type: 'strip',
        cells: [
          { label: 'TANGGAL PV', value: formatDate(v.issuedAt?.slice(0, 10) ?? v.date) },
          // Setelah dibayar, jadwal tidak relevan lagi: tampilkan tanggal bayarnya.
          paid && v.paidAt
            ? { label: 'TANGGAL DIBAYAR', value: formatDate(v.paidAt) }
            : { label: 'JADWAL BAYAR', value: scheduled ? formatDate(scheduled) : schedules.length > 1 ? 'Lihat PR terkait' : 'Belum dicatat' },
          { label: 'PAYMENT REQUEST', value: prs.length === 1 ? prs[0].number : `${prs.length} PR terkait` },
          { label: 'STATUS', value: paid ? 'Dibayar' : 'Belum dibayar' },
        ],
      },
      {
        type: 'table',
        title: 'Rincian pembayaran',
        head: 'fill',
        cols: PAYMENT_COLS,
        rows: paymentRows(rows),
        empty: 'Tidak ada rincian biaya atau faktur yang terkait.',
      },
      {
        type: 'hero',
        label: paid ? 'TOTAL KELUAR DARI REKENING' : 'RENCANA KELUAR DARI REKENING',
        value: v.amount + fee,
        // Ada biaya admin: pecah total supaya jumlah yang diterima penerima tetap terbaca.
        rows: fee > 0 ? [['Ditransfer ke penerima', v.amount], ['Biaya admin bank', fee]] : [['Tanpa biaya admin bank', null]],
        rightLabel: 'DIBAYARKAN DARI',
        rightValue: sourceLabel || v.source || 'Belum dicatat',
      },
      {
        type: 'cards',
        cards: [
          {
            title: 'INFORMASI TRANSFER',
            span: 24,
            cols: 2,
            fill: 'panel',
            fields: [
              field('Tanggal dibayar', paid && v.paidAt ? formatDate(v.paidAt) : 'Belum dibayar'),
              field('Dibayar oleh', paidName || 'Belum dicatat', paidRole),
              field('No. referensi transfer', v.payRef || 'Belum dicatat'),
              field('Bukti transfer', proofs.length ? `${proofs.length} file terlampir` : 'Belum dilampirkan', firstProof ?? ''),
              field(
                'Jurnal kas keluar',
                v.journalPostedAt ? `Diposting ${formatDate(v.journalPostedAt)}` : 'Belum diposting',
                v.journalPostedAt && journalName ? `oleh ${journalName}${journalRole ? ` - ${journalRole}` : ''}` : '',
              ),
              { label: 'Catatan', value: v.note || '-', tone: v.note ? undefined : 'muted' },
            ],
          },
        ],
      },
      signatures(
        [
          stampColumn('DITERBITKAN', issued, { name: 'Belum tercatat', role: personTitle('finance') }),
          stampColumn('DISETUJUI 1', approvalStamp(v, 'cfo'), { name: 'Belum tercatat', role: personTitle('cfo') }),
          stampColumn('DISETUJUI 2', approvalStamp(v, 'bm'), { name: 'Belum tercatat', role: personTitle('bm') }),
        ],
        'Tanda tangan dokumen',
      ),
    ],
  };
}

// ============================================================================================
// Satu dokumen
// ============================================================================================
function expenseSignatures(exp) {
  // Pengajuan terakhir (bukan pengajuan pembatalan) dan verifikasi Building Manager.
  const log = [...(exp.log ?? [])].reverse();
  const ajukan = log.find((e) => e.action === 'ajukan' && e.note !== 'Pembatalan diajukan' && !e.reason);
  const verif = exp.stage === 'dibukukan' ? log.find((e) => e.action === 'verifikasi') : null;
  const [pengaju, jabatan] = String(exp.createdBy ?? '').split(' · ');
  return [
    stampColumn('DIAJUKAN OLEH', ajukan && { verb: 'Diajukan', by: ajukan.by, at: ajukan.at }, { name: pengaju ?? '', role: jabatan ?? '' }),
    stampColumn('DIVERIFIKASI OLEH', verif && { verb: 'Diverifikasi', by: verif.by, at: verif.at }, { name: '', role: personTitle('bm') }),
  ];
}

function expenseDoc(exp, { vendor, shown, gross, status, pphLabel, taxLabel: lineTax, taxFiles, proofFiles }) {
  // Gunakan nilai di detail juga untuk pengajuan yang belum dibukukan.
  const taxes = (effect) => shown.taxRows?.filter((t) => t.effect === effect)
    .map((t) => [taxLabel(t), effect === 'deduct' ? -t.amount : t.amount]);
  return {
    title: 'PENGAJUAN BIAYA', subtitle: 'Biaya operasional', sheet: 'Biaya', number: exp.number, filename: fileName(exp.number),
    blocks: [
      {
        type: 'strip',
        cells: [
          { label: 'TANGGAL TAGIHAN', value: formatDate(exp.date) },
          { label: 'NO. TAGIHAN', value: exp.vendorNo || '-' },
          exp.paidDirect
            ? { label: 'DIBAYAR', value: formatDate(exp.paidDirect.date), sub: exp.paidDirect.source }
            : { label: 'JATUH TEMPO', value: exp.dueDate ? formatDate(exp.dueDate) : '-' },
          { label: 'STATUS', value: label(EXPENSE_STATUS, status) },
        ],
      },
      {
        type: 'panels',
        panels: [
          {
            label: 'PENERIMA', title: vendor?.name || '-',
            rows: [['Rekening', vendor && bankLine(vendor)], ['NPWP', vendor?.npwp], ['Bukti', proofFiles.join(', ')]],
          },
          {
            label: 'KEPERLUAN', title: exp.note || `${exp.lines.length} baris tagihan`,
            rows: [['Departemen', exp.dept], ['No. faktur pajak', exp.taxNo], ['Berkas faktur pajak', taxFiles.join(', ')]],
          },
        ],
      },
      {
        type: 'table',
        cols: [
          NO, col('NAMA BIAYA', 6, { subLabel: 'KETERANGAN' }), col('AKUN BEBAN', 5),
          col('DPP', 4, { fmt: 'rp' }), col('PAJAK', 4), col('JUMLAH', 4, { fmt: 'rp', bold: true }),
        ],
        rows: exp.lines.map((line, i) => {
          const name = expenseLineName(line);
          const account = EXPENSE_ACCOUNTS.find((a) => a.value === line.account)?.label || line.account || 'Belum ditetapkan';
          return [i + 1, { v: name, sub: line.desc !== name ? line.desc : '' }, account, line.price, lineTax(line), lineGross(line)];
        }),
      },
      {
        type: 'totals',
        left: [{ label: 'TERBILANG', lines: [{ text: terbilang(shown.net), italic: true }] }],
        right: [
          ['Nilai sebelum pajak', shown.dpp],
          ...(taxes('add') ?? (shown.ppn ? [['PPN', shown.ppn]] : [])),
          ['Jumlah tagihan', gross],
          ...(taxes('deduct') ?? (shown.pph ? [[pphLabel + ' dipotong', -shown.pph]] : [])),
        ],
        band: ['Total pembayaran', shown.net],
      },
      signatures(expenseSignatures(exp)),
    ],
  };
}

export function docModel(kind, doc, pb, meta) {
  switch (kind) {
    case 'expense':
      return expenseDoc(doc, meta);
    case 'fppbj':
      return fppbjDoc(doc);
    case 'orders':
      return poDoc(doc, pb);
    case 'receipts':
      return receiptDoc(doc, pb);
    case 'bills':
      return invoiceDoc(doc, pb);
    case 'returns':
      return returnDoc(doc, pb);
    case 'payments':
      return prDoc(doc, pb, meta);
    case 'voucher':
      return voucherDoc(doc, pb);
    default:
      return null;
  }
}

// ============================================================================================
// Daftar dokumen (sesuai filter di layar)
// ============================================================================================
const LIST_TITLES = {
  fppbj: 'Permintaan Pembelian',
  orders: 'Pesanan Pembelian',
  receipts: 'Penerimaan Barang dan Jasa',
  bills: 'Tagihan Vendor',
  payments: 'Pembayaran Pembelian',
  returns: 'Retur Pembelian',
  expenses: 'Biaya',
};

// [label, lebar, fungsi nilai, jenis]. Jenis 'rp' dijumlahkan di baris total.
function listColumns(kind, pb) {
  const vendor = (id) => pb.vendorsById[id]?.name ?? '';
  const prices = !hidesPrices(pb.role);
  switch (kind) {
    case 'expenses':
      return [
        ['NO. BIAYA', 25, ({ exp }) => exp.number],
        ['TANGGAL', 16, ({ exp }) => day(exp.date), 'date'],
        ['PENERIMA', 29, ({ exp }) => vendor(exp.vendorId) || '-'],
        ['NAMA BIAYA', 32, ({ exp }) => names(exp.lines.map(expenseLineName))],
        ['TAG', 18, ({ exp }) => names(exp.tags ?? [])],
        ['NILAI TAGIHAN', 22, ({ gross }) => gross, 'rp'],
        ['SISA DIBAYAR', 22, ({ t }) => t.balance, 'rp'],
        ['JATUH TEMPO', 16, ({ exp }) => exp.paidDirect ? '' : day(exp.dueDate), 'date'],
        ['STATUS', 24, ({ status }) => label(EXPENSE_STATUS, status)],
      ];
    case 'fppbj':
      return [
        ['NOMOR', 24, (d) => d.number],
        ['TANGGAL', 13, (d) => day(d.date), 'date'],
        ['PEMINTA', 34, (d) => requesterOf(d)],
        ['KEPERLUAN', 44, (d) => d.purpose],
        ['DIBUTUHKAN', 13, (d) => day(d.neededBy), 'date'],
        ['JALUR', 16, (d) => (d.route ? routeLabel(d) : 'Belum dipilih')],
        ['STATUS', 24, (d) => label(FPPBJ_STATUS, fppbjStatus(d, pb.calc))],
      ];
    case 'orders':
      return [
        ['NOMOR', 24, (d) => d.number],
        ['TANGGAL', 13, (d) => day(d.date), 'date'],
        ['VENDOR', 34, (d) => vendor(d.vendorId)],
        ['PERKIRAAN TIBA', 15, (d) => day(d.expectedAt), 'date'],
        ['SYARAT PEMBAYARAN', 34, (d) => termParts(effectivePoTerm(d)).label],
        ['STATUS', 24, (d) => label(poStatusMap(d), poStatus(d, pb.calc))],
        ...(prices
          ? [
              ['NILAI', 19, (d) => poTotal(d), 'rp'],
              ['HUTANG KE VENDOR', 19, (d) => sum(pb.invoices.filter((i) => i.poId === d.id), (i) => invTotals(i, pb.calc).balance), 'rp'],
            ]
          : []),
      ];
    case 'receipts':
      return [
        ['NOMOR', 24, (d) => d.number],
        ['TANGGAL', 13, (d) => day(d.date), 'date'],
        ['VENDOR', 34, (d) => vendor(d.vendorId)],
        ['PO / SPK', 24, (d) => pb.posById[d.poId]?.number ?? ''],
        ['SURAT JALAN / BAPP', 24, (d) => d.doNumber ?? ''],
        ['JUMLAH DITERIMA', 26, (d) => receiptQuantity(d, pb.posById[d.poId])],
        ['STATUS', 24, (d) => label(RECEIPT_STATUS, receiptStatus(d, pb.invoices))],
      ];
    case 'bills':
      return [
        ['NOMOR', 24, (d) => d.number],
        ['TANGGAL', 13, (d) => day(d.date), 'date'],
        ['NO. INVOICE VENDOR', 30, (d) => d.vendorNo ?? ''],
        ['VENDOR', 34, (d) => vendor(d.vendorId)],
        ['JATUH TEMPO', 13, (d) => day(d.dueDate), 'date'],
        ['STATUS', 24, (d) => label(INV_STATUS, invStatus(d, invTotals(d, pb.calc)))],
        ['HUTANG', 19, (d) => invTotals(d, pb.calc).total, 'rp'],
        ['TERBAYAR', 19, (d) => invTotals(d, pb.calc).paid, 'rp'],
        ['SISA HUTANG', 19, (d) => invTotals(d, pb.calc).balance, 'rp'],
      ];
    case 'payments':
      return [
        ['NOMOR', 24, (d) => d.number],
        ['TANGGAL', 13, (d) => day(d.date), 'date'],
        ['PENERIMA', 34, (d) => names((d.vendorIds?.length ? d.vendorIds : [d.vendorId]).map(vendor))],
        ['JENIS', 24, (d) => (d.kind === 'refund' ? 'Refund kredit pelanggan' : d.kind === 'dp' ? 'Di muka' : 'Pelunasan')],
        ['JADWAL BAYAR', 14, (d) => day(d.scheduledPayDate), 'date'],
        ['STATUS', 24, (d) => label(PR_STATUS, d.status)],
        ['PAYMENT VOUCHER', 50, (d) => pb.vouchersOfPr(d.id).map((v) =>
          [v.number, vendor(v.vendorId) || vendor(d.vendorId), label(PV_STATUS, pvStatus(v)), rupiah(v.amount)]
            .filter(Boolean).join(' · ')).join('\n')],
        ['JUMLAH', 19, (d) => d.amount, 'rp'],
      ];
    case 'returns':
      return [
        ['NOMOR', 24, (d) => d.number],
        ['TANGGAL', 13, (d) => day(d.date), 'date'],
        ['VENDOR', 34, (d) => vendor(d.vendorId)],
        ['REFERENSI FAKTUR', 28, (d) => pb.invoicesById[d.invoiceId]?.number ?? ''],
        ['ALASAN', 34, (d) => d.reason ?? ''],
        ['PENYELESAIAN', 24, (d) => SETTLEMENT_LABEL[d.settlement] ?? ''],
        ['STATUS', 20, (d) => label(RETURN_STATUS, returnState(d, pb.calc))],
        ['NILAI RETUR', 19, (d) => returnGross(d, pb.invoices), 'rp'],
      ];
    default:
      return [];
  }
}

// Angka yang diringkas di pita atas daftar: [judul kolom, judul pita].
const HEADLINE = {
  orders: ['NILAI', 'TOTAL NILAI PESANAN'],
  bills: ['SISA HUTANG', 'TOTAL SISA HUTANG'],
  payments: ['JUMLAH', 'TOTAL PENGAJUAN'],
  returns: ['NILAI RETUR', 'TOTAL NILAI RETUR'],
  expenses: ['SISA DIBAYAR', 'TOTAL SISA DIBAYAR'],
};

export function listModel(kind, docs, pb) {
  const title = LIST_TITLES[kind];
  const columns = listColumns(kind, pb);
  if (!title || !columns.length) return null;
  const rows = docs.map((d) => columns.map(([, , get]) => get(d)));
  const hasMoney = columns.some((c) => c[3] === 'rp');
  const totals = columns.map((c, i) => (c[3] === 'rp' ? sum(rows, (r) => Number(r[i]) || 0) : ''));
  const [headCol, headTitle] = HEADLINE[kind] ?? [];
  const headAt = columns.findIndex((c) => c[0] === headCol);
  let foot = hasMoney ? [totals.map((v, i) => (i === 0 ? `Total ${docs.length} dokumen` : v))] : [];
  if (kind === 'payments') {
    const paid = sum(docs, (pr) => {
      const vouchers = pb.vouchersOfPr(pr.id);
      if (!vouchers.length && pr.status === 'dibayar') return pr.amount;
      return sum(vouchers.filter(pvPaid), (v) => v.amount);
    });
    const rejected = sum(docs.filter((pr) => pr.status === 'ditolak'), (pr) => pr.amount);
    const requested = totals[headAt];
    const summary = (title, amount) => columns.map((_, i) => i === 0 ? title : i === headAt ? amount : '');
    foot = [
      summary('Total pengajuan', requested),
      summary('Sudah dibayar', paid),
      summary('Belum dibayar', requested - paid - rejected),
      ...(rejected ? [summary('Pengajuan ditolak', rejected)] : []),
    ];
  }

  const documents = kind === 'expenses' ? docs.map(({ exp }) => exp) : docs;
  return documentListModel({ title, docs: documents, columns, rows, foot, headAt, headTitle, totals });
}

export function documentListModel({ title, docs, columns, rows, foot, headAt, headTitle, totals }) {
  const dates = docs.map((d) => day(d.date)).filter(Boolean).sort();
  const exportedAt = exportDate();
  return {
    title: `DAFTAR ${title.toUpperCase()}`,
    sheet: title,
    number: `${docs.length} dokumen sesuai filter`,
    footerRight: title,
    exportedAt,
    filename: `${fileName(title)}-${exportedAt}`,
    orientation: 'landscape',
    widths: columns.map(([, w]) => w),
    blocks: [
      {
        type: 'strip',
        cells: [
          { label: 'JUMLAH DOKUMEN', value: `${docs.length} dokumen` },
          {
            label: 'PERIODE DOKUMEN',
            value: dates.length ? (dates[0] === dates.at(-1) ? formatDate(dates[0]) : `${formatDate(dates[0])} - ${formatDate(dates.at(-1))}`) : '-',
          },
          ...(headAt >= 0 ? [{ label: headTitle, value: rupiah(totals[headAt]) }] : []),
          { label: 'DIEKSPOR PADA', value: formatDate(exportedAt) },
        ],
      },
      {
        type: 'table',
        head: 'fill',
        cols: columns.map(([text, , , fmt], i) => col(text, 1, { fmt, bold: i === 0 })),
        rows,
        foot,
      },
    ],
  };
}
