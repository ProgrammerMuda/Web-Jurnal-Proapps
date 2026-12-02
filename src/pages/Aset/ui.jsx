// Potongan tampilan yang dipakai beberapa halaman Aset Tetap.
import { Box, Group, SimpleGrid, Text } from '@mantine/core';
import { rupiah } from '@/pages/Pembelian/utils.js';

export const num = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
export const rp = (v) => rupiah(Math.round(v || 0));

export const row = (label, value, extra) => (
  <Group key={label} justify="space-between" wrap="nowrap" align="flex-start" gap="md">
    <Text fz="xs" c="slate.7">{label}</Text>
    <Text fz="xs" fw={600} ta="right" style={num} {...extra}>{value}</Text>
  </Group>
);

// Kisi label-nilai seperti kartu "Informasi" di detail Biaya.
export function InfoGrid({ cells, cols = 2 }) {
  return (
    <SimpleGrid cols={{ base: 1, sm: cols }} spacing={1} verticalSpacing={1} bg="gray.2">
      {cells.filter(Boolean).map(([k, v]) => (
        <Box key={k} px="lg" py="md" bg="white" style={{ minWidth: 0 }}>
          <Text fz={11} fw={600} c="slate.6">{k}</Text>
          <Text fz="sm" fw={700} c="slate.9" lh={1.35} component="div" style={{ overflowWrap: 'anywhere' }}>{v || '–'}</Text>
        </Box>
      ))}
    </SimpleGrid>
  );
}

export const openJournal = (id) => { window.location.hash = `#daftar-akun/jurnal/${id}`; };
