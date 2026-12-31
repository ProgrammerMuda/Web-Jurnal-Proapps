import { Fragment, useMemo, useState, useTransition } from 'react';
import {
  Anchor,
  Box,
  Button,
  Card,
  Group,
  Menu,
  Pagination,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  UnstyledButton,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import DateField from '@/components/DateField.jsx';
import { BackLink, FormModal, PageIntro } from '@/components/common.jsx';
import { CaretDown, DownloadSimple, FileCsv, FilePdf, FileXls, MagnifyingGlass, Notebook, Printer } from '@/components/Icon.jsx';
import { BUCKETS } from '@/lib/aging.js';
import { useData } from '@/lib/store.jsx';
import { TODAY } from '@/pages/Penjualan/data.js';
import { formatDate } from '@/pages/Penjualan/utils.js';
import { buildLedger } from './ledger.js';
import { agingReport, groupsOf, matrix, sumBalance } from './aging.js';
import { agingCsv, agingExcel, downloadAgingPdf } from './agingExport.js';
import { PRESETS } from './PeriodFilter.jsx';
import { useTagFilter } from './tagFilter.jsx';
import { moneyShort, MutationTable, num, Stat } from './StatementParts.jsx';

// Rupiah lengkap untuk teks cek (nol ditulis Rp 0,00, bukan "-"); kartu nol ditulis "–".
const rp = (v) => (Math.round(v) ? `Rp ${num(v)}` : 'Rp 0,00');
const short = (v) => (Math.round(v) ? moneyShort(v) : '–');
import './aging.css';

const PER_PAGE = 50;
// Pilihan periodenya sama dengan laporan lain. Umur dihitung per tanggal akhir periode, seperti Neraca.
const asOfDate = ({ preset, date }) => PRESETS.find((p) => p.value === preset)?.range?.[1] ?? date;

// Lima kelompok umur: nilai dan jumlah fakturnya, diklik untuk menyaring tabel.
function BucketPicker({ rows, active, onPick }) {
  return (
    <SimpleGrid cols={{ base: 1, md: 5 }} spacing="xs" mt="lg">
      {BUCKETS.map((b) => {
        const list = rows.filter((r) => r.bucket === b.key);
        return (
          <UnstyledButton
            key={b.key}
            className="aging-bucket"
            aria-pressed={active === b.key}
            disabled={!list.length}
            onClick={() => onPick(active === b.key ? null : b.key)}
          >
            <Group gap={8} wrap="nowrap">
              <Box className="aging-dot" bg={b.color} />
              <Text fz="sm" c="slate.7">{b.label}</Text>
            </Group>
            <Text fz="md" fw={600} c="slate.9" className="aging-bucket-value bs-figure">{short(sumBalance(list))}</Text>
            <Text fz="xs" c="slate.6" className="aging-bucket-count">{list.length} faktur</Text>
          </UnstyledButton>
        );
      })}
    </SimpleGrid>
  );
}

function Cells({ values }) {
  return values.map((v, i) => (
    <Table.Td key={i} ta="right" c={v < 0 ? 'red.8' : undefined}>
      {num(v)}
    </Table.Td>
  ));
}
function InvoiceRow({ row, flat }) {
  return (
    <Table.Tr>
      <Table.Td>
        <Anchor href={row.href} size="sm">
          {row.number}
        </Anchor>
        <Text size="xs" c="dimmed">
          {flat && row.party + ' · '}
          {formatDate(row.date)} · JT {formatDate(row.due)}
        </Text>
        <Text size="xs" c="dimmed">
          {row.late > 0 ? row.late + ' hari terlambat' : 'Belum lewat jatuh tempo'}
        </Text>
      </Table.Td>
      <Cells values={matrix([row])} />
    </Table.Tr>
  );
}
function Report({ kind, onBack, onNavigate, data }) {
  const ar = kind === 'piutang';
  // `period` = isian yang tampil, `applied` = yang dihitung. Tanggal kosong, lewat hari ini, atau yang
  // tahunnya belum selesai diketik (0202) tidak menghitung ulang; laporan tetap di tanggal terakhir yang sah.
  const [applied, setApplied] = useState({ preset: 'month', date: '' });
  const [period, setPeriod] = useState(applied);
  const [pending, startTransition] = useTransition();
  const date = asOfDate(applied);
  const pickedDate = asOfDate(period);
  const dateError = !pickedDate ? 'Isi tanggalnya' : pickedDate > TODAY ? 'Tanggal tidak boleh setelah hari ini' : null;
  const [mode, setMode] = useState('party');
  const [search, setSearch] = useState('');
  const [query] = useDebouncedValue(search, 300);
  const [bucket, setBucket] = useState(null);
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState(new Set());
  const [vendor, setVendor] = useState(null);
  const [modal, setModal] = useState(false);
  const ledger = useMemo(() => buildLedger(data), [data]);
  const tags = useTagFilter(ledger);
  const { active, match, text } = tags;
  const report = useMemo(
    () => agingReport(data, ledger, date, kind, { active, match, text }),
    [data, ledger, date, kind, active, match, text],
  );
  const rows = report.rows.filter((r) =>
    (!bucket || r.bucket === bucket) && [r.party, r.number, r.unit].some((s) => s?.toLowerCase().includes(query.trim().toLowerCase())),
  );
  const groups = groupsOf(rows, mode === 'unit');
  const totals = matrix(rows);
  const total = totals[5];
  const pct = (v) =>
    total ? ((100 * v) / total).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%' : '–';
  const overdue = report.rows.filter((r) => r.late > 0);
  const bucketLabel = BUCKETS.find((b) => b.key === bucket)?.label;
  const narrowed = !!bucket || !!query.trim();
  const list = mode === 'invoice' ? rows : groups;
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const at = Math.min(page, pages);
  const shown = list.slice((at - 1) * PER_PAGE, at * PER_PAGE);
  const noun = mode === 'invoice' ? 'faktur' : mode === 'unit' ? 'unit' : report.partyLabel.toLowerCase();
  function changePeriod(next) {
    setPeriod(next);
    const d = asOfDate(next);
    if (!d || d < '2000-01-01' || d > TODAY) return;
    startTransition(() => {
      setApplied(next);
      setPage(1);
    });
  }
  const options = [
    { value: 'party', label: report.partyLabel },
    { value: 'invoice', label: 'Faktur' },
  ];
  if (ar && report.rows.some((r) => r.unit)) options.push({ value: 'unit', label: 'Unit' });
  function toggle(key) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }
  return (
    <Stack p="lg" gap="lg" maw={1440} mx="auto" w="100%">
      <BackLink label="Kembali ke Pusat Laporan" onClick={onBack} />
      <PageIntro
        icon={Notebook}
        title={report.title}
        description={
          ar
            ? 'Sisa tagihan pelanggan menurut jatuh tempo faktur.'
            : 'Sisa tagihan vendor menurut jatuh tempo faktur.'
        }
        actions={
          <Group>
            <Button
              variant="default"
              leftSection={<Printer size={16} />}
              onClick={() => window.print()}
            >
              Cetak
            </Button>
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
                <Menu.Item leftSection={<FilePdf size={18} />} onClick={() => downloadAgingPdf(report)}>Dokumen PDF (.pdf)</Menu.Item>
                <Menu.Item leftSection={<FileXls size={18} />} onClick={() => agingExcel(report)}>Spreadsheet Excel (.xlsx)</Menu.Item>
                <Menu.Item leftSection={<FileCsv size={18} />} onClick={() => agingCsv(report)}>Data CSV (.csv)</Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        }
      />
      <Card withBorder radius="lg" className="no-print">
        <Group align="flex-start" gap="md">
          <Box flex={{ base: '1 1 100%', sm: '0 1 400px' }} miw={0}>
            <Text fz="sm" fw={500} c="slate.9" mb={6}>Per tanggal</Text>
            <Group gap={8} align="flex-start">
              <Select
                flex="1 1 150px"
                miw={0}
                aria-label="Periode"
                data={PRESETS.map(({ value, label }) => ({ value, label }))}
                value={period.preset}
                allowDeselect={false}
                onChange={(preset) => changePeriod({ preset, date: pickedDate })}
              />
              <DateField
                flex="1 1 150px"
                miw={0}
                aria-label="Per tanggal"
                value={pickedDate}
                max={TODAY}
                error={dateError}
                onChange={(e) => changePeriod({ preset: 'custom', date: e.currentTarget.value })}
              />
            </Group>
          </Box>
          {tags.field && <Box flex={{ base: '1 1 100%', sm: '0 1 280px' }} miw={0}>{tags.field}</Box>}
        </Group>
      </Card>
      <Card withBorder radius="lg" className="aging-result" data-pending={pending || undefined}>
        <Text fz="sm" c="slate.6" mb="md" aria-live="polite">
          {pending ? `Menghitung per ${formatDate(pickedDate)}…` : `Per ${formatDate(date)}${tags.suffix}`}
        </Text>
        <SimpleGrid cols={{ base: 2, sm: 3 }}>
          <Stat label={'Total ' + kind} value={short(sumBalance(report.rows))} delta={report.rows.length + ' faktur'} />
          <Stat
            label="Lewat jatuh tempo"
            value={short(sumBalance(overdue))}
            delta={overdue.length + ' faktur'}
          />
          <Stat label={report.partyLabel} value={new Set(report.rows.map((r) => r.partyId)).size} />
        </SimpleGrid>
        <BucketPicker rows={report.rows} active={bucket} onPick={(b) => { setBucket(b); setPage(1); }} />
      </Card>
      <Card withBorder radius="lg" p={0} className="aging-result" data-pending={pending || undefined}>
        <Group px="md" py="sm" gap="sm" className="no-print">
          <TextInput
            aria-label="Cari"
            placeholder="Cari nama atau no. faktur"
            leftSection={<MagnifyingGlass size={16} />}
            value={search}
            onChange={(e) => { setSearch(e.currentTarget.value); setPage(1); }}
            flex={{ base: '1 1 100%', sm: '0 1 280px' }}
          />
          <Select
            aria-label="Kelompokkan"
            data={options.map((o) => ({ ...o, label: `Per ${o.label.toLowerCase()}` }))}
            value={mode}
            allowDeselect={false}
            onChange={(v) => { setMode(v); setPage(1); }}
            w={170}
          />
          {bucket && (
            <Button variant="default" size="compact-sm" radius="xl" onClick={() => { setBucket(null); setPage(1); }}>
              Hapus saringan {bucketLabel}
            </Button>
          )}
          <Anchor size="sm" ml="auto" href={ar ? '#penjualan/tab/receivables' : '#pembelian/tab/payables'}>
            {ar ? 'Tagih dari Piutang Usaha' : 'Ajukan bayar dari Hutang Usaha'}
          </Anchor>
        </Group>
        <Box style={{ overflowX: 'auto' }}>
          <Table className="aging-matrix" miw={960} horizontalSpacing="md" verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                {[
                  options.find((o) => o.value === mode)?.label,
                  ...BUCKETS.map((b) => b.label),
                  'Total',
                ].map((label, i) => (
                  <Table.Th key={label} ta={i ? 'right' : 'left'}>
                    {label}
                  </Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {mode === 'invoice'
                ? shown.map((r) => <InvoiceRow key={r.id} row={r} flat />)
                : shown.map((g) => (
                    <Fragment key={g.key}>
                      <Table.Tr onClick={() => toggle(g.key)} style={{ cursor: 'pointer' }}>
                        <Table.Td>
                          <Group gap="xs" wrap="nowrap">
                            <UnstyledButton
                              aria-label={'Rincian ' + g.name}
                              aria-expanded={expanded.has(g.key)}
                            >
                              {expanded.has(g.key) ? '▾' : '▸'}
                            </UnstyledButton>
                            {g.contact && onNavigate ? (
                              <Anchor
                                component="button"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onNavigate('kontak', { contactId: g.contact });
                                }}
                              >
                                {g.name}
                              </Anchor>
                            ) : !ar && g.rows[0].vendor ? (
                              <Anchor
                                component="button"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setVendor(g.rows[0].vendor);
                                }}
                              >
                                {g.name}
                              </Anchor>
                            ) : (
                              <Text size="sm">{g.name}</Text>
                            )}
                          </Group>
                          <Text size="xs" c="dimmed" ml="md">
                            {g.rows.length} faktur
                          </Text>
                        </Table.Td>
                        <Cells values={g.values} />
                      </Table.Tr>
                      {expanded.has(g.key) && g.rows.map((r) => <InvoiceRow key={r.id} row={r} />)}
                    </Fragment>
                  ))}
              {!rows.length && (
                <Table.Tr>
                  <Table.Td colSpan={7}>
                    <Text fw={600}>
                      {narrowed
                        ? 'Tidak ada faktur yang cocok'
                        : 'Tidak ada ' + kind + ' per ' + formatDate(date) + tags.suffix}
                    </Text>
                    <Text size="sm">
                      {narrowed
                        ? 'Ubah pencarian atau kelompok umurnya.'
                        : 'Tidak ada faktur dengan sisa tagihan pada tanggal ini.'}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
            </Table.Tbody>
            <Table.Tfoot>
              <Table.Tr>
                <Table.Td>Total</Table.Td>
                <Cells values={totals} />
              </Table.Tr>
              <Table.Tr>
                <Table.Td>% dari total</Table.Td>
                {totals.map((v, i) => (
                  <Table.Td key={i} ta="right">
                    {pct(v)}
                  </Table.Td>
                ))}
              </Table.Tr>
            </Table.Tfoot>
          </Table>
        </Box>
        {list.length > 0 && (
          <Group justify="space-between" px="md" py="sm" className="aging-pager">
            <Text fz="xs" c="slate.6">
              Menampilkan {(at - 1) * PER_PAGE + 1}–{(at - 1) * PER_PAGE + shown.length} dari {list.length} {noun}
            </Text>
            {pages > 1 && <Pagination size="sm" radius="md" total={pages} value={at} onChange={setPage} />}
          </Group>
        )}
        {!tags.active && !narrowed && <Stack p="md" gap={5}>
          <Group gap="xs">
            <Text c={report.diff ? 'red.8' : 'green.8'}>●</Text>
            <Text size="sm">
              {report.diff
                ? `Selisih ${rp(report.diff)} dengan saldo ${report.accountLabel} di buku besar per ${formatDate(date)} (${rp(report.book)})`
                : `Total cocok dengan saldo ${report.accountLabel} di buku besar per ${formatDate(date)}: ${rp(report.book)}`}
            </Text>
            {!!report.diff && (
              <Anchor component="button" size="sm" onClick={() => setModal(true)}>
                Lihat jurnal penyebab
              </Anchor>
            )}
          </Group>
          {!ar && (
            <Text size="sm">
              Barang diterima belum ditagih (di luar umur): {rp(report.unbilled)}
            </Text>
          )}
          {!ar && (
            <Text size="sm">
              Hutang retensi (di luar umur): {rp(report.retention)}{' '}
              <Anchor size="sm" href="#pembelian/tab/payables?tab=retention">
                Lihat retensi
              </Anchor>
            </Text>
          )}
        </Stack>}
      </Card>
      <FormModal
        opened={!!vendor}
        onClose={() => setVendor(null)}
        title={vendor?.name || 'Kontak vendor'}
        icon={Notebook}
        footer={
          <Button variant="default" onClick={() => setVendor(null)}>
            Tutup
          </Button>
        }
      >
        {vendor && (
          <Stack>
            {[
              ['PIC', vendor.pic],
              ['Telepon', vendor.phone],
              ['Email', vendor.email],
              ['NPWP', vendor.npwp],
            ].map(([label, v]) => (
              <Box key={label}>
                <Text size="xs" c="dimmed">
                  {label}
                </Text>
                <Text size="sm">{v || '–'}</Text>
              </Box>
            ))}
          </Stack>
        )}
      </FormModal>
      <div className="print-sheet">
        <h2>{report.title}</h2>
        <p>Per {formatDate(date)} · Rupiah{tags.suffix}{bucketLabel && ` · ${bucketLabel}`}{query.trim() && ` · Pencarian: ${query.trim()}`}</p>
        <table>
          <thead>
            <tr>
              {[report.partyLabel, ...BUCKETS.map((b) => b.label), 'Total'].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groupsOf(rows).map((g) => (
              <tr key={g.key}>
                <td>{g.name}</td>
                {g.values.map((v, i) => (
                  <td key={i}>{num(v)}</td>
                ))}
              </tr>
            ))}
            <tr>
              <th>Total</th>
              {totals.map((v, i) => (
                <th key={i}>{num(v)}</th>
              ))}
            </tr>
          </tbody>
        </table>
        {!tags.active && <p>
          Saldo {report.accountLabel} di buku besar {rp(report.book)} ·{' '}
          {report.diff ? 'Selisih ' + rp(report.diff) : 'Cocok'}
        </p>}
        {report.retention !== null && (
          <p>Hutang retensi (di luar umur): {rp(report.retention)}</p>
        )}
      </div>
      <FormModal
        opened={modal}
        onClose={() => setModal(false)}
        title="Telusuri selisih buku besar"
        icon={Notebook}
        size={960}
        footer={
          <Button variant="default" onClick={() => setModal(false)}>
            Tutup
          </Button>
        }
      >
        <Text mb="sm">
          Sisa faktur {rp(sumBalance(report.rows))} · Buku besar {rp(report.book)} · Selisih{' '}
          {rp(report.diff)}
        </Text>
        <MutationTable
          rows={report.candidates}
          emptyText="Tidak ada jurnal di luar dokumen terkait. Periksa tanggal pembukuan dan alokasi pembayaran."
        />
      </FormModal>
    </Stack>
  );
}
function Aging(props) {
  const data = useData();
  if (!data.pb || !data.sales)
    return (
      <Stack p="lg">
        <BackLink label="Kembali ke Pusat Laporan" onClick={props.onBack} />
        <Text>Rincian faktur tersedia di laporan site.</Text>
      </Stack>
    );
  return <Report {...props} data={data} />;
}
export const UmurPiutang = (props) => <Aging {...props} kind="piutang" />;
export const UmurHutang = (props) => <Aging {...props} kind="hutang" />;
