import {
  Anchor,
  Box,
  Button,
  Checkbox,
  Drawer,
  Group,
  Modal,
  Radio,
  SegmentedControl,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import { useState } from 'react';
import { downloadCsv } from '../Kontak/utils.js';
import { journalHead, journalValues } from './cashExport.js';
import { AccountLink, num } from './StatementParts.jsx';
import { accountsByCode } from './ledger.js';
import { formatDate, rupiah } from '../Penjualan/utils.js';

export function CashDetails({ row, cols, labels, onClose }) {
  const [index, pick] = useState(
    String(
      row.initialIndex ??
        (row.vals
          ? cols.length - 1
          : Math.max(
              0,
              row.parts.findIndex((part) => part.rows.length),
            )),
    ),
  );
  const [query, setQuery] = useState('');
  const cf = cols[index],
    item = row.parts[index];
  const records = item.rows.filter((r) =>
    journalValues(r).join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  );
  const movements = {};
  if (row.ind) for (const r of item.rows) movements[r.code] = (movements[r.code] || 0) + r.amount;
  return (
    <Drawer
      opened
      onClose={onClose}
      position="right"
      size="min(880px, 100vw)"
      title={
        <Text fw={700} size="lg">
          {row.code && row.code + ' · '}
          {row.label}
        </Text>
      }
      padding="lg"
    >
      <Stack>
        {row.parent && (
          <Text size="sm" c="dimmed">
            {row.parent}
          </Text>
        )}
        {cols.length > 1 && (
          <Select
            label="Periode"
            data={labels.map((label, i) => ({ label, value: String(i) }))}
            value={index}
            allowDeselect={false}
            onChange={(v) => {
              pick(v);
              setQuery('');
            }}
          />
        )}
        <Group justify="space-between">
          <Text size="sm">
            {formatDate(cf.from)} – {formatDate(cf.to)}
          </Text>
          <Text fw={700} size="xl" c="primary.9">
            {rupiah(item.amount)}
          </Text>
        </Group>
        {row.ind && Object.keys(movements).length > 0 && (
          <Box className="bs-sheet">
            <Table miw={590} className="bs-table">
              <Table.Thead>
                <Table.Tr>
                  {['Akun', 'Saldo awal', 'Saldo akhir', 'Dampak'].map((h, i) => (
                    <Table.Th key={h} ta={i ? 'right' : 'left'}>
                      {h}
                    </Table.Th>
                  ))}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {Object.entries(movements).map(([code, v]) => (
                  <Table.Tr key={code}>
                    <Table.Td>
                      <AccountLink code={code} range={[cf.from, cf.to]}>
                        {code} · {accountsByCode[code]?.name}
                      </AccountLink>
                    </Table.Td>
                    {[cf.balances[code]?.opening, cf.balances[code]?.closing, v].map((n, i) => (
                      <Table.Td key={i} ta="right">
                        {num(n)}
                      </Table.Td>
                    ))}
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Box>
        )}
        <Group>
          <TextInput
            style={{ flex: '1 1 220px' }}
            aria-label="Cari transaksi"
            placeholder="Cari jurnal, dokumen, atau kontak"
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
          <Button
            variant="default"
            disabled={!records.length}
            onClick={() =>
              downloadCsv('rincian-arus-kas.csv', [journalHead, ...records.map(journalValues)])
            }
          >
            Ekspor CSV
          </Button>
        </Group>
        <Box className="bs-sheet">
          <Table className="bs-table" miw={670} verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Tanggal dan jurnal</Table.Th>
                <Table.Th>Dokumen dan kontak</Table.Th>
                <Table.Th>Rekening dan akun</Table.Th>
                <Table.Th ta="right">Nilai</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {records.map((r, i) => {
                const [date, no, doc, party, bank, code, note, value] = journalValues(r);
                const e = r.entry;
                return (
                  <Table.Tr key={i}>
                    <Table.Td style={{ whiteSpace: 'nowrap' }}>
                      {formatDate(date)}
                      <br />
                      {e.journalHref ? <Anchor href={e.journalHref}>{no}</Anchor> : no}
                    </Table.Td>
                    <Table.Td>
                      {doc && e.href ? <Anchor href={e.href}>{doc}</Anchor> : doc}
                      <Text size="sm" fw={600}>
                        {party}
                      </Text>
                      <Text size="xs" c="slate.7">
                        {note}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      {bank}
                      <Text size="xs" c="slate.7">
                        {code} {accountsByCode[code]?.name}
                      </Text>
                    </Table.Td>
                    <Table.Td ta="right">{num(value)}</Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Box>
        <Text size="sm">
          {records.length
            ? records.length + ' baris · ' + rupiah(records.reduce((s, r) => s + r.amount, 0))
            : 'Tidak ada transaksi yang sesuai.'}
        </Text>
      </Stack>
    </Drawer>
  );
}

export function CashExportModal({ onClose, onExport, method, mode, period }) {
  const [opts, set] = useState({
    format: 'xlsx',
    full: false,
    bank: true,
    checks: true,
    noncash: false,
  });
  const update = (k, v) => set((s) => ({ ...s, [k]: v }));
  return (
    <Modal opened onClose={onClose} centered title={<Text fw={700}>Ekspor laporan arus kas</Text>}>
      <Stack>
        <Text size="sm">
          {method} · {mode} · {period}
        </Text>
        <SegmentedControl
          aria-label="Format ekspor"
          value={opts.format}
          onChange={(v) => update('format', v)}
          data={[
            { label: 'PDF', value: 'pdf' },
            { label: 'Excel', value: 'xlsx' },
            { label: 'CSV', value: 'csv' },
          ]}
        />
        <Radio.Group
          label="Isi laporan"
          value={opts.full ? 'full' : 'summary'}
          onChange={(v) => update('full', v === 'full')}
        >
          <Stack gap="xs" mt="xs">
            <Radio
              value="summary"
              label={mode === 'Rinci' ? 'Laporan rinci per akun' : 'Rekap per kelompok'}
            />
            <Radio value="full" label="Sertakan rincian jurnal transaksi" />
          </Stack>
        </Radio.Group>
        <Text fw={600} size="sm">
          Sertakan
        </Text>
        {Object.entries({
          bank: 'Saldo per rekening',
          checks: 'Rekonsiliasi',
          noncash: 'Transaksi nonkas',
        }).map(([k, label]) => (
          <Checkbox
            key={k}
            checked={opts[k]}
            onChange={(e) => update(k, e.currentTarget.checked)}
            label={label}
          />
        ))}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Batal
          </Button>
          <Button
            onClick={() => {
              onExport(opts);
              onClose();
            }}
          >
            Ekspor
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
