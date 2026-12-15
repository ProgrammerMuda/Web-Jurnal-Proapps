import { Box, Button, Group, Stack, Text } from '@mantine/core';
import NumberField from '@/components/NumberField.jsx';

// Batas jumlah termin barang: tiap termin minimal berisi satu barang, jadi tidak bisa lebih
// dari total qty barang (dibulatkan ke bawah per item). Qty total 1 = tidak bisa bertahap.
export const maxGoodsStages = (items) =>
  Math.min(24, items.filter((i) => i.kind !== 'jasa').reduce((n, i) => n + Math.max(0, Math.floor(Number(i.qty) || 0)), 0));

export const fullGoodsPlan = (items) => [{ quantities: Object.fromEntries(items.filter((i) => i.kind !== 'jasa').map((i) => [i.id, i.qty])) }];
export const initialGoodsPlan = (items, count = 1) => {
  const goods = items.filter((i) => i.kind !== 'jasa');
  const n = Math.max(1, Math.min(24, Number(count) || 1, Math.max(...goods.map((i) => Math.floor(i.qty)), 1)));
  return Array.from({ length: n }, (_, index) => ({ quantities: Object.fromEntries(goods.map((i) => {
    const base = Math.floor(i.qty / n);
    return [i.id, index === n - 1 ? i.qty - base * (n - 1) : base];
  })) }));
};

export function validGoodsPlan(items, plan) {
  const goods = items.filter((i) => i.kind !== 'jasa');
  return plan.length > 0 && goods.every((i) => Math.abs(plan.reduce((n, s) => n + (Number(s.quantities?.[i.id]) || 0), 0) - i.qty) < 0.00001)
    && plan.every((s) => goods.some((i) => Number(s.quantities?.[i.id]) > 0) && goods.every((i) => Number.isFinite(Number(s.quantities?.[i.id] ?? 0)) && Number(s.quantities?.[i.id] ?? 0) >= 0));
}

export default function GoodsPlanFields({ items, value, onChange, renderValue }) {
  const goods = items.filter((i) => i.kind !== 'jasa');
  const max = maxGoodsStages(items);
  const full = value.length >= max;
  return <Stack gap="sm">
    {value.map((stage, index) => <Box key={index}>
      <Group justify="space-between"><Text fw={600} fz="sm">Termin barang {index + 1}</Text><Button variant="subtle" color="red" size="compact-xs" disabled={value.length === 1} onClick={() => onChange(value.filter((_, k) => k !== index))}>Hapus termin barang {index + 1}</Button></Group>
      {goods.map((i) => <NumberField key={i.id} label={`Termin ${index + 1}: ${i.desc} (${i.unit})`} min={0} max={i.qty} allowNegative={false} value={stage.quantities?.[i.id] ?? 0} onChange={(v) => onChange(value.map((s, k) => k === index ? { ...s, quantities: { ...s.quantities, [i.id]: Number(v) || 0 } } : s))} />)}
      {renderValue?.(stage, index)}
    </Box>)}
    <Button variant="light" disabled={full} onClick={() => onChange([...value, { quantities: Object.fromEntries(goods.map((i) => [i.id, Math.max(0, i.qty - value.reduce((n, s) => n + (Number(s.quantities?.[i.id]) || 0), 0))])) }])}>Tambah termin barang</Button>
    {full && <Text fz="xs" c="slate.6">Maksimal {max} termin barang: tiap termin minimal berisi 1 barang dari total {max} qty.</Text>}
    {goods.map((i) => { const total = value.reduce((n, s) => n + (Number(s.quantities?.[i.id]) || 0), 0); return <Text key={i.id} fz="xs" c={Math.abs(total - i.qty) < 0.00001 ? 'slate.6' : 'red.7'}>{i.desc}: {total} / {i.qty} {i.unit} dialokasikan</Text>; })}
  </Stack>;
}
