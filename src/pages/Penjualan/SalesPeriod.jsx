// Filter periode bersama halaman Penjualan dan Pembelian, menurut tanggal dokumen.
// Bawaannya bulan ini supaya data bertahun-tahun tidak dimuat tiap halaman dibuka. Beda dengan
// laporan keuangan: "Bulan ini" sampai akhir bulan, karena faktur boleh bertanggal setelah hari ini.
import { useEffect, useState } from 'react';
import { Card, Center, Grid, Group, Select, Text } from '@mantine/core';
import DateField from '@/components/DateField.jsx';
import { CalendarBlank } from '@/components/Icon.jsx';
import { Callout } from '@/pages/Pembelian/components.jsx';
import { hashRange, monthEnd, PRESETS as REPORT_PRESETS, RangeField, shortLabel } from '@/pages/LaporanKeuangan/PeriodFilter.jsx';
import { everyDay, TODAY } from '@/lib/today.js';
import { formatHash, parseHash } from './routes.js';

// Akhir bulan ini, kuartal ini, dan tahun ini; preset lain sudah berakhir di masa lalu.
let PRESETS;
let MONTH;
everyDay(() => {
  const quarterEnd = `${TODAY.slice(0, 4)}-${String(Math.ceil(Number(TODAY.slice(5, 7)) / 3) * 3).padStart(2, '0')}-01`;
  const ends = { month: monthEnd(TODAY), quarter: monthEnd(quarterEnd), year: `${TODAY.slice(0, 4)}-12-31` };
  PRESETS = REPORT_PRESETS.map((p) => (ends[p.value] ? { ...p, range: [p.range[0], ends[p.value]] } : p));
  MONTH = PRESETS[0].range;
});
const ALL = { value: 'all', label: 'Semua tanggal' };
const moduleOf = (hash) => hash.split(/[/?]/)[0];
const same = (a, b) => a[0] === b[0] && a[1] === b[1];

export const within = ([from, to]) => (x) => !!x.date && x.date >= from && x.date <= to;
const queryOf = (preset, [from, to]) => (preset === 'month' ? '' : preset === 'all' ? '?periode=semua' : `?from=${from}&to=${to}`);

export const periodQuery = (period) => (period ? queryOf(period.preset, period.range ?? []) : '');

/** Alamat tab Penjualan dengan periode yang sama. */
export const tabHash = (tab, period) => {
  const query = periodQuery(period);
  return query ? `#penjualan/tab/${tab}${query}` : formatHash({ name: 'tab', tab });
};

// Alamat terakhir tiap tab, untuk tombol "Kembali" di rincian dokumen.
const lastHash = {};
const rememberHash = (tab, hash) => {
  lastHash[tab] = hash;
};
export const openLastTab = (tab) => {
  window.location.hash = lastHash[tab] ?? tabHash(tab);
};

// Dari halaman yang isinya lintas periode (Piutang Usaha).
export const openAllDates = (tab) => {
  window.location.hash = tabHash(tab, { preset: 'all' });
};

// `tab`: tab pemilik halaman. Periode ditulis di alamatnya, jadi tidak kembali ke bawaan setelah
// membuka dokumen lalu kembali. `range` null berarti semua tanggal (hanya bila `withAll`).
// `route`: pembaca dan penulis alamat modul lain ({ parse, hash, remember }); bawaannya Penjualan.
const SALES_ROUTE = { parse: parseHash, hash: tabHash, remember: rememberHash };
export function useSalesPeriod(tab, { withAll = false, onPick, route = SALES_ROUTE } = {}) {
  const [state, setState] = useState(() => {
    if (withAll && window.location.hash.endsWith('?periode=semua')) return { preset: 'all', custom: MONTH };
    const initial = hashRange();
    if (!initial) return { preset: 'month', custom: MONTH };
    return { preset: PRESETS.find((p) => p.range && same(p.range, initial))?.value ?? 'custom', custom: initial };
  });
  const pick = (next) => {
    setState((s) => ({ ...s, ...next }));
    onPick?.();
  };
  const { preset, custom } = state;
  const raw = preset === 'custom' ? custom : preset === 'all' ? ['', ''] : PRESETS.find((p) => p.value === preset).range;
  const filled = raw.map((d, i) => d || MONTH[i]);
  const [from, to] = filled[0] > filled[1] ? [filled[1], filled[0]] : filled;
  const range = preset === 'all' ? null : [from, to];

  useEffect(() => {
    const hash = route.hash(tab, { preset, range: [from, to] });
    // Alamat sudah milik modul lain (halaman ini sebentar lagi dilepas): jangan ditimpa.
    if (moduleOf(window.location.hash) !== moduleOf(hash)) return;
    const { view, tab: current } = route.parse(window.location.hash);
    if (view.name !== 'home' || current !== tab) return;
    route.remember?.(tab, hash);
    window.history.replaceState(window.history.state, '', hash);
  }, [route, tab, preset, from, to]);

  return {
    preset,
    range,
    label: range ? shortLabel(range) : ALL.label,
    has: range ? within(range) : () => true,
    showAll: () => pick({ preset: 'all' }),
    field: {
      data: [...PRESETS, ...(withAll ? [ALL] : [])].map(({ value, label }) => ({ value, label })),
      value: preset,
      onChange: (v) => pick({ preset: v, ...(v === 'custom' && range && { custom: range }) }),
      range: raw,
      onRange: (v) => pick({ preset: 'custom', custom: v }),
      disabled: preset === 'all',
    },
  };
}

/** Kartu filter: isian periode di kiri, yang tertinggal di luar periode di kanan. */
export function SalesPeriodCard({ period, late, outside, quiet, action, note = 'Menurut tanggal dokumen. Status dan sisa tagihan per hari ini.' }) {
  return (
    <Card withBorder radius="lg" padding="lg" bg="white">
      <Grid gutter="lg" align="center">
        <Grid.Col span={{ base: 12, md: 6 }}>
          <RangeField label="Periode" max={null} note={note} {...period.field} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 6 }}>
          {outside ? (
            <Callout tone={late ? 'warn' : 'info'} title="Di luar periode ini">
              {outside}. {action}
            </Callout>
          ) : (
            <Text fz="xs" c="slate.6">{quiet}</Text>
          )}
        </Grid.Col>
      </Grid>
    </Card>
  );
}

/** Versi ringkas untuk baris saringan daftar; isian tanggal selalu tampil, dan mengubahnya memindah pilihan ke "Tanggal lain". */
export function SalesPeriodSelect({ period }) {
  const { data, value, onChange, range, onRange, disabled } = period.field;
  const bad = !!range[0] && !!range[1] && range[0] > range[1];
  const date = (i, label) => (
    <DateField
      size="sm"
      radius="md"
      style={{ flex: '1 1 136px', minWidth: 0, maxWidth: 150 }}
      disabled={disabled}
      aria-label={`Periode: ${label} tanggal`}
      value={range[i]}
      error={bad}
      onChange={(e) => onRange(i ? [range[0], e.currentTarget.value] : [e.currentTarget.value, range[1]])}
    />
  );
  return (
    // Satu kelompok supaya pilihan dan tanggalnya turun baris bersama.
    <Group gap="sm" maw="100%">
      <Select
        size="sm"
        radius="md"
        w={170}
        allowDeselect={false}
        aria-label="Periode"
        leftSection={<CalendarBlank size={14} />}
        data={data}
        value={value}
        onChange={(v) => v && onChange(v)}
      />
      <Group gap={6} wrap="nowrap" maw="100%">
        {date(0, 'dari')}
        <Text fz="xs" c="slate.6">s.d.</Text>
        {date(1, 'sampai')}
      </Group>
    </Group>
  );
}

/** Isi tabel kosong karena periodenya; undefined bila penyebabnya pencarian atau saringan lain. */
export const periodEmpty = (period, noun, active) =>
  period.range && active ? (
    <Center py="xl"><Text fz="sm" c="slate.6">Tidak ada {noun} bertanggal {period.label} di tab ini.</Text></Center>
  ) : undefined;

const n = (x) => x.toLocaleString('id-ID');
/** "3 faktur belum lunas senilai Rp 10 jt (1 lewat jatuh tempo) dan 7 tindakan"; kosong bila tidak ada. */
export function outsideText({ open, value, late, other = 0, otherNoun }) {
  return [
    open > 0 && `${n(open)} faktur belum lunas senilai ${value}${late ? ` (${n(late)} lewat jatuh tempo)` : ''}`,
    other > 0 && `${n(other)} ${otherNoun}`,
  ].filter(Boolean).join(' dan ');
}
