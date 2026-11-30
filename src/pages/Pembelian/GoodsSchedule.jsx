import { useState } from 'react';
import { Box, Button, Group, Modal, Stack, Table, Text } from '@mantine/core';
import NumberField from '@/components/NumberField.jsx';
import { canCreate } from './permissions.js';
import { advancePct, effectivePoTerm, invoicedQty, poSubtotal, poTotal, receiptConfirmed, receiptsOf, rupiah } from './utils.js';
import { termMechanics } from './paymentTerms.js';

export function goodsStageValue(po, stage) {
  const items = po.items.filter((i) => i.kind !== 'jasa').map((i) => ({ ...i, qty: Number(stage.quantities?.[i.id]) || 0 }));
  const part = { ...po, items };
  const term = effectivePoTerm(po);
  const total = poTotal(part);
  const dp = Math.round(total * advancePct(term) / 100);
  const retention = termMechanics(term).retention ? Math.round(poSubtotal(part) * (term.retentionPct ?? 0) / 100) : 0;
  return { total, dp, retention, payable: Math.max(0, total - dp - retention) };
}

export function GoodsScheduleSummary({ po, noPrice }) {
  const goods = po.items.filter((i) => i.kind !== 'jasa');
  return <Stack gap={6}>{(po.deliveryPlan ?? []).map((stage, index) => <Group key={index} justify="space-between" align="flex-start">
    <Box><Text fz="xs" fw={600}>Termin {index + 1}</Text><Text fz="xs" c="slate.6">{goods.filter((i) => stage.quantities?.[i.id] > 0).map((i) => `${stage.quantities[i.id]} ${i.unit} ${i.desc}`).join(', ')}</Text></Box>
    {!noPrice && <Text fz="xs" fw={600}>{rupiah(goodsStageValue(po, stage).payable)}</Text>}
  </Group>)}</Stack>;
}

export default function GoodsSchedule({ po, pb, noPrice }) {
  const goods = po.items.filter((i) => i.kind !== 'jasa');
  const [opened, setOpened] = useState(false);
  const [draft, setDraft] = useState([]);
  const receipts = receiptsOf(po, pb.receipts).filter(receiptConfirmed);
  const canEdit = canCreate(pb.role, 'po') && !po.closedAs && !po.sent && receipts.length === 0;
  const plan = po.deliveryPlan ?? [];
  const qtyIn = (id) => receipts.reduce((n, r) => n + r.lines.filter((l) => l.itemId === id).reduce((s, l) => s + l.qty, 0), 0);
  const qtyBilled = (id) => receipts.reduce((n, r) => n + invoicedQty(r.id, id, pb.invoices), 0);
  const errors = goods.filter((i) => Math.abs(draft.reduce((n, s) => n + (Number(s.quantities?.[i.id]) || 0), 0) - i.qty) > 0.00001);
  const invalid = !draft.length || errors.length > 0 || draft.some((s) => !goods.some((i) => s.quantities?.[i.id] > 0));
  const edit = () => { setDraft(plan.length ? plan.map((s) => ({ ...s, quantities: { ...s.quantities } })) : [{ quantities: Object.fromEntries(goods.map((i) => [i.id, i.qty])) }]); setOpened(true); };
  return <Box p="lg">
    <Group justify="space-between" mb="sm"><Text fz="sm" c="slate.6">Rencana qty per termin. Nilai termasuk PPN, setelah potongan DP dan retensi bila ada.</Text>{canEdit && <Button variant="light" size="xs" onClick={edit}>{plan.length ? 'Ubah rencana penerimaan' : 'Atur rencana penerimaan'}</Button>}</Group>
    {!plan.length ? <Text fz="sm" c="slate.6">Belum ada pembagian qty per termin. Atur rencana penerimaan untuk melihat jumlah barang dan perkiraan pembayaran tiap tahap.</Text> : <Box style={{ overflowX: 'auto' }}><Table miw={680} verticalSpacing="sm">
      <Table.Thead><Table.Tr><Table.Th>Termin</Table.Th><Table.Th>Rencana barang</Table.Th><Table.Th>Diterima</Table.Th><Table.Th>Difaktur</Table.Th>{!noPrice && <Table.Th ta="right">Rencana dibayar</Table.Th>}</Table.Tr></Table.Thead>
      <Table.Tbody>{plan.map((stage, index) => <Table.Tr key={index}><Table.Td>Termin {index + 1}</Table.Td><Table.Td>{goods.filter((i) => stage.quantities?.[i.id] > 0).map((i) => <Text key={i.id} fz="sm">{stage.quantities[i.id]} {i.unit} · {i.desc}</Text>)}</Table.Td>{[qtyIn, qtyBilled].map((getQty, col) => <Table.Td key={col}>{goods.filter((i) => stage.quantities?.[i.id] > 0).map((i) => { const before = plan.slice(0, index).reduce((n, s) => n + (s.quantities?.[i.id] || 0), 0); return <Text key={i.id} fz="sm">{Math.min(stage.quantities[i.id], Math.max(0, getQty(i.id) - before))} / {stage.quantities[i.id]} {i.unit}</Text>; })}</Table.Td>)}{!noPrice && <Table.Td ta="right" fw={600}>{rupiah(goodsStageValue(po, stage).payable)}</Table.Td>}</Table.Tr>)}</Table.Tbody>
    </Table></Box>}
    <Text fz="xs" c="slate.6" mt="sm">Penerimaan dan faktur dialokasikan berurutan ke rencana termin. Pembayaran tetap berdasarkan qty aktual pada FPB yang difaktur; rencana ini tidak membuat tagihan otomatis.</Text>
    <Modal opened={opened} onClose={() => setOpened(false)} title="Rencana penerimaan barang" size="lg">
      <Stack>{draft.map((stage, index) => <Box key={index}><Group justify="space-between"><Text fw={600}>Termin {index + 1}</Text><Button variant="subtle" color="red" size="compact-xs" disabled={draft.length === 1} onClick={() => setDraft((ds) => ds.filter((_, k) => k !== index))}>Hapus termin {index + 1}</Button></Group>{goods.map((i) => <NumberField key={i.id} label={`Termin ${index + 1}: ${i.desc} (${i.unit})`} min={0} max={i.qty} allowNegative={false} value={stage.quantities?.[i.id] ?? 0} onChange={(value) => setDraft((ds) => ds.map((s, k) => k === index ? { ...s, quantities: { ...s.quantities, [i.id]: Number(value) || 0 } } : s))} />)}</Box>)}
        <Button variant="light" onClick={() => setDraft((ds) => [...ds, { quantities: Object.fromEntries(goods.map((i) => [i.id, Math.max(0, i.qty - ds.reduce((n, s) => n + (s.quantities?.[i.id] || 0), 0))])) }])}>Tambah termin penerimaan</Button>
        {errors.map((i) => <Text key={i.id} c="red.7" fz="sm">Total {i.desc} harus {i.qty} {i.unit}.</Text>)}
        <Group justify="flex-end"><Button variant="default" onClick={() => setOpened(false)}>Batal</Button><Button disabled={invalid} onClick={() => { pb.update('pos', po.id, (current) => ({ ...current, deliveryPlan: draft })); setOpened(false); }}>Simpan rencana</Button></Group>
      </Stack>
    </Modal>
  </Box>;
}
