import { cashAmount } from './cashFlow.js';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Card,
  Group,
  SegmentedControl,
  Anchor,
  Stack,
  Switch,
  Table,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { useMemo, useState } from 'react';
import { BackLink, PageIntro } from '@/components/common.jsx';
import { CaretDown, DownloadSimple, Money, Printer } from '@/components/Icon.jsx';
import { COMPANY } from '@/lib/company.js';
import { useData } from '@/lib/store.jsx';
import { Callout } from '@/pages/Pembelian/components.jsx';

import { addDays, formatDate, rupiah } from '@/pages/Penjualan/utils.js';
import { describe } from './BukuBesar.jsx';
import { accountsByCode, balanceSheet, buildLedger, cashFlow, OVERDRAFT_CAT } from './ledger.js';
import { PeriodCard, rangeText, shortLabel, usePeriodFilter } from './PeriodFilter.jsx';
import { useTagFilter } from './tagFilter.jsx';
import {
  AccountLink,
  moneyShort,
  num,
  NumHeads,
  numColCount,
  RowCells,
  Stat,
} from './StatementParts.jsx';
import { cashRows, flatten } from './cashRows.js';
import { exportCash } from './cashExport.js';
import { CashDetails, CashExportModal } from './CashDetails.jsx';

const openHref = (href) => {
  window.location.assign(href);
  window.scrollTo({ top: 0 });
};
const numCell = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', textAlign: 'right' };

function StatementTable({
  detailed,
  rows,
  compare,
  months,
  labelA,
  labelB,
  closed,
  toggle,
  onDetail,
}) {
  const lead = detailed ? 2 : 1;
  const cols = lead + numColCount({ months, total: true, compare });
  return (
    <Box className="bs-sheet">
      <Table
        className={['bs-table', months && 'bs-multi', !detailed && 'bs-onelead']
          .filter(Boolean)
          .join(' ')}
        horizontalSpacing="md"
        verticalSpacing="sm"
        miw={months ? (detailed ? 420 : 360) + months.length * 128 + 140 : compare ? 920 : 550}
      >
        <Table.Thead>
          <Table.Tr>
            {detailed && (
              <Table.Th className="bs-code" w={96}>
                Kode
              </Table.Th>
            )}
            <Table.Th>{detailed ? 'Nama akun' : 'Keterangan'}</Table.Th>
            <NumHeads
              months={months}
              total
              labelA={labelA}
              labelB={labelB}
              compare={compare}
              width={180}
            />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {flatten(rows, closed).map((r) => {
            const rowKey = `${r.type}:${r.key ?? r.label}`;
            if (r.type === 'section')
              return (
                <Table.Tr key={rowKey} className="bs-section">
                  <Table.Td colSpan={cols}>
                    <Text fw={700} size="sm">
                      {r.label}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              );
            const group = !!r.children;
            const traceable = r.parts?.some((p) => p.rows.length);
            const action = group ? () => toggle(r.key) : traceable ? () => onDetail(r) : null;
            const weight = group ? 650 : r.type === 'account' ? 500 : 700;
            const handleRow = (event) => {
              const column = event.target.closest('td')?.cellIndex - (detailed && r.code ? 2 : 1);
              if (traceable && column >= 0 && column < r.parts.length)
                onDetail({ ...r, initialIndex: column });
              else action?.();
            };
            return (
              <Table.Tr
                key={rowKey}
                className={
                  action
                    ? 'bs-line'
                    : r.type === 'grand'
                      ? 'bs-total bs-grand'
                      : r.type === 'account'
                        ? ''
                        : 'bs-total'
                }
                style={{ cursor: action ? 'pointer' : undefined }}
                onClick={action ? handleRow : undefined}
              >
                {detailed && r.code && (
                  <Table.Td className="bs-code" style={{ whiteSpace: 'nowrap' }}>
                    <Text size="sm" c="slate.7">
                      {r.code}
                    </Text>
                  </Table.Td>
                )}
                <Table.Td colSpan={r.code ? 1 : lead} pl={16}>
                  {detailed && r.code && (
                    <Text hiddenFrom="sm" size="xs" c="slate.7">
                      {r.code}
                    </Text>
                  )}
                  {action ? (
                    <UnstyledButton
                      aria-expanded={group ? !closed.has(r.key) : undefined}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        action();
                      }}
                      style={{ display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left' }}
                    >
                      {group && (
                        <CaretDown
                          size={15}
                          style={{
                            flexShrink: 0,
                            transform: closed.has(r.key) ? 'rotate(-90deg)' : undefined,
                          }}
                        />
                      )}
                      <Text size="sm" fw={weight} c={group ? 'slate.9' : 'primary.8'}>
                        {r.label}
                      </Text>
                    </UnstyledButton>
                  ) : (
                    <Text size="sm" fw={weight}>
                      {r.label}
                    </Text>
                  )}
                </Table.Td>
                <RowCells r={r} compare={compare} fw={weight} totalLast precise />
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
    </Box>
  );
}

const SheetHead = ({ title, period }) => (
  <Stack gap={2} align="center" px="lg" pt="lg" pb="md">
    <Text fz="sm" c="slate.7">
      {COMPANY.name}
    </Text>
    <Text fz="lg" fw={700} c="slate.9">
      {title}
    </Text>
    <Text fz="sm" c="slate.7" ta="center">
      {period}
    </Text>
  </Stack>
);
const Foot = ({ children }) => (
  <Text
    fz="xs"
    c="slate.6"
    px="lg"
    py="sm"
    style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}
  >
    {children}
  </Text>
);

// Saldo Kas & Bank menurut Neraca: aset Kas & Bank dikurangi Cerukan Bank (rekening minus).
function cashInBalanceSheet(bs) {
  let n = 0;
  bs.sections.forEach((s) =>
    s.groups.forEach((g) =>
      g.accounts.forEach((a) => {
        if (a.category === 'Kas & Bank') n += a.balance;
        if (a.category === OVERDRAFT_CAT) n -= a.balance;
      }),
    ),
  );
  return n;
}

export default function ArusKas({ onBack }) {
  const data = useData();
  const settings = data.companySettings?.cashFlow;
  const book = useMemo(() => buildLedger(data), [data]);
  const tags = useTagFilter(book);
  const { ledger } = tags;
  const { range, cmpRange, compare, months, unit, fieldProps } = usePeriodFilter();
  const multi = !!months;
  const [start, end] = range;
  const [prevStart, prevEnd] = cmpRange || [];
  const cf = useMemo(() => cashFlow(ledger, start, end, settings), [ledger, start, end, settings]);
  const prev = useMemo(
    () => (prevStart ? cashFlow(ledger, prevStart, prevEnd, settings) : null),
    [ledger, prevStart, prevEnd, settings],
  );
  const perMonth = useMemo(
    () => months?.map((m) => cashFlow(ledger, ...m.range, settings)),
    [months, ledger, settings],
  );
  const cols = useMemo(
    () => (perMonth ? [...perMonth, cf] : [cf, ...(prev ? [prev] : [])]),
    [perMonth, cf, prev],
  );
  const reports = useMemo(
    () =>
      cols.map((c) => {
        const bs = cashInBalanceSheet(balanceSheet(ledger, c.to));
        const reviewCount = c.items[92].rows.length + c.items[93].rows.length;
        const comparable = bs - c.pendingMidtrans - c.clearing;
        const diff = cashAmount(c.closing - comparable);
        const gap = cashAmount(c.indirect.operasi - c.totals.operasi);
        return {
          ...c,
          reviewCount,
          diff,
          gap,
          checks: [
            ['Kas dan bank di Neraca', bs],
            ['Penyesuaian Midtrans belum cair', -c.pendingMidtrans],
            ['Penyesuaian Ayat Silang Bank', -c.clearing],
            ['Kas Neraca setelah penyesuaian', comparable],
            ['Saldo akhir metode langsung', c.closing],
            ['Saldo akhir metode tidak langsung', c.closing + gap],
            ['Selisih saldo langsung dengan Neraca', diff],
            ['Selisih saldo tidak langsung dengan Neraca', diff + gap],
            ['Penerimaan yang perlu ditinjau', c.items[92].amount],
            ['Pembayaran yang perlu ditinjau', c.items[93].amount],
            ['Kas operasi langsung', c.totals.operasi],
            ['Kas operasi tidak langsung', c.indirect.operasi],
            ['Selisih kas operasi', gap],
          ],
        };
      }),
    [cols, ledger],
  );
  const current = reports[multi ? reports.length - 1 : 0];
  const [hideZero, setHideZero] = useState(true);
  const [method, setMethod] = useState('Langsung');
  const [mode, setMode] = useState('Rekap');
  const [closed, setClosed] = useState(new Set());
  const [detail, setDetail] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const toggle = (k) =>
    setClosed((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const t = cf.totals;
  const rows = useMemo(
    () => cashRows(reports, multi, method === 'Tidak langsung', hideZero, mode),
    [reports, multi, method, hideZero, mode],
  );
  const labelA = shortLabel(range);
  const labelB = cmpRange ? shortLabel(cmpRange) : null;
  const periodLine = `${rangeText(range)}${compare ? ` dibandingkan ${rangeText(cmpRange)}` : multi ? `, per ${unit === 'year' ? 'tahun' : 'bulan'}` : ''}${tags.suffix}`;
  const labels = multi
    ? [...months.map((m) => m.label), 'Total periode']
    : [labelA, ...(compare ? [labelB] : [])];
  const issues = reports.some((c) => c.diff || c.gap || c.reviewCount || c.clearing);
  const exportAs = (opts) =>
    exportCash({
      ...opts,
      cols: reports,
      rows,
      months,
      compare,
      labels,
      period: periodLine,
      method,
      mode,
      range,
    });

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" w="100%">
      <BackLink label="Kembali ke Pusat Laporan" onClick={onBack} />
      <PageIntro
        icon={Money}
        title="Arus Kas"
        description="Telusuri perubahan kas dari aktivitas operasi, investasi, dan pendanaan."
        actions={
          <>
            <ActionIcon
              variant="default"
              size={36}
              radius="md"
              aria-label="Cetak arus kas"
              onClick={() => window.print()}
            >
              <Printer size={16} />
            </ActionIcon>
            <Button
              variant="default"
              radius="md"
              leftSection={<DownloadSimple size={16} />}
              onClick={() => setExporting(true)}
            >
              Ekspor
            </Button>
          </>
        }
      />

      <PeriodCard {...fieldProps} tagField={tags.field} wideDates />
      {issues && (
        <Callout tone="warn" title="Periksa rekonsiliasi kas">
          Ada selisih saldo, akun perantara, atau transaksi yang perlu ditinjau.{' '}
          <Anchor
            component="button"
            onClick={() => {
              setShowDiff(true);
              document.getElementById('cash-checks')?.scrollIntoView({ block: 'center' });
            }}
          >
            Lihat rincian
          </Anchor>
        </Callout>
      )}
      {detail && (
        <CashDetails row={detail} cols={reports} labels={labels} onClose={() => setDetail(null)} />
      )}
      {exporting && (
        <CashExportModal
          method={method}
          mode={mode}
          period={periodLine}
          onClose={() => setExporting(false)}
          onExport={exportAs}
        />
      )}
      {t.closing < 0 && !tags.active && (
        <Callout tone="info" title="Kas akhir minus">
          Pengeluaran kas lebih besar dari kas yang tersedia, jadi kas akhir {moneyShort(t.closing)}
          . Biasanya karena saldo awal kas atau penerimaan belum dicatat; di Neraca rekening yang
          minus tampil sebagai Cerukan Bank.
        </Callout>
      )}

      <Card withBorder radius="lg" padding={0} bg="white">
        <Box className="bs-stats">
          <Stat
            label="Kas awal periode"
            value={moneyShort(t.opening)}
            negative={t.opening < 0}
            delta={`Per ${formatDate(addDays(range[0], -1))}`}
          />
          <Stat
            label="Kas masuk"
            value={moneyShort(t.inflow)}
            delta={cf.count + ' jurnal kas selama periode'}
          />
          <Stat
            label="Kas keluar"
            value={moneyShort(t.outflow)}
            delta="Di luar transfer internal"
          />
          <Stat
            label="Kas akhir periode"
            value={moneyShort(t.closing)}
            negative={t.closing < 0}
            delta={
              t.closing === t.opening
                ? 'Saldo tetap'
                : (t.closing > t.opening ? 'Naik ' : 'Turun ') +
                  rupiah(Math.abs(t.closing - t.opening))
            }
          />
        </Box>
      </Card>

      <Card withBorder radius="lg" padding={0} bg="white">
        <Group
          justify="space-between"
          gap="lg"
          px="lg"
          py="sm"
          bg="slate.0"
          className="no-print"
          style={{ borderBottom: '1px solid var(--mantine-color-gray-3)' }}
        >
          <Group gap="md">
            <Text size="sm" fw={600}>
              Metode arus kas
            </Text>
            <SegmentedControl
              aria-label="Metode arus kas"
              value={method}
              data={['Langsung', 'Tidak langsung']}
              onChange={(v) => {
                setMethod(v);
                setClosed(new Set());
              }}
            />
          </Group>
          <Group gap="lg" ml="auto">
            <Switch
              size="sm"
              label="Sembunyikan pos nol"
              checked={hideZero}
              onChange={(e) => setHideZero(e.currentTarget.checked)}
            />
            <SegmentedControl
              size="sm"
              radius="md"
              aria-label="Tampilan"
              value={mode}
              data={['Rekap', 'Rinci']}
              onChange={(v) => {
                setMode(v);
                setClosed(new Set());
              }}
            />
          </Group>
        </Group>
        <SheetHead title={'Arus Kas · Metode ' + method.toLowerCase()} period={periodLine} />
        <StatementTable
          detailed={mode === 'Rinci'}
          {...{ rows, compare, months, labelA, labelB, closed, toggle }}
          onDetail={setDetail}
        />
        <Foot>
          Pilih nominal pada pos atau akun untuk melihat jurnal pembentuknya. Angka dalam kurung
          mengurangi kas. Transfer antar rekening sendiri tidak dihitung dalam aktivitas.
        </Foot>
      </Card>

      <Card id="cash-checks" withBorder radius="lg" padding={0} bg="white">
        <Group justify="space-between" px="lg" py="md">
          <Text fw={700}>Rekonsiliasi kas dan setara kas</Text>
          <Badge color={issues ? 'orange' : 'green'} radius="sm">
            {issues ? 'Perlu ditinjau' : 'Saldo dan metode cocok'}
          </Badge>
        </Group>
        <Box className="bs-sheet">
          <Table className="bs-table" horizontalSpacing="lg" miw={650}>
            <Table.Thead>
              <Table.Tr>
                {['Pemeriksaan', ...labels].map((h, i) => (
                  <Table.Th key={i} ta={i ? 'right' : 'left'}>
                    {h}
                  </Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {current.checks.map(([title], i) => (
                <Table.Tr key={title} className={title.startsWith('Selisih') ? 'bs-total' : ''}>
                  <Table.Td>{title}</Table.Td>
                  {reports.map((r, j) => (
                    <Table.Td
                      key={j}
                      style={numCell}
                      c={title.startsWith('Selisih') && r.checks[i][1] ? 'red.8' : undefined}
                    >
                      {rupiah(r.checks[i][1])}
                    </Table.Td>
                  ))}
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Box>
        {issues && (
          <Stack px="lg" py="sm">
            <Anchor component="button" ta="left" onClick={() => setShowDiff(!showDiff)}>
              {showDiff ? 'Tutup rincian' : 'Lihat rincian selisih'}
            </Anchor>
            {showDiff &&
              reports.map((r, i) =>
                r.diff || r.gap || r.reviewCount || r.clearing ? (
                  <Box key={i}>
                    <Text fw={600}>{labels[i]}</Text>
                    {r.clearing !== 0 && (
                      <AccountLink code="1-10099" range={[r.from, r.to]}>
                        Ayat silang bank di luar kas · {rupiah(r.clearing)}
                      </AccountLink>
                    )}
                    {r.diff !== 0 && (
                      <Text size="sm">
                        Periksa saldo per rekening terhadap Neraca. Selisih setelah memperhitungkan
                        ayat silang bank sebesar {rupiah(r.diff)}.
                      </Text>
                    )}
                    {r.gap !== 0 && (
                      <Text size="sm">
                        Selisih metode {rupiah(r.gap)}. Periksa penyesuaian nonkas dan perubahan
                        modal kerja.
                      </Text>
                    )}
                    {[...r.items[92].rows, ...r.items[93].rows].map(({ entry: e, amount }, j) => (
                      <Box key={j}>
                        <Anchor href={e.journalHref}>
                          #{e.no} · {e.title} · {rupiah(amount)}
                        </Anchor>
                      </Box>
                    ))}
                  </Box>
                ) : null,
              )}
          </Stack>
        )}
        <Group px="lg" py="md" style={{ borderBlock: '1px solid var(--mantine-color-gray-2)' }}>
          <Text fw={700} c="slate.9">
            Saldo per rekening
          </Text>
          <Text fz="sm" c="slate.6">
            {rangeText(range)}
          </Text>
        </Group>
        <Box className="bs-sheet">
          <Table horizontalSpacing="md" verticalSpacing="sm" miw={760} className="bs-table">
            <Table.Thead>
              <Table.Tr>
                {['Rekening', 'Saldo awal', 'Masuk', 'Keluar', 'Saldo akhir'].map((h, i) => (
                  <Table.Th
                    key={h}
                    fz="xs"
                    c="slate.7"
                    ta={i ? 'right' : undefined}
                    w={i ? 160 : undefined}
                  >
                    {h}
                  </Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {cf.accounts.map((a) => (
                <Table.Tr key={a.code}>
                  <Table.Td>
                    <Group gap={8} wrap="nowrap">
                      <Text span fz="sm" c="slate.6" style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {a.code}
                      </Text>
                      <AccountLink code={a.code} range={range}>
                        {a.name}
                      </AccountLink>
                    </Group>
                  </Table.Td>
                  {[a.opening, a.inflow, -a.outflow, a.closing].map((v, i) => (
                    <Table.Td key={i} style={numCell}>
                      <Text
                        span
                        fz="sm"
                        fw={i === 3 ? 600 : 400}
                        c={v < 0 ? 'red.8' : 'slate.9'}
                      >
                        {num(v)}
                      </Text>
                    </Table.Td>
                  ))}
                </Table.Tr>
              ))}
              {!cf.accounts.length && (
                <Table.Tr>
                  <Table.Td colSpan={5}>
                    <Text fz="sm" c="slate.6" ta="center">
                      Belum ada transaksi kas sampai tanggal ini.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {cf.accounts.length > 0 && (
                <Table.Tr className="bs-total bs-grand">
                  <Table.Td>
                    <Text fz="sm" fw={700} c="slate.9">
                      Total kas dan setara kas
                    </Text>
                  </Table.Td>
                  {[
                    t.opening,
                    cf.accounts.reduce((n, a) => n + a.inflow, 0),
                    -cf.accounts.reduce((n, a) => n + a.outflow, 0),
                    cf.accounts.reduce((n, a) => n + a.closing, 0),
                  ].map((v, i) => (
                    <Table.Td key={i} style={numCell}>
                      <Text span fz="sm" fw={700} c={v < 0 ? 'red.8' : 'slate.9'}>
                        {num(v)}
                      </Text>
                    </Table.Td>
                  ))}
                </Table.Tr>
              )}
            </Table.Tbody>
          </Table>
        </Box>
        <Foot>
          Masuk dan keluar per rekening termasuk pindah dana antar rekening sendiri; di laporan
          utama pindah dana tidak dihitung karena kas perusahaan tidak berubah.
        </Foot>
      </Card>

      {cf.nonCash.length > 0 && (
        <Card withBorder radius="lg" padding={0} bg="white">
          <Group
            px="lg"
            py="md"
            gap="xs"
            style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}
          >
            <Text fw={700} c="slate.9">
              Aktivitas investasi dan pendanaan tanpa kas
            </Text>
            <Badge size="sm" radius="sm" variant="light" color="slate">
              {cf.nonCash.length} jurnal
            </Badge>
          </Group>
          <Box className="bs-sheet">
            <Table horizontalSpacing="md" verticalSpacing="sm" miw={760} className="bs-table">
              <Table.Thead>
                <Table.Tr>
                  {['Tanggal', 'No. Jurnal', 'Transaksi', 'Akun', 'Nilai'].map((h, i) => (
                    <Table.Th key={h} fz="xs" c="slate.7" ta={i === 4 ? 'right' : undefined}>
                      {h}
                    </Table.Th>
                  ))}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {cf.nonCash.map(({ entry: e, lines, amount }) => (
                  <Table.Tr
                    key={e.id}
                    className="bs-line"
                    onClick={() => openHref(e.journalHref)}
                    style={{ cursor: 'pointer' }}
                  >
                    <Table.Td style={{ whiteSpace: 'nowrap' }}>
                      <Text fz="sm" c="slate.8">
                        {formatDate(e.date)}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Text fz="sm" fw={700} c="primary.9">
                        #{e.no}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Text fz="sm" c="slate.9">
                        {describe(e)}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      {lines.map((l, i) => (
                        <Group key={i} gap={6} wrap="nowrap">
                          <Text span fz="xs" c="slate.6">
                            {l.code}
                          </Text>
                          <AccountLink code={l.code} range={range} fz="xs">
                            {accountsByCode[l.code]?.name ?? l.name ?? l.code}
                          </AccountLink>
                        </Group>
                      ))}
                    </Table.Td>
                    <Table.Td style={numCell}>
                      <Text span fz="sm" c="slate.9">
                        {num(amount)}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Box>
          <Foot>
            Nilai setiap jurnal dihitung sekali. Pembelian aset secara kredit masuk arus kas
            investasi saat dibayar. Saldo awal tidak termasuk transaksi periode ini.
          </Foot>
        </Card>
      )}
    </Stack>
  );
}
