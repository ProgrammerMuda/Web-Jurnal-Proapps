import { Fragment, useMemo, useState } from 'react';
import {
  Anchor,
  Box,
  Button,
  Card,
  Group,
  Menu,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  UnstyledButton,
} from '@mantine/core';
import { BackLink, FormModal, PageIntro } from '@/components/common.jsx';
import { CaretDown, DownloadSimple, FileCsv, FilePdf, FileXls, Notebook, Printer } from '@/components/Icon.jsx';
import { BUCKETS } from '@/lib/aging.js';
import { useData } from '@/lib/store.jsx';
import { TODAY } from '@/pages/Penjualan/data.js';
import { formatDate } from '@/pages/Penjualan/utils.js';
import { buildLedger } from './ledger.js';
import { agingReport, groupsOf, matrix, sumBalance } from './aging.js';
import { agingCsv, agingExcel, downloadAgingPdf } from './agingExport.js';
import { moneyShort, MutationTable, num, Stat } from './StatementParts.jsx';

// Rupiah lengkap untuk teks cek (nol ditulis Rp 0,00, bukan "-"); kartu nol ditulis "–".
const rp = (v) => (Math.round(v) ? `Rp ${num(v)}` : 'Rp 0,00');
const short = (v) => (Math.round(v) ? moneyShort(v) : '–');
import './aging.css';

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
  // null = ikut hari ini
  const [picked, setDate] = useState(null);
  const date = picked ?? TODAY;
  const [mode, setMode] = useState('party');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(new Set());
  const [vendor, setVendor] = useState(null);
  const [modal, setModal] = useState(false);
  const ledger = useMemo(() => buildLedger(data), [data]);
  const report = useMemo(() => agingReport(data, ledger, date, kind), [data, ledger, date, kind]);
  const rows = report.rows.filter((r) =>
    [r.party, r.number, r.unit].some((s) => s?.toLowerCase().includes(query.trim().toLowerCase())),
  );
  const groups = groupsOf(rows, mode === 'unit');
  const totals = matrix(rows);
  const total = totals[5];
  const pct = (v) =>
    total ? ((100 * v) / total).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%' : '–';
  const overdue = rows.filter((r) => r.late > 0);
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
      <Card withBorder radius="lg">
        <Group align="flex-end">
          <TextInput
            type="date"
            label="Per tanggal"
            value={date}
            max={TODAY}
            onChange={(e) => {
              const v = e.target.value;
              if (v && v <= TODAY) setDate(v);
            }}
          />
          <Select
            label="Kelompokkan"
            data={options}
            value={mode}
            allowDeselect={false}
            onChange={setMode}
          />
          <TextInput
            label="Cari"
            placeholder="Nama atau no. faktur"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Anchor size="sm" href={ar ? '#penjualan/tab/receivables' : '#pembelian/tab/payables'}>
            {ar ? 'Tagih dari Piutang Usaha' : 'Ajukan bayar dari Hutang Usaha'}
          </Anchor>
        </Group>
      </Card>
      <Card withBorder radius="lg">
        <SimpleGrid cols={{ base: 2, md: 4 }}>
          <Stat label={'Total ' + kind} value={short(total)} />
          <Stat
            label="Lewat jatuh tempo"
            value={short(sumBalance(overdue))}
            delta={overdue.length + ' faktur'}
          />
          <Stat
            label="Lebih dari 90 hari"
            value={short(totals[4])}
            delta={pct(totals[4]) + ' dari total'}
          />
          <Stat label={report.partyLabel} value={new Set(rows.map((r) => r.partyId)).size} />
        </SimpleGrid>
      </Card>
      <Card withBorder radius="lg" p={0}>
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
                ? rows.map((r) => <InvoiceRow key={r.id} row={r} flat />)
                : groups.map((g) => (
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
                      {query
                        ? 'Tidak ada hasil pencarian'
                        : 'Tidak ada ' + kind + ' per ' + formatDate(date)}
                    </Text>
                    <Text size="sm">
                      {query
                        ? 'Coba nama atau nomor faktur lain.'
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
        <Stack p="md" gap={5}>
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
        </Stack>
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
        <p>Per {formatDate(date)} · Rupiah</p>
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
        <p>
          Saldo {report.accountLabel} di buku besar {rp(report.book)} ·{' '}
          {report.diff ? 'Selisih ' + rp(report.diff) : 'Cocok'}
        </p>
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
