// Hitungan aset tetap: jadwal penyusutan, keadaan aset, dan jurnalnya.
//
// Jurnal tidak disimpan: dihitung ulang dari data aset dan berita acara, sama seperti modul lain
// di prototipe. Karena itu aturan tanggalnya dijaga di sini: tidak ada jurnal yang jatuh ke
// periode yang sudah ditutup kecuali memang dibuat waktu periode itu masih terbuka.
import {
  accountName,
  addYm,
  BA_TYPES,
  FIRST_OPEN,
  LAST_RUN,
  monthEnd,
  monthLabel,
  resultAccountOf,
  ym,
  ymDiff,
} from './data.js';

const L = (code, debit, credit, memo) => ({ code, name: accountName(code), debit: Math.round(debit || 0), credit: Math.round(credit || 0), memo });
const maxDate = (a, b) => (a > b ? a : b);

// Tanggal jurnal untuk tindakan yang dilakukan pada `actionDate` atas kejadian bertanggal `date`.
// Tindakan lama (sebelum tutup buku) memang tercatat di periodenya; tindakan baru tidak boleh
// menulis ke periode yang sudah ditutup, jadi tanggalnya maju ke hari pertama yang masih terbuka.
export const openDate = (date, actionDate) => (actionDate < FIRST_OPEN ? date : maxDate(date, FIRST_OPEN));

// Jadwal penyusutan bulanan dari bulan pertama yang dicatat sampai nilai sisa tercapai.
// Rupiah dibulatkan; selisih pembulatan masuk bulan terakhir supaya totalnya pas.
export function schedule(asset) {
  const d = asset.dep;
  // Tanpa bulan mulai (tanggal perolehan belum diisi) jadwalnya belum bisa dihitung.
  if (!d || d.method === 'tidak' || !(asset.cost > 0) || !(d.life > 0) || !d.start) return [];
  const residual = Number(d.residual) || 0;
  const prior = Number(d.prior) || 0;
  const life = d.life * 12;
  let first = d.start;
  let remaining = life;
  if (d.recordDate && prior > 0) {
    const rec = ym(d.recordDate);
    const elapsed = Math.max(0, ymDiff(d.start, rec));
    remaining = life - elapsed;
    first = rec > d.start ? rec : d.start;
  }
  let nbv = asset.cost - prior;
  if (remaining <= 0 || nbv <= residual) return [];
  const depreciable = nbv - residual;
  const straight = Math.floor(depreciable / remaining);
  const rate = 2 / d.life / 12;
  const rows = [];
  let accum = prior;
  for (let i = 0; i < remaining; i += 1) {
    const left = remaining - i;
    let amount;
    if (left === 1) amount = nbv - residual;
    else if (d.method === 'saldo_menurun') amount = Math.round(Math.max(nbv * rate, (nbv - residual) / left));
    else amount = straight;
    amount = Math.min(amount, nbv - residual);
    if (amount <= 0) break;
    nbv -= amount;
    accum += amount;
    rows.push({ ym: addYm(first, i), amount, accum, nbv });
  }
  return rows;
}

export const monthlyAmount = (asset) => schedule(asset)[0]?.amount ?? 0;

// Ringkasan per tahun untuk tabel "Jadwal penyusutan".
export function yearly(asset) {
  const out = [];
  for (const r of schedule(asset)) {
    const y = r.ym.slice(0, 4);
    const last = out[out.length - 1];
    if (last?.year === y) {
      last.amount += r.amount;
      last.months += 1;
      last.accum = r.accum;
      last.nbv = r.nbv;
    } else out.push({ year: y, amount: r.amount, months: 1, accum: r.accum, nbv: r.nbv });
  }
  return out;
}

export const basOf = (bas, assetId) => bas.filter((b) => b.assetId === assetId);
export const pendingBa = (bas, assetId) => bas.find((b) => b.assetId === assetId && b.status === 'diajukan');
export const disposalBa = (bas, assetId) => bas.find((b) => b.assetId === assetId && b.status === 'disetujui' && BA_TYPES[b.type]?.journal);

// Keadaan aset hari ini: berapa yang sudah disusutkan, nilai bukunya, dan statusnya.
export function assetState(asset, bas = []) {
  const sched = schedule(asset);
  const disposal = disposalBa(bas, asset.id);
  const active = !!asset.activatedAt;
  const through = disposal?.cutoff && disposal.cutoff < LAST_RUN ? disposal.cutoff : LAST_RUN;
  const posted = active ? sched.filter((r) => r.ym <= through) : [];
  const prior = Number(asset.dep?.prior) || 0;
  const accum = posted.length ? posted[posted.length - 1].accum : active ? prior : 0;
  const nbv = asset.cost - accum;
  const residual = Number(asset.dep?.residual) || 0;
  const last = sched[sched.length - 1];
  const finished = asset.dep?.method !== 'tidak' && (!last ? prior > 0 && nbv <= residual : last.ym <= through);
  const status = !active ? 'menunggu' : disposal ? 'dilepas' : finished ? 'lunas' : 'aktif';
  const left = sched.filter((r) => r.ym > through).length;
  return {
    status,
    schedule: sched,
    posted,
    accum,
    nbv,
    monthly: sched.find((r) => r.ym > through)?.amount ?? 0,
    endYm: last?.ym ?? null,
    monthsLeft: status === 'aktif' ? left : 0,
    pct: asset.cost ? Math.round((accum / asset.cost) * 100) : 0,
    pending: pendingBa(bas, asset.id),
    disposal,
    lastPosted: posted[posted.length - 1]?.ym ?? null,
  };
}

// Nilai pada saat pelepasan: akumulasi sampai bulan sebelum bulan jurnalnya.
export function disposalValues(asset, { journalDate, cutoff, proceeds = 0, type }) {
  const cut = cutoff ?? addYm(ym(journalDate), -1);
  const through = cut < LAST_RUN ? cut : LAST_RUN;
  const rows = schedule(asset).filter((r) => r.ym <= through);
  const accum = rows.length ? rows[rows.length - 1].accum : Number(asset.dep?.prior) || 0;
  const nbv = asset.cost - accum;
  const money = BA_TYPES[type]?.proceeds === 'none' ? 0 : Number(proceeds) || 0;
  return { accum, nbv, proceeds: money, result: money - nbv, cutoff: through };
}

export function disposalLines(asset, ba, v) {
  const lines = [];
  if (v.accum > 0) lines.push(L(asset.accounts.accum, v.accum, 0, 'Akumulasi penyusutan dihapus'));
  if (v.proceeds > 0) lines.push(L(ba.receiptAccount, v.proceeds, 0, BA_TYPES[ba.type].proceedsLabel ?? 'Uang diterima'));
  if (ba.type === 'hibah') {
    if (v.nbv > 0) lines.push(L(resultAccountOf(ba), v.nbv, 0, 'Nilai buku aset yang dihibahkan'));
  } else if (v.result < 0) lines.push(L(resultAccountOf(ba), -v.result, 0, 'Rugi pelepasan'));
  else if (v.result > 0) lines.push(L(resultAccountOf(ba), 0, v.result, 'Laba pelepasan'));
  lines.push(L(asset.accounts.asset, 0, asset.cost, 'Nilai perolehan dikeluarkan'));
  return lines;
}

export function acquisitionLines(asset) {
  const prior = Number(asset.dep?.prior) || 0;
  const lines = [L(asset.accounts.asset, asset.cost, 0, 'Nilai perolehan')];
  if (prior > 0) lines.push(L(asset.accounts.accum, 0, prior, 'Akumulasi sebelum dicatat'));
  lines.push(L(asset.accounts.offset, 0, asset.cost - prior, asset.source === 'saldo_awal' ? 'Saldo awal' : 'Sumber dana'));
  return lines;
}

// Semua jurnal satu aset, urut tanggal.
export function assetJournals(asset, bas = []) {
  if (!asset.activatedAt || !asset.accounts) return [];
  const st = assetState(asset, bas);
  const out = [];
  // Nilai aset dari migrasi dibukukan lewat Saldo Awal (SaldoAwal/migrated.js), bukan per aset.
  if (asset.source !== 'pembelian' && !asset.migration) {
    const date = asset.source === 'saldo_awal' ? asset.dep.recordDate : openDate(asset.acqDate, asset.activatedAt);
    out.push({
      id: `as-acq-${asset.id}`,
      kind: 'perolehan',
      date,
      title: asset.source === 'saldo_awal' ? `Saldo awal aset ${asset.code}` : `Perolehan aset ${asset.code}`,
      ref: asset.code,
      lines: acquisitionLines(asset),
    });
  }
  // Bulan yang berakhir sebelum aset diaktifkan dibukukan sekaligus sebagai penyusutan susulan
  // pada tanggal aktivasi, bukan ditulis mundur ke bulan-bulan yang sudah lewat.
  const late = st.posted.filter((r) => monthEnd(r.ym) < asset.activatedAt);
  const onTime = st.posted.filter((r) => monthEnd(r.ym) >= asset.activatedAt);
  if (late.length) {
    const amount = late.reduce((n, r) => n + r.amount, 0);
    out.push({
      id: `as-dep-${asset.id}-susulan`,
      kind: 'penyusutan',
      date: openDate(asset.activatedAt, asset.activatedAt),
      title: `Penyusutan susulan ${asset.code} · ${monthLabel(late[0].ym)} s.d. ${monthLabel(late[late.length - 1].ym)}`,
      ref: asset.code,
      lines: [L(asset.accounts.expense, amount, 0, `${late.length} bulan`), L(asset.accounts.accum, 0, amount)],
    });
  }
  for (const r of onTime) {
    out.push({
      id: `as-dep-${asset.id}-${r.ym}`,
      kind: 'penyusutan',
      date: monthEnd(r.ym),
      title: `Penyusutan ${asset.code} · ${monthLabel(r.ym)}`,
      ref: asset.code,
      lines: [L(asset.accounts.expense, r.amount, 0), L(asset.accounts.accum, 0, r.amount)],
    });
  }
  const ba = st.disposal;
  if (ba) {
    const v = disposalValues(asset, ba);
    out.push({
      id: `as-ba-${ba.id}`,
      kind: 'pelepasan',
      date: ba.journalDate,
      title: `${BA_TYPES[ba.type].label} · ${asset.code}`,
      ref: ba.number,
      baId: ba.id,
      lines: disposalLines(asset, ba, v),
    });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export const journalTotal = (lines) => lines.reduce((n, l) => n + l.debit, 0);

// Untuk buku besar (LaporanKeuangan/ledger.js).
export function asetLedger({ assets = [], bas = [] } = {}, href) {
  return assets.flatMap((a) =>
    assetJournals(a, bas).map((j) => ({
      id: j.id,
      ...(a.source === 'saldo_awal' && j.kind === 'perolehan' ? { opening: true } : {}),
      module: 'Aset Tetap',
      tags: a.tag ? [a.tag] : [],
      date: j.date,
      title: j.title,
      ref: j.ref,
      href: href(j.baId ? { name: 'ba', id: j.baId } : { name: 'detail', id: a.id }),
      lines: j.lines,
    })),
  );
}
