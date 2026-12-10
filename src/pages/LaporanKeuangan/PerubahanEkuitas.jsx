// Laporan Perubahan Ekuitas. Angkanya dari buku besar yang sama dengan Neraca dan Laba Rugi
// (lihat equity.js), jadi saldo akhirnya selalu bisa dicocokkan ke Neraca.
//
// Tiga tampilan:
//   - Lengkap: matriks resmi (komponen ekuitas sebagai kolom, penyebab perubahan sebagai baris).
//     Dengan pembanding, periode pembanding ditumpuk di atas periode berjalan.
//   - Ringkas: ekuitas awal + perubahan = ekuitas akhir, satu kolom per periode (bisa per bulan).
//   - Rincian akun: saldo awal, debit, kredit, saldo akhir tiap akun ekuitas (penelusuran).
// Klik baris perubahan untuk melihat jurnal di baliknya; baris laba membuka Laba Rugi.
import { ActionIcon, Box, Button, Card, Group, Menu, SegmentedControl, Stack, Table, Text, UnstyledButton } from '@mantine/core';
import { useMemo, useState } from 'react';
import { BackLink, FormModal, PageIntro } from '@/components/common.jsx';
import { ArrowsLeftRight, CaretDown, DownloadSimple, FileCsv, FilePdf, FileXls, Notebook, Printer } from '@/components/Icon.jsx';
import { COMPANY } from '@/lib/company.js';
import { useData } from '@/lib/store.jsx';
import { Callout } from '@/pages/Pembelian/components.jsx';
import { formatDate } from '@/pages/Penjualan/utils.js';
import { PeriodCard, rangeText, usePeriodFilter } from './PeriodFilter.jsx';
import { AccountLink, moneyShort, MutationTable, num, num0, Stat } from './StatementParts.jsx';
import { buildLedger } from './ledger.js';
import { equityAccounts, equityBlock, equityColumns, refText, SALDO_AWAL, summaryRows } from './equity.js';
import { exportEquityCsv, exportEquityPdf, exportEquityXlsx } from './equityExport.js';

const cellNum = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', textAlign: 'right' };
// Rupiah untuk teks: Rp 784.484.628,00, minus dalam kurung (sama dengan laporan lain).
const rp = (v) => (Math.round(v) < 0 ? `(Rp ${num(-v)})` : `Rp ${num(v)}`);
const tone = (v) => (Math.round(v ?? 0) < 0 ? 'red.8' : 'slate.9');

// Angka dengan ,00 seperti laporan lain; mode per bulan/per tahun memakai angka bulat (`fmt` = num0).
function Num({ v, fw = 500, fmt = num }) {
  return <Table.Td style={cellNum}><Text span fz="sm" fw={fw} c={tone(v)}>{fmt(v)}</Text></Table.Td>;
}

// Baris matriks: satu angka per komponen, lalu total.
function MatrixCells({ vals, cols, total, fw }) {
  return (
    <>
      {cols.map((c) => <Num key={c.key} v={vals[c.key] ?? 0} fw={fw} />)}
      <Num v={total} fw={fw ?? 600} />
    </>
  );
}

function MatrixBlock({ title, block, cols, onPick, showTitle }) {
  const span = cols.length + 2;
  return (
    <>
      {showTitle && (
        <Table.Tr className="bs-section">
          <Table.Td colSpan={span}><Text fz="xs" fw={700} c="slate.7" tt="uppercase">{title}</Text></Table.Td>
        </Table.Tr>
      )}
      <Table.Tr className="bs-group">
        <Table.Td><Text fz="sm" fw={600} c="slate.9">Saldo per {formatDate(block.from)}</Text></Table.Td>
        <MatrixCells vals={block.opening} cols={cols} total={block.total.opening} fw={600} />
      </Table.Tr>
      {block.rows.map((r) => {
        const clickable = r.kind === 'laba' || r.refs.length > 0;
        const open = () => (r.kind === 'laba' ? (window.location.hash = `laporan/laba-rugi?from=${block.from}&to=${block.to}`) : onPick(r));
        const sub = r.kind === 'laba' ? 'Dari Laporan Laba Rugi' : r.empty ? 'Tidak ada transaksi' : `Jurnal ${refText(r.refs)}`;
        return (
          <Table.Tr key={r.key} className={clickable ? 'bs-line' : undefined} onClick={clickable ? open : undefined} style={clickable ? { cursor: 'pointer' } : undefined}>
            <Table.Td pl="xl">
              {clickable ? (
                <UnstyledButton fz="sm" fw={500} c="primary.9" onClick={(e) => { e.stopPropagation(); open(); }} style={{ textAlign: 'left' }}>{r.label}</UnstyledButton>
              ) : <Text fz="sm" c="slate.6">{r.label}</Text>}
              <Text fz={11} c="slate.6">{sub}</Text>
            </Table.Td>
            <MatrixCells vals={r.vals} cols={cols} total={r.total} />
          </Table.Tr>
        );
      })}
      <Table.Tr className="bs-total bs-grand">
        <Table.Td><Text fz="sm" fw={700} c="slate.9">Saldo per {formatDate(block.to)}</Text></Table.Td>
        <MatrixCells vals={block.closing} cols={cols} total={block.total.closing} fw={700} />
      </Table.Tr>
    </>
  );
}

function MatrixTable({ blocks, cols, onPick }) {
  const others = cols.filter((c) => !c.group);
  const grouped = cols.filter((c) => c.group);
  const head = (c) => (
    <>
      <Text span fz="xs" fw={600} c="slate.8" display="block">{c.label}</Text>
      <Text span fz={11} fw={400} c="slate.6" display="block">{c.code}</Text>
    </>
  );
  return (
    <Table horizontalSpacing="md" verticalSpacing="sm" miw={240 + (cols.length + 1) * 130} className="bs-table eq-matrix">
      <Table.Thead>
        <Table.Tr>
          <Table.Th rowSpan={2} fz="xs" c="slate.7" style={{ verticalAlign: 'bottom', minWidth: 220 }}>Uraian</Table.Th>
          {others.map((c) => <Table.Th key={c.key} rowSpan={2} ta="right" w={140} style={{ verticalAlign: 'bottom' }}>{head(c)}</Table.Th>)}
          <Table.Th colSpan={grouped.length} ta="center" fz="xs" c="slate.8">Saldo laba</Table.Th>
          <Table.Th rowSpan={2} ta="right" fz="xs" c="slate.8" w={140} style={{ verticalAlign: 'bottom' }}>Total ekuitas</Table.Th>
        </Table.Tr>
        <Table.Tr>
          {grouped.map((c) => <Table.Th key={c.key} ta="right" w={140}>{head(c)}</Table.Th>)}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {blocks.map((b) => <MatrixBlock key={b.key} title={b.title} block={b.block} cols={cols} onPick={onPick} showTitle={blocks.length > 1} />)}
      </Table.Tbody>
    </Table>
  );
}

function SummaryTable({ columns, multi }) {
  const rows = columns.map((c) => summaryRows(c.block));
  return (
    <Table horizontalSpacing="md" verticalSpacing="sm" miw={280 + columns.length * 150} className="bs-table">
      <Table.Thead>
        <Table.Tr>
          <Table.Th fz="xs" c="slate.7" style={{ minWidth: 220 }}>Uraian</Table.Th>
          {columns.map((c) => <Table.Th key={c.key} fz="xs" c="slate.7" ta="right" w={170}>{c.label}</Table.Th>)}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rows[0].map((r, i) => (
          <Table.Tr key={r.key} className={r.grand ? 'bs-total bs-grand' : r.strong ? 'bs-group' : undefined}>
            <Table.Td pl={r.strong ? undefined : 'xl'}><Text fz="sm" fw={r.strong ? 700 : 400} c="slate.9">{r.label}</Text></Table.Td>
            {rows.map((col, k) => <Num key={columns[k].key} v={col[i].v} fw={r.strong ? 700 : 500} fmt={multi ? num0 : num} />)}
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

function AccountsTable({ acc, range }) {
  return (
    <Table horizontalSpacing="md" verticalSpacing="sm" miw={860} className="bs-table">
      <Table.Thead>
        <Table.Tr>
          <Table.Th w={96} fz="xs" c="slate.7">Kode</Table.Th>
          <Table.Th fz="xs" c="slate.7" style={{ minWidth: 200 }}>Akun</Table.Th>
          {[`Saldo ${formatDate(range[0])}`, 'Debit', 'Kredit', `Saldo ${formatDate(range[1])}`].map((h) => <Table.Th key={h} fz="xs" c="slate.7" ta="right" w={150}>{h}</Table.Th>)}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {acc.rows.map((r) => (
          <Table.Tr key={r.code ?? r.name}>
            <Table.Td><Text fz="xs" c="slate.6" style={{ fontVariantNumeric: 'tabular-nums' }}>{r.code ?? '–'}</Text></Table.Td>
            <Table.Td>
              {r.code ? <AccountLink code={r.code} range={range}>{r.name}</AccountLink> : <Text fz="sm" c="slate.9">{r.name}</Text>}
              {r.derived && <Text fz={11} c="slate.6">Pendapatan dikurangi beban; mutasinya laba (rugi) bersih periode</Text>}
            </Table.Td>
            <Num v={r.opening} />
            <Num v={r.debit} />
            <Num v={r.credit} />
            <Num v={r.closing} fw={600} />
          </Table.Tr>
        ))}
        <Table.Tr className="bs-total bs-grand">
          <Table.Td colSpan={2}><Text fz="sm" fw={700} c="slate.9">Total ekuitas</Text></Table.Td>
          <Num v={acc.total.opening} fw={700} />
          <Num v={acc.total.debit} fw={700} />
          <Num v={acc.total.credit} fw={700} />
          <Num v={acc.total.closing} fw={700} />
        </Table.Tr>
      </Table.Tbody>
    </Table>
  );
}

// Tiga pemeriksaan silang, sebagai titik berwarna: hijau cocok, merah selisih.
function Checks({ block }) {
  const items = [
    ['neraca', `Saldo akhir cocok dengan Neraca per ${formatDate(block.to)}`],
    ['laba', `Laba (rugi) cocok dengan Laba Rugi ${rangeText([block.from, block.to])}`],
    ['awal', `Saldo awal cocok dengan Neraca per ${formatDate(block.before)}`],
  ];
  return (
    <Stack gap={6} px="lg" py="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
      {items.map(([key, label]) => {
        const c = block.checks.find((x) => x.key === key);
        return (
          <Group key={key} gap="xs" wrap="nowrap" align="flex-start">
            <Box w={8} h={8} mt={6} style={{ borderRadius: 4, flex: 'none', background: `var(--mantine-color-${c.ok ? 'green' : 'red'}-7)` }} />
            <Text fz="xs" c="slate.7">
              {c.ok ? label : label.replace('cocok dengan', 'tidak cocok dengan')}: {c.ok ? rp(c.expected) : `selisih ${rp(Math.abs(c.actual - c.expected))}`}
            </Text>
          </Group>
        );
      })}
    </Stack>
  );
}

function RefsModal({ row, opened, onClose }) {
  const rows = [];
  let saldo = 0;
  row.refs.forEach((e) => e.lines.filter((l) => /^3-/.test(l.code ?? '')).forEach((l) => {
    saldo += l.credit - l.debit;
    rows.push({ entry: e, line: l, saldo });
  }));
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={920}
      icon={Notebook}
      title={row.label}
      subtitle={`${row.refs.length} jurnal · ${rp(row.total)}`}
      footer={<Button variant="default" radius="md" onClick={onClose}>Tutup</Button>}
    >
      <MutationTable rows={rows} onOpen={onClose} />
    </FormModal>
  );
}

export default function PerubahanEkuitas({ onBack }) {
  const data = useData();
  const ledger = useMemo(
    () => buildLedger(data),
    [data.sales, data.salesReturns, data.pb, data.stockMoves, data.products, data.aset, data.journals, data.postedLedger], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const { range, cmpRange, compare, months, unit, fieldProps } = usePeriodFilter();
  const [view, setView] = useState('lengkap');
  const [target, setTarget] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);

  const block = useMemo(() => equityBlock(ledger, range[0], range[1]), [ledger, range[0], range[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const prev = useMemo(() => (cmpRange ? equityBlock(ledger, cmpRange[0], cmpRange[1]) : null), [ledger, cmpRange?.[0], cmpRange?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const monthKey = months?.map((m) => m.range.join()).join('|');
  const perMonth = useMemo(() => (months ? months.map((m) => ({ key: m.key, label: m.label, block: equityBlock(ledger, m.range[0], m.range[1]) })) : null), [ledger, monthKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const acc = useMemo(() => equityAccounts(ledger, range[0], range[1]), [ledger, range[0], range[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  // Matriks: pembanding di atas, periode berjalan di bawah (urutan waktu).
  const blocks = [
    ...(prev ? [{ key: 'cmp', title: `Periode pembanding · ${rangeText(cmpRange)}`, block: prev }] : []),
    { key: 'cur', title: `Periode berjalan · ${rangeText(range)}`, block },
  ];
  const cols = equityColumns(blocks.map((b) => b.block));
  const summaryCols = perMonth ?? [
    ...(prev ? [{ key: 'cmp', label: rangeText(cmpRange), block: prev }] : []),
    { key: 'cur', label: rangeText(range), block },
  ];
  const periodLine = months
    ? `Per ${unit === 'year' ? 'tahun' : 'bulan'}, ${rangeText(range)}`
    : `${rangeText(range)}${compare ? ` dibandingkan ${rangeText(cmpRange)}` : ''}`;
  const failed = blocks.flatMap((b) => b.block.checks.filter((c) => !c.ok));
  const saldoAwal = block.closing[SALDO_AWAL] ?? 0;
  const pick = (r) => { setTarget(r); setModalOpen(true); };

  const exportAs = (format) => {
    const spec = { company: COMPANY.name, period: periodLine, blocks, cols, acc, range, summaryCols, multi: !!perMonth, view, filename: `perubahan-ekuitas-${range[1]}.${format}` };
    if (format === 'pdf') exportEquityPdf(spec);
    else if (format === 'xlsx') exportEquityXlsx(spec);
    else exportEquityCsv(spec);
  };

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" w="100%">
      <BackLink label="Kembali ke Pusat Laporan" onClick={onBack} />
      <PageIntro
        icon={ArrowsLeftRight}
        title="Perubahan Ekuitas"
        description="Penyebab ekuitas berubah dari awal ke akhir periode: laba atau rugi, setoran modal, prive atau dividen, dan cadangan. Saldo akhirnya dicocokkan dengan Neraca."
        actions={
          <>
            <ActionIcon variant="default" size={36} radius="md" aria-label="Cetak laporan" onClick={() => window.print()}><Printer size={16} /></ActionIcon>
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

      <PeriodCard {...fieldProps} />

      {failed.length > 0 && (
        <Callout tone="stop" title="Laporan tidak cocok dengan Neraca atau Laba Rugi">
          Ada jurnal ekuitas yang jenisnya tidak dikenali (mis. jurnal penutup yang tidak lengkap). Periksa jurnal ke akun 3-xxxxx di periode ini.
        </Callout>
      )}
      {Math.round(saldoAwal) !== 0 && (
        <Callout tone="warn" title={`Ekuitas Saldo Awal masih ${rp(saldoAwal)}`}>
          Akun ini hanya penampung saat migrasi saldo awal. Pindahkan saldonya ke modal disetor atau saldo laba lewat jurnal umum supaya komposisi ekuitas terbaca.
        </Callout>
      )}

      <Card withBorder radius="lg" padding={0} bg="white">
        <Box className="bs-stats">
          <Stat label="Ekuitas awal" value={moneyShort(block.total.opening)} negative={Math.round(block.total.opening) < 0} delta={`Per ${formatDate(block.from)}`}
            parts={block.openingAdj ? [['Penyesuaian', block.openingAdj]] : []} />
          <Stat label={block.profit < 0 ? 'Rugi periode' : 'Laba periode'} value={moneyShort(block.profit)} negative={Math.round(block.profit) < 0} delta="Dari Laporan Laba Rugi" />
          <Stat label="Transaksi pemilik" value={Math.round(block.ownerNet) === 0 ? '–' : moneyShort(block.ownerNet)} negative={Math.round(block.ownerNet) < 0} delta={Math.round(block.ownerNet) === 0 ? 'Tidak ada setoran atau prive' : 'Setoran dikurangi prive / dividen'} />
          <Stat label="Ekuitas akhir" value={moneyShort(block.total.closing)} negative={Math.round(block.total.closing) < 0}
            tone={failed.length ? 'red.8' : undefined}
            delta={failed.length ? 'Tidak cocok dengan Neraca' : `Per ${formatDate(block.to)} · cocok dengan Neraca`} />
        </Box>
      </Card>

      <Card withBorder radius="lg" padding={0} bg="white">
        <Group justify="flex-end" gap="sm" px="lg" py="sm" bg="slate.0" className="no-print" style={{ borderBottom: '1px solid var(--mantine-color-gray-3)' }}>
          <SegmentedControl size="sm" radius="md" aria-label="Tampilan" value={view} onChange={setView}
            data={[{ value: 'lengkap', label: 'Lengkap' }, { value: 'ringkas', label: 'Ringkas' }, { value: 'akun', label: 'Rincian akun' }]} />
        </Group>

        <Stack gap={2} align="center" px="lg" pt="lg" pb="md">
          <Text fz="sm" c="slate.7">{COMPANY.name}</Text>
          <Text fz="lg" fw={700} c="slate.9">Laporan Perubahan Ekuitas</Text>
          <Text fz="sm" c="slate.7" ta="center">{view === 'ringkas' ? periodLine : view === 'akun' ? rangeText(range) : blocks.length > 1 ? periodLine : rangeText(range)}</Text>
          <Text fz="xs" c="slate.6">(Dinyatakan dalam Rupiah)</Text>
        </Stack>
        {months && view === 'lengkap' && (
          <Text fz="xs" c="slate.6" ta="center" pb="sm">Tampilan Lengkap memakai seluruh rentang. Pilih Ringkas untuk melihat per {unit === 'year' ? 'tahun' : 'bulan'}.</Text>
        )}
        <Box className="bs-sheet">
          {view === 'lengkap' && <MatrixTable blocks={blocks} cols={cols} onPick={pick} />}
          {view === 'ringkas' && <SummaryTable columns={summaryCols} multi={!!perMonth} />}
          {view === 'akun' && <AccountsTable acc={acc} range={range} />}
        </Box>
        <Checks block={block} />
        <Text fz="xs" c="slate.6" px="lg" py="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
          Saldo laba belum dicadangkan = Laba Ditahan (3-10002) ditambah laba rugi yang belum ditutup. Angka dalam kurung berarti minus, tanda - berarti nol. Klik baris perubahan untuk melihat jurnalnya.
        </Text>
      </Card>

      {target && <RefsModal row={target} opened={modalOpen} onClose={() => setModalOpen(false)} />}
    </Stack>
  );
}
