// Data contoh dan fungsi murni Anggaran. Sengaja tanpa import supaya store.jsx bisa memuatnya
// tanpa ikut memuat buku besar (yang sebagian modulnya memakai store lagi).
export const zeros = () => Array(12).fill(0);
export const sum = (arr) => arr.reduce((n, v) => n + (Number(v) || 0), 0);

// Batas peringatan bawaan: beban yang sudah terpakai ≥ 90% dianggap "mendekati batas".
export const DEFAULT_THRESHOLD = 90;

// Sel yang berbeda antara dua susunan anggaran: [{ code, month, from, to }].
export function diffLines(from = {}, to = {}) {
  const out = [];
  const codes = [...new Set([...Object.keys(from), ...Object.keys(to)])];
  codes.forEach((code) => {
    const a = from[code] ?? zeros();
    const b = to[code] ?? zeros();
    for (let m = 0; m < 12; m += 1) {
      if (Math.round(a[m] || 0) !== Math.round(b[m] || 0)) out.push({ code, month: m, from: a[m] || 0, to: b[m] || 0, added: !from[code], removed: !to[code] });
    }
  });
  return out;
}

// Anggaran dimulai kosong: belum ada anggaran yang disusun atau disetujui. Revisi 1 lahir saat
// draf pertama disetujui.
export const budgetsSeed = [];
