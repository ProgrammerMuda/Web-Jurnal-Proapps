import { TODAY } from '@/pages/Penjualan/data.js';

// Hari keterlambatan: positif = lewat jatuh tempo, nol/negatif = belum.
export const daysLate = (dueDate, asOf = TODAY) =>
  Math.round((new Date(`${asOf}T00:00:00Z`) - new Date(`${dueDate}T00:00:00Z`)) / 86400000);

// Lima kelompok umur, dipakai semua halaman (keputusan rancangan #1).
export const BUCKETS = [
  {
    key: 'current',
    label: 'Belum jatuh tempo',
    short: 'Belum JT',
    color: 'green.6',
    test: (d) => d <= 0,
  },
  { key: 'd30', label: '1–30 hari', short: '1–30', color: 'yellow.6', test: (d) => d <= 30 },
  { key: 'd60', label: '31–60 hari', short: '31–60', color: 'orange.6', test: (d) => d <= 60 },
  { key: 'd90', label: '61–90 hari', short: '61–90', color: 'red.5', test: (d) => d <= 90 },
  { key: 'old', label: '> 90 hari', short: '> 90', color: 'red.8', test: () => true },
];
export const bucketOf = (late) => BUCKETS.find((b) => b.test(late));
