// Rincian satu retur pembelian. Susunannya sama dengan rincian Retur Penjualan: informasi dan
// barang di kiri, ringkasan nilai, riwayat, dan jurnal di kanan.
import { ActionIcon, Badge, Box, Button, Card, Grid, Group, Menu, Stack, Table, Text, ThemeIcon, Timeline, Title } from '@mantine/core';
import {
  ArrowCounterClockwise,
  ClockCounterClockwise,
  CurrencyCircleDollar,
  DotsThreeVertical,
  Invoice as InvoiceIcon,
  Notebook,
  Package,
  ShoppingCart,
} from '@/components/Icon.jsx';
import { useData } from '@/lib/store.jsx';
import { SalesInfo, SalesSummary, SideCard, SummaryRow } from '../Penjualan/DetailLayout.jsx';
import { BackLink, Callout, CopyDetailLink, DataTable, DocNumber, DocumentTypeLabel, Section, StatusPill } from './components.jsx';
import JournalCard from './JournalCard.jsx';
import { accountLabel, refundJournal, returnJournal } from './journal.js';
import { canCreate } from './permissions.js';
import PurchaseExport from './PurchaseExport.jsx';
import PurchaseFlow from './PurchaseFlow.jsx';
import { downloadReturn } from './returnPdf.js';
import { toast } from './usePb.js';
import { formatDate, poDocLabel, returnCreditLeft, returnLines, returnState, returnTotals, RETURN_STATUS, rupiah, SETTLEMENT_LABEL } from './utils.js';

export default function ReturnDetail({ ret, pb, onBack, go, openDialog }) {
  const { stockMoves, products } = useData();
  const invoice = pb.invoicesById[ret.invoiceId];
  const po = pb.posById[invoice?.poId];
  const vendor = pb.vendorsById[ret.vendorId ?? invoice?.vendorId];
  const status = returnState(ret, pb);
  const lines = returnLines(ret, pb);
  const t = returnTotals(ret, invoice);
  const waiting = status === 'menunggu_refund';
  const creditLeft = returnCreditLeft(ret, pb);
  const refundLines = refundJournal(ret, pb);

  const history = [
    { title: 'Retur dicatat', meta: [formatDate(ret.date), ret.createdBy] },
    ret.settlement === 'potong' && { title: 'Hutang faktur dipotong', meta: [formatDate(ret.date), invoice?.number] },
    ret.settlement === 'kredit' && { title: 'Kredit vendor terbentuk', meta: [formatDate(ret.date), rupiah(t.total)] },
    ret.refund && { title: 'Refund diterima', meta: [formatDate(ret.refund.date), ret.refund.by] },
  ].filter(Boolean);

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" className="pb-form">
      <BackLink label="Kembali ke daftar retur pembelian" onClick={onBack} />

      <Card withBorder radius="lg" padding="lg" bg="white">
        <Group justify="space-between" align="center" gap="md">
          <Group gap="md" wrap="nowrap" miw={0}>
            <ThemeIcon size={52} radius="md" color="primary.9" style={{ flexShrink: 0 }}><ArrowCounterClockwise size={26} /></ThemeIcon>
            <Box miw={0}>
              <DocumentTypeLabel>Retur Pembelian</DocumentTypeLabel>
              <Group gap="xs">
                <Title order={2} fz={{ base: 20, md: 24 }} c="slate.9" style={{ overflowWrap: 'anywhere' }}>{ret.number}</Title>
                <CopyDetailLink view={{ name: 'return', id: ret.id }} number={ret.number} />
                <StatusPill map={RETURN_STATUS} status={status} />
              </Group>
              <Text fz="sm" c="slate.6">{formatDate(ret.date)}</Text>
            </Box>
          </Group>
          <Group gap="xs">
            <PurchaseExport kind="returns" pb={pb} doc={ret} onPdf={() => { downloadReturn(ret, pb); toast('Retur diunduh sebagai PDF.'); }} />
            {waiting && canCreate(pb.role, 'pv') && (
              <Button radius="md" leftSection={<CurrencyCircleDollar size={16} />} onClick={() => openDialog({ type: 'refund', id: ret.id })}>
                Catat refund diterima
              </Button>
            )}
            <Menu position="bottom-end" withinPortal shadow="md" width={220}>
              <Menu.Target>
                <ActionIcon variant="default" size="lg" radius="md" aria-label="Aksi lain"><DotsThreeVertical size={18} /></ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                {invoice && <Menu.Item fz="xs" leftSection={<InvoiceIcon size={14} />} onClick={() => go({ name: 'invoice', id: invoice.id })}>Buka Faktur Sumber</Menu.Item>}
                {po && <Menu.Item fz="xs" leftSection={<ShoppingCart size={14} />} onClick={() => go({ name: 'po', id: po.id })}>Buka Pesanan</Menu.Item>}
                <Menu.Item fz="xs" leftSection={<Notebook size={14} />} onClick={() => go({ name: 'journal', kind: 'return', id: ret.id })}>Lihat Jurnal</Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </Card>

      {waiting && (
        <Callout tone="warn" title="Menunggu refund dari vendor">
          Nilai retur dicatat sebagai tagihan ke vendor (Piutang Lainnya). Catat refund setelah uangnya masuk ke rekening.
        </Callout>
      )}

      <Grid gutter="lg" align="flex-start">
        <Grid.Col span={{ base: 12, lg: 8.5 }}>
          <Stack gap="lg">
            <SalesInfo
              title="Informasi retur"
              description="Vendor, faktur asal, dan penyelesaian"
              cells={[
                ['Vendor', vendor?.name],
                ['Faktur asal', invoice && <DocNumber onClick={() => go({ name: 'invoice', id: invoice.id })}>{invoice.number}</DocNumber>],
                ['No. invoice vendor', invoice?.vendorNo],
                po && [poDocLabel(po), <DocNumber key="po" onClick={() => go({ name: 'po', id: po.id })}>{po.number}</DocNumber>],
                ['Alasan retur', ret.reason],
                ['Penyelesaian', SETTLEMENT_LABEL[ret.settlement]],
                ret.note && ['Catatan', ret.note],
              ]}
            />

            <Section
              divided
              flush
              icon={Package}
              title="Barang yang diretur"
              description="Jumlah dan harga mengikuti faktur asal"
              right={<Badge size="sm" radius="sm" variant="light" color="slate" tt="none">{lines.length} item</Badge>}
            >
              <DataTable
                bare
                minWidth={650}
                head={[{ label: 'No', w: 40 }, { label: 'Barang' }, { label: 'Qty', align: 'right' }, { label: 'Harga satuan', align: 'right' }, { label: 'Pajak' }, { label: 'Total', align: 'right' }]}
              >
                {lines.map((l, i) => (
                  <Table.Tr key={i}>
                    <Table.Td fz="xs" c="slate.6">{i + 1}</Table.Td>
                    <Table.Td>
                      <Text fz="sm" fw={600} c="slate.9">{l.desc}</Text>
                      {l.receipt && <Text fz={11} c="slate.6">Dari {l.receipt.number}</Text>}
                    </Table.Td>
                    <Table.Td ta="right" fz="sm" style={{ whiteSpace: 'nowrap' }}>{l.qty} {l.unit}</Table.Td>
                    <Table.Td ta="right" fz="sm" style={{ whiteSpace: 'nowrap' }}>{rupiah(l.price)}</Table.Td>
                    <Table.Td fz="xs" c={l.rate > 0 ? 'slate.8' : 'slate.5'}>{l.taxText}</Table.Td>
                    <Table.Td ta="right" fz="sm" fw={700} style={{ whiteSpace: 'nowrap' }}>{rupiah(l.dpp)}</Table.Td>
                  </Table.Tr>
                ))}
              </DataTable>
            </Section>

            {ret.refund && (
              <SalesInfo
                title="Refund diterima"
                description="Uang dari vendor yang sudah masuk rekening"
                cells={[
                  ['Tanggal diterima', formatDate(ret.refund.date)],
                  ['Nilai refund', rupiah(t.total)],
                  ['Masuk ke rekening', ret.refund.source],
                  ['Akun', ret.refund.account && accountLabel(ret.refund.account)],
                  ['No. referensi transfer', ret.refund.ref],
                  ['Dicatat oleh', ret.refund.by],
                ]}
              />
            )}
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 3.5 }}>
          <Stack gap="lg">
            <SalesSummary title="Ringkasan retur" description="Nilai barang dan koreksi pajak" label="Total retur" value={rupiah(t.total)}>
              <SummaryRow label="Subtotal retur" value={rupiah(t.dpp)} />
              {t.ppn > 0 && <SummaryRow label="Koreksi PPN" value={rupiah(t.ppn)} />}
              {t.freight > 0 && <SummaryRow label="Ongkir dikembalikan" value={rupiah(t.freight)} />}
              {ret.settlement === 'kredit' && (
                <>
                  <SummaryRow label="Kredit terpakai" value={rupiah(t.total - creditLeft)} />
                  <SummaryRow label="Sisa kredit vendor" value={rupiah(creditLeft)} />
                </>
              )}
            </SalesSummary>
            <SideCard title="Riwayat aktivitas" icon={ClockCounterClockwise}>
              <Timeline active={history.length} bulletSize={14} lineWidth={2} color="primary.9">
                {history.map((h) => (
                  <Timeline.Item key={h.title} title={<Text fz="xs" fw={700}>{h.title}</Text>}>
                    <Text fz={11} c="slate.6">{h.meta.filter(Boolean).join(' · ')}</Text>
                  </Timeline.Item>
                ))}
              </Timeline>
            </SideCard>
            <JournalCard
              lines={returnJournal(ret, pb, { stockMoves, products })}
              description={`Atas ${ret.number}`}
              onDetail={() => go({ name: 'journal', kind: 'return', id: ret.id })}
            />
            {refundLines.length > 0 && (
              <JournalCard title="Jurnal refund" lines={refundLines} description={`Kas masuk ${formatDate(ret.refund.date)}`} />
            )}
            <PurchaseFlow pb={pb} go={go} current={{ kind: 'return', id: ret.id }} description="Dokumen asal barang yang diretur" />
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
