// Tanggal "hari ini" untuk seluruh aplikasi: tanggal sebenarnya (WIB), dan ikut berganti saat hari
// berganti walau halamannya dibiarkan terbuka.
//
// TODAY diimpor langsung dan selalu berisi nilai terbaru. Yang perlu perhatian hanya dua hal:
//   - konstanta di luar fungsi yang dihitung dari TODAY: bungkus dengan everyDay()
//   - useMemo yang isinya bergantung pada TODAY: pakai useToday() sebagai salah satu dependensinya
import { useSyncExternalStore } from 'react';

const CHECK_EVERY = 30_000;
// sv-SE menulis tanggal sebagai YYYY-MM-DD dan jam sebagai HH:mm:ss.
const TIME_ZONE = 'Asia/Jakarta';
const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE });
const timeFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE, timeStyle: 'medium' });

export let TODAY = dateFormat.format(new Date());

/** Waktu sekarang menurut jam WIB, mis. "2026-11-04T09:30:15". */
export const nowLocal = () => {
  const now = new Date();
  return `${dateFormat.format(now)}T${timeFormat.format(now)}`;
};

const derived = [];
const listeners = new Set();

/** Jalankan sekarang, lalu setiap kali hari berganti, sebelum tampilan digambar ulang. */
export function everyDay(fn) {
  derived.push(fn);
  fn();
}

function refresh() {
  const next = dateFormat.format(new Date());
  if (next === TODAY) return;
  TODAY = next;
  derived.forEach((fn) => fn());
  listeners.forEach((fn) => fn());
}

if (typeof window !== 'undefined') {
  setInterval(refresh, CHECK_EVERY);
  // Laptop yang baru dibuka dari tidur: jangan menunggu pengecekan berikutnya.
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', refresh);
}

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const current = () => TODAY;
/** Tanggal hari ini untuk komponen; komponennya digambar ulang saat hari berganti. */
export const useToday = () => useSyncExternalStore(subscribe, current);

/** Contoh tanggal di template impor (DD/MM/YYYY), dihitung dari hari ini supaya selalu wajar. */
export const exampleDate = (days = 0) =>
  new Date(Date.parse(`${TODAY}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10).split('-').reverse().join('/');
