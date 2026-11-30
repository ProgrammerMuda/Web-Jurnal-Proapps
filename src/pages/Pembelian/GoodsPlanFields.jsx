import { Box, Button, Group, Stack, Text } from '@mantine/core';
import NumberField from '@/components/NumberField.jsx';

export const fullGoodsPlan = (items) => [{ quantities: Object.fromEntries(items.filter((i) => i.kind !== 'jasa').map((i) => [i.id, i.qty])) }];

export function validGoodsPlan(items, plan) {
  const goods = items.filter((i) => i.kind !== 'jasa');
  return plan.length > 0 && goods.every((i) => Math.abs(plan.reduce((n, s) => n + (Number(s.quantities?.[i.id]) || 0), 0) - i.qty) < 0.00001)
    && plan.every((s) => goods.some((i) => Number(s.quantities?.[i.id]) > 0) && goods.every((i) => Number.isFinite(Number(s.quantities?.[i.id] ?? 0)) && Number(s.quantities?.[i.id] ?? 0) >= 0));
}

export default function GoodsPlanFields({ items, value, onChange, renderValue }) {
  const goods = items.filter((i) => i.kind !== 'jasa');
  return <Stack gap="sm">
    {value.map((stage, index) => <Box key={index}>
      <Group justify="space-between"><Text fw={600} fz="sm">Termin barang {index + 1}</Text><Button variant="subtle" color="red" size="compact-xs" disabled={value.length === 1} onClick={() => onChange(value.filter((_, k) => k !== index))}>Hapus termin barang {index + 1}</Button></Group>
      {goods.map((i) => <NumberField key={i.id} label={`Termin ${index + 1}: ${i.desc} (${i.unit})`} min={0} max={i.qty} allowNegative={false} value={stage.quantities?.[i.id] ?? 0} onChange={(v) => onChange(value.map((s, k) => k === index ? { ...s, quantities: { ...s.quantities, [i.id]: Number(v) || 0 } } : s))} />)}
      {renderValue?.(stage, index)}
    </Box>)}
    <Button variant="light" onClick={() => onChange([...value, { quantities: Object.fromEntries(goods.map((i) => [i.id, Math.max(0, i.qty - value.reduce((n, s) => n + (Number(s.quantities?.[i.id]) || 0), 0))])) }])}>Tambah termin barang</Button>
    {goods.map((i) => { const total = value.reduce((n, s) => n + (Number(s.quantities?.[i.id]) || 0), 0); return <Text key={i.id} fz="xs" c={Math.abs(total - i.qty) < 0.00001 ? 'slate.6' : 'red.7'}>{i.desc}: {total} / {i.qty} {i.unit} dialokasikan</Text>; })}
  </Stack>;
}
