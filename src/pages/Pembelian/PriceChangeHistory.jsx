import { Badge, Box, Group, SimpleGrid, Stack, Table, Text } from '@mantine/core';
import { CurrencyCircleDollar } from '@/components/Icon.jsx';
import { Section } from './components.jsx';
import { stampLabel } from './ApprovalLog.jsx';
import { approvalState, roleLabel } from './permissions.js';
import { CompareTable } from './RequestCard.jsx';
import { poDocLabel, rupiah } from './utils.js';

const signedDelta = (amount) => `${amount > 0 ? '+' : amount < 0 ? '−' : ''}${rupiah(Math.abs(amount))}`;
const submitted = (change) => change.log?.find((e) => e.action === 'ajukan');

function Decision({ change, role }) {
  const signed = change.approvals?.[role]
    ?? change.log?.find((e) => e.action === 'setuju' && e.step === role);
  const rejected = change.status === 'ditolak'
    ? change.log?.find((e) => e.action === 'tolak' && e.step === role)
    : null;
  const entry = signed ?? rejected;
  const state = signed ? 'Disetujui' : rejected ? 'Ditolak' : change.status === 'disetujui' ? 'Tidak tercatat' : 'Belum disetujui';

  return (
    <Box bg="slate.0" px="sm" py="xs" style={{ borderRadius: 'var(--mantine-radius-md)' }}>
      <Text fz="xs" fw={700} c="slate.9">{roleLabel(role)}</Text>
      <Text fz="xs" c={rejected ? 'red.7' : 'slate.7'}>
        {state}{entry?.by ? ` oleh ${entry.by}` : ''}
      </Text>
      {entry?.at && <Text fz={11} c="slate.6">{stampLabel(entry.at)}</Text>}
    </Box>
  );
}

export default function PriceChangeHistory({ po, changes }) {
  const label = poDocLabel(po);
  const records = [...changes].reverse();

  return (
    <Section
      divided
      icon={CurrencyCircleDollar}
      title={`Riwayat ubah harga ${label}`}
      description="Harga sebelum dan sesudah perubahan, pengaju, serta keputusan approver"
      right={<Badge size="sm" radius="sm" variant="light" color="slate" tt="none">{records.length} pengajuan</Badge>}
    >
      <Stack gap="lg">
        {records.map((change, index) => {
          const proposal = submitted(change);
          const rejected = change.status === 'ditolak';
          const hasImpact = !rejected && change.items.every((c) => Number.isFinite(c.affectedQty));
          const impact = hasImpact
            ? change.items.reduce((sum, c) => sum + (c.price - c.oldPrice) * c.affectedQty, 0)
            : null;
          return (
            <Box key={`${proposal?.at ?? change.at}-${index}`} pb={index < records.length - 1 ? 'lg' : 0} style={index < records.length - 1 ? { borderBottom: '1px solid var(--mantine-color-gray-2)' } : undefined}>
              <Group justify="space-between" align="flex-start" gap="sm" wrap="wrap" mb="sm">
                <Box>
                  <Text fz="sm" fw={700} c="slate.9">Pengajuan {records.length - index}</Text>
                  <Text fz="xs" c="slate.6">
                    Diajukan {proposal?.by ?? change.by ?? 'pengaju tidak tercatat'} · {proposal?.at || change.at ? stampLabel(proposal?.at ?? change.at) : 'tanggal tidak tercatat'}
                  </Text>
                  {change.invoiceNo && <Text fz="xs" c="slate.6">Invoice vendor {change.invoiceNo}</Text>}
                </Box>
                <Badge size="sm" radius="sm" variant="light" color={rejected ? 'red' : 'green'} fw={700} tt="none">
                  {rejected ? 'Ditolak, harga tetap' : 'Disetujui'}
                </Badge>
              </Group>

              {change.reason && <Text fz="xs" c="slate.7" mb="sm">Alasan: {change.reason}</Text>}
              {/* Sama dengan kartu pengajuan: selisih per satuan di bawah harga baru, supaya tabel
                  muat di kolom detail tanpa digulir ke samping. */}
              <CompareTable head={['Item', `Harga lama ${label}`, 'Harga baru', ...(hasImpact ? ['Dampak'] : [])]} minWidth={hasImpact ? 560 : 420}>
                {change.items.map((c) => {
                  const item = po.items.find((i) => i.id === c.itemId);
                  const difference = c.price - c.oldPrice;
                  const color = difference > 0 ? 'red.7' : 'green.8';
                  return (
                    <Table.Tr key={c.itemId}>
                      <Table.Td style={{ whiteSpace: 'normal' }}>
                        <Text fz="sm" c="slate.9">{item?.desc ?? c.itemId}</Text>
                        {hasImpact && <Text fz="xs" c="slate.6">{c.affectedQty} {item?.unit ?? 'unit'} terkena perubahan</Text>}
                      </Table.Td>
                      <Table.Td ta="right" c="slate.7">{rupiah(c.oldPrice)}</Table.Td>
                      <Table.Td ta="right">
                        <Text fz="sm" c="slate.9">{rupiah(c.price)}</Text>
                        {difference !== 0 && <Text fz="xs" c={color}>{difference > 0 ? 'naik' : 'turun'} {rupiah(Math.abs(difference))} / {item?.unit ?? 'unit'}</Text>}
                      </Table.Td>
                      {hasImpact && <Table.Td ta="right" c={color}>{signedDelta(difference * c.affectedQty)}</Table.Td>}
                    </Table.Tr>
                  );
                })}
                {hasImpact && (
                  <Table.Tr bg="slate.0">
                    <Table.Td colSpan={3} fw={600} c="slate.9">Total dampak, sebelum pajak</Table.Td>
                    <Table.Td ta="right" fw={700} c={impact > 0 ? 'red.7' : impact < 0 ? 'green.8' : 'slate.9'}>{signedDelta(impact)}</Table.Td>
                  </Table.Tr>
                )}
              </CompareTable>

              <Text fz="xs" fw={700} c="slate.9" mt="md" mb="xs">Persetujuan</Text>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
                {approvalState(change, 'priceChange').chain.map((role) => <Decision key={role} change={change} role={role} />)}
              </SimpleGrid>
              {rejected && change.rejectNote && <Text fz="xs" c="red.7" mt="sm">Alasan ditolak: {change.rejectNote}</Text>}
            </Box>
          );
        })}
      </Stack>
    </Section>
  );
}
