// Data contoh ditulis seolah hari ini 4 Nov 2026. Saat aplikasi dibuka, tanggalnya digeser per bulan
// ke bulan berjalan supaya daftar "Bulan ini" selalu berisi: tanggal, nomor dokumen (/2026/11/ dan
// /202611/), serta teks periode ("Oktober 2026"). Isi berkas data contohnya sendiri tidak berubah.
import { TODAY } from './today.js';
import { siteKey } from './site.js';

const WRITTEN_ON = '2026-11-04';
const ANCHOR_KEY = siteKey('proapps.contoh.v1');
const LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const SHORT = LONG.map((m) => (m === 'Agustus' ? 'Agu' : m.slice(0, 3)));
const MONTH_TEXT = new RegExp(`\\b(?:(\\d{1,2}) )?(?:(${LONG.join('|')})(?: (20\\d{2}))?|(${SHORT.join('|')}) (20\\d{2}))\\b`, 'g');

const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const indexOf = (d) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1;

/** Data contoh dengan "hari ini" = `today`. Id tidak ikut berubah, jadi tautan antardokumen tetap. */
export function shiftSample(value, today = TODAY) {
  const by = indexOf(today) - indexOf(WRITTEN_ON);
  const month = (y, m) => {
    const i = Number(y) * 12 + Number(m) - 1 + by;
    return [Math.floor(i / 12), (i % 12) + 1];
  };
  const day = (y, m, d) => {
    const [ny, nm] = month(y, m);
    // Akhir bulan tetap akhir bulan; tanggal yang tidak ada di bulan tujuan dipotong.
    const nd = Number(d) === lastDay(Number(y), Number(m)) ? lastDay(ny, nm) : Math.min(Number(d), lastDay(ny, nm));
    const next = `${ny}-${pad(nm)}-${pad(nd)}`;
    // Yang sudah terjadi tidak boleh jadi masa depan, misalnya saat hari ini baru tanggal 1.
    return `${y}-${m}-${d}` <= WRITTEN_ON && next > today ? today : next;
  };
  const text = (s) => {
    const iso = s.match(/^(\d{4})-(\d{2})(?:-(\d{2})(T.*)?)?$/);
    if (iso) {
      const [, y, m, d, time = ''] = iso;
      return d ? day(y, m, d) + time : month(y, m).map(pad).join('-');
    }
    return s
      .replace(/\/(20\d{2})\/(\d{2})\//g, (_, y, m) => `/${month(y, m).map(pad).join('/')}/`)
      .replace(/\/(20\d{2})(\d{2})\//g, (_, y, m) => `/${month(y, m).map(pad).join('')}/`)
      .replace(MONTH_TEXT, (_, d, long, longYear, short, shortYear) => {
        const names = long ? LONG : SHORT;
        const m = pad(names.indexOf(long ?? short) + 1);
        const y = longYear ?? shortYear;
        const [ny, nm, nd] = d ? day(y ?? WRITTEN_ON.slice(0, 4), m, pad(d)).split('-') : month(y ?? WRITTEN_ON.slice(0, 4), m);
        return `${d ? `${Number(nd)} ` : ''}${names[Number(nm) - 1]}${y ? ` ${ny}` : ''}`;
      });
  };
  const walk = (v) => {
    if (typeof v === 'string') return text(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return by ? walk(value) : value;
}

/** Hanya dokumen bertanggal mulai `from`; saldo awal dan data lama tetap di tanggalnya. */
export const shiftSince = (list, from, dateOf = (d) => d.date) => (today = TODAY) =>
  list.map((d) => (dateOf(d) >= from ? shiftSample(d, today) : d));

// --- Data contoh yang sudah tersimpan di browser ----------------------------------------------
// Yang diingat adalah hari terakhir data contoh digeser, untuk mengenali dokumen contoh yang belum
// diubah pengguna. Tanpa catatan berarti tersimpan sebelum fitur ini ada.
const readAnchor = () => {
  try {
    const saved = localStorage.getItem(ANCHOR_KEY);
    return /^\d{4}-\d{2}-\d{2}$/.test(saved ?? '') ? saved : WRITTEN_ON;
  } catch {
    return WRITTEN_ON;
  }
};
export const sampleAnchor = readAnchor();
export const saveSampleAnchor = () => {
  try {
    localStorage.setItem(ANCHOR_KEY, TODAY);
  } catch {
    /* penyimpanan penuh / diblokir: abaikan */
  }
};

const sorted = (_, v) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v;
const same = (a, b) => JSON.stringify(a, sorted) === JSON.stringify(b, sorted);
const strings = (v, out = []) => {
  if (typeof v === 'string') out.push(v);
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out));
  return out;
};
const repeats = (list) => list.length - new Set(list.map((d) => d.number ?? d.no ?? d.id)).size;

/**
 * Geser dokumen contoh yang tersimpan. `samples(today)` memberi koleksi contoh { kunci: [dokumen] }.
 * Dokumen yang saling merujuk (permintaan → pesanan → faktur → pembayaran) diperlakukan sebagai satu
 * rangkaian: bila satu saja dibuat atau diubah pengguna, seluruh rangkaiannya dibiarkan. `linkOf`
 * menambah ikatan di luar id, misalnya mutasi stok barang yang sama.
 */
export function moveSaved(saved, samples, linkOf) {
  if (sampleAnchor === TODAY) return saved;
  const before = samples(sampleAnchor);
  const after = samples(TODAY);
  const keys = Object.keys(before).filter((k) => Array.isArray(saved[k]));
  const docs = new Map(keys.flatMap((k) => saved[k].map((d) => [d.id, d])));

  const parent = new Map([...docs.keys()].map((id) => [id, id]));
  const root = (id) => {
    let r = id;
    while (parent.get(r) !== r) r = parent.get(r);
    parent.set(id, r);
    return r;
  };
  for (const [id, d] of docs) for (const s of strings(d)) if (docs.has(s)) parent.set(root(s), root(id));
  for (const [id, d] of docs) {
    const link = linkOf?.(d) && `ikatan:${linkOf(d)}`;
    if (!link) continue;
    if (!parent.has(link)) parent.set(link, link);
    parent.set(root(link), root(id));
  }

  const touched = new Set();
  for (const k of keys) {
    const old = new Map(before[k].map((d) => [d.id, d]));
    for (const d of saved[k]) if (!old.has(d.id) || !same(d, old.get(d.id))) touched.add(root(d.id));
  }
  const moved = Object.fromEntries(keys.map((k) => {
    const next = new Map(after[k].map((d) => [d.id, d]));
    return [k, saved[k].map((d) => (touched.has(root(d.id)) ? d : next.get(d.id) ?? d))];
  }));
  // Nomor contoh yang digeser tidak boleh menabrak nomor yang sudah dipakai pengguna.
  return keys.some((k) => repeats(moved[k]) > repeats(saved[k])) ? saved : { ...saved, ...moved };
}
