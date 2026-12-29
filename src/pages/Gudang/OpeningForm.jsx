// Form Stok Awal: barang yang sudah ada di satu gudang beserta harganya.
// Simpan hanya mengajukan; stok bertambah setelah disetujui (lihat openingStock.js).
import { useMemo, useState } from 'react';
import { ActionIcon, Box, Button, Card, Group, Select, SimpleGrid, Stack, Table, Text, Textarea } from '@mantine/core';
import NumberField from '@/components/NumberField.jsx';
import DateField from '@/components/DateField.jsx';
import { blockedProps } from '@/components/common.jsx';
import { Package, Plus, Trash } from '@/components/Icon.jsx';
import { BackLink, Callout, DataTable, FormActions, Section } from '@/pages/Pembelian/components.jsx';
import { rupiah } from '@/pages/Penjualan/utils.js';
import { unitName } from '@/pages/Produk/catalog.js';
import { accountLabel } from './journal.js';
import { frozenMessage, runningOpnameOf } from './opname.js';
import { productLabels } from './opnameImport.js';
import { filledInSaldoAwal, openingConflict, openingDateError, openingTotal } from './openingStock.js';

const blankLine = () => ({ key: Math.random().toString(36).slice(2), productId: null, qty: '', unitCost: '' });

/** Peringatan nilai dobel: akun persediaannya sudah diisi di menu Saldo Awal. */
export function DoubleValueNote({ codes }) {
  if (!codes.length) return null;
  return (
    <Callout tone="warn" title="Persediaan sudah diisi di menu Saldo Awal">
      Nilai stok ini akan menambah saldo {codes.map(accountLabel).join(', ')}. Kosongkan akun itu di menu Saldo Awal supaya nilainya tidak dobel.
    </Callout>
  );
}

export default function OpeningForm({ data, journals, defaultDate, onCancel, onSave }) {
  const [date, setDate] = useState(defaultDate);
  const [warehouseId, setWarehouseId] = useState(null);
  const [lines, setLines] = useState(() => [blankLine()]);
  const [notes, setNotes] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const warehouses = data.warehouses
    .filter((w) => w.status === 'active')
    .map((w) => {
      const o = runningOpnameOf(data.opnames, w.id);
      return { value: w.id, label: `${w.code} · ${w.name}${o ? ` — Sedang diopname (${o.number})` : ''}`, disabled: !!o };
    });
  const productOptions = useMemo(
    () => [...productLabels(data.products.filter((p) => p.tracked))].map(([label, p]) => ({ value: p.id, label })),
    [data.products],
  );
  const productOf = (id) => data.products.find((p) => p.id === id);
  const setLine = (key, patch) => setLines((l) => l.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const productError = (l) => {
    if (!l.productId) return submitted ? 'Pilih produk' : null;
    if (lines.filter((x) => x.productId === l.productId).length > 1) return 'Produk ini sudah ada di daftar';
    return warehouseId && date ? openingConflict({ productId: l.productId, warehouseId, date }, data) : null;
  };
  const lineBad = (l) => !l.productId || !!productError(l) || !(l.qty > 0) || !(l.unitCost > 0);

  const errors = {
    date: openingDateError(date, data.today),
    warehouse: !warehouseId ? 'Pilih gudang' : frozenMessage(data.opnames, warehouseId, data.warehouses.find((w) => w.id === warehouseId)?.name),
    lines: lines.some(lineBad) ? 'Ada baris produk yang belum benar' : null,
  };
  const blocked = errors.date || errors.warehouse || errors.lines;
  const total = openingTotal(lines);

  const submit = () => {
    setSubmitted(true);
    if (blocked) return;
    onSave({
      date,
      warehouseId,
      lines: lines.map((l) => ({ productId: l.productId, qty: Number(l.qty), unitCost: Number(l.unitCost) })),
      notes: notes.trim(),
    });
  };

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto">
      <BackLink label="Kembali ke mutasi stok" onClick={onCancel} />

      <Card withBorder radius="lg" padding="lg" bg="white">
        <Group gap="md" wrap="nowrap" align="flex-start">
          <Box bg="primary.0" c="primary.9" style={{ width: 44, height: 44, borderRadius: 'var(--mantine-radius-md)', display: 'grid', placeItems: 'center' }}>
            <Package size={24} />
          </Box>
          <Box>
            <Text fz="xl" fw={700} c="slate.9">Stok awal</Text>
            <Text fz="xs" c="slate.6" maw={620}>Mencatat barang yang sudah ada di gudang sebelum memakai aplikasi ini.</Text>
          </Box>
        </Group>
      </Card>

      <Section title="Informasi dokumen">
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
          <DateField
            label="Tanggal" withAsterisk size="sm" radius="md" max={data.today} value={date}
            error={(submitted || date) && errors.date}
            onChange={(e) => setDate(e.currentTarget.value)}
          />
          <Select
            label="Gudang" withAsterisk size="sm" radius="md" searchable placeholder="Pilih gudang" data={warehouses} value={warehouseId}
            error={(submitted || warehouseId) && errors.warehouse}
            onChange={setWarehouseId}
          />
        </SimpleGrid>
      </Section>

      <Section
        title="Barang di gudang"
        right={
          <Button variant="light" size="xs" radius="md" leftSection={<Plus size={14} />} onClick={() => setLines((l) => [...l, blankLine()])}>
            Tambah produk
          </Button>
        }
      >
        <Stack gap="sm">
          <DataTable
            head={[
              { label: 'Produk' },
              { label: 'Jumlah', align: 'right', w: 140 },
              { label: 'Satuan', w: 100 },
              { label: 'Harga per satuan', align: 'right', w: 190 },
              { label: 'Nilai', align: 'right', w: 170 },
              { label: '', w: 50 },
            ]}
            minWidth={860}
          >
            {lines.map((l) => {
              const p = productOf(l.productId);
              return (
                <Table.Tr key={l.key} style={{ verticalAlign: 'top' }}>
                  <Table.Td>
                    <Select
                      size="xs" radius="md" searchable placeholder="Pilih produk" aria-label="Produk" data={productOptions} value={l.productId}
                      error={productError(l)}
                      onChange={(v) => setLine(l.key, { productId: v })}
                    />
                  </Table.Td>
                  <Table.Td>
                    <NumberField
                      size="xs" radius="md" min={0} decimalScale={2} allowNegative={false} thousandSeparator="." decimalSeparator="," aria-label="Jumlah" value={l.qty}
                      error={submitted && !(l.qty > 0) && 'Harus lebih dari 0'}
                      onChange={(v) => setLine(l.key, { qty: v })}
                    />
                  </Table.Td>
                  <Table.Td>
                    <Text fz="sm" c="slate.7" pt={6}>{p ? unitName(data.units, p.baseUnitId ?? p.buyUnitId) : '—'}</Text>
                  </Table.Td>
                  <Table.Td>
                    <NumberField
                      size="xs" radius="md" money aria-label="Harga per satuan" value={l.unitCost}
                      error={submitted && !(l.unitCost > 0) && 'Harus lebih dari 0'}
                      onChange={(v) => setLine(l.key, { unitCost: v })}
                    />
                  </Table.Td>
                  <Table.Td ta="right">
                    <Text fz="sm" c="slate.7" pt={6}>{rupiah(Math.round(openingTotal([l])))}</Text>
                  </Table.Td>
                  <Table.Td>
                    <ActionIcon variant="subtle" color="red" aria-label="Hapus baris" disabled={lines.length === 1} onClick={() => setLines((x) => x.filter((y) => y.key !== l.key))}>
                      <Trash size={16} />
                    </ActionIcon>
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </DataTable>
          <Group justify="flex-end" gap="lg">
            <Text fz="sm" c="slate.6">Total nilai</Text>
            <Text fz="sm" fw={700} c="slate.9">{rupiah(Math.round(total))}</Text>
          </Group>
          <DoubleValueNote codes={filledInSaldoAwal(journals, lines.map((l) => productOf(l.productId)).filter(Boolean))} />
          <Textarea label="Catatan" size="sm" radius="md" minRows={2} autosize value={notes} onChange={(e) => setNotes(e.currentTarget.value)} />
        </Stack>
      </Section>

      <FormActions error={submitted ? blocked : null} onCancel={onCancel}>
        <Button radius="md" onClick={submit} {...blockedProps(blocked, () => setSubmitted(true))}>Ajukan stok awal</Button>
      </FormActions>
    </Stack>
  );
}
