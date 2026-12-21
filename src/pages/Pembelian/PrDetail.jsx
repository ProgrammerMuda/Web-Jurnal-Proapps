import PurchaseExport from './PurchaseExport.jsx';
// Detail Payment Request: dasar pembayaran, approval, dan bukti transfer.
import { prRejectKind } from './PaymentRejected.jsx';
import { approvalMessage, askConfirm } from './confirm.jsx';
import { Badge, Box, Button, Card, Grid, Group, SimpleGrid, Stack, Table, Text, ThemeIcon, Title } from '@mantine/core';
import { useMemo } from 'react';
import { Buildings, Calculator, Check, CurrencyCircleDollar, Info, Money, Paperclip, Receipt, X } from '@/components/Icon.jsx';
import { useData } from '@/lib/store.jsx';
import { accountBalances, buildLedger } from '@/pages/LaporanKeuangan/ledger.js';
import { incomingTransferAmount } from '@/pages/KasBank/journals.js';
import AttachmentList from './Attachments.jsx';
import { BackLink, Callout, CardHead, CopyDetailLink, DataTable, DocumentTypeLabel, DocNumber, RoleChip, Section, StatusPill } from './components.jsx';
import PurchaseFlow from './PurchaseFlow.jsx';
import { TODAY } from './data.js';
import { advancePct, bankLine, bankOf, formatDate, INV_STATUS, invStatus, invTotals, poDpAmount, poDocLabel, poTotal, PR_ACTIVE, PR_STATUS, prCancelledPo, proofFiles, pvPaid, pvStatus, PV_STATUS, rupiah, scheduleExcludesDp, termText } from './utils.js';
import { approvalState, canCreate, isApproverTurn, prBlockedBySoD, signApproval } from './permissions.js';
import ApprovalLog, { chainSteps, legacyLog } from './ApprovalLog.jsx';
import { toast } from './usePb.js';
import { SOURCE_ACCOUNTS } from './journal.js';
import { downloadPr } from './prPdf.js';

export default function PrDetail({ pr, pb, onBack, go, openDialog }) {
  const data = useData();
  const ledger = useMemo(() => buildLedger(data), [data]);
  const balances = useMemo(() => accountBalances(ledger, TODAY), [ledger]);
  const submissionBalances = useMemo(() => accountBalances(ledger, pr.date), [ledger, pr.date]);
  const role = pb.role;
  const vendor = pb.vendorsById[pr.vendorId];
  // Satu PR bisa menerbitkan beberapa PV bila fakturnya dari vendor berbeda.
  const vouchers = pb.vouchers.filter((v) => v.prIds?.includes(pr.id));
  const activeVendorIds = new Set(vouchers.filter((v) => pvStatus(v) !== 'ditolak').map((v) => v.vendorId));
  const needsPv = (pr.vendorIds?.length ? pr.vendorIds : [pr.vendorId]).some((id) => id && !activeVendorIds.has(id));
  const po = pb.posById[pr.poId];
  const cancelledPo = PR_ACTIVE.includes(pr.status) ? prCancelledPo(pr, pb.calc) : null;
  const refund = pr.kind === 'refund';
  const isDp = pr.kind === 'dp';
  const invoices = (pr.invoiceIds ?? []).map((id) => pb.invoicesById[id]).filter(Boolean);
  // PV diterbitkan Finance setelah approval; bukti transfer menempel saat dibayar.
  const voucher = pb.voucherOfPr(pr.id);
  // Bukti transfer dari semua PV-nya (PR multi-vendor = beberapa transfer).
  const proofs = vouchers.length ? vouchers.flatMap((v) => proofFiles(v)) : proofFiles(voucher ?? pr);
  // Approval PR berjenjang dua: Chief Finance lalu Building Manager.
  const ap = approvalState(pr, 'pr', { settled: pr.status !== 'diajukan' && pr.status !== 'ditolak' });
  // Satu PR boleh melunasi faktur dari beberapa vendor; tiap vendor = satu transfer (satu PV)
  // ke rekeningnya sendiri. Kelompokkan per vendor supaya rekening dan nominalnya tidak hilang.
  const payees = isDp || invoices.length === 0
    ? [{ vendor, amount: pr.amount, invoices }]
    : Object.values(invoices.reduce((acc, i) => {
      const g = (acc[i.vendorId] ??= { vendor: pb.vendorsById[i.vendorId], amount: 0, invoices: [] });
      g.amount += pr.alloc?.[i.id] ?? (invoices.length === 1 ? pr.amount : 0);
      g.invoices.push(i);
      return acc;
    }, {}));
  const invoiceAmounts = invoices.reduce((amounts, invoice) => {
    const { total, paid, balance } = invTotals(invoice, pb.calc);
    return {
      total: amounts.total + total,
      paid: amounts.paid + paid,
      balance: amounts.balance + balance,
    };
  }, { total: 0, paid: 0, balance: 0 });
  const multi = payees.length > 1;
  const poList = [...new Map(invoices.map((i) => pb.posById[i.poId]).filter(Boolean).map((p) => [p.id, p])).values()];
  const count = (n, unit) => <Badge size="sm" radius="sm" variant="light" color="slate" tt="none">{n} {unit}</Badge>;
  const source = SOURCE_ACCOUNTS.find((x) => x.account === pr.sourceAccount || x.label === pr.source);
  const sourceAccount = source?.account ?? pr.sourceAccount;
  const sourceBalance = sourceAccount ? balances[sourceAccount] ?? 0 : null;
  const transferJournal = data.journals?.find((journal) => journal.id === pr.transferJournalId);
  const transferAmount = incomingTransferAmount(transferJournal, sourceAccount);
  const transferEntry = transferJournal && ledger.find((entry) => entry.id === `ju-${transferJournal.id}`);
  const transferRef = transferEntry?.no ? `Jurnal #${transferEntry.no}` : transferJournal?.number;
  const transferSourceAccount = transferJournal?.lines?.find((line) => line.code !== sourceAccount && Number(line.credit) > 0)?.code;

  // Data yang sama dipakai PDF dan ekspor Excel/CSV, supaya saldo rekening yang tercetak identik.
  const pdfMeta = {
    invoicesById: pb.invoicesById,
    vendorsById: pb.vendorsById,
    posById: pb.posById,
    sourceLabel: source?.label ?? pr.source,
    sourceBalance: pr.sourceBalanceAtSubmission ?? (sourceAccount ? submissionBalances[sourceAccount] ?? 0 : null),
    transferAmount,
    transferSourceBalance: pr.transferSourceBalanceAtSubmission ?? (transferSourceAccount ? submissionBalances[transferSourceAccount] ?? 0 : null),
    transferRef,
  };
  const downloadPdf = () => {
    downloadPr(pr, pdfMeta);
    toast(`${pr.number} diunduh sebagai PDF.`);
  };

  const cells = [
    ['Jenis pembayaran', refund ? 'Refund kredit pelanggan' : isDp ? `Di muka · ${termText(po?.term)}` : 'Pelunasan faktur'],
    ['Tanggal pengajuan', formatDate(pr.date)],
    ['Jadwal pembayaran', pr.scheduledPayDate ? formatDate(pr.scheduledPayDate) : 'Belum dicatat'],
    refund ? ['Retur penjualan', <a key="ret" href={'#penjualan/return/' + pr.refundReturnId}>{pr.returnNumber}</a>] : poList.length > 1
      ? ['Pesanan', <Group key="po" gap={6} wrap="wrap">{poList.map((p) => <DocNumber key={p.id} onClick={() => go({ name: 'po', id: p.id })}>{p.number}</DocNumber>)}</Group>]
      : [po ? poDocLabel(po) : 'Pesanan', po ? <DocNumber onClick={() => go({ name: 'po', id: po.id })}>{po.number}</DocNumber> : '—'],
    ['Tanggal bayar', pr.paidAt ? formatDate(pr.paidAt) : 'Belum dibayar'],
  ];

  const lineRow = (label, value, extra) => (
    <Group justify="space-between" wrap="nowrap" align="flex-start" gap="md">
      <Text fz="xs" c="slate.7">{label}</Text>
      <Text fz="xs" fw={600} ta="right" {...extra}>{value}</Text>
    </Group>
  );
  const summaryAmountRow = (label, amount) => (
    <Group justify="space-between" align="baseline" gap="xs" wrap="wrap">
      <Text fz="sm" c="slate.7" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{label}</Text>
      <Text fz="sm" fw={600} c="slate.9" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{rupiah(amount)}</Text>
    </Group>
  );

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" className="pb-form">
      <BackLink label="Kembali ke daftar pembayaran" onClick={onBack} />

      <Card withBorder radius="lg" padding="lg" bg="white">
        <Group justify="space-between" align="center" gap="md">
          <Group gap="md" wrap="nowrap" style={{ minWidth: 0 }}>
            <ThemeIcon size={52} radius="md" color="primary.9"><Money size={26} /></ThemeIcon>
            <Box style={{ minWidth: 0 }}>
              <DocumentTypeLabel>Payment Request</DocumentTypeLabel>
              <Group gap="xs" wrap="wrap">
                <Title order={2} fz={{ base: 20, md: 24 }} c="slate.9">{pr.number}</Title>
                <CopyDetailLink view={{ name: 'pr', id: pr.id }} number={pr.number} />
                <StatusPill map={PR_STATUS} status={pr.status} approval={{ doc: pr, kind: 'pr' }} />
              </Group>
              {/* Cukup tanggal pengajuannya; vendor dan pesanannya ada di kartu informasi. */}
              <Text fz="sm" c="slate.6">{formatDate(pr.date)}</Text>
            </Box>
          </Group>
          <Group gap="xs">
            <PurchaseExport kind="payments" pb={pb} doc={pr} meta={pdfMeta} onPdf={downloadPdf} />
            {!cancelledPo && pr.status === 'diajukan' && (isApproverTurn(role, pr, 'pr') && !prBlockedBySoD(role, pr) ? (
              <>
                <Button radius="md" variant="default" color="red" leftSection={<X size={16} />} onClick={() => openDialog({ type: 'pr-reject', prId: pr.id })}>Tolak</Button>
                <Button
                  radius="md"
                  leftSection={<Check size={16} />}
                  onClick={() => askConfirm({
                    title: `Setujui ${pr.number}?`,
                    message: approvalMessage(ap, { final: 'Ini approval terakhir. Finance dapat membuat dan mengajukan Payment Voucher untuk persetujuan.' }),
                    confirmLabel: 'Ya, setujui',
                    onConfirm: () => {
                      pb.update('prs', pr.id, (d) => {
                        const { doc, complete } = signApproval(d, 'pr', role);
                        return complete ? { ...doc, status: 'disetujui', approvedAt: TODAY } : doc;
                      });
                      toast(ap.done.length + 1 >= ap.total ? 'Payment Request disetujui penuh.' : `Approval ${ap.done.length + 1} dari ${ap.total} dicatat.`);
                    },
                  })}
                >
                  Setujui{ap.total > 1 ? ` (${ap.done.length + 1}/${ap.total})` : ''}
                </Button>
              </>
            ) : <Group gap={6}><Text fz="xs" c="slate.7">Menunggu</Text><RoleChip role={ap.next ?? 'cfo'} /></Group>)}
            {!cancelledPo && ['disetujui', 'diproses'].includes(pr.status) && needsPv && (canCreate(role, 'pv') ? (
              <Button radius="md" leftSection={<CurrencyCircleDollar size={16} />} onClick={() => openDialog({ type: 'pv', prId: pr.id })}>{pr.status === 'diproses' ? 'Buat ulang PV' : 'Buat & ajukan PV'}</Button>
            ) : pr.status === 'disetujui' && <Group gap={6}><Text fz="xs" c="slate.7">PV dibuat oleh</Text><RoleChip role="finance" /></Group>)}
          </Group>
        </Group>
      </Card>

      {cancelledPo && (
        <Callout tone="stop" title={`${poDocLabel(cancelledPo)} ${cancelledPo.number} dibatalkan`}>
          Payment Request ini tidak bisa disetujui, dibuatkan PV, atau dibayar karena pesanannya sudah dibatalkan.
        </Callout>
      )}

      {pr.status === 'diproses' && vouchers.length > 0 && (() => {
        const belum = vouchers.filter((x) => !pvPaid(x) && pvStatus(x) !== 'ditolak');
        return (
          <Callout title={belum.length ? 'Payment Voucher masih diproses' : 'Payment Voucher perlu dibuat ulang'}>
            {belum.map((x, i) => (
              <span key={x.id}>{i > 0 && ', '}<DocNumber onClick={() => go({ name: 'voucher', id: x.id })}>{x.number}</DocNumber> ({PV_STATUS[pvStatus(x)]?.label.toLowerCase()})</span>
            ))}
            {belum.length ? '. ' : ''}{needsPv ? 'Finance perlu membuat PV untuk penerima yang belum memiliki PV aktif. ' : ''}Kas baru berkurang setelah PV disetujui, diterbitkan, dan pembayarannya dicatat.
          </Callout>
        );
      })()}
      {pr.status === 'ditolak' && (
        <Callout tone="stop" title={`Payment Request ditolak: ${prRejectKind(pr).label.toLowerCase()}`}>
          {pr.note || 'Tanpa catatan.'}{' '}
          {refund ? 'Saldo kredit tersedia kembali di retur penjualan.' : prRejectKind(pr).value === 'batal'
            ? 'Tagihannya diminta dibatalkan. Hutangnya masih tercatat sampai biaya atau fakturnya dibatalkan.'
            : 'Hutangnya tetap terbuka. Accounting mengajukan payment request baru dari faktur atau biayanya.'}
        </Callout>
      )}

      <Grid gutter="lg" align="flex-start">
        <Grid.Col span={{ base: 12, lg: 8.5 }}>
          <Stack gap="lg">
            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Info} desc="Jenis pembayaran, jadwal, dan pesanan">Informasi pembayaran</CardHead>
              </Box>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={1} verticalSpacing={1} bg="gray.2">
                {cells.map(([k, v], i, all) => (
                  <Box
                    key={k}
                    px="lg"
                    py="md"
                    style={{
                      minWidth: 0,
                      // Garis antar sel digambar oleh celah 1px di atas latar abu-abu, jadi selalu
                      // utuh. Sel terakhir yang sendirian melebar penuh supaya tidak ada sel kosong.
                      background: 'white',
                      gridColumn: i === all.length - 1 && i % 2 === 0 ? '1 / -1' : undefined,
                    }}
                  >
                    <Text fz={11} fw={600} c="slate.6">{k}</Text>
                    <Text fz="sm" fw={700} c="slate.9" lh={1.35} component="div" style={{ overflowWrap: 'anywhere' }}>{v}</Text>
                  </Box>
                ))}
              </SimpleGrid>
              {pr.note && pr.status !== 'ditolak' && (
                <Box px="lg" py="md" bg="slate.0" style={{ borderTop: '1px solid var(--mantine-color-gray-2)', borderRadius: '0 0 var(--mantine-radius-lg) var(--mantine-radius-lg)' }}>
                  <Text fz={11} fw={600} c="slate.6" mb={2}>Catatan</Text>
                  <Text fz="sm" c="slate.8" style={{ whiteSpace: 'pre-wrap' }}>{pr.note}</Text>
                </Box>
              )}
            </Card>

            {refund ? null : isDp ? (
              <Section divided flush icon={Receipt} title="Dasar pembayaran" description="Nilai yang ditagih di muka, dihitung dari nilai pesanan">
                {po ? (
                  <Stack gap={6} p="lg">
                    {lineRow(`Total ${poDocLabel(po)}`, rupiah(poTotal(po)))}
                    {lineRow(advancePct(po.term) >= 100 ? 'Bayar penuh di muka' : `Uang muka ${advancePct(po.term)}%`, rupiah(poDpAmount(po)))}
                    {lineRow('Termin', termText(po.term))}
                    {poDpAmount(po) !== pr.amount && lineRow('Diajukan pada PR ini', rupiah(pr.amount), { c: 'orange.8' })}
                  </Stack>
                ) : (
                  <Text fz="xs" c="slate.6" p="lg">Pesanan asalnya tidak ditemukan.</Text>
                )}
              </Section>
            ) : (
              <Section divided flush icon={Receipt} title="Faktur yang dilunasi" description="Tagihan yang dibayar lewat PR ini" right={count(invoices.length, 'faktur')}>
                {invoices.length === 0 ? (
                  <Text fz="xs" c="slate.6" p="lg">Tidak ada faktur yang ditunjuk.</Text>
                ) : (
                  <DataTable bare head={[{ label: 'Nomor' }, ...(multi ? [{ label: 'Penerima' }] : []), { label: 'Jatuh tempo' }, { label: 'Status' }, { label: 'Dialokasikan', align: 'right' }, { label: 'Sisa hutang', align: 'right' }]} minWidth={640}>
                    {invoices.map((i) => {
                      const t = invTotals(i, pb.calc);
                      return (
                        <Table.Tr key={i.id}>
                          <Table.Td><DocNumber onClick={() => go({ name: 'invoice', id: i.id })}>{i.number}</DocNumber><Text fz={11} c="slate.6">{i.vendorNo}</Text></Table.Td>
                          {multi && <Table.Td fz="sm">{pb.vendorsById[i.vendorId]?.name}</Table.Td>}
                          <Table.Td fz="sm" style={{ whiteSpace: 'nowrap' }}>{formatDate(i.dueDate)}</Table.Td>
                          <Table.Td><StatusPill map={INV_STATUS} status={invStatus(i, t)} size="xs" /></Table.Td>
                          <Table.Td ta="right" fz="sm" fw={700}>{rupiah(pr.alloc?.[i.id] ?? (invoices.length === 1 ? pr.amount : 0))}</Table.Td>
                          <Table.Td ta="right" fz="sm">{rupiah(t.balance)}</Table.Td>
                        </Table.Tr>
                      );
                    })}
                  </DataTable>
                )}
              </Section>
            )}

            <Section divided flush icon={Money} title="Sumber pembayaran" description="Rekening yang dipilih untuk membayar PR ini">
              <Stack gap={0}>
                <Box px="lg" py="md">
                  <Text fz="xs" c="slate.6">Dibayarkan dari</Text>
                  <Text fz="md" fw={700} c="slate.9" mt={2} style={{ overflowWrap: 'anywhere' }}>
                    {source?.label ?? pr.source ?? vouchers[0]?.source ?? 'Belum dicatat'}
                  </Text>
                </Box>
                <Group justify="space-between" align="center" gap="md" wrap="wrap" px="lg" py="sm" bg="slate.0" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                  <Text fz="sm" c="slate.7">Saldo rekening saat ini</Text>
                  <Text fz="sm" fw={700} c="slate.9" ta="right" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    {sourceBalance === null ? 'Belum tersedia' : rupiah(sourceBalance)}
                  </Text>
                </Group>
                {transferAmount > 0 && (
                  <Group justify="space-between" align="center" gap="md" wrap="wrap" px="lg" py="sm" bg="slate.0" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                    <Box>
                      <Text fz="sm" c="slate.7">Pemindahan pembukuan</Text>
                      <Text fz="xs" fw={700} c="primary.9" mt={2} style={{ textDecoration: 'underline', textUnderlineOffset: 2, cursor: 'default' }}>
                        {transferRef}
                      </Text>
                    </Box>
                    <Text fz="sm" fw={700} c="slate.9" ta="right" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {rupiah(transferAmount)}
                    </Text>
                  </Group>
                )}
              </Stack>
            </Section>

            <Section
              divided
              flush
              icon={Buildings}
              title="Penerima pembayaran"
              description="Rekening tujuan untuk setiap vendor"
              right={multi ? count(payees.length, 'vendor') : undefined}
            >
              <Box visibleFrom="sm">
                <DataTable bare minWidth={480} head={[{ label: 'Vendor', w: '48%' }, { label: 'Rekening tujuan', w: '52%' }]}>
                  {payees.map((payee, index) => {
                    const bank = bankOf(payee.vendor);
                    return (
                      <Table.Tr key={payee.vendor?.id ?? index}>
                        <Table.Td>
                          <Text fz="sm" fw={700} c="slate.9" style={{ overflowWrap: 'anywhere' }}>{payee.vendor?.name ?? 'Vendor tidak ditemukan'}</Text>
                          {payee.invoices.length > 0 && <Text fz="xs" c="slate.6" style={{ overflowWrap: 'anywhere' }}>{payee.invoices.map((invoice) => invoice.number).join(', ')}</Text>}
                        </Table.Td>
                        <Table.Td>
                          <Text fz="sm" fw={600} c="slate.9" style={{ overflowWrap: 'anywhere' }}>
                            {bank ? [bank.bank, bank.number].filter(Boolean).join(' · ') || 'Belum dicatat' : 'Belum dicatat'}
                          </Text>
                          {bank?.holder && <Text fz="xs" c="slate.6" style={{ overflowWrap: 'anywhere' }}>a.n. {bank.holder}</Text>}
                        </Table.Td>
                      </Table.Tr>
                    );
                  })}
                </DataTable>
              </Box>
              <Box hiddenFrom="sm">
                {payees.map((payee, index) => {
                  const bank = bankOf(payee.vendor);
                  return (
                    <Box key={payee.vendor?.id ?? index} px="lg" py="md" style={{ borderTop: index ? '1px solid var(--mantine-color-gray-2)' : undefined }}>
                      <Text fz="sm" fw={700} c="slate.9" style={{ overflowWrap: 'anywhere' }}>{payee.vendor?.name ?? 'Vendor tidak ditemukan'}</Text>
                      {payee.invoices.length > 0 && <Text fz="xs" c="slate.6" style={{ overflowWrap: 'anywhere' }}>{payee.invoices.map((invoice) => invoice.number).join(', ')}</Text>}
                      <Box mt="sm">
                        <Text fz="xs" c="slate.6">Rekening tujuan</Text>
                        <Text fz="sm" fw={600} c="slate.9" style={{ overflowWrap: 'anywhere' }}>
                          {bank ? [bank.bank, bank.number].filter(Boolean).join(' · ') || 'Belum dicatat' : 'Belum dicatat'}
                        </Text>
                        {bank?.holder && <Text fz="xs" c="slate.6" style={{ overflowWrap: 'anywhere' }}>a.n. {bank.holder}</Text>}
                      </Box>
                    </Box>
                  );
                })}
              </Box>
            </Section>

            {/* Perintah bayar yang terbit dari PR ini: satu per vendor, masing-masing dengan
                rekening sumber, status transfer, dan nominalnya. */}
            <Section
              divided
              flush
              icon={CurrencyCircleDollar}
              title="Payment Voucher"
              description={vouchers.length > 1 ? 'Satu PV per vendor, masing-masing satu transfer' : 'PV dibuat dari PR ini, lalu disetujui sebelum terbit'}
              right={vouchers.length ? count(vouchers.length, 'PV') : undefined}
            >
              {vouchers.length === 0 ? (
                <Text fz="xs" c="slate.6" p="lg">
                  {pr.status === 'disetujui' ? 'Belum dibuat. Finance membuat dan mengajukan PV dari PR ini.' : 'PV dibuat setelah PR disetujui.'}
                </Text>
              ) : (
                <DataTable bare head={[{ label: 'Nomor' }, { label: 'Penerima' }, { label: 'Dibayar dari' }, { label: 'Status' }, { label: 'Nominal', align: 'right' }]} minWidth={720}>
                  {vouchers.map((v) => (
                    <Table.Tr key={v.id}>
                      <Table.Td>
                        <DocNumber onClick={() => go({ name: 'voucher', id: v.id })}>{v.number}</DocNumber>
                        <Text fz={11} c="slate.6">{pvPaid(v) && v.paidAt ? `Dibayar ${formatDate(v.paidAt)}` : pvStatus(v) === 'terbit' ? `Terbit ${formatDate(v.issuedAt?.slice(0, 10) ?? v.date)}` : `Diajukan ${formatDate(v.date)}`}</Text>
                      </Table.Td>
                      <Table.Td>
                        <Text fz="sm">{pb.vendorsById[v.vendorId]?.name ?? '—'}</Text>
                        <Text fz={11} c="slate.6">{bankLine(pb.vendorsById[v.vendorId])}</Text>
                      </Table.Td>
                      <Table.Td fz="sm">{v.source || '—'}</Table.Td>
                      <Table.Td><StatusPill map={PV_STATUS} status={pvStatus(v)} size="xs" approval={{ doc: v, kind: 'pv' }} /></Table.Td>
                      <Table.Td ta="right" fz="sm" fw={700}>{rupiah(v.amount)}</Table.Td>
                    </Table.Tr>
                  ))}
                </DataTable>
              )}
            </Section>

            {proofs.length > 0 && (
              <Section divided flush icon={Paperclip} title="Bukti transfer" description="Berkas yang diunggah saat pembayaran dicatat" right={count(proofs.length, 'berkas')}>
                <Box p="lg"><AttachmentList names={proofs} label="Bukti transfer" /></Box>
              </Section>
            )}
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 3.5 }}>
          <Stack gap="lg">
            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Calculator} desc="Nominal PR dan posisi tagihan">Ringkasan pembayaran</CardHead>
              </Box>
              <Box px="lg" py="lg">
                <Text fz="xs" c="slate.7">{pr.status === 'dibayar' ? 'Dibayar lewat PR ini' : 'Diajukan lewat PR ini'}</Text>
                <Text fz={24} fw={700} c="slate.9" lh={1.2} mt={4} style={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
                  {rupiah(pr.amount)}
                </Text>
                <Text fz="xs" c="slate.6" mt="xs">
                  {refund ? pr.returnNumber : isDp ? (po ? `Uang muka ${advancePct(po.term)}% dari ${poDocLabel(po)}` : 'Uang muka') : `${invoices.length} faktur · ${payees.length} vendor`}
                </Text>
              </Box>
              {refund ? null : isDp ? (
                <Box px="lg" py="md" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                  <Text fz="xs" fw={700} c="slate.8" mb="sm">Dasar uang muka</Text>
                  {po ? (
                    <Stack gap="xs">
                      {summaryAmountRow('Nilai pesanan', poTotal(po) + (scheduleExcludesDp(po.term) ? poDpAmount(po) : 0))}
                      {summaryAmountRow(`Uang muka ${advancePct(po.term)}%`, poDpAmount(po))}
                    </Stack>
                  ) : <Text fz="sm" c="slate.6">Pesanan asal tidak ditemukan.</Text>}
                </Box>
              ) : (
                <Box px="lg" py="md" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                  <Text fz="xs" fw={700} c="slate.8" mb="sm">Posisi faktur saat ini</Text>
                  {invoices.length > 0 ? (
                    <Stack gap="xs">
                      {summaryAmountRow('Nilai faktur terpilih', invoiceAmounts.total)}
                      {summaryAmountRow('Sudah dibayar', invoiceAmounts.paid)}
                      {summaryAmountRow('Sisa hutang', invoiceAmounts.balance)}
                    </Stack>
                  ) : <Text fz="sm" c="slate.6">Belum ada faktur yang ditunjuk.</Text>}
                </Box>
              )}
              {multi && (
                <Box px="lg" py="md" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                  <Text fz="xs" fw={700} c="slate.8" mb="sm">Alokasi per vendor</Text>
                  <Stack gap="xs">
                    {payees.map((payee, index) => (
                      <Box key={payee.vendor?.id ?? index}>{summaryAmountRow(payee.vendor?.name ?? 'Vendor tidak ditemukan', payee.amount)}</Box>
                    ))}
                  </Stack>
                </Box>
              )}
            </Card>
            <ApprovalLog
              steps={chainSteps(pr, 'pr', { settled: pr.status !== 'diajukan' && pr.status !== 'ditolak', rejected: pr.status === 'ditolak' })}
              log={legacyLog(pr)}
            />
            {!refund && <PurchaseFlow pb={pb} go={go} current={{ kind: 'pr', id: pr.id }} />}
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
