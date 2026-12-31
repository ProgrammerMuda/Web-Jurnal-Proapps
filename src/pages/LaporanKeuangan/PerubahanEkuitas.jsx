import {
  ActionIcon,
  Box,
  Button,
  Card,
  Group,
  Menu,
  SegmentedControl,
  Stack,
  Table,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { useMemo, useState } from 'react';
import { BackLink, FormModal, PageIntro } from '@/components/common.jsx';
import {
  ArrowsLeftRight,
  CaretDown,
  DownloadSimple,
  FileCsv,
  FilePdf,
  FileXls,
  Notebook,
  Printer,
} from '@/components/Icon.jsx';
import { COMPANY } from '@/lib/company.js';
import { useNonprofit } from '@/lib/entity.js';
import { useData } from '@/lib/store.jsx';
import { Callout } from '@/pages/Pembelian/components.jsx';
import { formatDate } from '@/pages/Penjualan/utils.js';
import { PeriodCard, rangeText, usePeriodFilter } from './PeriodFilter.jsx';
import { useTagFilter } from './tagFilter.jsx';
import { tagQuery } from './tagHash.js';
import { AccountLink, moneyShort, MutationTable, num, num0, Stat } from './StatementParts.jsx';
import { buildLedger } from './ledger.js';
import {
  fundColumns,
  netAssetBlock,
  fundReviewText,
  equityAccounts,
  equityBlock,
  equityColumns,
  refText,
  SALDO_AWAL,
  summaryRows,
} from './equity.js';
import { exportEquityCsv, exportEquityPdf, exportEquityXlsx } from './equityExport.js';

const cellNum = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', textAlign: 'right' };
// Rupiah untuk teks: Rp 784.484.628,00, minus dalam kurung (sama dengan laporan lain).
const rp = (v) => (!v ? 'Rp 0,00' : v < 0 ? `(Rp ${num(-v)})` : `Rp ${num(v)}`);
const tone = (v) => (v < 0 ? 'red.8' : 'slate.9');

// Angka dengan ,00 seperti laporan lain; mode per bulan/per tahun memakai angka bulat (`fmt` = num0).
function Num({ v, fw = 500, fmt = num }) {
  return (
    <Table.Td style={cellNum}>
      <Text span fz="sm" fw={fw} c={tone(v)}>
        {fmt(v)}
      </Text>
    </Table.Td>
  );
}

// Baris matriks: satu angka per komponen, lalu total.
function MatrixCells({ vals, cols, total, fw }) {
  return (
    <>
      {cols.map((c) => (
        <Num key={c.key} v={vals[c.key] ?? 0} fw={fw} />
      ))}
      <Num v={total} fw={fw ?? 600} />
    </>
  );
}

function MatrixBlock({ title, block, cols, onPick, showTitle, net }) {
  const span = cols.length + 2;
  return (
    <>
      {showTitle && (
        <Table.Tr className="bs-section">
          <Table.Td colSpan={span}>
            <Text fz="xs" fw={700} c="slate.7" tt="uppercase">
              {title}
            </Text>
          </Table.Td>
        </Table.Tr>
      )}
      <Table.Tr className="bs-group">
        <Table.Td>
          <Text fz="sm" fw={600} c="slate.9">
            Saldo awal · {formatDate(block.from)}
          </Text>
        </Table.Td>
        <MatrixCells vals={block.opening} cols={cols} total={block.total.opening} fw={600} />
      </Table.Tr>
      {block.rows.map((r) => {
        const clickable = r.kind === 'laba' || r.refs.length > 0;
        const open = () =>
          r.kind === 'laba'
            ? (window.location.hash = `laporan/laba-rugi?from=${block.from}&to=${block.to}${tagQuery()}`)
            : onPick(r);
        const sub =
          r.kind === 'subtotal'
            ? null
            : r.kind === 'laba'
              ? (net ? 'Dari Laporan Penghasilan Komprehensif' : 'Dari Laporan Laba Rugi')
              : !r.refs.length
                ? 'Tidak ada transaksi'
                : `Jurnal ${refText(r.refs)}`;
        return (
          <Table.Tr
            key={r.key}
            className={clickable ? 'bs-line' : r.kind === 'subtotal' ? 'bs-total' : undefined}
            onClick={clickable ? open : undefined}
            style={clickable ? { cursor: 'pointer' } : undefined}
          >
            <Table.Td pl="xl">
              {clickable ? (
                <UnstyledButton
                  fz="sm"
                  fw={500}
                  c="primary.9"
                  onClick={(e) => {
                    e.stopPropagation();
                    open();
                  }}
                  style={{ textAlign: 'left' }}
                >
                  {r.label}
                </UnstyledButton>
              ) : (
                <Text fz="sm" fw={r.kind === 'subtotal' ? 700 : 400} c="slate.8">
                  {r.label}
                </Text>
              )}
              {sub && (
                <Text fz={11} c="slate.6">
                  {sub}
                </Text>
              )}
            </Table.Td>
            <MatrixCells vals={r.vals} cols={cols} total={r.total} />
          </Table.Tr>
        );
      })}
      <Table.Tr className="bs-total bs-grand">
        <Table.Td>
          <Text fz="sm" fw={700} c="slate.9">
            Saldo akhir · {formatDate(block.to)}
          </Text>
        </Table.Td>
        <MatrixCells vals={block.closing} cols={cols} total={block.total.closing} fw={700} />
      </Table.Tr>
    </>
  );
}

function MatrixTable({ blocks, cols, onPick, net }) {
  const head = (c) => (
    <>
      <Text span fz="xs" fw={600} c="slate.8" display="block">
        {c.label}
      </Text>
      <Text span fz={11} fw={400} c="slate.6" display="block">
        {c.code}
      </Text>
    </>
  );
  return (
    <Table
      horizontalSpacing="md"
      verticalSpacing="sm"
      miw={240 + (cols.length + 1) * 130}
      className="bs-table eq-matrix"
    >
      <Table.Thead>
        <Table.Tr>
          <Table.Th style={{ minWidth: 220 }}>Uraian</Table.Th>
          {cols.map((c) => (
            <Table.Th key={c.key} ta="right" w={net ? 190 : 140}>
              {head(c)}
            </Table.Th>
          ))}
          <Table.Th ta="right" w={net ? 170 : 140}>
            {net ? 'Total aset neto' : 'Total ekuitas'}
          </Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {blocks.map((b) => (
          <MatrixBlock
            net={net}
            key={b.key}
            title={b.title}
            block={b.block}
            cols={cols}
            onPick={onPick}
            showTitle={blocks.length > 1}
          />
        ))}
      </Table.Tbody>
    </Table>
  );
}

function SummaryTable({ columns, multi, onPick }) {
  const rows = columns.map((c) => summaryRows(c.block));
  return (
    <Table
      horizontalSpacing="md"
      verticalSpacing="sm"
      miw={280 + columns.length * 150}
      className="bs-table"
    >
      <Table.Thead>
        <Table.Tr>
          <Table.Th fz="xs" c="slate.7" style={{ minWidth: 220 }}>
            Uraian
          </Table.Th>
          {columns.map((c) => (
            <Table.Th key={c.key} fz="xs" c="slate.7" ta="right" w={170}>
              {c.label}
            </Table.Th>
          ))}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rows[0].map((r, i) => (
          <Table.Tr
            key={r.key}
            className={r.grand ? 'bs-total bs-grand' : r.strong ? 'bs-group' : undefined}
          >
            <Table.Td pl={r.strong ? undefined : 'xl'}>
              <Text fz="sm" fw={r.strong ? 700 : 400} c="slate.9">
                {r.label}
              </Text>
            </Table.Td>
            {rows.map((col, k) => {
              const item = col[i];
              const current = columns[k].block;
              const fmt = multi && Number.isInteger(item.v) ? num0 : num;
              const key = columns[k].key;
              if (!item.refs?.length && item.kind !== 'laba')
                return <Num key={key} v={item.v} fw={r.strong ? 700 : 500} fmt={fmt} />;
              return (
                <Table.Td key={key} style={cellNum}>
                  <UnstyledButton
                    fz="sm"
                    c={item.v < 0 ? 'red.8' : 'primary.9'}
                    td="underline"
                    aria-label={item.label + ' · ' + columns[k].label + ' · ' + fmt(item.v)}
                    onClick={() =>
                      item.kind === 'laba'
                        ? (window.location.hash =
                            'laporan/laba-rugi?from=' + current.from + '&to=' + current.to + tagQuery())
                        : onPick(item)
                    }
                  >
                    {fmt(item.v)}
                  </UnstyledButton>
                </Table.Td>
              );
            })}
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

function AccountsTable({ acc, range, net }) {
  return (
    <Table horizontalSpacing="md" verticalSpacing="sm" miw={860} className="bs-table">
      <Table.Thead>
        <Table.Tr>
          <Table.Th w={96} fz="xs" c="slate.7">
            Kode
          </Table.Th>
          <Table.Th fz="xs" c="slate.7" style={{ minWidth: 200 }}>
            Akun
          </Table.Th>
          {[
            `Saldo ${formatDate(range[0])}`,
            'Debit',
            'Kredit',
            `Saldo ${formatDate(range[1])}`,
          ].map((h) => (
            <Table.Th key={h} fz="xs" c="slate.7" ta="right" w={150}>
              {h}
            </Table.Th>
          ))}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {acc.rows.map((r) => (
          <Table.Tr key={r.code ?? r.name}>
            <Table.Td>
              <Text fz="xs" c="slate.6" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {r.code ?? '–'}
              </Text>
            </Table.Td>
            <Table.Td>
              {r.code ? (
                <AccountLink code={r.code} range={range}>
                  {r.name}
                </AccountLink>
              ) : (
                <Text fz="sm" c="slate.9">
                  {r.name}
                </Text>
              )}
              {r.derived && (
                <Text fz={11} c="slate.6">
                  Pendapatan dikurangi beban; mutasinya laba (rugi) bersih periode
                </Text>
              )}
            </Table.Td>
            <Num v={r.opening} />
            <Num v={r.debit} />
            <Num v={r.credit} />
            <Num v={r.closing} fw={600} />
          </Table.Tr>
        ))}
        <Table.Tr className="bs-total bs-grand">
          <Table.Td colSpan={2}>
            <Text fz="sm" fw={700} c="slate.9">
              {net ? 'Total aset neto' : 'Total ekuitas'}
            </Text>
          </Table.Td>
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
function Checks({ block, net }) {
  const items = [
    ['neraca', `Saldo akhir cocok dengan ${net ? 'Laporan Posisi Keuangan' : 'Neraca'} per ${formatDate(block.to)}`],
    [
      'laba',
      `${net ? 'Surplus (defisit)' : 'Laba (rugi)'} cocok dengan ${net ? 'Laporan Penghasilan Komprehensif' : 'Laba Rugi'} ${rangeText([block.from, block.to])}`,
    ],
    ['awal', `Saldo awal cocok dengan ${net ? 'Laporan Posisi Keuangan' : 'Neraca'} per ${formatDate(block.before)}`],
  ];
  return (
    <Stack gap={6} px="lg" py="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
      {items.map(([key, label]) => {
        const c = block.checks.find((x) => x.key === key);
        return (
          <Group key={key} gap="xs" wrap="nowrap" align="flex-start">
            <Box
              w={8}
              h={8}
              mt={6}
              style={{
                borderRadius: 4,
                flex: 'none',
                background: `var(--mantine-color-${c.ok ? 'green' : 'red'}-7)`,
              }}
            />
            <Text fz="xs" c="slate.7">
              {c.ok ? label : label.replace('cocok dengan', 'tidak cocok dengan')}:{' '}
              {c.ok ? rp(c.expected) : `selisih ${rp(Math.abs(c.actual - c.expected))}`}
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
  row.refs.forEach((e) =>
    e.lines.forEach((l) => {
      saldo += l.credit - l.debit;
      rows.push({ entry: e, line: l, saldo });
    }),
  );
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={920}
      icon={Notebook}
      title={row.label}
      subtitle={`${row.refs.length} jurnal · ${rp(row.total)}`}
      footer={
        <Button variant="default" radius="md" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      <MutationTable rows={rows} onOpen={onClose} />
    </FormModal>
  );
}

export default function PerubahanEkuitas({ onBack }) {
  const data = useData();
  const book = useMemo(() => buildLedger(data), [data]);
  const tags = useTagFilter(book);
  const { ledger } = tags;
  const { range, cmpRange, compare, months, unit, fieldProps } = usePeriodFilter();
  const net = useNonprofit();
  const [commercialView, setCommercialView] = useState('ringkas');
  const [netView, setNetView] = useState('lengkap');
  const view = net ? netView : commercialView;
  const setView = net ? setNetView : setCommercialView;
  const title = net ? 'Laporan Perubahan Aset Neto' : 'Laporan Perubahan Modal';
  const noun = net ? 'Aset neto' : 'Ekuitas';
  const [target, setTarget] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [from, to] = range;
  const [cmpFrom, cmpTo] = cmpRange ?? [];
  const block = useMemo(() => equityBlock(ledger, from, to), [ledger, from, to]);
  const prev = useMemo(
    () => (cmpFrom && cmpTo ? equityBlock(ledger, cmpFrom, cmpTo) : null),
    [ledger, cmpFrom, cmpTo],
  );
  const perMonth = useMemo(
    () =>
      months
        ? months.map((m) => ({
            key: m.key,
            label: m.label,
            block: equityBlock(ledger, m.range[0], m.range[1]),
          }))
        : null,
    [ledger, months],
  );
  const acc = useMemo(() => equityAccounts(ledger, from, to), [ledger, from, to]);

  // Matriks: pembanding di atas, periode berjalan di bawah (urutan waktu).
  const periods = [
    ...(prev
      ? [{ key: 'cmp', title: `Periode pembanding · ${rangeText(cmpRange)}`, block: prev }]
      : []),
    { key: 'cur', title: `Periode berjalan · ${rangeText(range)}`, block },
  ];
  const blocks = net
    ? (perMonth ? perMonth.map((c) => ({ ...c, title: c.label })) : periods).map((c) => ({
        ...c,
        block: netAssetBlock(ledger, c.block),
      }))
    : periods;
  const report = net && perMonth ? netAssetBlock(ledger, block) : blocks.at(-1).block;
  const cols = net ? fundColumns : equityColumns(blocks.map((b) => b.block));
  const summaryCols = perMonth ?? [
    ...(prev ? [{ key: 'cmp', label: rangeText(cmpRange), block: prev }] : []),
    { key: 'cur', label: rangeText(range), block },
  ];
  const periodLine = (months
    ? `Per ${unit === 'year' ? 'tahun' : 'bulan'}, ${rangeText(range)}`
    : `${rangeText(range)}${compare ? ` dibandingkan ${rangeText(cmpRange)}` : ''}`) + tags.suffix;
  const warning = fundReviewText(blocks);
  const failed = [...blocks.map((b) => b.block), report].flatMap((b) =>
    b.checks.filter((c) => !c.ok),
  );
  const hasOwner = block.rows.some((r) => r.kind === 'owner' && r.refs.length);
  const review = blocks.some((b) => b.block.rows.some((r) => r.kind === 'review'));
  const saldoAwal = block.closing[SALDO_AWAL] ?? 0;
  const pick = (r) => {
    setTarget(r);
    setModalOpen(true);
  };

  const exportAs = (format) => {
    const spec = {
      title,
      net,
      report,
      company: COMPANY.name,
      period: periodLine,
      tagText: tags.suffix,
      blocks,
      cols,
      acc,
      range,
      summaryCols,
      multi: !!perMonth,
      view,
      filename: `perubahan-${net ? 'aset-neto' : 'modal'}-${range[1]}.${format}`,
    };
    if (format === 'pdf') exportEquityPdf(spec);
    else if (format === 'xlsx') exportEquityXlsx(spec);
    else exportEquityCsv(spec);
  };

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" w="100%">
      <BackLink label="Kembali ke Pusat Laporan" onClick={onBack} />
      <PageIntro
        icon={ArrowsLeftRight}
        title={title}
        description={
          net
            ? 'Bandingkan perubahan aset neto dengan dan tanpa pembatasan selama periode yang dipilih.'
            : 'Telusuri perubahan modal dari saldo awal hingga saldo akhir periode.'
        }
        actions={
          <>
            <ActionIcon
              variant="default"
              size={36}
              radius="md"
              aria-label="Cetak laporan"
              onClick={() => window.print()}
            >
              <Printer size={16} />
            </ActionIcon>
            <Menu position="bottom-end" width={240} shadow="md" radius="md">
              <Menu.Target>
                <Button
                  variant="default"
                  radius="md"
                  leftSection={<DownloadSimple size={16} />}
                  rightSection={<CaretDown size={14} />}
                >
                  Ekspor
                </Button>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>Pilih format ekspor</Menu.Label>
                <Menu.Item leftSection={<FilePdf size={18} />} onClick={() => exportAs('pdf')}>
                  Dokumen PDF (.pdf)
                </Menu.Item>
                <Menu.Item leftSection={<FileXls size={18} />} onClick={() => exportAs('xlsx')}>
                  Spreadsheet Excel (.xlsx)
                </Menu.Item>
                <Menu.Item leftSection={<FileCsv size={18} />} onClick={() => exportAs('csv')}>
                  Data CSV (.csv)
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </>
        }
      />

      <PeriodCard {...fieldProps} tagField={tags.field} />

      {failed.length > 0 && (
        <Callout tone="stop" title={net ? 'Periksa saldo aset neto dan hasil periode berjalan' : 'Laporan tidak cocok dengan Neraca atau Laba Rugi'}>
          Ada jurnal ekuitas yang jenisnya tidak dikenali (mis. jurnal penutup yang tidak lengkap).
          Periksa jurnal ke akun 3-xxxxx di periode ini.
        </Callout>
      )}
      {warning && (
        <Callout tone="warn" title="Periksa pemindahan dana cadangan">
          {warning} Cocokkan nilai pemindahan dan pembalikan dengan jurnal penutup.
        </Callout>
      )}
      {review && (
        <Callout tone="warn" title="Ada transaksi pemilik di buku ini">
          Periksa setoran modal dan dividen pada baris bertanda “Tinjau”. Nilainya ditampilkan
          terpisah dari surplus atau defisit.
        </Callout>
      )}
      {!net && Math.round(saldoAwal) !== 0 && (
        <Callout tone="warn" title={`Ekuitas Saldo Awal masih ${rp(saldoAwal)}`}>
          Akun ini hanya penampung saat migrasi saldo awal. Pindahkan saldonya ke modal disetor atau
          saldo laba lewat jurnal umum supaya komposisi ekuitas terbaca.
        </Callout>
      )}

      <Card withBorder radius="lg" padding={0} bg="white">
        <Box className="bs-stats">
          <Stat
            label={noun + ' awal'}
            value={moneyShort(block.total.opening)}
            negative={Math.round(block.total.opening) < 0}
            delta={`Per ${formatDate(block.from)}`}
            parts={block.openingAdj ? [['Penyesuaian', block.openingAdj]] : []}
          />
          <Stat
            label={
              net
                ? block.profit < 0
                  ? 'Defisit periode'
                  : 'Surplus periode'
                : block.profit < 0
                  ? 'Rugi periode'
                  : 'Laba periode'
            }
            value={moneyShort(block.profit)}
            negative={Math.round(block.profit) < 0}
            delta={net ? 'Dari Laporan Penghasilan Komprehensif' : 'Dari Laporan Laba Rugi'}
          />
          {net ? (
            <Stat
              label="Saldo akhir sinking fund"
              value={moneyShort(report.closing.restricted)}
              negative={report.closing.restricted < 0}
              delta={warning ? 'Klasifikasi perlu ditinjau' : 'Aset neto dengan pembatasan'}
            />
          ) : (
            <Stat
              label="Transaksi pemilik"
              value={Math.round(block.ownerNet) === 0 ? '–' : moneyShort(block.ownerNet)}
              negative={Math.round(block.ownerNet) < 0}
              delta={
                !hasOwner ? 'Tidak ada setoran atau prive' : 'Setoran dikurangi prive / dividen'
              }
            />
          )}
          <Stat
            label={noun + ' akhir'}
            value={moneyShort(block.total.closing)}
            negative={Math.round(block.total.closing) < 0}
            tone={failed.length ? 'red.8' : undefined}
            delta={
              failed.length
                ? 'Periksa rekonsiliasi'
                : warning
                  ? 'Periksa klasifikasi dana'
                  : `Per ${formatDate(block.to)} · cocok dengan ${net ? 'Laporan Posisi Keuangan' : 'Neraca'}`
            }
          />
        </Box>
      </Card>

      <Card withBorder radius="lg" padding={0} bg="white">
        <Group
          justify="flex-end"
          gap="sm"
          px="lg"
          py="sm"
          bg="slate.0"
          className="no-print"
          style={{ borderBottom: '1px solid var(--mantine-color-gray-3)' }}
        >
          <SegmentedControl
            size="sm"
            radius="md"
            aria-label="Tampilan"
            value={view}
            onChange={setView}
            data={[
              ...(net
                ? [{ value: 'lengkap', label: 'Aset neto' }]
                : [
                    { value: 'ringkas', label: 'Perubahan modal' },
                    { value: 'lengkap', label: 'Matriks' },
                  ]),
              { value: 'akun', label: 'Rincian akun' },
            ]}
          />
        </Group>

        <Stack gap={2} align="center" px="lg" pt="lg" pb="md">
          <Text fz="sm" c="slate.7">
            {COMPANY.name}
          </Text>
          <Text fz="lg" fw={700} c="slate.9">
            {title}
          </Text>
          <Text fz="sm" c="slate.7" ta="center">
            {view === 'ringkas'
              ? periodLine
              : view === 'akun' || blocks.length === 1
                ? rangeText(range) + tags.suffix
                : periodLine}
          </Text>
          <Text fz="xs" c="slate.6">
            (Dinyatakan dalam Rupiah)
          </Text>
        </Stack>
        {!net && months && view === 'lengkap' && (
          <Text fz="xs" c="slate.6" ta="center" pb="sm">
            Matriks memakai seluruh rentang. Pilih Perubahan modal untuk melihat per{' '}
            {unit === 'year' ? 'tahun' : 'bulan'}.
          </Text>
        )}
        <Box className="bs-sheet">
          {view === 'lengkap' && (
            <MatrixTable net={net} blocks={blocks} cols={cols} onPick={pick} />
          )}
          {view === 'ringkas' && (
            <SummaryTable onPick={pick} columns={summaryCols} multi={!!perMonth} />
          )}
          {view === 'akun' && <AccountsTable net={net} acc={acc} range={range} />}
        </Box>
        <Checks block={report} net={net} />
        <Text
          fz="xs"
          c="slate.6"
          px="lg"
          py="sm"
          style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}
        >
          {net
            ? 'Dana dengan pembatasan mencakup cadangan (3-10001), pendapatan dana cadangan (4-20012), serta jasa giro dan pajaknya yang ditandai “sinking fund” atau “dana cadangan” di jurnal. Alokasi dan penggunaan dana tidak mengubah total aset neto.'
            : view === 'ringkas'
              ? 'Dana cadangan sudah termasuk dalam ekuitas awal. Buka Matriks untuk melihat pembentukan dan penggunaan cadangan.'
              : 'Saldo laba belum dicadangkan mencakup laba ditahan (3-10002) dan laba rugi yang belum ditutup.'}
        </Text>
      </Card>

      {target && <RefsModal row={target} opened={modalOpen} onClose={() => setModalOpen(false)} />}
    </Stack>
  );
}
