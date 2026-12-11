import { taxLabel } from './itemTaxes.js';
// Ajukan ubah harga PO/SPK dari form faktur: harga di invoice vendor berbeda dari pesanan.
// Naik maupun turun tetap perlu approval Chief Finance lalu Building Manager. Selama menunggu,
// sisa pesanan belum bisa difaktur; setelah disetujui harga baru berlaku untuk qty yang belum
// difaktur, dan faktur dicatat dengan harga itu.
import { useState } from 'react';
import { Box, Button, Divider, Group, Stack, Table, Text, Textarea } from '@mantine/core';
import { CurrencyCircleDollar } from '@/components/Icon.jsx';
import NumberField from '@/components/NumberField.jsx';
import { Callout, FormModal } from './components.jsx';
import { personLabel } from './data.js';
import { logEntry } from './permissions.js';
import { buildPriceChange, poDocLabel, requestPriceChange, rupiah } from './utils.js';
import { toast } from './usePb.js';

const th = { th: { fontSize: 'var(--mantine-font-size-xs)', fontWeight: 600, color: 'var(--mantine-color-slate-7)', whiteSpace: 'nowrap' } };

function Delta({ d }) {
  if (!d) return <Text fz="sm" c="slate.5">–</Text>;
  return (
    <Text fz="sm" fw={600} c={d > 0 ? 'red.7' : 'green.8'} style={{ whiteSpace: 'nowrap' }}>
      {d > 0 ? '+' : '−'}{rupiah(Math.abs(d))}
    </Text>
  );
}

// lines: baris faktur yang sedang dicatat ({ poId, itemId, desc, unit, qty, price }).
// totalsWith(hargaPerBaris) menghitung rincian faktur dengan harga pengganti.
export default function PriceChangeModal({ opened, onClose, pb, lines, vendorNo, file, totalsWith, onSent }) {
  // Satu baris per item pesanan, qty-nya dijumlah bila item yang sama datang dari beberapa penerimaan.
  const rows = Object.values(lines.reduce((acc, l) => {
    const k = `${l.poId}:${l.itemId}`;
    acc[k] = acc[k] ? { ...acc[k], qty: acc[k].qty + l.qty } : { key: k, poId: l.poId, itemId: l.itemId, desc: l.desc, unit: l.unit, qty: l.qty, price: l.price };
    return acc;
  }, {}));
  const [prices, setPrices] = useState({});
  const [reason, setReason] = useState('');
  const [sub, setSub] = useState(false);
  // undefined = belum disentuh (sama dengan harga pesanan); null = dikosongkan, belum diisi.
  const priceOf = (r) => (prices[r.key] === undefined ? r.price : prices[r.key]);
  const empty = rows.filter((r) => !(priceOf(r) > 0));
  const changed = rows.filter((r) => priceOf(r) > 0 && priceOf(r) !== r.price);
  const poIds = [...new Set(changed.map((r) => r.poId))];
  const docTypes = [...new Set(rows.map((r) => poDocLabel(pb.posById[r.poId])))];
  const docType = docTypes.length === 1 ? docTypes[0] : 'PO/SPK';
  const multiPo = new Set(rows.map((r) => r.poId)).size > 1;
  const totals = empty.length ? null : totalsWith(Object.fromEntries(rows.map((r) => [r.key, priceOf(r)])));
  const dpDpp = totals?.dpDpp ?? 0;
  const dpGross = (totals?.dp ?? 0) - dpDpp;
  const summaryRows = totals ? [
    { label: dpDpp > 0 ? 'Nilai tagihan' : 'DPP', value: rupiah(totals.dpp) },
    dpDpp > 0 && { label: 'Potongan uang muka (DPP)', value: `-${rupiah(dpDpp)}`, deduction: true },
    dpDpp > 0 && { label: 'DPP setelah uang muka', value: rupiah(totals.dpp - dpDpp) },
    ...(totals.taxRows ?? []).map(t => ({ label: taxLabel(t), value: (t.effect === 'add' ? '+' : '−') + rupiah(t.amount), deduction: t.effect === 'deduct' })),
    !totals.taxRows && totals.ppn > 0 && { label: 'PPN', value: `+${rupiah(totals.ppn)}` },
    totals.retensi > 0 && { label: 'Retensi ditahan', value: `-${rupiah(totals.retensi)}`, deduction: true },
    !totals.taxRows && totals.pph > 0 && { label: 'PPh dipotong', value: `-${rupiah(totals.pph)}`, deduction: true },
    dpGross > 0 && { label: 'Potongan uang muka (bruto)', value: `-${rupiah(dpGross)}`, deduction: true },
    totals.ret > 0 && { label: 'Retur', value: `-${rupiah(totals.ret)}`, deduction: true },
    totals.credit > 0 && { label: 'Kredit vendor', value: `-${rupiah(totals.credit)}`, deduction: true },
  ].filter(Boolean) : [];

  const save = () => {
    setSub(true);
    if (empty.length || !changed.length || !reason.trim()) return;
    for (const poId of poIds) {
      const per = Object.fromEntries(changed.filter((r) => r.poId === poId).map((r) => [r.itemId, priceOf(r)]));
      pb.update('pos', poId, (d) => requestPriceChange(d, {
        ...buildPriceChange(d, per, { reason: reason.trim(), invoiceNo: vendorNo?.trim() || null, file: file || null, by: personLabel(pb.role) }),
        log: [logEntry(pb.role, 'ajukan')],
      }));
    }
    const nums = poIds.map((id) => pb.posById[id]?.number).join(', ');
    toast(`Ubah harga ${nums} diajukan ke Chief Finance. Faktur bisa dicatat setelah disetujui.`);
    onSent?.();
  };

  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={1080}
      icon={CurrencyCircleDollar}
      title={`Ajukan ubah harga ${docType}`}
      subtitle={vendorNo ? `Sesuai invoice vendor ${vendorNo}` : 'Sesuai invoice vendor'}
      footer={
        <>
          <Button variant="default" radius="md" onClick={onClose} mr="auto">Batal</Button>
          <Button radius="md" disabled={!changed.length} onClick={save}>Ajukan approval</Button>
        </>
      }
    >
      <Text fz="sm" c="slate.7">
        Isi harga satuan yang tertulis di invoice vendor pada item yang berbeda. Item lain biarkan sama dengan harga {docType}.
      </Text>

      <Box style={{ overflow: 'auto', border: '1px solid var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)' }}>
        <Table verticalSpacing="xs" horizontalSpacing="sm" miw={880} styles={th}>
          <Table.Thead bg="slate.0">
            <Table.Tr>
              <Table.Th>Item</Table.Th>
              <Table.Th ta="right" w={110}>Qty ditagih</Table.Th>
              <Table.Th ta="right" w={170}>Harga {docType}</Table.Th>
              <Table.Th w={200}>Harga di invoice</Table.Th>
              <Table.Th ta="right" w={160}>Selisih</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((r) => {
              const po = pb.posById[r.poId];
              return (
                <Table.Tr key={r.key}>
                  <Table.Td>
                    <Text fz="sm" fw={600}>{r.desc}</Text>
                    {multiPo && <Text fz={11} c="slate.6">{poDocLabel(po)} {po?.number}</Text>}
                  </Table.Td>
                  <Table.Td ta="right" fz="sm">{r.qty} {r.unit}</Table.Td>
                  <Table.Td ta="right" fz="sm" style={{ whiteSpace: 'nowrap' }}>{rupiah(r.price)}</Table.Td>
                  <Table.Td>
                    <NumberField
                      size="xs"
                      radius="md"
                      money
                      prefix="Rp "
                      aria-label={`Harga di invoice ${r.desc}`}
                      value={priceOf(r) ?? ''}
                      error={sub && !(priceOf(r) > 0)}
                      onChange={(v) => setPrices((p) => ({ ...p, [r.key]: v === '' || v == null ? null : Number(v) }))}
                    />
                  </Table.Td>
                  <Table.Td ta="right">{priceOf(r) > 0 ? <Delta d={r.qty * (priceOf(r) - r.price)} /> : <Text fz="sm" c="slate.5">–</Text>}</Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Box>
      {sub && empty.length > 0 && <Text fz="xs" c="red.7">Isi harga di invoice untuk {empty.map((r) => r.desc).join(', ')}. Harga 0 tidak bisa diajukan.</Text>}
      {sub && !empty.length && !changed.length && <Text fz="xs" c="red.7">Belum ada harga yang diubah.</Text>}

      <Box ml="auto" w={{ base: '100%', sm: 360 }}>
        <Text fz="sm" fw={600} c="slate.9" mb="xs">Rincian faktur setelah ubah harga</Text>
        {totals ? (
          <Stack gap={5}>
            {summaryRows.map((row) => (
              <Group key={row.label} justify="space-between" gap="xs" wrap="nowrap" align="flex-start">
                <Text fz="sm" c="slate.7">{row.label}</Text>
                <Text fz="sm" fw={500} c={row.deduction ? 'red.7' : 'slate.9'} ta="right" style={{ whiteSpace: 'nowrap' }}>{row.value}</Text>
              </Group>
            ))}
            <Divider my={4} />
            <Group justify="space-between" gap="xs" wrap="nowrap" align="flex-start">
              <Text fz="sm" fw={700} c="slate.9">Hutang ke vendor</Text>
              <Text fz="md" fw={700} c="slate.9" ta="right" style={{ whiteSpace: 'nowrap' }}>{rupiah(totals.total)}</Text>
            </Group>
          </Stack>
        ) : <Text fz="sm" c="slate.6">Isi semua harga untuk melihat rincian.</Text>}
        <Text fz="xs" c="slate.6" mt="sm">
          Diskon penawaran, jika ada, sudah termasuk dalam harga satuan {docType} dan tidak dipotong lagi di faktur.
        </Text>
      </Box>

      <Stack gap="sm">
        <Callout tone="wait" title="Perlu persetujuan Chief Finance lalu Building Manager">
          Harga baru berlaku untuk sisa {poIds.length > 1 ? 'pesanan' : docType} yang belum difaktur, naik maupun turun. Selama menunggu,
          fakturnya belum bisa dicatat.
        </Callout>
        <Textarea
          label="Alasan perubahan harga"
          withAsterisk
          size="sm"
          radius="md"
          autosize
          minRows={2}
          placeholder="Contoh: vendor menaikkan harga mulai November karena bahan baku naik"
          value={reason}
          error={sub && !reason.trim() && 'Alasan wajib diisi'}
          onChange={(e) => setReason(e.currentTarget.value)}
        />
      </Stack>
    </FormModal>
  );
}
