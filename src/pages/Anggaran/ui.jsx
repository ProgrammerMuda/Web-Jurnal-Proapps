// Komponen tampilan Anggaran: meter pemakaian, strip 12 bulan, badge status, dan
// tabel laba rugi anggaran vs realisasi (dipakai halaman Anggaran dan laporan Laba Rugi Anggaran).
import { Badge, Box, Group, Table, Text, Tooltip } from '@mantine/core';
import { Fragment } from 'react';
import { MONTHS, MONTHS_SHORT } from './budget.js';
import s from './anggaran.module.css';

export const tabular = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
// Anggaran dalam rupiah bulat: tanpa ",00" supaya kolom angka tetap ringkas.
const idr = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const rupiah = (n) => `${n < 0 ? '-' : ''}Rp ${idr.format(Math.abs(n))}`;
export const money = (n) => (Math.round(n) === 0 ? '–' : rupiah(Math.round(n)));
// Selisih baik/buruk: + berarti menguntungkan dibanding anggaran.
export const signed = (n) => {
  const v = Math.round(n);
  if (v === 0) return '–';
  return `${v > 0 ? '+' : '−'}${rupiah(Math.abs(v))}`;
};
export const pctText = (use) => (use == null ? '–' : use > 999 ? '> 999%' : `${Math.round(use)}%`);

// --- Status per akun ----------------------------------------------------------------------------
export const STATE = {
  over: { label: 'Melewati anggaran', color: 'red', bar: 'var(--mantine-color-red-6)' },
  near: { label: 'Mendekati batas', color: 'yellow', bar: 'var(--mantine-color-yellow-6)' },
  under: { label: 'Di bawah target', color: 'red', bar: 'var(--mantine-color-red-6)' },
  unbudgeted: { label: 'Di luar anggaran', color: 'orange', bar: 'var(--mantine-color-orange-5)' },
  ok: { label: 'Sesuai anggaran', color: 'green', bar: 'var(--mantine-color-primary-6)' },
  okIncome: { label: 'Target tercapai', color: 'green', bar: 'var(--mantine-color-green-6)' },
};
export const stateOf = (row) => (row.state === 'ok' && row.income ? STATE.okIncome : STATE[row.state] ?? STATE.ok);

export function StateBadge({ row, size = 'xs' }) {
  if (row.state === 'ok') return null;
  const st = stateOf(row);
  return (
    <Badge size={size} radius="xl" variant="light" color={st.color} tt="none" fw={600}>
      {st.label}
    </Badge>
  );
}

// --- Meter pemakaian ----------------------------------------------------------------------------
// Jalur abu = anggaran. Isi = realisasi. Lewat anggaran: jalur dipersingkat ke titik anggaran,
// sisanya diarsir merah, jadi kelebihannya terlihat sebagai bagian yang "tumpah".
export function Meter({ row, threshold, small = false }) {
  const st = stateOf(row);
  const { plan, actual } = row;
  let fill = 0;
  let over = 0;
  if (plan > 0) {
    if (actual > plan) {
      fill = (plan / actual) * 100;
      over = 100 - fill;
    } else fill = Math.max(0, (actual / plan) * 100);
  } else if (actual > 0) over = 100;
  return (
    <div className={`${s.meter} ${small ? s.meterSm : ''}`} role="img" aria-label={`Pemakaian ${pctText(row.use)}`}>
      <div className={s.meterFill} style={{ width: `${fill}%`, background: st.bar }} />
      {over > 0 && <div className={s.meterOver} style={{ width: `${over}%` }} />}
      {!row.income && threshold && plan > 0 && actual <= plan && <div className={s.meterTick} style={{ left: `${threshold}%` }} />}
    </div>
  );
}

// --- Strip 12 bulan -----------------------------------------------------------------------------
// Satu kotak per bulan; warnanya pemakaian bulan itu. Bulan di luar periode terpilih diberi
// garis tepi, bulan yang belum berjalan dibuat pudar.
function cellColor(plan, actual, income) {
  if (!plan && !actual) return 'var(--mantine-color-gray-1)';
  if (!plan) return 'var(--mantine-color-orange-3)';
  const r = actual / plan;
  if (income) {
    if (r >= 1) return 'var(--mantine-color-green-5)';
    if (r >= 0.75) return 'var(--mantine-color-green-2)';
    return 'var(--mantine-color-orange-2)';
  }
  if (r > 1) return 'var(--mantine-color-red-5)';
  if (r >= 0.9) return 'var(--mantine-color-yellow-4)';
  if (r > 0) return 'var(--mantine-color-primary-2)';
  return 'var(--mantine-color-gray-2)';
}
export function MonthStrip({ row, range, currentMonth }) {
  return (
    <div className={s.strip}>
      {MONTHS_SHORT.map((m, i) => {
        const plan = row.monthsPlan?.[i] ?? 0;
        const actual = row.monthsActual?.[i] ?? 0;
        const tip = `${MONTHS[i]}: realisasi ${money(actual)} dari anggaran ${money(plan)}`;
        return (
          <Tooltip key={m} label={tip} withArrow fz="xs" openDelay={150}>
            <div
              className={s.stripCell}
              data-out={i >= range[0] && i <= range[1] ? 'true' : undefined}
              data-future={currentMonth != null && i > currentMonth ? 'true' : undefined}
              style={{ background: cellColor(plan, actual, row.income) }}
            />
          </Tooltip>
        );
      })}
    </div>
  );
}

// --- Tabel laba rugi anggaran vs realisasi --------------------------------------------------------
const RESULTS = {
  hpp: { key: 'labaKotor', label: 'Laba kotor' },
  beban: { key: 'labaOperasional', label: 'Laba operasional' },
  lainKeluar: { key: 'labaSebelumPajak', label: 'Laba sebelum pajak' },
};

function FavText({ value, fw = 500, light = false }) {
  const v = Math.round(value);
  const c = light ? 'white' : v > 0 ? 'green.8' : v < 0 ? 'red.7' : 'slate.5';
  return <Text fz="sm" fw={fw} c={c} ta="right" style={tabular}>{signed(value)}</Text>;
}

// cmp: hasil compare(). Kolom 12 bulan hanya tampil bila `strip` diberi. onOpen(row) membuka
// rincian akun. showOriginal menampilkan anggaran awal di bawah anggaran yang berlaku.
export function BudgetStatement({ cmp, threshold, onOpen, strip, showOriginal = false, filter = null }) {
  const cols = strip ? 6 : 5;
  const keep = (r) => !filter || filter(r);
  const resultRow = (label, plan, actual, grand = false) => {
    const fav = actual - plan;
    return (
      <Table.Tr className={grand ? s.grandRow : s.resultRow}>
        <Table.Td><Text fz="sm" fw={700} c={grand ? 'white' : 'primary.9'}>{label}</Text></Table.Td>
        <Table.Td ta="right"><Text fz="sm" fw={700} c={grand ? 'white' : 'slate.9'} style={tabular}>{money(plan)}</Text></Table.Td>
        <Table.Td ta="right"><Text fz="sm" fw={700} c={grand ? 'white' : 'slate.9'} style={tabular}>{money(actual)}</Text></Table.Td>
        <Table.Td><FavText value={fav} fw={700} light={grand} /></Table.Td>
        <Table.Td colSpan={cols - 4} />
      </Table.Tr>
    );
  };
  const line = (r) => {
    const showOrig = showOriginal && r.original != null && Math.round(r.original) !== Math.round(r.plan);
    return (
      <Table.Tr
        key={r.code}
        className={`${s.lineRow} ${r.budgeted ? '' : s.extraRow}`}
        tabIndex={onOpen ? 0 : undefined}
        onClick={onOpen ? () => onOpen(r) : undefined}
        onKeyDown={onOpen ? (e) => { if (e.key === 'Enter') onOpen(r); } : undefined}
      >
        <Table.Td>
          <Group gap={8} wrap="nowrap">
            <Text fz="xs" c="slate.6" w={58} style={{ ...tabular, flexShrink: 0 }}>{r.code}</Text>
            <Box style={{ minWidth: 0 }}>
              <Text fz="sm" fw={500} c="slate.9" truncate title={r.name}>{r.name}</Text>
              {r.state !== 'ok' && <Box mt={2}><StateBadge row={r} /></Box>}
            </Box>
          </Group>
        </Table.Td>
        <Table.Td ta="right">
          <Text fz="sm" c={r.budgeted ? 'slate.9' : 'slate.5'} style={tabular}>{r.budgeted ? money(r.plan) : 'Tidak dianggarkan'}</Text>
          {showOrig && <Text fz={11} c="slate.6" style={tabular}>awal {money(r.original)}</Text>}
        </Table.Td>
        <Table.Td ta="right"><Text fz="sm" c="slate.9" style={tabular}>{money(r.actual)}</Text></Table.Td>
        <Table.Td><FavText value={r.fav} /></Table.Td>
        <Table.Td>
          <Group gap={8} wrap="nowrap">
            <Box style={{ flex: 1, minWidth: 64 }}><Meter row={r} threshold={threshold} small /></Box>
            <Text fz="xs" fw={600} c={stateOf(r).color === 'green' ? 'slate.7' : `${stateOf(r).color}.8`} w={44} ta="right" style={tabular}>{r.budgeted ? pctText(r.use) : '–'}</Text>
          </Group>
        </Table.Td>
        {strip && <Table.Td><MonthStrip row={r} range={cmp.range} currentMonth={strip.currentMonth} /></Table.Td>}
      </Table.Tr>
    );
  };
  return (
    <Box className={s.sheet}>
      <Table horizontalSpacing="md" verticalSpacing={10} miw={strip ? 1080 : 860}>
        <Table.Thead>
          <Table.Tr>
            {['Akun', 'Anggaran', 'Realisasi', 'Selisih', 'Pemakaian', ...(strip ? ['12 bulan'] : [])].map((h, i) => (
              <Table.Th key={h} ta={i > 0 && i < 4 ? 'right' : undefined} w={[undefined, 160, 160, 160, 170, 150][i]}>
                <Text fz={11} fw={700} c="slate.6" tt="uppercase" style={{ letterSpacing: 0.5 }}>{h}</Text>
              </Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {cmp.sections.map((sec) => {
            const rows = [...sec.rows, ...sec.extra].filter(keep);
            const empty = !sec.rows.length && !sec.extra.length;
            const res = RESULTS[sec.key];
            if (empty && !res && sec.key !== 'pendapatan') return null;
            return (
              <Fragment key={sec.key}>
                {!empty && (
                  <>
                    <Table.Tr className={s.sectionRow}>
                      <Table.Td colSpan={cols}><Text fz="xs" fw={700} c="slate.7" tt="uppercase" style={{ letterSpacing: 0.5 }}>{sec.label}</Text></Table.Td>
                    </Table.Tr>
                    {rows.map(line)}
                    {filter && !rows.length && (
                      <Table.Tr><Table.Td colSpan={cols}><Text fz="xs" c="slate.6">Tidak ada akun yang perlu perhatian di seksi ini.</Text></Table.Td></Table.Tr>
                    )}
                    <Table.Tr className={s.totalRow}>
                      <Table.Td><Text fz="sm" fw={600} c="slate.9">Total {sec.label.toLowerCase()}</Text></Table.Td>
                      <Table.Td ta="right"><Text fz="sm" fw={600} style={tabular}>{money(sec.plan)}</Text></Table.Td>
                      <Table.Td ta="right"><Text fz="sm" fw={600} style={tabular}>{money(sec.actual)}</Text></Table.Td>
                      <Table.Td><FavText value={sec.fav} fw={600} /></Table.Td>
                      <Table.Td colSpan={cols - 4} />
                    </Table.Tr>
                  </>
                )}
                {res && resultRow(res.label, cmp.plan[res.key], cmp.actual[res.key])}
              </Fragment>
            );
          })}
          {resultRow('Laba bersih', cmp.plan.labaBersih, cmp.actual.labaBersih, true)}
        </Table.Tbody>
      </Table>
    </Box>
  );
}

// Tampilan pemantauan menaruh angka dan status di depan. Rincian bulanan tersedia lewat akun.
export function BudgetOverviewStatement({ cmp, onOpen, showOriginal = false, filter = null }) {
  const sections = cmp.sections.map((sec) => ({
    ...sec,
    visibleRows: [...sec.rows, ...sec.extra].filter((row) => !filter || filter(row)),
  }));
  const visibleCount = sections.reduce((count, sec) => count + sec.visibleRows.length, 0);

  if (filter && visibleCount === 0) {
    return <Text fz="sm" c="slate.6" p="xl">Tidak ada akun yang perlu perhatian pada periode ini.</Text>;
  }

  const summaryRow = (label, plan, actual, grand = false) => (
    <Table.Tr key={label} className={grand ? s.overviewGrand : s.overviewResult}>
      <Table.Td><Text fz="sm" fw={700} c="slate.9">{label}</Text></Table.Td>
      <Table.Td ta="right"><Text fz="sm" fw={700} c="slate.9" style={tabular}>{money(plan)}</Text></Table.Td>
      <Table.Td ta="right"><Text fz="sm" fw={700} c="slate.9" style={tabular}>{money(actual)}</Text></Table.Td>
      <Table.Td><FavText value={actual - plan} fw={700} /></Table.Td>
      <Table.Td />
    </Table.Tr>
  );

  const accountRow = (row) => {
    const showOrig = showOriginal && row.original != null && Math.round(row.original) !== Math.round(row.plan);
    const status = stateOf(row);
    const badgeColor = row.state === 'ok' && !row.income ? 'gray' : status.color;
    return (
      <Table.Tr
        key={row.code}
        className={s.overviewAccountRow}
        tabIndex={0}
        aria-label={`Buka rincian ${row.code} ${row.name}`}
        onClick={() => onOpen(row)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onOpen(row);
          }
        }}
      >
        <Table.Td>
          <Text className={s.overviewAccountName} fz="sm" fw={600} c="slate.9">{row.name}</Text>
          <Text fz="xs" c="slate.6" style={tabular}>{row.code}</Text>
        </Table.Td>
        <Table.Td ta="right">
          <Text fz="sm" c={row.budgeted ? 'slate.9' : 'slate.6'} style={tabular}>{row.budgeted ? money(row.plan) : 'Tidak dianggarkan'}</Text>
          {showOrig && <Text fz="xs" c="slate.6" style={tabular}>Awal {money(row.original)}</Text>}
        </Table.Td>
        <Table.Td ta="right"><Text fz="sm" c="slate.9" style={tabular}>{money(row.actual)}</Text></Table.Td>
        <Table.Td><FavText value={row.fav} fw={600} /></Table.Td>
        <Table.Td ta="right">
          <Badge size="sm" radius="sm" variant="light" color={badgeColor} tt="none" fw={600}>{status.label}</Badge>
        </Table.Td>
      </Table.Tr>
    );
  };

  return (
    <Box className={s.overviewSheet}>
      <Table className={s.overviewTable} horizontalSpacing="md" verticalSpacing={0} miw={1100}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th w="32%">Akun</Table.Th>
            <Table.Th w="16%" ta="right">Anggaran</Table.Th>
            <Table.Th w="16%" ta="right">Realisasi</Table.Th>
            <Table.Th w="16%" ta="right">Selisih</Table.Th>
            <Table.Th w="20%" ta="right">Kondisi anggaran</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {sections.map((sec) => {
            const empty = !sec.rows.length && !sec.extra.length;
            const result = RESULTS[sec.key];
            if (filter && !sec.visibleRows.length) return null;
            if (empty && !result && sec.key !== 'pendapatan') return null;
            return (
              <Fragment key={sec.key}>
                {!empty && (
                  <>
                    <Table.Tr className={s.overviewSection}>
                      <Table.Td colSpan={5}>
                        <Group gap="xs">
                          <Text fz="sm" fw={700} c="slate.8">{sec.label}</Text>
                          <Text fz="xs" c="slate.6">{sec.visibleRows.length} akun</Text>
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                    {sec.visibleRows.map(accountRow)}
                    {!filter && (
                      <Table.Tr className={s.overviewTotal}>
                        <Table.Td><Text fz="sm" fw={600} c="slate.8">Total {sec.label.toLowerCase()}</Text></Table.Td>
                        <Table.Td ta="right"><Text fz="sm" fw={600} style={tabular}>{money(sec.plan)}</Text></Table.Td>
                        <Table.Td ta="right"><Text fz="sm" fw={600} style={tabular}>{money(sec.actual)}</Text></Table.Td>
                        <Table.Td><FavText value={sec.fav} fw={600} /></Table.Td>
                        <Table.Td />
                      </Table.Tr>
                    )}
                  </>
                )}
                {!filter && result && summaryRow(result.label, cmp.plan[result.key], cmp.actual[result.key])}
              </Fragment>
            );
          })}
          {!filter && summaryRow('Laba bersih', cmp.plan.labaBersih, cmp.actual.labaBersih, true)}
        </Table.Tbody>
      </Table>
    </Box>
  );
}
