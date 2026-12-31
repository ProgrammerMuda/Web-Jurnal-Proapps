// Laporan Laba Rugi untuk satu rentang tanggal. Angkanya dari jurnal otomatis semua modul
// (ledger.js), lewat incomeStatement yang memakai hitungan yang sama dengan Laba Tahun Berjalan
// di Neraca: laba bersih 1 Jan s.d. X selalu sama dengan angka itu di Neraca per X.
//
// Susunan dan gayanya mengikuti Neraca: kartu periode, kartu statistik, toolbar tabel, tabel
// laporan dengan kolom pembanding, modal rincian akun, dan ekspor PDF / Excel / CSV.
import {
  ActionIcon,
  Box,
  Button,
  Card,
  Group,
  Menu,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useMemo, useState } from 'react';
import { BackLink, PageIntro } from '@/components/common.jsx';
import { CaretDown, DownloadSimple, FileCsv, FilePdf, FileXls, MagnifyingGlass, Printer, TrendUp } from '@/components/Icon.jsx';
import { COMPANY } from '@/lib/company.js';
import { useData } from '@/lib/store.jsx';
import { TODAY } from '@/pages/Penjualan/data.js';
import { formatDate, rupiahShort } from '@/pages/Penjualan/utils.js';
import { useNonprofit } from '@/lib/entity.js';
import { equityBlock, netAssetBlock } from './equity.js';
import { hasRestrictedFunds } from './financialPosition.js';
import { buildLedger } from './ledger.js';
import { commercialIncome, fundChoices, incomeByFund } from './incomePresentation.js';
import { exportStatementCsv, exportStatementPdf, exportStatementXlsx, statementLines } from './statementExport.js';
import { hashRange, PeriodCard, rangeText, shortLabel, usePeriodFilter } from './PeriodFilter.jsx';
import { useTagFilter } from './tagFilter.jsx';
import { AccountLink, accountHref, LeadCell, num, NumHeads, numColCount, pct, Ratio, RowCells, Stat, moneyShort, withVals } from './StatementParts.jsx';

// --- Susunan laporan ----------------------------------------------------------------------------
// Gabungkan laporan per kolom (periode + pembanding, atau tiap bulan + total) per seksi; akun
// yang hanya ada di sebagian kolom tetap tampil dengan nol di kolom lainnya.
function buildTree(cols, multi) {
  return cols[0].sections.map((s, i) => {
    const map = new Map();
    cols.forEach((st, k) => st.sections[i].accounts.forEach((a) => {
      const row = map.get(a.code) ?? { key: a.code, code: a.code, name: a.name, category: a.category, arr: cols.map(() => 0) };
      row.arr[k] = a.balance;
      map.set(a.code, row);
    }));
    const rows = [...map.values()].sort((x, y) => x.code.localeCompare(y.code)).map(({ arr, ...r }) => withVals(r, arr, multi));
    return withVals({ key: s.key, label: s.label, sign: s.sign, rows }, cols.map((st) => st.sections[i].total), multi);
  });
}

// Baris hasil disisipkan setelah seksi tertentu.
const RESULTS = {
  hpp: { key: 'labaKotor', label: 'Laba kotor' },
  beban: { key: 'labaOperasional', label: 'Laba operasional' },
  lainKeluar: { key: 'labaSebelumPajak', label: 'Laba sebelum pajak penghasilan' },
};

// Baris tabel sesuai mode, saldo nol, dan pencarian. Seksi selalu tampil (totalnya "-" bila
// kosong) supaya susunan laporan tidak berubah-ubah; yang disaring hanya baris akun.
function flatten(tree, totalsList, multi, { net, mode, hideZero, q }) {
  const out = [];
  const keep = (r) => (!hideZero || (r.vals ?? [r.a, r.b]).some(v => Math.round((v ?? 0) * 100) !== 0))
    && (!q || `${r.code} ${r.name}`.toLowerCase().includes(q));
  const totalRow = (o, key) => withVals(o, totalsList.map((t) => t[key]), multi);
  tree.forEach((s) => {
    if (mode === 'ringkas') {
      out.push({ type: 'total', key: s.key, label: s.label, a: s.a, b: s.b, vals: s.vals });
    } else {
      out.push({ type: 'section', label: s.label });
      const rows = s.rows.filter(keep);
      rows.forEach((r) => out.push({ type: 'account', row: r, sign: s.sign }));
      if (!rows.length && q && s.rows.length) out.push({ type: 'empty' });
      out.push({ type: 'total', key: s.key, label: `Total ${s.label.toLowerCase()}`, a: s.a, b: s.b, vals: s.vals });
    }
    const res = RESULTS[s.key];
    if (res) out.push(totalRow({ type: 'result', label: res.label }, res.key));
  });
  out.push(net
    ? totalRow({ type: 'grand', label: 'Surplus (defisit) periode berjalan' }, 'surplus')
    : totalRow({ type: 'grand', label: 'Laba bersih setelah pajak' }, 'labaBersih'));
  return out;
}

function StatementRow({ r, compare, phone, range, months, split }) {
  const cols = split ? 5 : 2 + numColCount({ months, total: true, compare });
  switch (r.type) {
    case 'section':
      return (
        <Table.Tr className="bs-section">
          <Table.Td colSpan={cols}><Text fz="sm" fw={700} c="slate.9">{r.label}</Text></Table.Td>
        </Table.Tr>
      );
    case 'account': {
      const a = r.row;
      const open = () => { window.location.hash = accountHref(a.code, range).slice(1); };
      return (
        <Table.Tr className="bs-line" onClick={open} style={{ cursor: 'pointer' }}>
          <Table.Td className="bs-code"><Text fz="xs" c="slate.6" style={{ fontVariantNumeric: 'tabular-nums' }}>{a.code}</Text></Table.Td>
          <Table.Td>
            <AccountLink code={a.code} range={range}>{a.name}</AccountLink>
            <Text fz={11} c="slate.6">{a.category}</Text>
          </Table.Td>
          <RowCells r={a} compare={compare} totalLast format={num} />
        </Table.Tr>
      );
    }
    case 'total':
    case 'result':
    case 'grand':
      return (
        <Table.Tr className={r.type === 'grand' ? 'bs-total bs-grand' : 'bs-total'}>
          <LeadCell phone={phone}><Text fz="sm" fw={r.type === 'total' ? 600 : 700} c="slate.9">{r.label}</Text></LeadCell>
          <RowCells r={r} compare={compare} fw={r.type === 'total' ? 600 : 700} totalLast format={num} />
        </Table.Tr>
      );
    case 'empty':
      return (
        <Table.Tr>
          <Table.Td colSpan={cols}><Text fz="xs" c="slate.6">Tidak ada akun yang cocok dengan pencarian.</Text></Table.Td>
        </Table.Tr>
      );
    default:
      return null;
  }
}

// Satu isian periode: pilihan cepat + dua tanggal (dari, sampai).

// Rasio sebagai persen. Penyebut nol atau negatif → tidak ada rasio; nilai di luar ±1.000%
// dipotong supaya tidak menyesatkan.
const ratioText = (n, d) => {
  if (!(d > 0)) return '–';
  const r = n / d;
  if (r > 10) return '> 1.000%';
  if (r < -10) return '(> 1.000%)';
  return pct(r);
};

export default function LabaRugi({ onBack }) {
  const data = useData();
  const phone = useMediaQuery('(max-width: 47.99em)');
  const book = useMemo(
    () => buildLedger(data),
    [data.sales, data.salesReturns, data.pb, data.stockMoves, data.products, data.aset, data.journals, data.postedLedger], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const tags = useTagFilter(book);
  const { ledger } = tags;

  const { range, cmpRange, compare, months, unit, fieldProps } = usePeriodFilter(hashRange() ?? undefined);
  const multi = !!months;

  const net = useNonprofit();
  const title = net ? 'Laporan Penghasilan Komprehensif' : 'Laba Rugi';
  const [selection, setSelection] = useState('total');
  const periodKey = JSON.stringify(months ? [...months.map(m => m.range), range] : [range, ...(cmpRange ? [cmpRange] : [])]);
  const reports = useMemo(() => {
    const calculate = net ? incomeByFund : commercialIncome;
    return JSON.parse(periodKey).map(([from, to]) => calculate(ledger, from, to));
  }, [ledger, periodKey, net]);
  const pl = multi ? reports.at(-1) : reports[0];
  // Saldo cadangan menentukan visibilitas kolom, bukan nilai pendapatan.
  const hasFunds = useMemo(() => {
    if (!net || reports.some(report => report.active)) return net;
    const periods = JSON.parse(periodKey);
    return (multi ? periods.slice(-1) : periods).some(([start, end]) =>
      hasRestrictedFunds([{ funds: netAssetBlock(ledger, equityBlock(ledger, start, end)) }]));
  }, [net, reports, multi, periodKey, ledger]);
  const split = hasFunds && !multi && !compare;
  const selectable = hasFunds && !split;
  const fund = selectable ? selection : 'total';
  const fundLabel = fundChoices.find(c => c.value === fund).label;
  const cols = useMemo(() => {
    if (!net) return reports;
    if (split) return [pl.operating, pl.restricted, pl.total];
    return reports.map(r => r[fund]);
  }, [net, split, reports, pl, fund]);
  const tree = useMemo(() => buildTree(cols, multi || split), [cols, multi, split]);
  const totalsList = cols.map((c) => c.totals);

  const [mode, setMode] = useState('rinci');
  const [hideZero, setHideZero] = useState(true);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const selected = net ? pl[fund] : pl;
  const t = selected.totals;
  const pt = compare ? cols[1]?.totals : null;

  const rows = flatten(tree, totalsList, multi || split, { net, mode: q ? 'rinci' : mode, hideZero, q });

  const labelA = shortLabel(range);
  const labelB = cmpRange ? shortLabel(cmpRange) : null;
  const periodLine = `${selectable ? fundLabel + " · " : ""}${rangeText(range)}${compare ? ` dibandingkan ${rangeText(cmpRange)}` : multi ? `, per ${unit === 'year' ? 'tahun' : 'bulan'}` : ''}${tags.suffix}`;

  const note = net && hasFunds ? 'Dana dengan pembatasan mencakup pendapatan dana cadangan serta jasa giro dan pajaknya yang ditandai di jurnal. Saldo awal dan transfer antardana tidak masuk pendapatan.' : '';
  const exportAs = (format) => {
    const spec = {
      filename: `${net ? 'penghasilan-komprehensif-' + fund : 'laba-rugi'}-${range[0]}_${range[1]}.${format}`,
      title,
      company: COMPANY.name,
      period: periodLine,
      headers: ['Kode', 'Akun', ...(split ? ['Tanpa pembatasan', 'Dengan pembatasan', 'Total'] : multi ? [...months.map((m) => m.label), 'Total'] : [labelA, ...(compare ? [labelB, 'Perubahan', '%'] : [])])],
      compare,
      monthly: multi,
      pdfWidths: split ? [42, 178, 100, 105, 90] : undefined,
      xlsxWidths: split ? [14, 46, 24, 24, 22] : undefined,
      lines: statementLines(flatten(tree, totalsList, multi || split, { net, mode, hideZero, q: '' })),
      footnote: `${note ? note + " " : ""}Dihitung dari ${selected.count} jurnal antara ${formatDate(range[0])} dan ${formatDate(range[1])}. Angka dalam kurung berarti berlawanan dari saldo normal. Diekspor ${formatDate(TODAY)}.`,
      num,
    };
    if (format === 'pdf') exportStatementPdf(spec);
    else if (format === 'xlsx') exportStatementXlsx(spec);
    else exportStatementCsv(spec);
  };

  const delta = (a, b) => {
    if (!compare || b == null) return null;
    const d = Math.round(a - b);
    const since = `sejak ${labelB}`;
    return d === 0 ? `Tetap ${since}` : `${d > 0 ? 'Naik' : 'Turun'} ${rupiahShort(Math.abs(d))} ${since}`;
  };
  const totalPendapatan = net ? t.income : t.pendapatan + t.lainMasuk;
  const noRevenue = !(t.pendapatan > 0);

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" w="100%">
      <BackLink label="Kembali ke Pusat Laporan" onClick={onBack} />
      <PageIntro
        icon={TrendUp}
        title={title}
        description={net ? 'Lihat pendapatan, beban, dan surplus atau defisit periode ini. Klik akun untuk melihat jurnalnya.' : 'Telusuri pendapatan dan beban hingga laba bersih setelah pajak. Klik akun untuk melihat jurnalnya.'}
        actions={
          <>
            <ActionIcon variant="default" size={36} radius="md" aria-label={`Cetak ${title}`} onClick={() => window.print()}><Printer size={16} /></ActionIcon>
            <Menu position="bottom-end" width={240} shadow="md" radius="md">
              <Menu.Target>
                <Button variant="default" radius="md" leftSection={<DownloadSimple size={16} />} rightSection={<CaretDown size={14} />}>Ekspor</Button>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>Pilih format ekspor</Menu.Label>
                <Menu.Item leftSection={<FilePdf size={18} />} onClick={() => exportAs('pdf')}>Dokumen PDF (.pdf)</Menu.Item>
                <Menu.Item leftSection={<FileXls size={18} />} onClick={() => exportAs('xlsx')}>Spreadsheet Excel (.xlsx)</Menu.Item>
                <Menu.Item leftSection={<FileCsv size={18} />} onClick={() => exportAs('csv')}>Data CSV (.csv)</Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </>
        }
      />

      <PeriodCard {...fieldProps} tagField={tags.field}>
        {selectable && <Select label="Kelompok dana" mt="md" maw={320} data={fundChoices} value={fund} onChange={setSelection} allowDeselect={false} />}
      </PeriodCard>

      <Card withBorder radius="lg" padding={0} bg="white">
        {net ? (
          <Box className="bs-stats bs-ratios">
            {[
              ['income', 'Total pendapatan'],
              ['expense', 'Total beban'],
              ['surplus', t.surplus < 0 ? 'Defisit periode berjalan' : 'Surplus periode berjalan'],
            ].map(([key, label]) => (
              <Stat key={key} label={label} value={moneyShort(t[key])} negative={t[key] < 0}
                delta={delta(t[key], pt?.[key]) ?? (selectable ? fundLabel : shortLabel(range))}
                parts={hasFunds && fund === 'total' ? [
                  ['Tanpa pembatasan', pl.operating.totals[key]],
                  ['Dengan pembatasan', pl.restricted.totals[key]],
                ] : undefined} />
            ))}
          </Box>
        ) : <>
        <Box className="bs-stats">
          <Stat
            label="Pendapatan"
            value={moneyShort(totalPendapatan)}
            negative={Math.round(totalPendapatan) < 0}
            delta={delta(totalPendapatan, pt ? pt.pendapatan + pt.lainMasuk : null)}
            parts={[['Pendapatan usaha', t.pendapatan], ['Pendapatan lain-lain', t.lainMasuk]]}
          />
          <Stat
            label="Laba kotor"
            value={moneyShort(t.labaKotor)}
            negative={Math.round(t.labaKotor) < 0}
            delta={delta(t.labaKotor, pt?.labaKotor)}
            parts={[['Pendapatan usaha', t.pendapatan], ['Beban langsung', t.hpp]]}
          />
          <Stat
            label="Total beban"
            value={moneyShort(t.totalBeban)}
            negative={Math.round(t.totalBeban) < 0}
            delta={delta(t.totalBeban, pt?.totalBeban)}
            parts={[
              ['Beban langsung', t.hpp], ['Beban operasional', t.beban],
              ['Beban lain-lain', t.lainKeluar], ['Pajak penghasilan', t.pajak],
            ]}
          />
          <Stat
            label="Laba bersih"
            value={moneyShort(t.labaBersih)}
            negative={Math.round(t.labaBersih) < 0}
            delta={delta(t.labaBersih, pt?.labaBersih)}
            parts={[['Laba sebelum pajak', t.labaSebelumPajak], ['Beban pajak penghasilan', t.pajak]]}
          />
        </Box>
        <Box className="bs-stats bs-ratios">
          <Ratio
            label="Margin kotor"
            value={ratioText(t.labaKotor, t.pendapatan)}
            note={noRevenue ? 'Belum ada pendapatan di periode ini' : 'Sisa pendapatan setelah beban langsung'}
          />
          <Ratio
            label="Margin bersih"
            value={ratioText(t.labaBersih, totalPendapatan)}
            note={!(totalPendapatan > 0) ? 'Belum ada pendapatan di periode ini'
              : t.labaBersih < 0 ? 'Bisnis merugi di periode ini'
                : 'Untung dari setiap rupiah pendapatan'}
          />
          <Ratio
            label="Rasio beban"
            value={ratioText(t.beban, t.pendapatan)}
            note={noRevenue ? 'Belum ada pendapatan di periode ini' : 'Bagian pendapatan yang habis untuk beban operasional'}
          />
        </Box>
        </>}
      </Card>

      <Card withBorder radius="lg" padding={0} bg="white">
        <Group justify="space-between" gap="sm" px="lg" py="sm" bg="slate.0" className="no-print" style={{ borderBottom: '1px solid var(--mantine-color-gray-3)' }}>
          <TextInput
            size="sm"
            radius="md"
            w={{ base: '100%', sm: 280 }}
            aria-label="Cari akun"
            placeholder="Cari nama atau kode akun…"
            leftSection={<MagnifyingGlass size={14} />}
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
          <Group gap="lg" wrap="nowrap">
            <Switch size="sm" label="Sembunyikan saldo nol" checked={hideZero} onChange={(e) => setHideZero(e.currentTarget.checked)} />
            <SegmentedControl size="sm" radius="md" aria-label="Tampilan" value={mode} onChange={setMode} data={[{ value: 'rinci', label: 'Rinci' }, { value: 'ringkas', label: 'Ringkas' }]} />
          </Group>
        </Group>

        <Stack gap={2} align="center" px="lg" pt="lg" pb="md">
          <Text fz="sm" c="slate.7">{COMPANY.name}</Text>
          <Text fz="lg" fw={700} c="slate.9">{title}</Text>
          <Text fz="sm" c="slate.7" ta="center">{periodLine}</Text>
        </Stack>
        <Box className="bs-sheet">
          <Table horizontalSpacing="md" verticalSpacing="sm" miw={split ? 880 : multi ? 376 + months.length * 150 + 150 : compare ? 900 : 560} className={multi || split ? 'bs-table bs-cmp bs-multi' : compare ? 'bs-table bs-cmp' : 'bs-table'}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={96} fz="xs" c="slate.7" className="bs-code">Kode</Table.Th>
                <Table.Th fz="xs" c="slate.7">Akun</Table.Th>
                {split ? ['Tanpa pembatasan', 'Dengan pembatasan', 'Total'].map(label => (
                  <Table.Th key={label} fz="xs" w={180} ta="right" c="slate.7" className={label === 'Total' ? 'bs-mtotal' : undefined}>{label}</Table.Th>
                )) : <NumHeads months={months} total labelA={labelA} labelB={labelB} compare={compare} />}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((r, i) => <StatementRow key={`${r.type}-${r.key ?? r.row?.key ?? r.label}-${i}`} r={r} compare={compare} phone={phone} range={range} months={months} split={split} />)}
            </Table.Tbody>
          </Table>
        </Box>
        <Text fz="xs" c="slate.6" px="lg" py="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
          {note && note + ' '}Dihitung dari {selected.count} jurnal antara {formatDate(range[0])} dan {formatDate(range[1])}: {Object.entries(selected.modules).map(([m, n]) => `${m} ${n}`).join(' · ') || 'belum ada jurnal'}. Angka dalam kurung berarti berlawanan dari saldo normal, tanda – berarti nol.
          {!net && Math.round(t.pajak) === 0 && ' Beban pajak penghasilan (pajak kini dan tangguhan) belum ada di periode ini: biasanya dicatat lewat jurnal penyesuaian akhir periode, jadi laba bersih setelah pajak masih sama dengan laba sebelum pajak.'}
        </Text>
      </Card>

    </Stack>
  );
}
