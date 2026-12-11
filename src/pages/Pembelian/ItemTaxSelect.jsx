import { MultiSelect } from '@mantine/core';
import { useData } from '@/lib/store.jsx';
import { initialTaxes, taxLabel } from './itemTaxes.js';

export default function ItemTaxSelect({ value, onChange, ...props }) {
  const { companySettings } = useData();
  const available = (companySettings.taxes ?? initialTaxes).filter((t) => t.active);
  const options = new Map(available.map((t) => [t.id, t]));
  for (const tax of value) options.set(tax.id, tax);
  const data = ['add', 'deduct']
    .map((effect) => ({
      group: effect === 'add' ? 'Menambah tagihan' : 'Memotong pembayaran',
      items: [...options.values()]
        .filter((t) => t.effect === effect)
        .map((t) => ({ value: t.id, label: taxLabel(t) })),
    }))
    .filter((group) => group.items.length);
  return (
    <MultiSelect
      size="xs"
      radius="md"
      searchable
      clearable
      hidePickedOptions
      data={data}
      placeholder={value.length ? undefined : 'Pilih pajak'}
      nothingFoundMessage="Tidak ada pajak yang tersedia"
      value={value.map((t) => t.id)}
      onChange={(ids) => onChange(ids.map((id) => ({ ...options.get(id) })))}
      {...props}
    />
  );
}
