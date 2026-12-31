// Filter periode yang dipakai bersama laporan keuangan (Laba Rugi, Neraca): pilihan cepat +
// rentang tanggal untuk periode laporan dan pembandingnya. Neraca memakai tanggal akhir
// masing-masing rentang sebagai tanggal posisinya.
//
// Pembanding "Per bulan" / "Per tahun" memecah laporan jadi satu kolom per bulan (maks. 12) atau
// per tahun (maks. 5), dari dan sampai bulan/tahun yang dipilih; periode laporan lalu mengikuti
// rentang itu.
import { Box, Card, Group, Select, SimpleGrid, Text } from '@mantine/core';
import { useState } from 'react';
import DateField from '@/components/DateField.jsx';
import { everyDay, TODAY } from '@/lib/today.js';
import { addDays, formatDate } from '@/pages/Penjualan/utils.js';

// --- Tanggal ------------------------------------------------------------------------------------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const parts = (d) => d.split('-').map(Number);
const ymd = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const monthEnd = (d) => { const [y, m] = parts(d); return ymd(y, m, lastDay(y, m)); };
const isMonthStart = (d) => parts(d)[2] === 1;
const isMonthEnd = (d) => d === monthEnd(d);
// Geser n bulan; tanggal yang tidak ada di bulan tujuan (31 Feb) dipotong ke akhir bulan.
function shiftMonths(d, n) {
  const [y, m, day] = parts(d);
  const idx = y * 12 + (m - 1) + n;
  const ty = Math.floor(idx / 12);
  const tm = (idx % 12) + 1;
  return ymd(ty, tm, Math.min(day, lastDay(ty, tm)));
}
// Rentang yang digeser n bulan. Rentang bulan penuh tetap jadi bulan penuh (Feb → Jan sampai 31).
export function shiftRange([from, to], n) {
  const f = shiftMonths(from, n);
  const t = isMonthStart(from) && isMonthEnd(to) ? monthEnd(shiftMonths(to, n)) : shiftMonths(to, n);
  return [f, t];
}
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);

// Label pendek untuk kepala kolom angka: "Nov 2026", "2026", "1–4 Nov 2026", atau rentang lengkap.
export function shortLabel([from, to]) {
  const [fy, fm, fd] = parts(from);
  const [ty, tm, td] = parts(to);
  if (fd === 1 && fm === 1 && tm === 12 && td === 31 && fy === ty) return String(fy);
  if (fy === ty && fm === tm && isMonthStart(from) && isMonthEnd(to)) return `${MONTHS[fm - 1]} ${fy}`;
  if (fy === ty && fm === tm) return fd === td ? formatDate(from) : `${fd}–${td} ${MONTHS[fm - 1]} ${fy}`;
  if (fy === ty) return `${fd} ${MONTHS[fm - 1]} – ${td} ${MONTHS[tm - 1]} ${ty}`;
  return `${formatDate(from)} – ${formatDate(to)}`;
}
// Periode dari tautan laporan lain: #laporan/<key>?from=YYYY-MM-DD&to=YYYY-MM-DD. Null bila tidak ada
// atau tidak sah; dipakai sebagai `initial` usePeriodFilter.
export function hashRange() {
  const q = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
  const ok = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '');
  return ok(q.get('from')) && ok(q.get('to')) ? [q.get('from'), q.get('to')] : null;
}

export const rangeText = ([from, to]) => `${formatDate(from)} s.d. ${formatDate(to)}`;

// `unit` = berapa bulan rentang ini digeser untuk "periode sebelumnya".
export let PRESETS;
everyDay(() => {
  const [ty, tm] = parts(TODAY);
  const qStart = ymd(ty, Math.floor((tm - 1) / 3) * 3 + 1, 1);
  const lastMonthStart = shiftMonths(ymd(ty, tm, 1), -1);
  PRESETS = [
    { value: 'month', label: 'Bulan ini', range: [ymd(ty, tm, 1), TODAY], unit: 1 },
    { value: 'lastMonth', label: 'Bulan lalu', range: [lastMonthStart, monthEnd(lastMonthStart)], unit: 1 },
    { value: 'quarter', label: 'Kuartal ini', range: [qStart, TODAY], unit: 3 },
    { value: 'year', label: 'Tahun ini', range: [`${ty}-01-01`, TODAY], unit: 12 },
    { value: 'lastYear', label: 'Tahun lalu', range: [`${ty - 1}-01-01`, `${ty - 1}-12-31`], unit: 12 },
    { value: 'custom', label: 'Tanggal lain' },
  ];
});
// Pilihan pembanding: bawaan di atas, lalu dua kelompok menurut hasilnya. "Bandingkan dua
// periode" menambah kolom pembanding, perubahan, dan %; "Rincian per kolom" memecah laporan jadi
// kolom bulan atau tahun plus Total.
export const COMPARE = [
  { value: 'none', label: 'Tanpa pembanding' },
  {
    group: 'Bandingkan dua periode',
    items: [
      { value: 'prev', label: 'Periode sebelumnya' },
      { value: 'yoy', label: 'Periode sama tahun lalu' },
      { value: 'custom', label: 'Tanggal lain' },
    ],
  },
  {
    group: 'Rincian per kolom',
    items: [
      { value: 'monthly', label: 'Per bulan' },
      { value: 'yearly', label: 'Per tahun' },
    ],
  },
];
// Mode rincian per kolom: satuan kolom, batasnya, dan kata untuk teks.
const COLUMN_MODES = {
  monthly: { unit: 'month', max: 12, word: 'bulan' },
  yearly: { unit: 'year', max: 5, word: 'tahun' },
};
// --- Per bulan -----------------------------------------------------------------------------------
export const MAX_MONTHS = 12;
const ym = (d) => d.slice(0, 7);
const ymIndex = (m) => { const [y, mo] = m.split('-').map(Number); return y * 12 + mo - 1; };
const ymOf = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
const monthLabel = (m) => { const [y, mo] = m.split('-').map(Number); return `${MONTHS[mo - 1]} ${y}`; };
// Pilihan bulan: dua tahun ke belakang sampai bulan ini, terbaru di atas.
let MONTH_OPTIONS;
everyDay(() => {
  MONTH_OPTIONS = Array.from({ length: Number(TODAY.slice(5, 7)) + 24 }, (_, i) => {
    const m = ymOf(ymIndex(ym(TODAY)) - i);
    return { value: m, label: monthLabel(m) };
  });
});
// Kolom per bulan dari `from` sampai `to` (YYYY-MM). Bulan berjalan berhenti di hari ini.
// Lebih dari 12 bulan: dipakai 12 bulan terakhir dari rentang itu.
function monthColumns(from, to) {
  let a = ymIndex(from);
  const b = ymIndex(to);
  if (a > b) return monthColumns(to, from);
  a = Math.max(a, b - MAX_MONTHS + 1);
  return Array.from({ length: b - a + 1 }, (_, i) => {
    const m = ymOf(a + i);
    const end = monthEnd(`${m}-01`);
    return { key: m, label: monthLabel(m), range: [`${m}-01`, end > TODAY ? TODAY : end] };
  });
}

// --- Per tahun -----------------------------------------------------------------------------------
export const MAX_YEARS = 5;
// Pilihan tahun: sepuluh tahun ke belakang sampai tahun ini, terbaru di atas.
let YEAR_OPTIONS;
everyDay(() => {
  YEAR_OPTIONS = Array.from({ length: 10 }, (_, i) => String(Number(TODAY.slice(0, 4)) - i));
});
// Kolom per tahun dari `from` sampai `to`. Tahun berjalan berhenti di hari ini.
function yearColumns(from, to) {
  let a = Number(from);
  const b = Number(to);
  if (a > b) return yearColumns(to, from);
  a = Math.max(a, b - MAX_YEARS + 1);
  return Array.from({ length: b - a + 1 }, (_, i) => {
    const y = a + i;
    const end = `${y}-12-31`;
    return { key: String(y), label: String(y), range: [`${y}-01-01`, end > TODAY ? TODAY : end] };
  });
}

// Periode sebelumnya: preset bergeser sebesar satuannya; rentang bebas memakai rentang
// sepanjang periode itu, tepat sebelum tanggal mulainya.
export function previousRange(range, preset) {
  const unit = PRESETS.find((p) => p.value === preset)?.unit;
  if (unit) return shiftRange(range, -unit);
  const len = daysBetween(range[0], range[1]);
  const to = addDays(range[0], -1);
  return [addDays(to, -len), to];
}
// "Dari" setelah "sampai" ditukar untuk hitungan; isiannya diberi pesan.
const ordered = ([a, b]) => (a && b && a > b ? [b, a] : [a, b]);
const invalid = ([a, b]) => !!(a && b && a > b);

// Status filter: periode laporan (`range`) dan pembandingnya (`cmpRange`, null bila tanpa).
// `initial` (opsional, [dari, sampai]) membuka filter di rentang itu, mis. dari tautan laporan;
// bila sama dengan salah satu pilihan cepat, pilihan itu yang terpilih.
export function usePeriodFilter(initial) {
  const startPreset = initial ? PRESETS.find((p) => p.range && p.range[0] === initial[0] && p.range[1] === initial[1])?.value ?? 'custom' : 'month';
  const [preset, setPreset] = useState(startPreset);
  const [customRange, setCustomRange] = useState(initial ?? PRESETS[0].range);
  const rawRange = preset === 'custom' ? customRange : PRESETS.find((p) => p.value === preset).range;
  const plainRange = ordered(rawRange.map((d, i) => d || PRESETS[0].range[i]));

  const [cmpMode, setCmpMode] = useState('none');
  // Per bulan: bawaannya enam bulan sampai bulan ini. Per tahun: tiga tahun sampai tahun ini.
  const [monthRaw, setMonthRaw] = useState(() => [ymOf(ymIndex(ym(TODAY)) - 5), ym(TODAY)]);
  const [yearRaw, setYearRaw] = useState(() => [YEAR_OPTIONS[2], YEAR_OPTIONS[0]]);
  const colMode = COLUMN_MODES[cmpMode] ?? null;
  const monthly = !!colMode;
  const months = cmpMode === 'monthly' ? monthColumns(monthRaw[0], monthRaw[1])
    : cmpMode === 'yearly' ? yearColumns(yearRaw[0], yearRaw[1]) : null;
  const [cmpCustom, setCmpCustom] = useState(() => previousRange(PRESETS[0].range, 'month'));
  const range = months ? [months[0].range[0], months[months.length - 1].range[1]] : plainRange;
  const cmpRaw = cmpMode === 'none' || monthly ? [null, null]
    : cmpMode === 'custom' ? cmpCustom
      : cmpMode === 'yoy' ? shiftRange(range, -12)
        : previousRange(range, preset);
  const cmpRange = cmpMode === 'none' || monthly || !cmpRaw[0] || !cmpRaw[1] ? null : ordered(cmpRaw);

  return {
    range,
    cmpRange,
    compare: !!cmpRange,
    // Kolom per bulan / per tahun ({ key, label, range }) atau null; `unit`: 'month' | 'year'.
    months,
    unit: colMode?.unit ?? null,
    fieldProps: {
      preset, setPreset, rawRange, setCustomRange,
      cmpMode, setCmpMode, cmpRaw, setCmpCustom,
      monthRaw, setMonthRaw, yearRaw, setYearRaw, months,
    },
  };
}

// Kartu filter: "Periode" dan "Dibandingkan dengan", berdampingan dan sama bentuknya.
// `noCompare`: laporan tanpa pembanding (Neraca Saldo) hanya menampilkan isian periode.
// Saat "Per bulan" / "Per tahun", isian periode dikunci ke rentangnya dan sisi kanan berisi
// pilihan bulan atau tahun.
export function PeriodCard({ children, tagField, wideDates = false, preset, setPreset, rawRange, setCustomRange, cmpMode, setCmpMode, cmpRaw, setCmpCustom, monthRaw, setMonthRaw, yearRaw, setYearRaw, months, noCompare = false }) {
  const colMode = noCompare ? null : COLUMN_MODES[cmpMode];
  const monthly = !!colMode;
  return (
    <Card withBorder radius="lg" padding="lg" bg="white" className="no-print">
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">
        <RangeField
          wideDates={wideDates}
          label="Periode"
          data={PRESETS.map((o) => ({ value: o.value, label: o.label }))}
          value={preset}
          onChange={setPreset}
          range={monthly ? [months[0].range[0], months[months.length - 1].range[1]] : rawRange}
          onRange={(v) => { setCustomRange(v); setPreset('custom'); }}
          locked={monthly}
          note={monthly ? `Mengikuti rentang ${colMode.word} yang dipilih.` : null}
        />
        {monthly && (cmpMode === 'yearly'
          ? <ColumnField value={cmpMode} onChange={setCmpMode} raw={yearRaw} setRaw={setYearRaw} columns={months} options={YEAR_OPTIONS} mode={colMode} span={Math.abs(Number(yearRaw[1]) - Number(yearRaw[0])) + 1} names={['Dari tahun', 'Sampai tahun']} />
          : <ColumnField value={cmpMode} onChange={setCmpMode} raw={monthRaw} setRaw={setMonthRaw} columns={months} options={MONTH_OPTIONS} mode={colMode} span={Math.abs(ymIndex(monthRaw[1]) - ymIndex(monthRaw[0])) + 1} names={['Dari bulan', 'Sampai bulan']} />)}
        {!noCompare && !monthly && <RangeField wideDates={wideDates}
          label="Dibandingkan dengan"
          data={COMPARE}
          value={cmpMode}
          onChange={setCmpMode}
          range={cmpRaw}
          onRange={(v) => { setCmpCustom(v); setCmpMode('custom'); }}
          disabled={cmpMode === 'none'}
        />}
        {tagField}
      </SimpleGrid>
      {children}
    </Card>
  );
}

// Sisi kanan saat "Per bulan" / "Per tahun": pilihan pembanding + dari s.d. (bulan atau tahun).
function ColumnField({ value, onChange, raw, setRaw, columns, options, mode, span, names }) {
  const label = 'Dibandingkan dengan';
  const swapped = raw[0] > raw[1];
  const pick = (i) => (v) => v && setRaw(i ? [raw[0], v] : [v, raw[1]]);
  const monthSelect = (i, aria) => (
    <Select
      size="sm"
      radius="md"
      style={{ flex: 1, minWidth: 0 }}
      aria-label={aria}
      allowDeselect={false}
      maxDropdownHeight={280}
      value={raw[i]}
      onChange={pick(i)}
      data={options}
    />
  );
  return (
    <Box>
      <Text fz="sm" fw={500} c="slate.9" mb={6}>{label}</Text>
      <Group gap={8} wrap="wrap">
        <Select
          size="sm"
          radius="md"
          style={{ flex: '1 1 190px', minWidth: 0 }}
          aria-label={label}
          allowDeselect={false}
          value={value}
          onChange={(v) => v && onChange(v)}
          data={COMPARE}
        />
        <Group gap={6} wrap="nowrap" style={{ flex: '1 1 260px', minWidth: 0 }}>
          {monthSelect(0, names[0])}
          <Text fz="xs" c="slate.6">s.d.</Text>
          {monthSelect(1, names[1])}
        </Group>
      </Group>
      <Text fz={12} c={span > mode.max || swapped ? 'red.8' : 'slate.6'} mt={4}>
        {span > mode.max
          ? `Maksimal ${mode.max} ${mode.word}: ditampilkan ${columns[0].label} s.d. ${columns[columns.length - 1].label}.`
          : swapped
            ? `${mode.word[0].toUpperCase()}${mode.word.slice(1)} awal setelah ${mode.word} akhir. Laporan memakai urutan yang dibalik.`
            : `${columns.length} kolom ${mode.word}, maksimal ${mode.max}.`}
      </Text>
    </Box>
  );
}

// Satu isian periode: pilihan cepat + dari s.d.
export function RangeField({ wideDates, label, data, value, onChange, range, onRange, disabled: off, locked, note, max = TODAY }) {
  const disabled = off || locked;
  const bad = invalid(range);
  return (
    <Box>
      <Text fz="sm" fw={500} c="slate.9" mb={6}>{label}</Text>
      <Group gap={8} wrap="wrap">
        <Select
          size="sm"
          radius="md"
          style={{ flex: wideDates ? '1 1 145px' : '1 1 190px', minWidth: 0 }}
          aria-label={label}
          allowDeselect={false}
          disabled={locked}
          value={locked ? 'custom' : value}
          onChange={(v) => v && onChange(v)}
          data={data}
        />
        <Group gap={6} wrap="nowrap" style={{ flex: wideDates ? '1 1 300px' : '1 1 260px', minWidth: 0 }}>
          <DateField
            size="sm"
            radius="md"
            style={{ flex: 1, minWidth: 0 }}
            aria-label={`${label}: dari tanggal`}
            value={range[0] ?? ''}
            max={max ?? undefined}
            disabled={disabled}
            error={bad}
            onChange={(e) => onRange([e.currentTarget.value, range[1]])}
          />
          <Text fz="xs" c="slate.6">s.d.</Text>
          <DateField
            size="sm"
            radius="md"
            style={{ flex: 1, minWidth: 0 }}
            aria-label={`${label}: sampai tanggal`}
            value={range[1] ?? ''}
            max={max ?? undefined}
            disabled={disabled}
            error={bad}
            onChange={(e) => onRange([range[0], e.currentTarget.value])}
          />
        </Group>
      </Group>
      {bad && <Text fz={12} c="red.8" mt={4}>Tanggal mulai setelah tanggal akhir. Urutannya dibalik otomatis.</Text>}
      {note && !bad && <Text fz={12} c="slate.6" mt={4}>{note}</Text>}
    </Box>
  );
}
