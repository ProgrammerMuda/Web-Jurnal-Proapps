import { useState } from 'react';
import CreditPanel from './CreditPanel.jsx';
import { approvalBlock } from './returnApproval.js';
// Rincian satu retur / nota kredit. Satu aksi utama menurut statusnya, sisanya di kebab.
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Grid,
  Group,
  Menu,
  Stack,
  Table,
  Text,
  Timeline,
} from '@mantine/core';
import {
  ArrowCounterClockwise,
  ClockCounterClockwise,
  HandCoins,
  Package,
  Check,
  DotsThreeVertical,
  Invoice as InvoiceIcon,
  Notebook,
  PencilSimple,
  Prohibit,
  Trash,
  Warning,
} from '@/components/Icon.jsx';
import { BackLink, StatusBadge } from './components.jsx';
import { DataTable, DocNumber, Section } from '../Pembelian/components.jsx';
import { SalesIdentity, SalesInfo, SalesSummary, SideCard } from './DetailLayout.jsx';
import SalesExport from './SalesExport.jsx';
import { products } from './data.js';
import {
  availableCredit,
  canDeleteReturn,
  creditPart,
  deductPart,
  canEditReturn,
  canReviewReturn,
  canSubmitReturn,
  canReturnInvoice,
  canVoidReturn,
  netUnitPrice,
  reasonLabel,
  RETURN_STATUS,
  returnStatus,
  settlementLabel,
} from './returns.js';
import { ACTIVITY, formatDateTime, rupiah, taxLabel, useCustomer } from './utils.js';

const productName = (l) => products.find((p) => p.id === l.productId)?.name ?? l.description;

export default function ReturnDetail({ ret, sale, onBack, onOpenInvoice, actions }) {
  const customer = useCustomer(ret.customerId);
  const status = returnStatus(ret);
  const dipotong = deductPart(ret);
  const kredit = creditPart(ret);
  const [usingCredit, setUsingCredit] = useState(false);

  const review = canReviewReturn(ret,actions.role);
  const blocked = status === 'pending' && approvalBlock(ret,sale);
  const primary = canSubmitReturn(ret,actions.role) ? (
    <Button radius="md" leftSection={<Check size={16} />} onClick={() => actions.submit(ret)}>
      Ajukan retur
    </Button>
  ) : status==='rejected' && sale && canReturnInvoice(sale) && actions.role!=='cfo' ? (
    <Button radius="md" leftSection={<PencilSimple size={16}/>} onClick={()=>actions.edit(ret)}>Perbaiki retur</Button>
  ) : review ? (
    <>
      <Button color="red" variant="outline" radius="md" onClick={()=>actions.reject(ret)}>Tolak retur</Button>
      <Button radius="md" disabled={!!blocked} leftSection={<Check size={16}/>} onClick={()=>actions.approve(ret)}>Setujui retur</Button>
    </>
  ) : availableCredit(ret) > 0 ? (
    <Button radius="md" leftSection={<HandCoins size={16} />} onClick={() => setUsingCredit(true)}>
      Gunakan kredit
    </Button>
  ) : null;

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" className="pb-form">
      <BackLink label="Kembali ke daftar retur penjualan" onClick={onBack} />

      <Card withBorder radius="lg" padding="lg" bg="white">
        <Group justify="space-between" align="center" gap="md">
          <SalesIdentity
            doc={ret}
            type="return"
            icon={ArrowCounterClockwise}
            label="Retur Penjualan"
          >
            <StatusBadge status={status} map={RETURN_STATUS} />
          </SalesIdentity>
          <Group gap="xs">
            <SalesExport kind="return" record={ret} sale={sale} customer={customer} />
            {primary}
            <Menu position="bottom-end" withinPortal shadow="md" width={220}>
              <Menu.Target>
                <ActionIcon variant="default" size="lg" radius="md" aria-label="Aksi lain">
                  <DotsThreeVertical size={18} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item fz="xs" leftSection={<InvoiceIcon size={14} />} onClick={onOpenInvoice}>
                  Buka Faktur Sumber
                </Menu.Item>
                {!ret.draft && <Menu.Item
                  fz="xs"
                  leftSection={<Notebook size={14} />}
                  onClick={() => actions.journal(ret)}
                >
                  Lihat Jurnal
                </Menu.Item>}
                {canEditReturn(ret) && status==='draft' && (
                  <Menu.Item
                    fz="xs"
                    leftSection={<PencilSimple size={14} />}
                    onClick={() => actions.edit(ret)}
                  >
                    Ubah Retur
                  </Menu.Item>
                )}
                {(canVoidReturn(ret) || canDeleteReturn(ret)) && <Menu.Divider />}
                {canVoidReturn(ret) && (
                  <Menu.Item
                    fz="xs"
                    color="red"
                    leftSection={<Prohibit size={14} />}
                    onClick={() => actions.void(ret)}
                  >
                    Batalkan Retur
                  </Menu.Item>
                )}
                {canDeleteReturn(ret) && (
                  <Menu.Item
                    fz="xs"
                    color="red"
                    leftSection={<Trash size={14} />}
                    onClick={() => actions.remove(ret)}
                  >
                    Hapus Retur
                  </Menu.Item>
                )}
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>

        {status==='pending' && (
          <Alert color={blocked?'orange':'blue'} radius="md" mt="md" title={'Diajukan oleh '+ret.submittedBy}>
            {blocked || 'Setelah Chief Finance menyetujui, retur terbit dan jurnal tercatat. Sebelum itu, piutang dan saldo kredit tetap sama.'}
          </Alert>
        )}
        {status==='rejected' && (
          <Alert color="red" radius="md" mt="md" title="Alasan penolakan Chief Finance">{ret.rejectionReason}</Alert>
        )}
        {ret.cancelledAt && (
          <Alert variant="light" color="red" radius="md" icon={<Warning size={16} />} mt="md">
            <Text fz="xs">
              Retur ini dibatalkan {formatDateTime(ret.cancelledAt)}
              {ret.cancelReason ? ` — ${ret.cancelReason}` : ''}. Jurnal pembaliknya sudah dibentuk,
              dan koreksi tagihannya tidak lagi berlaku.
            </Text>
          </Alert>
        )}
      </Card>
      <Grid gutter="lg" align="flex-start">
        <Grid.Col span={{ base: 12, lg: 8.5 }}>
          <Stack gap="lg">
            <SalesInfo
              title="Informasi retur"
              description="Pelanggan, faktur asal, dan penyelesaian"
              cells={[
                ['Pelanggan', customer?.name],
                [
                  'Faktur asal',
                  sale ? (
                    <DocNumber onClick={onOpenInvoice}>{ret.invoiceNumber}</DocNumber>
                  ) : (
                    ret.invoiceNumber
                  ),
                ],
                ['Alasan retur', reasonLabel(ret.reason)],
                [
                  'Penyelesaian',
                  dipotong > 0 && kredit > 0
                    ? 'Potong tagihan dan kredit pelanggan'
                    : settlementLabel(ret.settlement),
                ],
                ret.note && ['Catatan', ret.note],
              ]}
            />
            {sale ? (
              <Section
                divided
                flush
                icon={Package}
                title="Item yang diretur"
                description="Jumlah dan harga setelah diskon"
                right={
                  <Badge size="sm" radius="sm" variant="light" color="slate" tt="none">
                    {ret.lines.length} item
                  </Badge>
                }
              >
                <DataTable
                  bare
                  minWidth={650}
                  head={[
                    { label: 'No', w: 40 },
                    { label: 'Produk / jasa' },
                    { label: 'Qty', align: 'right' },
                    { label: 'Harga neto', align: 'right' },
                    { label: 'Pajak' },
                    { label: 'Total', align: 'right' },
                  ]}
                >
                  {ret.lines.map((l, i) => {
                    const asal = sale?.items?.[l.index];
                    if (!asal) return null;
                    const netto = netUnitPrice(sale, asal);
                    return (
                      <Table.Tr key={l.index}>
                        <Table.Td fz="xs" c="slate.6">
                          {i + 1}
                        </Table.Td>
                        <Table.Td>
                          <Text fz="sm" fw={600} c="slate.9">
                            {productName(asal)}
                          </Text>
                        </Table.Td>
                        <Table.Td ta="right" fz="sm">
                          {l.qty}
                        </Table.Td>
                        <Table.Td ta="right" fz="sm" style={{ whiteSpace: 'nowrap' }}>
                          {rupiah(netto)}
                        </Table.Td>
                        <Table.Td fz="xs" c={asal.tax ? 'slate.8' : 'slate.5'}>
                          {taxLabel(asal.tax) ?? 'Tanpa pajak'}
                        </Table.Td>
                        <Table.Td ta="right" fz="sm" fw={700} style={{ whiteSpace: 'nowrap' }}>
                          {rupiah(Math.round(netto * l.qty))}
                        </Table.Td>
                      </Table.Tr>
                    );
                  })}
                </DataTable>
              </Section>
            ) : (
              <Alert color="orange" icon={<Warning size={16} />}>
                Faktur asal tidak ditemukan. Rincian item tidak tersedia.
              </Alert>
            )}
            {kredit > 0 && !ret.draft && !ret.cancelledAt && (
              <CreditPanel
                key={ret.id}
                ret={ret}
                customer={customer}
                opened={usingCredit}
                onClose={() => setUsingCredit(false)}
              />
            )}
          </Stack>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 3.5 }}>
          <Stack gap="lg">
            <SalesSummary
              title="Ringkasan retur"
              description="Nilai barang atau jasa dan koreksi pajak"
              label="Total retur"
              value={rupiah(ret.total)}
              tone={ret.cancelledAt ? 'slate' : 'primary'}
            >
              <Group justify="space-between" py={3}>
                <Text fz="xs" c="slate.7">
                  Subtotal retur
                </Text>
                <Text fz="xs" fw={600} c="slate.9">
                  {rupiah(ret.subtotal)}
                </Text>
              </Group>
              {!!ret.tax && (
                <Group justify="space-between" py={3}>
                  <Text fz="xs" c="slate.7">
                    Koreksi pajak
                  </Text>
                  <Text fz="xs" fw={600} c="slate.9">
                    {rupiah(ret.tax)}
                  </Text>
                </Group>
              )}
              {dipotong > 0 && kredit > 0 && (
                <>
                  <Group justify="space-between" py={3}>
                    <Text fz="xs">Potongan tagihan</Text>
                    <Text fz="xs" fw={600}>
                      {rupiah(dipotong)}
                    </Text>
                  </Group>
                  <Group justify="space-between" py={3}>
                    <Text fz="xs">Kredit pelanggan</Text>
                    <Text fz="xs" fw={600}>
                      {rupiah(kredit)}
                    </Text>
                  </Group>
                </>
              )}
            </SalesSummary>
            {ret.activity?.length > 0 && (
              <SideCard title="Riwayat aktivitas" icon={ClockCounterClockwise}>
                <Timeline
                  active={ret.activity.length}
                  bulletSize={14}
                  lineWidth={2}
                  color="primary.9"
                >
                  {ret.activity.map((a, i) => (
                    <Timeline.Item
                      key={i}
                      title={
                        <Text fz="xs" fw={700}>
                          {ACTIVITY[a.type] ?? a.type}
                        </Text>
                      }
                    >
                      <Text fz={11} c="slate.6">
                        {formatDateTime(a.at)} · {a.by}
                      </Text>
                      {a.note && (
                        <Text fz={11} c="slate.7">
                          {a.note}
                        </Text>
                      )}
                    </Timeline.Item>
                  ))}
                </Timeline>
              </SideCard>
            )}
            <SalesInfo
              title="Informasi lainnya"
              cells={[
                ['Dibuat', ret.createdAt ? formatDateTime(ret.createdAt) : '—'],
                ret.updatedAt &&
                  ret.updatedAt !== ret.createdAt && ['Diubah', formatDateTime(ret.updatedAt)],
              ]}
            />
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
