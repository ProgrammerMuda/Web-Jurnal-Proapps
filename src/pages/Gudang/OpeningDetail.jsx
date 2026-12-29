// Detail dokumen Stok Awal: persetujuan, isi, dan mutasi yang dihasilkannya.
import { Box, Button, Card, Group, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { Check, Package, Printer, Prohibit } from '@/components/Icon.jsx';
import { BackLink, Callout, DataTable, DocNumber, RowMenu, Section, StatusPill } from '@/pages/Pembelian/components.jsx';
import { formatDate } from '@/pages/Pembelian/utils.js';
import { rupiah } from '@/pages/Penjualan/utils.js';
import { unitName } from '@/pages/Produk/catalog.js';
import { TRANSFER_STATUS } from './stock.js';
import { InfoCell } from './TransferDetail.jsx';
import { DoubleValueNote } from './OpeningForm.jsx';
import { approveOpeningProblems, cancelOpeningProblems, filledInSaldoAwal, openingTotal } from './openingStock.js';

const number = new Intl.NumberFormat('id-ID');
const rowLine = { borderTop: '1px solid var(--mantine-color-gray-2)' };
const day = (iso) => formatDate(iso.slice(0, 10));

export default function OpeningDetail({ doc, data, journals, showValue, canApprove, approverLabel, onBack, onApprove, onReject, onCancelDoc, onOpenCard, onOpenJournal }) {
  const productOf = (id) => data.products.find((p) => p.id === id);
  const moves = data.moves.filter((m) => m.sourceId === doc.id);
  const waiting = doc.status === 'menunggu';
  const approved = doc.status === 'disetujui';
  const problems = waiting ? approveOpeningProblems(doc, data) : approved ? cancelOpeningProblems(doc, data) : [];
  const warehouse = data.warehouses.find((w) => w.id === doc.warehouseId)?.name ?? doc.warehouseId;
  const approval = {
    menunggu: `Menunggu ${approverLabel}`,
    disetujui: `${doc.approvedBy} · ${day(doc.approvedAt ?? '')}`,
    ditolak: `Ditolak · ${doc.rejectedBy}`,
    cancelled: doc.approvedBy ? `${doc.approvedBy} · ${day(doc.approvedAt)}` : '—',
  }[doc.status];

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto">
      <BackLink label="Kembali ke mutasi stok" onClick={onBack} />

      <Card withBorder radius="lg" padding="lg" bg="white">
        <Group justify="space-between" align="flex-start" gap="md" wrap="wrap">
          <Group gap="md" wrap="nowrap" align="flex-start">
            <Box bg="primary.0" c="primary.9" style={{ width: 44, height: 44, borderRadius: 'var(--mantine-radius-md)', display: 'grid', placeItems: 'center' }}>
              <Package size={24} />
            </Box>
            <Box>
              <Group gap={8} align="center">
                <Title order={3} fz="xl" c="slate.9">{doc.no}</Title>
                <StatusPill map={TRANSFER_STATUS} status={doc.status} />
              </Group>
              <Text fz="xs" c="slate.6" mt={2}>Stok awal · {formatDate(doc.date)} · {warehouse}</Text>
            </Box>
          </Group>
          <Group gap="xs">
            <Button variant="default" radius="md" leftSection={<Printer size={16} />} onClick={() => window.print()}>Cetak</Button>
            {waiting && canApprove && (
              <>
                <Button variant="default" c="red.7" radius="md" leftSection={<Prohibit size={16} />} onClick={onReject}>Tolak</Button>
                {!problems.length && <Button radius="md" leftSection={<Check size={16} />} onClick={onApprove}>Setujui stok awal</Button>}
              </>
            )}
            {(waiting || (approved && !problems.length)) && (
              <RowMenu label={doc.no} items={[{ label: waiting ? 'Tarik pengajuan' : 'Batalkan stok awal', icon: Prohibit, color: 'red', onClick: onCancelDoc }]} />
            )}
          </Group>
        </Group>
      </Card>

      <Section title="Informasi dokumen" divided flush>
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={0}>
          <InfoCell label="Gudang" value={warehouse} />
          <InfoCell label="Tanggal" value={formatDate(doc.date)} divider />
        </SimpleGrid>
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={0} style={rowLine}>
          <InfoCell label="Diajukan oleh" value={`${doc.createdBy} · ${day(doc.createdAt)}`} />
          <InfoCell label="Persetujuan" value={approval} divider />
        </SimpleGrid>
        <SimpleGrid cols={1} spacing={0} style={rowLine}>
          <InfoCell label="Catatan" value={doc.notes} />
        </SimpleGrid>
      </Section>

      {waiting && !problems.length && (
        <Callout tone="wait" title={`Menunggu persetujuan ${approverLabel}`}>Stok {warehouse} belum bertambah.</Callout>
      )}
      {problems.length > 0 && (
        <Callout tone="warn" title={waiting ? 'Belum bisa disetujui' : 'Tidak bisa dibatalkan'}>
          {problems.map((p) => <Text key={p} fz="xs">{p}.</Text>)}
        </Callout>
      )}
      {doc.status === 'ditolak' && <Callout tone="stop" title={`Ditolak oleh ${doc.rejectedBy}`}>{doc.rejectReason}</Callout>}
      {doc.status === 'cancelled' && (
        <Callout tone="warn" title="Dokumen ini sudah dibatalkan">
          {moves.length ? 'Stoknya sudah dikeluarkan lagi dan jurnalnya sudah dibalik.' : 'Pengajuan ditarik sebelum disetujui, jadi stok tidak pernah bertambah.'}
        </Callout>
      )}
      {(waiting || approved) && showValue && !doc.migration && <DoubleValueNote codes={filledInSaldoAwal(journals, doc.lines.map((l) => productOf(l.productId)).filter(Boolean))} />}

      <Section title="Barang di gudang" description={`${doc.lines.length} produk`}>
        <DataTable
          head={[
            { label: 'Produk' },
            { label: 'Jumlah', align: 'right' },
            { label: 'Satuan' },
            ...(showValue ? [{ label: 'Harga per satuan', align: 'right' }, { label: 'Nilai', align: 'right' }] : []),
            ...(showValue && moves.length ? [{ label: 'Jurnal' }] : []),
          ]}
          minWidth={720}
        >
          {doc.lines.map((l) => {
            const p = productOf(l.productId);
            const move = moves.find((m) => m.productId === l.productId && !m.reversalOfId);
            return (
              <Table.Tr key={l.productId}>
                <Table.Td>
                  <DocNumber onClick={() => onOpenCard(l.productId)}>{p?.name ?? l.productId}</DocNumber>
                  <Text fz={10} c="slate.6">{p?.sku}</Text>
                </Table.Td>
                <Table.Td ta="right"><Text fz="sm" fw={700} c="slate.9">{number.format(l.qty)}</Text></Table.Td>
                <Table.Td><Text fz="sm" c="slate.7">{unitName(data.units, p?.baseUnitId ?? p?.buyUnitId)}</Text></Table.Td>
                {showValue && (
                  <>
                    <Table.Td ta="right"><Text fz="sm" c="slate.7">{rupiah(l.unitCost)}</Text></Table.Td>
                    <Table.Td ta="right"><Text fz="sm" c="slate.9">{rupiah(Math.round(openingTotal([l])))}</Text></Table.Td>
                  </>
                )}
                {showValue && moves.length > 0 && (
                  <Table.Td>{move && <DocNumber onClick={() => onOpenJournal(move)}>Lihat jurnal</DocNumber>}</Table.Td>
                )}
              </Table.Tr>
            );
          })}
        </DataTable>
        {showValue && (
          <Group justify="flex-end" gap="lg" mt="sm">
            <Text fz="sm" c="slate.6">Total nilai</Text>
            <Text fz="sm" fw={700} c="slate.9">{rupiah(Math.round(openingTotal(doc.lines)))}</Text>
          </Group>
        )}
      </Section>
    </Stack>
  );
}
