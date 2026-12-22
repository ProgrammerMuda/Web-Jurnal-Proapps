// Rincian Penawaran. Susunannya sama dengan rincian faktur dan pesanan,
// aksinya mengikuti daur hidup penawaran.
import {
  ActionIcon,
  Alert,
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
  Clock,
  Copy,
  DotsThreeVertical,
  EnvelopeSimple,
  FileText,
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
import { DOC } from './docTypes.js';
import { downloadInvoice } from './invoicePdf.js';
import SalesExport from './SalesExport.jsx';
import { formatHash } from './routes.js';
import {
  canAnswerQuote,
  canCancelQuote,
  canConvertQuote,
  canDeleteQuote,
  canEditQuote,
  canResendQuote,
  canReviseQuote,
  canSendQuote,
  isExpired,
  isExpiring,
  QUOTE_STATUS,
  quoteBadge,
  quoteStatus,
} from './quotes.js';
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

export default function QuoteDetail({ quote, order, invoice, revisedTo, onBack, actions }) {
  const t = computeTotals(quote);
  const status = quoteStatus(quote);
  const expired = isExpired(quote);
  const customer = useCustomer(quote.customerId);
  const term = paymentTerms.find((p) => p.value === quote.term)?.label ?? '—';
  const sent = lastSend(quote);

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" className="pb-form">
      <BackLink label="Kembali ke daftar penawaran penjualan" onClick={onBack} />
      <Card withBorder radius="lg" padding="lg" bg="white">
        <Group justify="space-between" align="center" gap="md">
          <SalesIdentity doc={quote} type="quote" icon={FileText} label="Penawaran Penjualan">
            <StatusBadge status={quoteBadge(quote)} map={QUOTE_STATUS} />
          </SalesIdentity>
          <Group gap="xs">
            <SalesExport kind="quote" record={quote} customer={customer} status={QUOTE_STATUS[quoteBadge(quote)].label} onPdf={() => downloadInvoice(quote, { customer, doc: DOC.quote })} />
            {canSendQuote(quote) && (
              <Button
                radius="md"
                leftSection={<PaperPlaneTilt size={16} />}
                onClick={() => actions.send(quote)}
              >
                Kirim penawaran
              </Button>
            )}
            {canAnswerQuote(quote) && (
              <>
                <Button
                  variant="default"
                  radius="md"
                  leftSection={<Prohibit size={16} />}
                  onClick={() => actions.reject(quote)}
                >
                  Tandai ditolak
                </Button>
                <Button
                  radius="md"
                  color="green"
                  leftSection={<CheckCircle size={16} />}
                  onClick={() => actions.accept(quote)}
                >
                  Tandai diterima
                </Button>
              </>
            )}
            {canConvertQuote(quote) && (
              <>
                <Button
                  radius="md"
                  leftSection={<ClipboardText size={16} />}
                  onClick={() => actions.convert(quote)}
                >
                  Buat pesanan
                </Button>
                <Button
                  variant="default"
                  radius="md"
                  leftSection={<Invoice size={16} />}
                  onClick={() => actions.invoice(quote)}
                >
                  Buat faktur
                </Button>
              </>
            )}
            <Menu position="bottom-end" withinPortal shadow="md" width={230}>
              <Menu.Target>
                <ActionIcon variant="default" size="lg" radius="md" aria-label="Aksi lainnya">
                  <DotsThreeVertical size={18} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                {canEditQuote(quote) && (
                  <Menu.Item
                    fz="xs"
                    leftSection={<PencilSimple size={14} />}
                    onClick={() => actions.edit(quote)}
                  >
                    Ubah penawaran
                  </Menu.Item>
                )}
                {canReviseQuote(quote) && (
                  <Menu.Item
                    fz="xs"
                    leftSection={<PencilSimple size={14} />}
                    onClick={() => actions.revise(quote)}
                  >
                    Revisi penawaran
                  </Menu.Item>
                )}
                {canResendQuote(quote) && (
                  <Menu.Item
                    fz="xs"
                    leftSection={<EnvelopeSimple size={14} />}
                    onClick={() => actions.resend(quote)}
                  >
                    Kirim ulang email
                  </Menu.Item>
                )}
                <Menu.Item
                  fz="xs"
                  leftSection={<Copy size={14} />}
                  onClick={() => actions.duplicate(quote)}
                >
                  {expired ? 'Tawarkan ulang (salin)' : 'Duplikat penawaran'}
                </Menu.Item>
                {(canCancelQuote(quote) || canDeleteQuote(quote)) && <Menu.Divider />}
                {canCancelQuote(quote) && (
                  <Menu.Item
                    fz="xs"
                    color="red"
                    leftSection={<Prohibit size={14} />}
                    onClick={() => actions.cancel(quote)}
                  >
                    Batalkan penawaran
                  </Menu.Item>
                )}
                {canDeleteQuote(quote) && (
                  <>
                    <Menu.Item
                      fz="xs"
                      color="red"
                      leftSection={<Trash size={14} />}
                      onClick={() => actions.remove(quote)}
                    >
                      Hapus penawaran
                    </Menu.Item>
                  </>
                )}
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>

        {isExpiring(quote) && (
          <Alert variant="light" color="orange" radius="md" icon={<Clock size={16} />} mt="md">
            <Text fz="xs">
              Masa berlakunya tinggal beberapa hari lagi ({formatDate(quote.dueDate)}). Sebaiknya
              ditindaklanjuti sebelum harganya kedaluwarsa.
            </Text>
          </Alert>
        )}
        {expired && (
          <Alert variant="light" color="orange" radius="md" icon={<Clock size={16} />} mt="md">
            <Group justify="space-between" gap="sm" wrap="nowrap">
              <Text fz="xs">
                Masa berlakunya sudah lewat, jadi penawaran ini tidak bisa dijawab atau dijadikan
                pesanan. Salin menjadi penawaran baru bila harga ini masih mau ditawarkan.
              </Text>
              <Button
                size="compact-xs"
                radius="md"
                variant="light"
                color="orange"
                onClick={() => actions.duplicate(quote)}
              >
                Tawarkan ulang
              </Button>
            </Group>
          </Alert>
        )}
        {status === 'accepted' && (
          <Alert variant="light" color="green" radius="md" icon={<CheckCircle size={16} />} mt="md">
            <Text fz="xs">
              Pelanggan menerima penawaran ini. Lanjutkan menjadi pesanan penjualan untuk mengunci
              kesepakatannya.
            </Text>
          </Alert>
        )}
        {status === 'converted' && order && (
          <Alert
            variant="light"
            color="primary"
            radius="md"
            icon={<ClipboardText size={16} />}
            mt="md"
          >
            <Group justify="space-between" gap="sm" wrap="nowrap">
              <Text fz="xs">
                Penawaran ini sudah menjadi pesanan <b>{order.number}</b> dan terkunci.
              </Text>
              <Button
                size="compact-xs"
                radius="md"
                variant="light"
                onClick={() => {
                  window.location.hash = formatHash({ name: 'order', id: order.id });
                  window.scrollTo({ top: 0 });
                }}
              >
                Buka pesanan
              </Button>
            </Group>
          </Alert>
        )}
        {status === 'rejected' && (
          <Alert variant="light" color="red" radius="md" icon={<Prohibit size={16} />} mt="md">
            <Text fz="xs">
              Ditolak pelanggan pada {formatDateTime(quote.rejectedAt)}
              {quote.rejectReason ? ` — ${quote.rejectReason}` : ''}. Penawaran ditutup.
            </Text>
          </Alert>
        )}
        {status === 'cancelled' && (
          <Alert variant="light" color="red" radius="md" icon={<Prohibit size={16} />} mt="md">
            <Text fz="xs">
              Dibatalkan pada {formatDateTime(quote.cancelledAt)}
              {quote.cancelReason ? ` — ${quote.cancelReason}` : ''}.
            </Text>
          </Alert>
        )}
        {status === 'revised' && revisedTo && (
          <Alert variant="light" color="gray" radius="md" icon={<PencilSimple size={16} />} mt="md">
            <Group justify="space-between" gap="sm" wrap="nowrap">
              <Text fz="xs">
                Penawaran ini sudah diganti oleh revisi <b>{revisedTo.number}</b>.
              </Text>
              <Button
                size="compact-xs"
                radius="md"
                variant="light"
                color="gray"
                onClick={() => {
                  window.location.hash = formatHash({ name: 'quote', id: revisedTo.id });
                  window.scrollTo({ top: 0 });
                }}
              >
                Buka revisi
              </Button>
            </Group>
          </Alert>
        )}
        {status === 'invoiced' && invoice && (
          <Alert variant="light" color="primary" radius="md" icon={<Invoice size={16} />} mt="md">
            <Group justify="space-between" gap="sm" wrap="nowrap">
              <Text fz="xs">
                Penawaran ini sudah difakturkan menjadi <b>{invoice.number}</b> dan terkunci.
              </Text>
              <Button
                size="compact-xs"
                radius="md"
                variant="light"
                onClick={() => {
                  window.location.hash = formatHash({ name: 'invoice', id: invoice.id });
                  window.scrollTo({ top: 0 });
                }}
              >
                Buka faktur
              </Button>
            </Group>
          </Alert>
        )}
      </Card>

      <Grid gutter="lg" align="flex-start">
        <Grid.Col span={{ base: 12, lg: 8.5 }}>
          <Stack gap="lg">
            <SalesInfo
              title="Informasi penawaran"
              description="Pelanggan, masa berlaku, dan tanggapan"
              cells={[
                ['Pelanggan', customer?.name],
                ['Email', customer?.email],
                ['Termin pembayaran', term],
                [
                  'Berlaku sampai',
                  <Text key="date" span inherit c={expired ? 'orange.8' : undefined}>
                    {formatDate(quote.dueDate)}
                  </Text>,
                ],
                [
                  'Jawaban pelanggan',
                  <Box key="response">
                    {quote.acceptedAt
                      ? `Diterima ${formatDateTime(quote.acceptedAt)}`
                      : quote.rejectedAt
                        ? `Ditolak ${formatDateTime(quote.rejectedAt)}`
                        : '—'}
                    {quote.rejectReason && (
                      <Text fz={11} c="slate.6" fw={400}>
                        {quote.rejectReason}
                      </Text>
                    )}
                  </Box>,
                ],
              ]}
            />
            <SalesItems
              title="Item penawaran"
              description="Jumlah dan harga yang ditawarkan"
              icon={FileText}
              count={quote.items.length}
            >
              {quote.items.map((line, i) => (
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
              title="Ringkasan penawaran"
              description="Rincian nilai sebelum dan setelah pajak"
              label="Total penawaran"
              value={rupiah(t.total)}
            >
              <PriceBreakdown totals={t} />
            </SalesSummary>

            <SideCard icon={PaperPlaneTilt} title="Pengiriman dokumen">
              {sent ? (
                <Field label={`Terakhir dikirim (${quote.sends.length}x)`}>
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
                {quote.ref && <Field label="Referensi pelanggan">{quote.ref}</Field>}
                {quote.terms && <Field label="Syarat & ketentuan">{quote.terms}</Field>}
                {quote.message && <Field label="Pesan untuk pelanggan">{quote.message}</Field>}
                {quote.memo && <Field label="Memo internal">{quote.memo}</Field>}
                <Field label="Dibuat">{formatDateTime(quote.createdAt)}</Field>
                <Field label="Terakhir diperbarui">{formatDateTime(quote.updatedAt)}</Field>
              </Stack>
            </SideCard>
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
