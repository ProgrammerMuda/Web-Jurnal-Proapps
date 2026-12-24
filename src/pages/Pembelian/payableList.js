import { BUCKETS } from '@/lib/aging.js';
import { TODAY } from './data.js';
import { documentListModel } from './purchaseDocs.js';
import { formatDate, vendorCredit } from './utils.js';

export function paymentState(t) {
  if (t.free <= 0) return 'Sudah diajukan';
  return t.free < t.balance ? 'Sebagian diajukan' : 'Belum diajukan';
}

export function releaseInfo(rt) {
  const released = rt.balance <= 0;
  const ready = rt.maintenanceEnd && rt.maintenanceEnd <= TODAY;
  const last = rt.releases.map(i => i.date).filter(Boolean).sort().at(-1);
  return {
    status: released ? 'Sudah dilepas' : !rt.billedAll ? 'Termin belum lengkap' : ready ? 'Bisa dilepas' : 'Masa pemeliharaan',
    color: released || !rt.billedAll ? 'gray' : ready ? 'green' : 'orange',
    date: released && last ? 'Dilepas ' + formatDate(last) : rt.maintenanceEnd ? 'Jadwal ' + formatDate(rt.maintenanceEnd) : 'Tanggal belum ditentukan',
  };
}

const money = (name, get) => [name, 23, get, 'rp'];
const views = {
  vendors: ['Hutang Usaha per Penerima', 'penerima', 'TOTAL'],
  invoices: ['Hutang Usaha per Faktur', 'faktur', 'SISA'],
  retention: ['Retensi Hutang Usaha', 'pesanan', 'SISA RETENSI'],
};

function payableColumns(tab, pb) {
  const vendor = id => pb.vendorsById[id]?.name ?? '-';
  const recipient = ['PENERIMA', 32, r => vendor(r.vendorId)];
  if (tab === 'vendors') return [
    recipient,
    ['FAKTUR', 12, r => r.count, 'qty'],
    ...BUCKETS.map(b => money(b.label.toUpperCase(), r => r.buckets[b.key])),
    money('TOTAL', r => r.total),
    money('KREDIT', r => vendorCredit(r.vendorId, pb)),
  ];
  if (tab === 'retention') return [
    ['PESANAN', 28, r => r.po.number],
    ['PENERIMA', 35, r => vendor(r.po.vendorId)],
    ['RETENSI', 18, r => r.rt.pct + '%'],
    money('DITAHAN', r => r.rt.held),
    money('DILEPAS', r => r.rt.released),
    money('SISA RETENSI', r => r.rt.balance),
    ['STATUS', 31, r => releaseInfo(r.rt).status],
    ['PELEPASAN', 34, r => releaseInfo(r.rt).date],
  ];
  return [
    ['NO. FAKTUR', 28, r => r.inv.number],
    ['NO. TAGIHAN', 27, r => r.inv.vendorNo || '-'],
    recipient,
    ['TANGGAL', 18, r => r.inv.date, 'date'],
    ['JATUH TEMPO', 18, r => r.inv.dueDate, 'date'],
    ['TELAT (HARI)', 19, r => Math.max(0, r.late), 'qty'],
    ['KELOMPOK UMUR', 28, r => BUCKETS.find(b => b.key === r.bucket)?.label],
    money('TOTAL', r => r.t.total),
    money('DIBAYAR', r => r.t.paid),
    money('SISA', r => r.t.balance),
    ['PEMBAYARAN', 38, r => paymentState(r.t)],
  ];
}

export function payableListModel(tab, docs, pb) {
  const [title, unit, headline] = views[tab];
  const columns = payableColumns(tab, pb);
  const rows = docs.map(doc => columns.map(([, , get]) => get(doc)));
  const totals = columns.map(([label, , , fmt], i) => fmt === 'rp' || label === 'FAKTUR'
    ? rows.reduce((sum, row) => sum + row[i], 0) : '');
  const model = documentListModel({
    title, docs, columns, rows, totals, foot: [['Total', ...totals.slice(1)]],
    headAt: columns.findIndex(([name]) => name === headline),
    headTitle: tab === 'retention' ? 'TOTAL SISA RETENSI' : 'TOTAL HUTANG',
  });
  model.number = `${docs.length} ${unit} sesuai filter`;
  const strip = model.blocks[0].cells;
  strip[0] = { label: 'JUMLAH ' + unit.toUpperCase(), value: `${docs.length} ${unit}` };
  strip[1] = { label: 'POSISI HUTANG', value: 'Per ' + formatDate(TODAY) };
  return { ...model, ...(tab === 'invoices' ? { numberWidth: 104, moneyWidth: 70 } : { moneyWidth: 82 }) };
}
