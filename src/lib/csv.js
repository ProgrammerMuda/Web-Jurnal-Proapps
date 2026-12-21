// Isi sel CSV yang aman dibuka di Excel dan Google Sheets; dipakai ekspor Pembelian dan laporan
// umur piutang/hutang.
//
// Nomor panjang (rekening) dan nomor berawalan nol dipaksa jadi teks supaya Excel tidak mengubahnya
// jadi 1,23E+12 atau membuang nol di depan. Teks berawalan = + @ - diberi apostrof (cegah rumus),
// kecuali tanda hubung tunggal yang dipakai sebagai isian kosong. Angka tetap angka, dibulatkan ke sen.
export const csvText = (s) => {
  if (/^\d+$/.test(s) && (s[0] === '0' || s.length >= 11)) return `="${s}"`;
  return /^\s*[=+@-]/.test(s) && s.trim() !== '-' ? `'${s}` : s;
};

export const csvValue = (v) =>
  typeof v === 'number' ? Math.round(v * 100) / 100 : v == null ? '' : csvText(String(v));
