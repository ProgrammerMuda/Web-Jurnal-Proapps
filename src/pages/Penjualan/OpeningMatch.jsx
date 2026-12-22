// Pencocokan faktur lama dengan menu Saldo Awal, tampil di pratinjau impor faktur.
import { Anchor, Box, Table, Text } from '@mantine/core';
import { rupiah } from './utils.js';

export default function OpeningMatch({ rows }) {
  if (!rows) return null;
  const off = rows.filter((r) => r.diff);
  return (
    <Box mb="md" p="sm" bg={off.length ? 'orange.0' : 'green.0'} style={{ borderRadius: 'var(--mantine-radius-md)' }}>
      <Text fz="sm" fw={600} c={off.length ? 'orange.9' : 'green.9'}>
        {off.length ? 'Piutang faktur lama belum cocok dengan Saldo Awal' : 'Piutang faktur lama cocok dengan Saldo Awal'}
      </Text>
      {off.length > 0 && (
        <Text fz="xs" c="slate.7">
          Faktur tetap bisa disimpan. Supaya piutang sama dengan buku besar, samakan nilai akunnya di{' '}
          <Anchor fz="xs" fw={600} href="#saldo-awal">menu Saldo Awal</Anchor>.
        </Text>
      )}
      <Box style={{ overflowX: 'auto' }}>
        <Table mt="xs" miw={620} verticalSpacing={6} horizontalSpacing="xs" fz="xs" styles={{ th: { fontSize: 'var(--mantine-font-size-xs)', color: 'var(--mantine-color-slate-7)' }, td: { whiteSpace: 'nowrap' } }}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Akun piutang</Table.Th>
              <Table.Th ta="right">Saldo Awal</Table.Th>
              <Table.Th ta="right">Sisa faktur lama</Table.Th>
              <Table.Th ta="right">Selisih</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((r) => (
              <Table.Tr key={r.code}>
                <Table.Td>{r.label}</Table.Td>
                <Table.Td ta="right">{rupiah(r.opening)}</Table.Td>
                <Table.Td ta="right">{rupiah(r.invoices)}</Table.Td>
                <Table.Td ta="right" fw={600} c={r.diff ? 'orange.9' : 'slate.7'}>{rupiah(r.diff)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Box>
    </Box>
  );
}
