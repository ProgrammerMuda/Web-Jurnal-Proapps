// Rincian Pesanan Penjualan. Susunannya sengaja sama dengan rincian faktur,
// hanya aksinya yang mengikuti daur hidup pesanan.
import {
  ActionIcon,
  Alert,
  Anchor,
  Box,
  Button,
  Card,
  Grid,
  Group,
  Menu,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import {
  CheckCircle,
  ClipboardText,
  Copy,
  DotsThreeVertical,
  EnvelopeSimple,
  Invoice,
  PaperPlaneTilt,
  PencilSimple,
  Prohibit,
  Tag,
  Trash,
} from '@/components/Icon.jsx';
import { BackLink, Field, StatusBadge } from './components.jsx';
import {
  SalesIdentity,
  SalesInfo,
  SalesItems,
  SalesSummary,
  SideCard,
  PriceBreakdown,
} from './DetailLayout.jsx';
import { paymentTerms, products } from './data.js';
import { useData } from '@/lib/store.jsx';
import { warehouseText } from '@/pages/Gudang/data.js';
import { DOC } from './docTypes.js';
import { downloadInvoice } from './invoicePdf.js';
import SalesExport from './SalesExport.jsx';
import { formatHash } from './routes.js';
import {
  canCancelOrder,
  canConfirmOrder,
  canDeleteOrder,
  canEditOrder,
  canInvoiceOrder,
  canResendOrder,
  canSendOrder,
  ORDER_STATUS,
  orderRemaining,
  orderStatus,
} from './orders.js';
import {
  computeTotals,
  formatDate,
  formatDateTime,
  lastSend,
  lineAmount,
  rupiah,
  taxLabel,
  useCustomer,
} from './utils.js';

const productName = (l) => products.find((p) => p.id === l.productId)?.name ?? l.description;

const goTo = (v) => {
  window.location.hash = formatHash(v);
  window.scrollTo({ top: 0 });
};

// Tautan ke dokumen lain dalam rantai yang sama (S5).
function DocLink({ label, number, onClick }) {
  return (
    <Box>
      <Text fz={11} c="slate.6">
        {label}
      </Text>
      <Anchor fz="sm" fw={600} component="button" onClick={onClick}>
        {number}
      </Anchor>
    </Box>
  );
}

export default function OrderDetail({ order, invoices = [], quote, onBack, actions }) {
  const { warehouses } = useData();
  const t = computeTotals(order);
  const status = orderStatus(order);
  const customer = useCustomer(order.customerId);
  const term = paymentTerms.find((p) => p.value === order.term)?.label ?? '—';
  const sent = lastSend(order);

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" className="pb-form">
      <BackLink label="Kembali ke daftar pesanan penjualan" onClick={onBack} />
      <Card withBorder radius="lg" padding="lg" bg="white">
        <Group justify="space-between" align="center" gap="md">
          <SalesIdentity doc={order} type="order" icon={ClipboardText} label="Pesanan Penjualan">
            <StatusBadge status={status} map={ORDER_STATUS} />
          </SalesIdentity>
          <Group gap="xs">
            <SalesExport kind="order" record={order} customer={customer} status={ORDER_STATUS[status].label} onPdf={() => downloadInvoice(order, { customer, doc: DOC.order })} />
            {canSendOrder(order) && (
              <Button
                radius="md"
                leftSection={<PaperPlaneTilt size={16} />}
                onClick={() => actions.send(order)}
              >
                Kirim pesanan
              </Button>
            )}
            {canConfirmOrder(order) && (
              <Button
                radius="md"
                color="green"
                leftSection={<CheckCircle size={16} />}
                onClick={() => actions.confirm(order)}
              >
                Tandai dikonfirmasi
              </Button>
            )}
            {canInvoiceOrder(order) && (
              <Button
                radius="md"
                leftSection={<Invoice size={16} />}
                onClick={() => actions.invoice(order)}
              >
                Buat faktur
              </Button>
            )}
            <Menu position="bottom-end" withinPortal shadow="md" width={220}>
              <Menu.Target>
                <ActionIcon variant="default" size="lg" radius="md" aria-label="Aksi lainnya">
                  <DotsThreeVertical size={18} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                {canEditOrder(order) && (
                  <Menu.Item
                    fz="xs"
                    leftSection={<PencilSimple size={14} />}
                    onClick={() => actions.edit(order)}
                  >
                    Ubah pesanan
                  </Menu.Item>
                )}
                {canResendOrder(order) && (
                  <Menu.Item
                    fz="xs"
                    leftSection={<EnvelopeSimple size={14} />}
                    onClick={() => actions.resend(order)}
                  >
                    Kirim ulang email
                  </Menu.Item>
                )}
                <Menu.Item
                  fz="xs"
                  leftSection={<Copy size={14} />}
                  onClick={() => actions.duplicate(order)}
                >
                  Duplikat pesanan
                </Menu.Item>
                {(canCancelOrder(order) || canDeleteOrder(order)) && <Menu.Divider />}
                {canCancelOrder(order) && (
                  <Menu.Item
                    fz="xs"
                    color="red"
                    leftSection={<Prohibit size={14} />}
                    onClick={() => actions.cancel(order)}
                  >
                    Batalkan pesanan
                  </Menu.Item>
                )}
                {canDeleteOrder(order) && (
                  <Menu.Item
                    fz="xs"
                    color="red"
                    leftSection={<Trash size={14} />}
                    onClick={() => actions.remove(order)}
                  >
                    Hapus pesanan
                  </Menu.Item>
                )}
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>

        {/* Pesanan tidak menagih apa pun; yang menagih adalah faktur turunannya. */}
        {status === 'confirmed' && (
          <Alert variant="light" color="green" radius="md" icon={<CheckCircle size={16} />} mt="md">
            <Text fz="xs">
              Pelanggan sudah mengonfirmasi pesanan ini. Terbitkan faktur untuk mulai menagih.
            </Text>
          </Alert>
        )}
        {status === 'partial' && (
          <Alert variant="light" color="orange" radius="md" icon={<Invoice size={16} />} mt="md">
            <Text fz="xs">
              Sebagian sudah difakturkan. Sisa {orderRemaining(order)} unit masih bisa ditagih lewat
              faktur berikutnya.
            </Text>
          </Alert>
        )}
        {status === 'invoiced' && (
          <Alert variant="light" color="primary" radius="md" icon={<Invoice size={16} />} mt="md">
            <Text fz="xs">Seluruh baris pesanan ini sudah difakturkan. Pesanan terkunci.</Text>
          </Alert>
        )}
        {status === 'cancelled' && (
          <Alert variant="light" color="red" radius="md" icon={<Prohibit size={16} />} mt="md">
            <Text fz="xs">
              Pesanan dibatalkan pada {formatDateTime(order.cancelledAt)} dan tidak bisa
              dilanjutkan.
            </Text>
          </Alert>
        )}
      </Card>

      <Grid gutter="lg" align="flex-start">
        <Grid.Col span={{ base: 12, lg: 8.5 }}>
          <Stack gap="lg">
            <SalesInfo
              title="Informasi pesanan"
              description="Pelanggan, pembayaran, dan pengiriman"
              cells={[
                ['Pelanggan', customer?.name],
                ['Email', customer?.email],
                ['Target selesai', formatDate(order.dueDate)],
                ['Dikonfirmasi', order.confirmedAt && formatDateTime(order.confirmedAt)],
                ['Termin pembayaran', term],
                ['Gudang asal', warehouseText(warehouses, order.warehouseId, 'Belum ditentukan')],
                ['Alamat pengiriman', order.billingAddress],
              ]}
            />
            <SalesItems
              title="Item pesanan"
              description="Jumlah dan harga yang disepakati"
              icon={ClipboardText}
              count={order.items.length}
            >
              {order.items.map((line, i) => (
                <Table.Tr key={i}>
                  <Table.Td fz="xs" c="slate.6">
                    {i + 1}
                  </Table.Td>
                  <Table.Td>
                    <Text fz="sm" fw={600} c="slate.9">
                      {productName(line)}
                    </Text>
                    {line.description && line.description !== productName(line) && (
                      <Text fz={11} c="slate.6">
                        {line.description}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td ta="right" fz="sm">
                    {line.qty}
                    {(line.invoicedQty ?? 0) > 0 && (
                      <Text fz={11} c="slate.6">
                        {line.invoicedQty} difaktur
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td ta="right" fz="sm" style={{ whiteSpace: 'nowrap' }}>
                    {rupiah(line.price)}
                  </Table.Td>
                  <Table.Td fz="xs" c={line.tax ? 'slate.8' : 'slate.5'}>
                    {taxLabel(line.tax) ?? 'Tanpa pajak'}
                  </Table.Td>
                  <Table.Td ta="right" fz="sm" fw={700} style={{ whiteSpace: 'nowrap' }}>
                    {rupiah(lineAmount(line))}
                  </Table.Td>
                </Table.Tr>
              ))}
            </SalesItems>
          </Stack>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 3.5 }}>
          <Stack gap="lg">
            <SalesSummary
              title="Ringkasan pesanan"
              description="Rincian nilai sebelum dan setelah pajak"
              label="Total pesanan"
              value={rupiah(t.total)}
            >
              <PriceBreakdown totals={t} />
            </SalesSummary>

            {(quote || invoices.length > 0) && (
              <SideCard icon={Invoice} title="Dokumen terkait">
                <Stack gap="xs">
                  {quote && (
                    <DocLink
                      label="Dari penawaran"
                      number={quote.number}
                      onClick={() => goTo({ name: 'quote', id: quote.id })}
                    />
                  )}
                  {invoices.map((inv) => (
                    <DocLink
                      key={inv.id}
                      label="Faktur dari pesanan ini"
                      number={inv.number}
                      onClick={() => goTo({ name: 'invoice', id: inv.id })}
                    />
                  ))}
                </Stack>
              </SideCard>
            )}

            <SideCard icon={PaperPlaneTilt} title="Pengiriman dokumen">
              {sent ? (
                <Field label={`Terakhir dikirim (${order.sends.length}x)`}>
                  {formatDateTime(sent.at)} · {sent.to}
                </Field>
              ) : (
                <Field label="Riwayat kirim">
                  {status === 'draft' ? 'Belum pernah dikirim' : '—'}
                </Field>
              )}
            </SideCard>

            <SideCard icon={Tag} title="Informasi lainnya">
              <Stack gap="sm">
                {order.ref && <Field label="Referensi pelanggan">{order.ref}</Field>}
                {order.message && <Field label="Pesan untuk pelanggan">{order.message}</Field>}
                {order.memo && <Field label="Memo internal">{order.memo}</Field>}
                <Field label="Dibuat">{formatDateTime(order.createdAt)}</Field>
                <Field label="Terakhir diperbarui">{formatDateTime(order.updatedAt)}</Field>
              </Stack>
            </SideCard>
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
