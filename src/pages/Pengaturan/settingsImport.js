// Aturan impor Excel untuk Syarat Pembayaran, Metode Pembayaran, Parameter Pajak, dan Penomoran
// Dokumen. Kolom dan batas nilainya mengikuti form tambah di halaman masing-masing.
import { checkCells, importTemplate, uniqueChecker } from '@/lib/importSheet.js';
import { DOC_TYPES } from '@/lib/documentNumber.js';
import { periodOptions } from '@/pages/Pembelian/data.js';
import { ADVANCE, DUE_FROM, dueFromLabel, SCOPE, SPLIT } from '@/pages/Pembelian/paymentTerms.js';
import { rupiah } from '@/pages/Penjualan/utils.js';
import { CREDIT_METHOD, MAX_FEE, sameName } from './transactionMaster.js';

const YA_TIDAK = ['Ya', 'Tidak'];
const labels = (options) => options.map((o) => o.label);
const valueOf = (options, label) => options.find((o) => o.label === label)?.value ?? null;
const labelOf = (options, value) => options.find((o) => o.value === value)?.label;
const idn = (n) => n.toLocaleString('id-ID', { maximumFractionDigits: 4 });
const unikRule = (max) => `Maksimal ${max} karakter. Harus unik di aplikasi dan di file; huruf besar dan kecil dianggap sama.`;

// Kolom angka selain rupiah: { min, max, decimals, percent }. Nilainya jadi angka, atau null bila kosong.
function readNumbers(fields, values, errors) {
  for (const { key, label, number: r } of fields) {
    if (!r) continue;
    const raw = values[key];
    values[key] = null;
    if (raw === '') continue;
    const text = r.percent ? raw.replace(/\s*%$/, '') : raw;
    const n = /^-?\d+([.,]\d+)?$/.test(text) ? Number(text.replace(',', '.')) : NaN;
    const scale = 10 ** (r.decimals ?? 0);
    if (Number.isNaN(n)) errors.push(`${label} "${raw}" bukan angka`);
    else if (n < r.min || n > r.max) errors.push(`${label} harus antara ${idn(r.min)} dan ${idn(r.max)}${r.percent ? '%' : ''}`);
    else if (Math.abs(n * scale - Math.round(n * scale)) > 1e-6) errors.push(`${label} ${r.decimals ? `maksimal ${r.decimals} angka di belakang koma` : 'harus bilangan bulat'}`);
    else values[key] = n;
  }
}

function settingImport({ noun, heading, title, sheet, file, fields, notes, examples, start, build, columns }) {
  return {
    noun,
    title: `Impor ${title}`,
    file,
    fields,
    template: () =>
      importTemplate({
        noun: heading,
        title: `Template impor ${noun}`,
        sheet,
        intro: `Isi mulai baris 6. Kolom (*) wajib. Satu baris = satu ${noun} baru. Lihat lembar petunjuk untuk aturan tiap kolom.`,
        fields,
        notes,
        examples,
      }),
    check(rows) {
      const rule = start();
      return rows.map(({ n, cells }) => {
        const { values, errors } = checkCells(cells, fields);
        readNumbers(fields, values, errors);
        errors.push(...rule(values, n, (key) => cells[key] !== '').filter(Boolean));
        return { n, values, errors };
      });
    },
    build: (items) => items.map(({ values }) => ({ id: crypto.randomUUID(), ...build(values) })),
    columns,
  };
}

// ---------------------------------------------------------------------------
// Syarat pembayaran
// ---------------------------------------------------------------------------

const TERM = 'INFORMASI SYARAT';
const TAGIH = 'PENAGIHAN';
const MUKA = 'UANG MUKA & RETENSI';
const TEMPO = 'JATUH TEMPO';
const [ONCE, STAGED, REPEAT] = ['none', 'terms', 'periods'].map((v) => labelOf(SPLIT, v));
const [NO_ADVANCE, PARTIAL, FULL] = ['none', 'partial', 'full'].map((v) => labelOf(ADVANCE, v));
const [GOODS, SERVICE] = ['barang', 'jasa'].map((v) => labelOf(SCOPE, v));

const termFieldsList = [
  { key: 'label', label: 'Nama Termin', group: TERM, width: 32, required: true, max: 100, rule: unikRule(100), example: 'Cicilan 6x' },
  { key: 'scope', label: 'Berlaku Untuk', group: TERM, width: 20, required: true, options: labels(SCOPE), rule: 'Barang memakai PO, jasa memakai SPK.', example: SERVICE },
  { key: 'hint', label: 'Keterangan', group: TERM, width: 36, max: 255, rule: 'Keterangan singkat.', example: 'Dibayar sesuai progres' },
  { key: 'example', label: 'Contoh Pemakaian', group: TERM, width: 34, max: 255, rule: 'Kapan syarat ini dipakai.', example: 'Pengadaan dan instalasi AC' },
  { key: 'split', label: 'Cara Penagihan', group: TAGIH, width: 24, required: true, options: labels(SPLIT), rule: `${REPEAT} tidak berlaku untuk ${GOODS}.`, example: STAGED },
  { key: 'goodsTerms', label: 'Jumlah Termin Barang', group: TAGIH, width: 20, number: { min: 2, max: 24 }, rule: `2 sampai 24. Wajib bila ${STAGED} dan berlaku untuk barang.`, example: '3' },
  { key: 'terms', label: 'Jumlah Termin Jasa', group: TAGIH, width: 20, number: { min: 2, max: 24 }, rule: `2 sampai 24. Wajib bila ${STAGED} dan berlaku untuk jasa.`, example: '6' },
  { key: 'period', label: 'Periode', group: TAGIH, width: 16, options: labels(periodOptions), rule: `Wajib bila ${REPEAT}.`, example: periodOptions[0].label },
  { key: 'periods', label: 'Jumlah Periode', group: TAGIH, width: 16, number: { min: 1, max: 60 }, rule: `1 sampai 60. Wajib bila ${REPEAT}.`, example: '12' },
  { key: 'advance', label: 'Pembayaran di Muka', group: MUKA, width: 26, options: labels(ADVANCE), rule: `Kosong berarti ${NO_ADVANCE}, atau ${PARTIAL} bila Uang Muka diisi.`, example: PARTIAL },
  { key: 'dpPct', label: 'Uang Muka', hint: '%', group: MUKA, width: 16, number: { min: 1, max: 99, decimals: 2, percent: true }, rule: `1 sampai 99. Wajib bila ${PARTIAL}.`, example: '30' },
  { key: 'dpOut', label: 'Uang Muka di Luar Termin', hint: 'Ya/Tidak, khusus Jasa', group: MUKA, width: 30, options: YA_TIDAK, rule: `Kosongkan untuk ${GOODS}. Ya bila termin dihitung dari sisa setelah uang muka. Hanya untuk ${SERVICE} dengan ${STAGED} dan uang muka sebagian. Kosong berarti Tidak: tiap termin dipotong uang muka saat difaktur.`, example: 'Tidak' },
  { key: 'retentionPct', label: 'Retensi', hint: '%', group: MUKA, width: 14, number: { min: 1, max: 20, decimals: 2, percent: true }, rule: `1 sampai 20. Kosong berarti tanpa retensi. Tidak berlaku untuk ${REPEAT} atau pembayaran penuh di muka.`, example: '5' },
  { key: 'retentionMonths', label: 'Masa Pemeliharaan', hint: 'bulan', group: MUKA, width: 22, number: { min: 1, max: 36 }, rule: '1 sampai 36. Wajib bila Retensi diisi.', example: '3' },
  { key: 'dueDays', label: 'Tenggat', hint: 'hari', group: TEMPO, width: 16, number: { min: 0, max: 180 }, rule: '0 sampai 180. Kosong berarti tanpa tenggat: jatuh tempo pada tanggal acuannya.', example: '30' },
  { key: 'dueFrom', label: 'Dihitung Dari', group: TEMPO, width: 34, options: labels(DUE_FROM), rule: `Kosong berarti ${DUE_FROM[0].label}.`, example: DUE_FROM[0].label },
];
const termLabel = Object.fromEntries(termFieldsList.map((f) => [f.key, f.label]));

export const termImport = (terms) =>
  settingImport({
    noun: 'syarat pembayaran',
    heading: 'SYARAT PEMBAYARAN',
    title: 'Syarat Pembayaran',
    sheet: 'Template Syarat',
    file: 'template-impor-syarat-pembayaran.xlsx',
    fields: termFieldsList,
    notes: [['Status', 'Syarat baru langsung aktif. Menonaktifkannya dilakukan di daftar Syarat Pembayaran.']],
    examples: [
      [`Bayar 14 hari | ${GOODS}`, `${ONCE} | Tenggat 14`, 'Satu faktur, jatuh tempo 14 hari setelah barang diterima'],
      [`Cicilan 6x | ${SERVICE}`, `${STAGED} | Jumlah Termin Jasa 6 | ${PARTIAL} | Uang Muka 30 | Tenggat 30`, 'Uang muka lalu 6 termin'],
      [`Kontrak tahunan | ${SERVICE}`, `${REPEAT} | Bulanan | Jumlah Periode 12`, 'Ditagih tiap bulan'],
    ],
    start() {
      const unique = uniqueChecker('Nama Termin', terms.map((t) => t.label), 'daftar syarat pembayaran');
      return (v, n, filled) => {
        const errors = [unique(v.label, n)];
        // Kolom wajib bila syaratnya berlaku, dan ditolak bila terisi padahal tidak berlaku.
        const need = (key, on, why) => {
          if (on && !filled(key)) errors.push(`${termLabel[key]} wajib diisi karena ${why}`);
        };
        const only = (key, on, when) => {
          if (!on && filled(key) && v[key] !== 'Tidak') errors.push(`${termLabel[key]} hanya diisi bila ${when}`);
        };
        // Persen uang muka hanya punya satu arti, jadi pilihannya diisikan bila dikosongkan.
        if (!filled('advance') && filled('dpPct')) v.advance = PARTIAL;
        // Dinilai hanya bila pilihan induknya terbaca, supaya satu salah ketik tidak beranak pesan.
        const advanceKnown = !filled('advance') || v.advance;
        if (v.split && v.scope) {
          const staged = v.split === STAGED;
          const goods = staged && v.scope !== SERVICE;
          const service = staged && v.scope !== GOODS;
          need('goodsTerms', goods, `${STAGED} berlaku untuk barang`);
          only('goodsTerms', goods, `${STAGED} dan berlaku untuk barang`);
          need('terms', service, `${STAGED} berlaku untuk jasa`);
          only('terms', service, `${STAGED} dan berlaku untuk jasa`);
          if (v.split === REPEAT && v.scope === GOODS) errors.push(`${REPEAT} tidak berlaku untuk ${GOODS}`);
        }
        if (v.split) {
          for (const key of ['period', 'periods']) {
            need(key, v.split === REPEAT, `Cara Penagihan ${REPEAT}`);
            only(key, v.split === REPEAT, `Cara Penagihan ${REPEAT}`);
          }
        }
        if (advanceKnown) {
          need('dpPct', v.advance === PARTIAL, `Pembayaran di Muka ${PARTIAL}`);
          only('dpPct', v.advance === PARTIAL, `Pembayaran di Muka ${PARTIAL}`);
          if (v.scope && v.scope !== SERVICE) {
            if (v.dpOut === 'Ya') errors.push(`Kosongkan ${termLabel.dpOut}. Untuk ${v.scope}, uang muka selalu dipotong di tiap faktur`);
          } else if (v.split && v.scope) only('dpOut', v.split === STAGED && v.advance === PARTIAL, `${STAGED} dan uang muka sebagian`);
          if (filled('retentionPct') && (v.split === REPEAT || v.advance === FULL)) errors.push(`Retensi tidak berlaku untuk ${v.advance === FULL ? 'pembayaran penuh di muka' : REPEAT}`);
        }
        need('retentionMonths', filled('retentionPct'), 'Retensi diisi');
        only('retentionMonths', filled('retentionPct'), 'Retensi diisi');
        if (v.dpPct + v.retentionPct >= 100) errors.push('Uang Muka dan Retensi harus kurang dari 100%');
        return errors;
      };
    },
    build(v) {
      const defaults = { goodsTerms: v.goodsTerms, terms: v.terms, period: valueOf(periodOptions, v.period), periods: v.periods, dpPct: v.dpPct, retentionPct: v.retentionPct, retentionMonths: v.retentionMonths, dueDays: v.dueDays };
      return {
        label: v.label,
        hint: v.hint,
        example: v.example,
        scope: valueOf(SCOPE, v.scope),
        advance: valueOf(ADVANCE, v.advance) ?? 'none',
        split: valueOf(SPLIT, v.split),
        dpOutOfSchedule: v.dpOut === 'Ya',
        retention: v.retentionPct != null,
        due: v.dueDays != null,
        dueFrom: valueOf(DUE_FROM, v.dueFrom) ?? DUE_FROM[0].value,
        defaults: Object.fromEntries(Object.entries(defaults).filter(([, x]) => x != null)),
        active: true,
      };
    },
    columns: [
      { label: 'Nama Termin', strong: true, render: (v) => v.label, sub: (v) => v.hint },
      { label: 'Berlaku untuk', render: (v) => v.scope },
      { label: 'Tagihan', render: (v) => v.split, sub: (v) => [v.goodsTerms && `Barang ${v.goodsTerms} termin`, v.terms && `Jasa ${v.terms} termin`, v.periods && `${v.periods} × ${v.period}`].filter(Boolean).join(' · ') },
      { label: 'Di muka', render: (v) => (v.dpPct ? `${idn(v.dpPct)}%` : v.advance === FULL ? '100%' : 'Tidak ada'), sub: (v) => v.retentionPct && `Retensi ${idn(v.retentionPct)}%` },
      { label: 'Tenggat', nowrap: true, render: (v) => (v.dueDays == null ? 'Tanpa tenggat' : `${v.dueDays} hari`), sub: (v) => `sejak ${dueFromLabel(valueOf(DUE_FROM, v.dueFrom))}` },
    ],
  });

// ---------------------------------------------------------------------------
// Metode pembayaran
// ---------------------------------------------------------------------------

const accountField = (options, sheet) => ({ options: labels(options), ref: { sheet, label: 'Akun' }, byCode: true, unknown: 'tidak ada di pilihan akun', width: 42 });
// Pilihan akun di form memakai tanda "-"; template impor memakai "·" seperti template lain.
const dotted = (options) => options.map((o) => ({ value: o.value, label: o.label.replace(`${o.value} - `, `${o.value} · `) }));

export function methodImport({ methods, depositAccounts, feeAccounts }) {
  const deposits = dotted(depositAccounts);
  const costs = dotted(feeAccounts);
  return settingImport({
    noun: 'metode pembayaran',
    heading: 'METODE PEMBAYARAN',
    title: 'Metode Pembayaran',
    sheet: 'Template Metode',
    file: 'template-impor-metode-pembayaran.xlsx',
    fields: [
      { key: 'name', label: 'Nama Metode Pembayaran', group: 'METODE', width: 36, required: true, max: 60, rule: unikRule(60), example: 'Transfer Bank Mandiri' },
      { ...accountField(deposits, 'Referensi Kas & Bank'), key: 'account', label: 'Akun Kas & Bank Default', group: 'METODE', rule: 'Otomatis mengisi akun setor saat mencatat pembayaran penjualan. Boleh diisi kodenya saja.', example: deposits[0]?.label },
      { key: 'fee', label: 'Biaya Admin', group: 'BIAYA ADMIN', width: 18, money: true, rule: 'Angka tanpa Rp dan pemisah ribuan. Kosong berarti gratis.', example: '2500' },
      { ...accountField(costs, 'Referensi Akun Beban'), key: 'feeAccount', label: 'Akun Beban Biaya Admin', group: 'BIAYA ADMIN', rule: 'Akun untuk beban biaya admin bank. Boleh diisi kodenya saja.', example: costs.find((o) => o.value === '8-10002')?.label ?? costs[0]?.label },
    ],
    notes: [['Pilihan akun', 'Unduh ulang template setelah menambah akun supaya pilihannya ikut baru.']],
    examples: [
      ['Transfer Bank Mandiri', 'Akun Kas & Bank Default diisi, biaya admin dikosongkan', 'Metode tanpa biaya'],
      ['QRIS', 'Biaya Admin 2500 dan Akun Beban Biaya Admin diisi', 'Metode dengan biaya'],
    ],
    start() {
      const unique = uniqueChecker('Nama Metode Pembayaran', methods.map((m) => m.name), 'daftar metode pembayaran');
      return (v, n) => [
        unique(v.name, n),
        sameName(v.name, CREDIT_METHOD) && `"${CREDIT_METHOD}" dipakai untuk pembayaran dari saldo kredit`,
        v.fee > MAX_FEE && `Biaya Admin maksimal ${rupiah(MAX_FEE)}`,
      ];
    },
    build: (v) => ({ name: v.name, account: valueOf(deposits, v.account), fee: v.fee ?? 0, feeAccount: valueOf(costs, v.feeAccount) }),
    columns: [
      { label: 'Metode', strong: true, render: (v) => v.name },
      { label: 'Akun Kas & Bank Default', render: (v) => v.account || 'Belum diatur' },
      { label: 'Biaya Admin', right: true, render: (v) => (v.fee ? rupiah(v.fee) : 'Gratis') },
      { label: 'Akun Beban Admin', render: (v) => v.feeAccount || 'Tidak ada' },
    ],
  });
}

// ---------------------------------------------------------------------------
// Parameter pajak
// ---------------------------------------------------------------------------

export const TAX_EFFECTS = { add: 'Menambah tagihan', deduct: 'Memotong tagihan' };
const effectOptions = Object.entries(TAX_EFFECTS).map(([value, label]) => ({ value, label }));
const dppOf = (text) => {
  const m = text.match(/^(\d+)\s*\/\s*(\d+)$/);
  return m ? { num: Number(m[1]), den: Number(m[2]) } : null;
};

export const taxImport = ({ taxes, accountOptions }) =>
  settingImport({
    noun: 'pajak',
    heading: 'PARAMETER PAJAK',
    title: 'Parameter Pajak',
    sheet: 'Template Pajak',
    file: 'template-impor-parameter-pajak.xlsx',
    fields: [
      { key: 'name', label: 'Nama Pajak', group: 'PAJAK', width: 32, required: true, max: 100, rule: unikRule(100), example: 'Pajak reklame' },
      { key: 'rate', label: 'Tarif', hint: '%', group: 'PAJAK', width: 14, required: true, number: { min: 0, max: 100, decimals: 4, percent: true }, rule: '0 sampai 100, maksimal 4 angka di belakang koma. Tulis 11 untuk 11%, bukan 0,11.', example: '2,5' },
      { key: 'effect', label: 'Dampak ke Tagihan', group: 'PAJAK', width: 24, required: true, options: labels(effectOptions), rule: 'PPN biasanya menambah tagihan, PPh memotong tagihan.', example: TAX_EFFECTS.add },
      { key: 'dpp', label: 'DPP Nilai Lain', group: 'PAJAK', width: 18, rule: 'Pengali dasar pengenaan pajak, ditulis pembilang/penyebut. Kosong berarti harga penuh.', example: '11/12' },
      { ...accountField(accountOptions, 'Referensi Akun'), key: 'salesAccount', label: 'Akun Pajak Penjualan', group: 'AKUN', rule: 'Boleh diisi kodenya saja.', example: accountOptions.find((o) => o.value === '2-50006')?.label },
      { ...accountField(accountOptions, 'Referensi Akun'), key: 'purchaseAccount', label: 'Akun Pajak Pembelian', group: 'AKUN', rule: 'Boleh diisi kodenya saja.', example: accountOptions.find((o) => o.value === '1-10407')?.label },
    ],
    notes: [
      ['Status', 'Pajak baru langsung aktif. Menonaktifkannya dilakukan di form Ubah pajak.'],
      ['Pilihan akun', 'Unduh ulang template setelah menambah akun supaya pilihannya ikut baru.'],
    ],
    examples: [
      ['PPN 12% DPP 11/12', `12 | ${TAX_EFFECTS.add} | 11/12`, 'PPN dengan DPP nilai lain'],
      ['PPh 23 sewa alat', `2 | ${TAX_EFFECTS.deduct} | DPP dikosongkan`, 'Potongan dari harga penuh'],
    ],
    start() {
      const unique = uniqueChecker('Nama Pajak', taxes.map((t) => t.name), 'daftar pajak');
      return (v, n) => {
        const dpp = dppOf(v.dpp);
        return [
          unique(v.name, n),
          v.dpp &&
            (!dpp
              ? `DPP Nilai Lain "${v.dpp}" tidak dikenali. Tulis seperti 11/12`
              : (!dpp.num || !dpp.den)
                ? 'DPP Nilai Lain harus lebih dari 0'
                : dpp.num > dpp.den && 'Pembilang DPP tidak boleh lebih besar dari penyebutnya'),
        ];
      };
    },
    build: (v) => ({
      name: v.name,
      rate: v.rate,
      effect: valueOf(effectOptions, v.effect),
      dpp: dppOf(v.dpp),
      salesAccount: valueOf(accountOptions, v.salesAccount),
      purchaseAccount: valueOf(accountOptions, v.purchaseAccount),
      active: true,
    }),
    columns: [
      { label: 'Pajak', strong: true, render: (v) => v.name },
      { label: 'Tarif', right: true, render: (v) => v.rate != null && `${idn(v.rate)}%`, sub: (v) => v.dpp && `DPP ${v.dpp}` },
      { label: 'Dampak', nowrap: true, render: (v) => v.effect },
      { label: 'Akun penjualan', render: (v) => v.salesAccount },
      { label: 'Akun pembelian', render: (v) => v.purchaseAccount },
    ],
  });

// ---------------------------------------------------------------------------
// Penomoran dokumen
// ---------------------------------------------------------------------------

const docTypes = DOC_TYPES.flatMap((g) => g.items.map((t) => ({ ...t, group: g.group })));

/** nextNumber(format): nomor berikutnya menurut dokumen yang sudah ada, untuk pratinjau. */
export function numberImport({ formats, nextNumber, maxStart }) {
  const build = (v) => ({ type: valueOf(docTypes, v.type), prefix: v.prefix, suffix: v.suffix, start: v.start ?? 1, active: v.active !== 'Tidak' });
  return settingImport({
    noun: 'format penomoran',
    heading: 'PENOMORAN DOKUMEN',
    title: 'Penomoran Dokumen',
    sheet: 'Template Penomoran',
    file: 'template-impor-penomoran-dokumen.xlsx',
    fields: [
      { key: 'type', label: 'Jenis Dokumen', group: 'DOKUMEN', width: 38, required: true, options: labels(docTypes), ref: { sheet: 'Referensi Jenis Dokumen', label: 'Jenis Dokumen', extra: { label: 'Kelompok', values: docTypes.map((t) => t.group) } }, rule: 'Satu jenis dokumen hanya boleh punya satu format.', example: 'Faktur penjualan' },
      { key: 'prefix', label: 'Prefix', group: 'FORMAT NOMOR', width: 20, required: true, max: 30, rule: 'Awalan nomor, maksimal 30 karakter. Tulis juga tanda pemisahnya, misalnya garis miring di akhir.', example: 'PRO/INV/' },
      { key: 'suffix', label: 'Suffix', group: 'FORMAT NOMOR', width: 18, max: 20, rule: 'Akhiran nomor, maksimal 20 karakter.', example: '/26' },
      { key: 'start', label: 'Nomor Awal', group: 'FORMAT NOMOR', width: 16, number: { min: 1, max: maxStart }, rule: 'Bilangan bulat mulai 1. Kosong berarti 1.', example: '1' },
      { key: 'active', label: 'Aktif', hint: 'Ya/Tidak', group: 'STATUS', width: 16, options: YA_TIDAK, rule: 'Kosong berarti Ya. Bila Tidak, dokumen tetap memakai pola nomor bawaan.', example: 'Ya' },
    ],
    notes: [['Bentuk nomor', 'Prefix, nomor urut 5 digit, lalu suffix. Nomor urut terus naik dan tidak mengulang tiap bulan.']],
    examples: [
      ['Faktur penjualan', 'Prefix PRO/INV/ | Suffix /26 | Nomor Awal 150', 'PRO/INV/00150/26'],
      ['Purchase order (PO)', 'Prefix PO- | kolom lain dikosongkan', 'PO-00001'],
    ],
    start() {
      const unique = uniqueChecker('Jenis Dokumen', formats.map((f) => labelOf(docTypes, f.type) ?? f.type), 'daftar format');
      // Huruf besar dan kecil dibedakan, sama seperti di form.
      const used = new Map(formats.map((f) => [JSON.stringify([f.prefix, f.suffix]), labelOf(docTypes, f.type) ?? f.type]));
      return (v, n) => {
        const key = JSON.stringify([v.prefix, v.suffix]);
        const clash = v.prefix && used.get(key);
        if (v.prefix && !clash) used.set(key, `baris ${n}`);
        return [unique(v.type, n), clash && `Prefix dan suffix ini sudah dipakai ${clash}`];
      };
    },
    build,
    columns: [
      { label: 'Jenis Dokumen', strong: true, render: (v) => v.type },
      { label: 'Prefix', render: (v) => v.prefix },
      { label: 'Suffix', render: (v) => v.suffix },
      { label: 'Nomor Berikutnya', nowrap: true, render: (v) => v.type && v.prefix && nextNumber(build(v)) },
      { label: 'Status', render: (v) => (v.active === 'Tidak' ? 'Nonaktif' : 'Aktif') },
    ],
  });
}
