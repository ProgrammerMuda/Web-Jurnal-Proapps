// Anggaran (budget) laba rugi per akun per bulan, dan pembandingnya dengan realisasi jurnal.
//
// Acuan perilaku: jurnal.proapps.id/budget-planning (dipelajari 3 Des 2026), dengan perbaikan
// dari sisi akuntansi:
//  1. Anggaran baru berlaku setelah disetujui (Accounting menyusun, Chief Finance lalu Building
//     Manager menyetujui). Revisi juga lewat persetujuan dan wajib beralasan.
//  2. Anggaran awal (versi pertama yang disetujui) disimpan terpisah, jadi revisi selalu bisa
//     dibandingkan dengan rencana semula.
//  3. Realisasi di akun laba rugi yang TIDAK dianggarkan tetap ditampilkan ("Di luar anggaran"),
//     supaya total laba rugi anggaran vs realisasi tidak bolong.
//  4. Disajikan dalam susunan laba rugi (pendapatan, HPP, beban, lain-lain, pajak) dengan
//     subtotal dan laba, untuk satu bulan, akumulasi s.d. bulan (YTD), atau setahun.
//
// Realisasi diambil dari buku besar bersama (ledger.js), jadi angkanya selalu sama dengan Laba
// Rugi dan Buku Besar. Anggaran tidak membuat jurnal.
import { accounts } from '@/pages/DaftarAkun/accounts.js';
import { accountsByCode, PL_CATS, PL_SECTIONS, INCOME_TAX_CODES } from '@/pages/LaporanKeuangan/ledger.js';
import { DEFAULT_THRESHOLD, diffLines, sum, zeros } from './seed.js';

export { DEFAULT_THRESHOLD, diffLines, sum, zeros };

export const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];


// --- Akun yang boleh dianggarkan ----------------------------------------------------------------
// Hanya akun laba rugi yang bisa dijurnal (akun daun, bukan induk), sama seperti di produksi.
const hasChildren = new Set(accounts.filter((a) => a.parent).map((a) => a.parent));
export const budgetableAccounts = accounts.filter((a) => PL_CATS.includes(a.category) && !hasChildren.has(a.code));

// Akun yang biasanya tidak direncanakan: akun koreksi/retur, hasil selisih atau kejadian tak
// terduga, pajak tangguhan (hitungan akhir tahun), dan akun yang sifatnya lebih ke neraca. Tetap
// bisa ditambahkan manual, tapi dipisah di pemilih akun dan tidak ikut "Isi dari realisasi".
// Realisasinya tetap tampil di "Di luar anggaran".
export const RARELY_BUDGETED = new Set([
  '4-30001', // Retur Penjualan
  '5-10003', // Diskon Pembelian
  '5-10004', // Retur Pembelian
  '8-10001', // Penyesuaian Persediaan
  '8-10004', // Beban Selisih Pembayaran
  '8-10005', // (Laba)/Rugi Pelepasan Aset Tetap
  '8-10006', // Beban Kehilangan Persediaan
  '6-60006', // Beban Kerusakan Persediaan
  '8-20003', // Beban Pajak Tangguhan
  '4-20012', // Pend. Dana Cadangan (umumnya utang dana cadangan P3SRS)
  '6-60004', // Beban Pengembalian Deposit (umumnya mengurangi utang deposit)
]);

// Seksi laba rugi untuk satu akun. Pajak penghasilan badan dipisah dari beban lain-lain,
// mengikuti Laba Rugi (PSAK 46).
export function sectionOf(code) {
  const a = accountsByCode[code];
  if (!a) return null;
  if (INCOME_TAX_CODES.includes(code)) return PL_SECTIONS.find((s) => s.key === 'pajak');
  return PL_SECTIONS.find((s) => !s.codes && s.cats.includes(a.category)) ?? null;
}
// Pendapatan bersaldo normal kredit: realisasi di atas anggaran = baik. Beban sebaliknya.
export const isIncome = (code) => sectionOf(code)?.normal === 'credit';

// --- Status alur --------------------------------------------------------------------------------
// Satu anggaran per tahun. `active` = angka yang berlaku (sudah disetujui) dan dipakai untuk
// pemantauan; `draft` = susunan / revisi yang sedang dikerjakan atau menunggu persetujuan.
export const APPROVAL_CHAIN = ['cfo', 'bm'];
export const EDITORS = ['accounting', 'superadmin'];
export const canEdit = (role) => EDITORS.includes(role);
export const DRAFT_STATUS = {
  draf: { label: 'Draf', color: 'gray' },
  diajukan: { label: 'Menunggu persetujuan', color: 'orange' },
  ditolak: { label: 'Dikembalikan', color: 'red' },
};

export function nextApprover(draft) {
  if (draft?.status !== 'diajukan') return null;
  return APPROVAL_CHAIN.find((r) => !draft.approvals?.[r]) ?? null;
}
export const canApprove = (role, draft) => {
  const next = nextApprover(draft);
  return !!next && (role === next || role === 'superadmin');
};

// Ringkasan status untuk badge di kepala halaman.
export function budgetStatus(b) {
  if (!b) return { key: 'kosong', label: 'Belum disusun', color: 'gray' };
  if (b.draft?.status === 'diajukan') {
    const next = nextApprover(b.draft);
    return { key: 'diajukan', label: b.active ? 'Revisi menunggu persetujuan' : 'Menunggu persetujuan', color: 'orange', next };
  }
  if (b.draft?.status === 'ditolak') return { key: 'ditolak', label: b.active ? 'Revisi dikembalikan' : 'Dikembalikan', color: 'red' };
  if (b.active) return { key: 'aktif', label: 'Berlaku', color: 'green' };
  return { key: 'draf', label: 'Draf', color: 'gray' };
}

// --- Realisasi ----------------------------------------------------------------------------------
// Realisasi per akun laba rugi per bulan, dengan tanda saldo normal seksinya (pendapatan =
// kredit − debit, beban = debit − kredit). Hanya jurnal di tahun yang diminta dan s.d. asOf.
export function actualsByMonth(ledger, year, asOf) {
  const out = {};
  const y = String(year);
  for (const e of ledger) {
    if (!e.date || e.date.slice(0, 4) !== y || (asOf && e.date > asOf)) continue;
    const m = Number(e.date.slice(5, 7)) - 1;
    for (const l of e.lines) {
      const s = sectionOf(l.code);
      if (!s) continue;
      const sign = s.normal === 'credit' ? 1 : -1;
      (out[l.code] ??= zeros())[m] += sign * (l.credit - l.debit);
    }
  }
  return out;
}

// Jurnal pembentuk realisasi satu akun di rentang bulan [m0, m1].
export function actualEntries(ledger, code, year, m0, m1, asOf) {
  const s = sectionOf(code);
  const sign = s?.normal === 'credit' ? 1 : -1;
  const out = [];
  for (const e of ledger) {
    if (!e.date || e.date.slice(0, 4) !== String(year) || (asOf && e.date > asOf)) continue;
    const m = Number(e.date.slice(5, 7)) - 1;
    if (m < m0 || m > m1) continue;
    e.lines.forEach((l) => {
      if (l.code === code) out.push({ entry: e, debit: l.debit, credit: l.credit, amount: sign * (l.credit - l.debit) });
    });
  }
  return out;
}

// --- Periode ------------------------------------------------------------------------------------
// mode: 'month' (satu bulan), 'range' (rentang), 'ytd' (Januari s.d. bulan), 'year' (setahun).
export function periodRange({ mode, month, start = 0 }) {
  if (mode === 'year') return [0, 11];
  if (mode === 'ytd') return [0, month];
  if (mode === 'range') return [Math.min(start, month), Math.max(start, month)];
  return [month, month];
}
export function periodLabel({ mode, month, start = 0 }, year) {
  if (mode === 'year') return `Setahun ${year}`;
  if (mode === 'ytd') return `Januari – ${MONTHS[month]} ${year}`;
  if (mode === 'range') return start === month ? `${MONTHS[start]} ${year}` : `${MONTHS[Math.min(start, month)]} – ${MONTHS[Math.max(start, month)]} ${year}`;
  return `${MONTHS[month]} ${year}`;
}
const slice = (arr, [a, b]) => sum((arr ?? []).slice(a, b + 1));

// --- Anggaran vs realisasi ----------------------------------------------------------------------
// Satu baris per akun: anggaran, realisasi, selisih baik/buruk, dan pemakaian, untuk periode
// terpilih. Disusun per seksi laba rugi dengan subtotal dan baris laba seperti laporan Laba Rugi.
export function compare({ lines = {}, original = null, actuals = {}, period, threshold = DEFAULT_THRESHOLD }) {
  const range = periodRange(period);
  const row = (code, { budgeted }) => {
    const plan = budgeted ? slice(lines[code], range) : 0;
    const actual = slice(actuals[code], range);
    const income = isIncome(code);
    const fav = income ? actual - plan : plan - actual;
    const use = plan > 0 ? (actual / plan) * 100 : null;
    let state = 'ok';
    if (!budgeted) state = Math.round(actual) !== 0 ? 'unbudgeted' : 'ok';
    else if (income) state = use != null && use < 100 ? 'under' : 'ok';
    else if (use == null ? actual > 0 : use > 100) state = 'over';
    else if (use >= threshold) state = 'near';
    return {
      code,
      name: accountsByCode[code]?.name ?? code,
      category: accountsByCode[code]?.category,
      income,
      budgeted,
      plan,
      actual,
      fav,
      use,
      state,
      original: original?.[code] ? slice(original[code], range) : budgeted && original ? 0 : null,
      monthsPlan: budgeted ? lines[code] : zeros(),
      monthsActual: actuals[code] ?? zeros(),
    };
  };

  const budgetedCodes = Object.keys(lines);
  const extraCodes = Object.keys(actuals).filter((c) => !lines[c] && Math.round(slice(actuals[c], range)) !== 0);
  const sections = PL_SECTIONS.map((s) => {
    const inSec = (c) => sectionOf(c)?.key === s.key;
    const rows = budgetedCodes.filter(inSec).map((c) => row(c, { budgeted: true })).sort((a, b) => a.code.localeCompare(b.code));
    const extra = extraCodes.filter(inSec).map((c) => row(c, { budgeted: false })).sort((a, b) => a.code.localeCompare(b.code));
    const all = [...rows, ...extra];
    const plan = sum(all.map((r) => r.plan));
    const actual = sum(all.map((r) => r.actual));
    return { ...s, rows, extra, plan, actual, fav: s.normal === 'credit' ? actual - plan : plan - actual };
  });
  const t = (k) => Object.fromEntries(sections.map((s) => [s.key, s[k]]));
  const results = (v) => {
    const labaKotor = v.pendapatan - v.hpp;
    const labaOperasional = labaKotor - v.beban;
    const labaSebelumPajak = labaOperasional + v.lainMasuk - v.lainKeluar;
    return { labaKotor, labaOperasional, labaSebelumPajak, labaBersih: labaSebelumPajak - v.pajak };
  };
  const plan = { ...t('plan'), ...results(t('plan')) };
  const actual = { ...t('actual'), ...results(t('actual')) };
  const allRows = sections.flatMap((s) => [...s.rows, ...s.extra]);
  return {
    range,
    sections,
    plan,
    actual,
    rows: allRows,
    attention: allRows.filter((r) => ['over', 'near', 'unbudgeted'].includes(r.state)),
  };
}

// Total per bulan (12 angka) untuk satu seksi, anggaran maupun realisasi. Dipakai grafik tren.
export function monthlyTotals(lines, actuals) {
  const by = (src, key) => {
    const out = zeros();
    Object.entries(src).forEach(([code, arr]) => {
      if (sectionOf(code)?.key !== key) return;
      arr.forEach((v, m) => { out[m] += v || 0; });
    });
    return out;
  };
  const net = (src) => {
    const g = (k) => by(src, k);
    const [p, h, b, lm, lk, pj] = ['pendapatan', 'hpp', 'beban', 'lainMasuk', 'lainKeluar', 'pajak'].map(g);
    return p.map((_, m) => p[m] - h[m] - b[m] + lm[m] - lk[m] - pj[m]);
  };
  const cost = (src) => {
    const [h, b, lk, pj] = ['hpp', 'beban', 'lainKeluar', 'pajak'].map((k) => by(src, k));
    return h.map((_, m) => h[m] + b[m] + lk[m] + pj[m]);
  };
  const income = (src) => {
    const [p, lm] = ['pendapatan', 'lainMasuk'].map((k) => by(src, k));
    return p.map((_, m) => p[m] + lm[m]);
  };
  return {
    pendapatan: { plan: income(lines), actual: income(actuals) },
    beban: { plan: cost(lines), actual: cost(actuals) },
    laba: { plan: net(lines), actual: net(actuals) },
  };
}

// --- Bantuan isian ------------------------------------------------------------------------------
// Bagi total setahun rata ke 12 bulan. Sisa pembulatan ditaruh di Desember supaya totalnya pas.
export function spreadEven(total) {
  const t = Math.max(0, Math.round(Number(total) || 0));
  const each = Math.floor(t / 12);
  const out = Array(12).fill(each);
  out[11] = t - each * 11;
  return out;
}
export const roundTo = (n, step = 1000) => Math.round(n / step) * step;


// --- Alur draf → persetujuan → berlaku -----------------------------------------------------------
// Semua fungsi murni: menerima anggaran satu tahun (atau null) dan mengembalikan versi barunya.
// Riwayat dicatat terbaru di atas. `rev` = nomor revisi yang sedang diproses.
const log = (b, item) => [item, ...(b?.history ?? [])];
const cleanLines = (lines) =>
  Object.fromEntries(Object.entries(lines).map(([c, arr]) => [c, arr.map((v) => Math.round(Number(v) || 0))]));

// Masalah yang menghalangi pengajuan. Simpan draf boleh walau belum lengkap, kecuali angka negatif.
export function draftProblems(b, lines, note, name = b?.draft?.name ?? b?.name ?? '') {
  const out = [];
  if (!name?.trim()) out.push('Nama anggaran wajib diisi.');
  const codes = Object.keys(lines);
  if (!codes.length) out.push('Tambahkan minimal satu akun.');
  if (codes.some((c) => lines[c].some((v) => Number(v) < 0))) out.push('Nilai anggaran tidak boleh negatif.');
  if (codes.length && codes.every((c) => sum(lines[c]) === 0)) out.push('Semua akun masih nol.');
  if (b?.active) {
    if (!diffLines(b.active, lines).length && name.trim() === b.name) out.push('Belum ada angka atau nama yang diubah dari anggaran yang berlaku.');
    if (!note?.trim()) out.push('Alasan revisi wajib diisi.');
  }
  return out;
}

export function saveDraft(b, { year, name, lines, note }, role, at) {
  const cleanName = String(name ?? b?.draft?.name ?? b?.name ?? `Anggaran ${year}`).trim();
  const base = b ?? { id: `bgt-${year}`, year, name: cleanName, threshold: DEFAULT_THRESHOLD, revision: 0, original: null, active: null, activeAt: null, history: [] };
  return { ...base, name: base.active ? base.name : cleanName, draft: { name: cleanName, lines: cleanLines(lines), note: note ?? '', status: 'draf', approvals: {}, by: role, at } };
}

export function submitDraft(b, role, at) {
  const rev = b.revision + 1;
  return {
    ...b,
    draft: { ...b.draft, status: 'diajukan', approvals: {}, by: role, at, rejectNote: null },
    history: log(b, { rev, kind: 'diajukan', at, by: role, note: b.draft.note, nameFrom: b.name, nameTo: b.draft.name ?? b.name, changes: diffLines(b.active ?? {}, b.draft.lines) }),
  };
}

export function approveDraft(b, role, at) {
  const step = nextApprover(b.draft);
  const approvals = { ...b.draft.approvals, [step]: { by: role, at } };
  const rev = b.revision + 1;
  const last = APPROVAL_CHAIN.every((r) => approvals[r]);
  if (!last) {
    return { ...b, draft: { ...b.draft, approvals }, history: log(b, { rev, kind: 'disetujui-sebagian', step, at, by: role, note: '', changes: [] }) };
  }
  // Persetujuan terakhir: draf jadi anggaran yang berlaku. Versi pertama disimpan sebagai
  // anggaran awal dan tidak pernah ditimpa revisi.
  return {
    ...b,
    name: b.draft.name ?? b.name,
    revision: rev,
    original: b.original ?? b.draft.lines,
    active: b.draft.lines,
    activeAt: at,
    draft: null,
    history: log(b, { rev, kind: 'disetujui', step, at, by: role, note: b.draft.note, nameFrom: b.name, nameTo: b.draft.name ?? b.name, changes: diffLines(b.active ?? {}, b.draft.lines) }),
  };
}

export function rejectDraft(b, role, at, reason) {
  const rev = b.revision + 1;
  return {
    ...b,
    draft: { ...b.draft, status: 'ditolak', rejectNote: reason, rejectedBy: role, rejectedAt: at },
    history: log(b, { rev, kind: 'dikembalikan', at, by: role, note: reason, changes: [] }),
  };
}

export const discardDraft = (b) => (b.active ? { ...b, draft: null } : null);

// Ringkas perubahan per akun (setahun): sebelum, sesudah, bulan yang berubah.
export function changesByAccount(changes) {
  const map = new Map();
  changes.forEach((c) => {
    const r = map.get(c.code) ?? { code: c.code, name: accountsByCode[c.code]?.name ?? c.code, from: 0, to: 0, months: [], added: false, removed: false };
    r.from += c.from;
    r.to += c.to;
    r.months.push(c.month);
    r.added ||= c.added;
    r.removed ||= c.removed;
    map.set(c.code, r);
  });
  return [...map.values()].sort((a, b) => a.code.localeCompare(b.code));
}
