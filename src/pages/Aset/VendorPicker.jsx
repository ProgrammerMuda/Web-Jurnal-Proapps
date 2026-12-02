import { Box, Select, Stack, Text } from '@mantine/core';
import { vendorDetails, vendorOptions, vendorPatch, vendorSelection } from './vendor.js';

export default function VendorPicker({ value, contacts, purchaseVendors, onChange }) {
  const selected = vendorSelection(value, contacts, purchaseVendors);
  const details = vendorDetails(value, contacts, purchaseVendors);
  return (
    <Stack gap="xs">
      <Select
        size="sm" radius="md" searchable clearable
        label="Vendor" placeholder="Pilih dari Kontak atau vendor pembelian"
        data={vendorOptions(contacts, purchaseVendors)} value={selected}
        onChange={(choice) => onChange(vendorPatch(choice, contacts, purchaseVendors))}
        description="Telepon, email, dan alamat mengikuti data vendor yang dipilih."
      />
      {details.name && (
        <Box px="sm" py="xs" bg="slate.0" style={{ borderRadius: 'var(--mantine-radius-md)' }}>
          <Text fz="xs" fw={600} c="slate.9">{details.name}</Text>
          <Text fz="xs" c="slate.6">
            {[details.phone, details.email, details.address].filter(Boolean).join(' · ') || 'Kontak belum memiliki nomor telepon, email, atau alamat.'}
          </Text>
          {!selected && <Text fz="xs" c="orange.8">Data lama belum terhubung. Pilih vendor dari daftar untuk menghubungkannya.</Text>}
        </Box>
      )}
    </Stack>
  );
}
