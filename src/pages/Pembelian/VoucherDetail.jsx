// Detail Payment Voucher (PV / Bukti Kas Keluar): bukti kas benar-benar keluar, dasar jurnal kas keluar.
import { Badge, Box, Button, Card, Grid, Group, SimpleGrid, Stack, Table, Text, ThemeIcon, Title } from '@mantine/core';
import { useMemo } from 'react';
import { Buildings, Check, CurrencyCircleDollar, DownloadSimple, Info, Money, Paperclip, Receipt, X } from '@/components/Icon.jsx';
import { useData } from '@/lib/store.jsx';
import { accountBalances, buildLedger } from '@/pages/LaporanKeuangan/ledger.js';
import AttachmentList from './Attachments.jsx';
import { BackLink, Callout, CardHead, CopyDetailLink, DataTable, DocumentTypeLabel, DocNumber, RoleChip, Section, StatusPill } from './components.jsx';
import PurchaseFlow from './PurchaseFlow.jsx';
import { bankOf, formatDate, poRetention, poStatus, PR_STATUS, proofFiles, PV_STATUS, prCancelledPo, pvCanPay, pvPaid, pvStatus, retentionDocName, rupiah } from './utils.js';
import { SOURCE_ACCOUNTS, voucherJournal } from './journal.js';
import JournalCard from './JournalCard.jsx';
import { approvalState, canCreate, isApproverTurn, logEntry, nowStamp, samePerson, signApproval } from './permissions.js';
import { personLabel, TODAY } from './data.js';
import ApprovalLog, { chainSteps } from './ApprovalLog.jsx';
import { approvalMessage, askConfirm } from './confirm.jsx';
import { toast } from './usePb.js';
import { downloadVoucher } from './voucherPdf.js';
import { paymentPdfRows } from './paymentPdfRows.js';

export default function VoucherDetail({ voucher: v, pb, onBack, go, openDialog }) {
  const data = useData();
  const balances = useMemo(() => accountBalances(buildLedger(data), TODAY), [data]);
  const role = pb.role;
  const st = pvStatus(v);
  const paid = pvPaid(v);
  const approval = approvalState(v, 'pv');
  const approverTurn = st === 'diajukan' && isApproverTurn(role, v, 'pv') && !samePerson(role, v.createdBy);
  const jurnal = voucherJournal(v, pb);
  const vendor = pb.vendorsById[v.vendorId];
  const bank = bankOf(vendor);
  const source = SOURCE_ACCOUNTS.find((account) => account.account === v.sourceAccount || account.label === v.source);
  const sourceAccount = source?.account ?? v.sourceAccount;
  const sourceBalance = sourceAccount ? balances[sourceAccount] ?? 0 : null;
  const prs = (v.prIds ?? []).map((id) => pb.prsById[id]).filter(Boolean);
  const paymentRows = prs.flatMap((pr) => paymentPdfRows(pr, pb.invoicesById, pb.vendorsById, {
    vendorId: v.vendorId,
    posById: pb.posById,
  }).map((row) => ({ ...row, pr })));
  const variedSchedule = prs.length > 1 && new Set(prs.map((p) => p.scheduledPayDate || '')).size > 1;
  const scheduledPayDate = v.scheduledPayDate || (!variedSchedule ? prs[0]?.scheduledPayDate : null);
  // PV atas pesanan yang dibatalkan tidak boleh dibayar (lihat prCancelledPo).
  const stopped = !paid && prs.some((p) => prCancelledPo(p, pb.calc));
  const proofs = proofFiles(v);
  // Pembayaran ini melunasi termin terakhir, tapi retensinya masih ditahan: beri tahu saat itu
  // juga, supaya accounting tahu ada sisa hutang yang baru cair setelah masa pemeliharaan.
  const poIds = [...new Set(prs.flatMap((p) => [p.poId, ...(p.invoiceIds ?? []).map((id) => pb.invoicesById[id]?.poId)]).filter(Boolean))];
  const tertahan = paid
    ? poIds.map((id) => pb.posById[id]).filter((po) => po && poStatus(po, pb.calc) === 'pemeliharaan').map((po) => ({ po, rt: poRetention(po, pb.invoices) }))
    : [];
  const count = (n, unit) => <Badge size="sm" radius="sm" variant="light" color="slate" tt="none">{n} {unit}</Badge>;

  const cells = [
    ['Tanggal pengajuan PV', formatDate(v.date)],
    ['Tanggal terbit', v.issuedAt ? formatDate(v.issuedAt.slice(0, 10)) : ['terbit', 'dibayar'].includes(st) ? formatDate(v.date) : 'Belum terbit'],
    ['Jadwal pembayaran', scheduledPayDate ? formatDate(scheduledPayDate) : variedSchedule ? 'Lihat jadwal per PR' : 'Belum dicatat'],
    ['Pembayaran', paid ? (v.paidAt ? formatDate(v.paidAt) : 'Tanggal belum dicatat') : st === 'terbit' ? 'Belum dibayar' : 'Menunggu PV terbit', paid ? (v.paidBy ? `Dibayar oleh ${v.paidBy}` : 'Petugas belum dicatat') : null],
    ['No. referensi transfer', v.payRef || 'Belum dicatat'],
  ];

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" className="pb-form">
      <BackLink label="Kembali ke daftar pembayaran" onClick={onBack} />

      <Card withBorder radius="lg" padding="lg" bg="white">
        <Group justify="space-between" align="center" gap="md">
          <Group gap="md" wrap="nowrap" style={{ minWidth: 0 }}>
            <ThemeIcon size={52} radius="md" color="primary.9"><CurrencyCircleDollar size={26} /></ThemeIcon>
            <Box style={{ minWidth: 0 }}>
              <DocumentTypeLabel>Payment Voucher</DocumentTypeLabel>
              <Group gap="xs" wrap="wrap">
                <Title order={2} fz={{ base: 20, md: 24 }} c="slate.9">{v.number}</Title>
                <CopyDetailLink view={{ name: 'voucher', id: v.id }} number={v.number} />
                <StatusPill map={PV_STATUS} status={st} approval={{ doc: v, kind: 'pv' }} />
              </Group>
              <Text fz="sm" c="slate.6">{v.issuedAt ? `Terbit ${formatDate(v.issuedAt.slice(0, 10))}` : ['diajukan', 'disetujui', 'ditolak'].includes(st) ? `Diajukan ${formatDate(v.date)}` : `Terbit ${formatDate(v.date)}`}</Text>
            </Box>
          </Group>
          <Group gap="sm" wrap="wrap" justify="flex-end">
            {['terbit', 'dibayar'].includes(st) && <Button radius="md" variant="default" leftSection={<DownloadSimple size={16} />} onClick={() => downloadVoucher(v, {
              prsById: pb.prsById,
              invoicesById: pb.invoicesById,
              vendorsById: pb.vendorsById,
              posById: pb.posById,
              sourceLabel: source?.label ?? v.source,
            })}>Unduh PDF</Button>}
            {stopped && <Text fz="xs" c="slate.6">Pesanan dibatalkan, PV ini tidak bisa diproses</Text>}
            {!stopped && approverTurn && (
              <>
                <Button radius="md" variant="default" color="red" leftSection={<X size={16} />} onClick={() => openDialog({ type: 'pv-reject', voucherId: v.id })}>Tolak</Button>
                <Button radius="md" leftSection={<Check size={16} />} onClick={() => askConfirm({
                  title: `Setujui ${v.number}?`,
                  message: approvalMessage(approval, { final: 'Ini approval terakhir. Finance dapat menerbitkan PV setelah keputusan ini.' }),
                  confirmLabel: 'Ya, setujui',
                  onConfirm: () => {
                    pb.update('vouchers', v.id, (doc) => {
                      if (pvStatus(doc) !== 'diajukan') return doc;
                      const signed = signApproval(doc, 'pv', role);
                      return signed.complete ? { ...signed.doc, status: 'disetujui', approvedAt: nowStamp() } : signed.doc;
                    });
                    toast(approval.done.length + 1 >= approval.total ? 'PV disetujui penuh. Finance dapat menerbitkannya.' : 'Approval PV dicatat. Menunggu Building Manager.');
                  },
                })}>Setujui ({approval.done.length + 1}/{approval.total})</Button>
              </>
            )}
            {!stopped && st === 'diajukan' && !approverTurn && <RoleChip role={approval.next ?? 'cfo'} />}
            {!stopped && st === 'disetujui' && canCreate(role, 'pv') && (
              <Button radius="md" leftSection={<CurrencyCircleDollar size={16} />} onClick={() => askConfirm({
                title: `Terbitkan ${v.number}?`,
                message: 'PV sudah disetujui Chief Finance dan Building Manager. Setelah terbit, pembayaran dapat dicatat.',
                confirmLabel: 'Ya, terbitkan PV',
                onConfirm: () => {
                  pb.update('vouchers', v.id, (doc) => pvStatus(doc) === 'disetujui' && approvalState(doc, 'pv').complete
                    ? { ...doc, status: 'terbit', issuedAt: nowStamp(), issuedBy: personLabel(role), log: [...(doc.log ?? []), logEntry(role, 'terbit')] }
                    : doc);
                  toast(`${v.number} diterbitkan. Pembayaran dapat dicatat.`);
                },
              })}>Terbitkan PV</Button>
            )}
            {!stopped && st === 'disetujui' && !canCreate(role, 'pv') && <RoleChip role="finance" />}
            {!stopped && st === 'ditolak' && canCreate(role, 'pv') && prs[0] && (
              <Button radius="md" onClick={() => openDialog({ type: 'pv', prId: prs[0].id })}>Buat ulang PV</Button>
            )}
            {!stopped && pvCanPay(v) && canCreate(role, 'pv') && (
              <Button radius="md" leftSection={<Money size={16} />} onClick={() => openDialog({ type: 'pay', voucherId: v.id })}>Catat pembayaran</Button>
            )}
          </Group>
        </Group>
      </Card>

      {st === 'ditolak' && <Callout tone="stop" title="PV ditolak">{v.rejectNote || 'Lihat alasan pada log keputusan.'} Finance dapat membuat ulang PV dari Payment Request terkait.</Callout>}

      {tertahan.map(({ po, rt }) => (
        <Callout key={po.id} tone="info" title={`Termin ${po.number} lunas, retensi ${rupiah(rt.balance)} masih ditahan`}>
          {rt.maintenanceEnd <= TODAY
            ? `Masa pemeliharaan sudah selesai ${formatDate(rt.maintenanceEnd)}. Tugas "Lepas retensi" menunggu di Perlu tindakan. `
            : `Retensi ${rt.pct}% baru bisa dilepas setelah masa pemeliharaan selesai ${formatDate(rt.maintenanceEnd)} dan ${retentionDocName(po)} ditandatangani. Pengingatnya muncul di Perlu tindakan 30 hari sebelumnya. `}
          <Text span fz="inherit" fw={700} c="primary.9" style={{ cursor: 'pointer' }} onClick={() => go({ name: 'po', id: po.id })}>Lihat {po.number}</Text>
        </Callout>
      ))}

      <Grid gutter="lg" align="flex-start">
        <Grid.Col span={{ base: 12, lg: 8.5 }}>
          <Stack gap="lg">
            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Info} desc="Tanggal PV, jadwal, dan rincian transfer">Informasi pembayaran</CardHead>
              </Box>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={1} verticalSpacing={1} bg="gray.2">
                {cells.map(([k, val, sub], i, all) => (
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
                    <Text fz="sm" fw={700} c="slate.9" lh={1.35} component="div" style={{ overflowWrap: 'anywhere' }}>{val}</Text>
                    {sub && <Text fz="xs" c="slate.6" mt={2} style={{ overflowWrap: 'anywhere' }}>{sub}</Text>}
                  </Box>
                ))}
              </SimpleGrid>
              {v.note && (
                <Box px="lg" py="md" bg="slate.0" style={{ borderTop: '1px solid var(--mantine-color-gray-2)', borderRadius: '0 0 var(--mantine-radius-lg) var(--mantine-radius-lg)' }}>
                  <Text fz={11} fw={600} c="slate.6" mb={2}>Catatan</Text>
                  <Text fz="sm" c="slate.8" style={{ whiteSpace: 'pre-wrap' }}>{v.note}</Text>
                </Box>
              )}
            </Card>

            {(v.log?.length > 0 || v.approvals) && (
              <ApprovalLog
                title="Persetujuan Payment Voucher"
                steps={chainSteps(v, 'pv', { rejected: st === 'ditolak', active: st === 'diajukan' })}
                log={v.log ?? []}
              />
            )}

            <Section divided flush icon={Receipt} title="Payment Request terkait" description="Permintaan pembayaran yang menjadi dasar PV ini" right={count(prs.length, 'dokumen')}>
              {prs.length === 0 ? (
                <Text fz="xs" c="slate.6" p="lg">Tidak ada Payment Request yang ditautkan.</Text>
              ) : (
                <DataTable bare head={[{ label: 'Nomor' }, { label: 'Jenis' }, ...(variedSchedule ? [{ label: 'Jadwal pembayaran' }] : []), { label: 'Status' }, { label: 'Nominal', align: 'right' }]} minWidth={variedSchedule ? 680 : 560}>
                  {prs.map((p) => (
                    <Table.Tr key={p.id}>
                      <Table.Td><DocNumber onClick={() => go({ name: 'pr', id: p.id })}>{p.number}</DocNumber></Table.Td>
                      <Table.Td fz="sm">{p.kind === 'refund' ? 'Refund kredit pelanggan' : p.kind === 'dp' ? 'Di muka' : 'Pelunasan'}</Table.Td>
                      {variedSchedule && <Table.Td fz="sm" style={{ whiteSpace: 'nowrap' }}>{p.scheduledPayDate ? formatDate(p.scheduledPayDate) : 'Belum dicatat'}</Table.Td>}
                      <Table.Td><StatusPill map={PR_STATUS} status={p.status} size="xs" approval={{ doc: p, kind: 'pr' }} /></Table.Td>
                      <Table.Td ta="right" fz="sm" fw={700}>{rupiah(p.amount)}</Table.Td>
                    </Table.Tr>
                  ))}
                </DataTable>
              )}
            </Section>

            <Section divided flush icon={Receipt} title="Rincian pembayaran" description="Biaya atau item dan faktur yang dibayar oleh PV ini" right={count(paymentRows.length, 'tagihan')}>
              {paymentRows.length === 0 ? (
                <Text fz="xs" c="slate.6" p="lg">Belum ada rincian tagihan dari Payment Request terkait.</Text>
              ) : (
                <DataTable bare minWidth={680} head={[{ label: 'Payment Request' }, { label: 'Biaya / item' }, { label: 'Faktur / dokumen' }, { label: 'Nominal', align: 'right' }]}>
                  {paymentRows.map((row, index) => (
                    <Table.Tr key={`${row.pr.id}-${row.documentId ?? index}`}>
                      <Table.Td><DocNumber onClick={() => go({ name: 'pr', id: row.pr.id })}>{row.pr.number}</DocNumber></Table.Td>
                      <Table.Td fz="sm" style={{ minWidth: 190, overflowWrap: 'anywhere' }}>{row.cost}</Table.Td>
                      <Table.Td>
                        {row.documentId ? (
                          <DocNumber onClick={() => go({ name: row.documentType, id: row.documentId })}>{row.invoice}</DocNumber>
                        ) : <Text fz="sm" c="slate.6">{row.invoice}</Text>}
                      </Table.Td>
                      <Table.Td ta="right" fz="sm" fw={700} style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{rupiah(row.amount)}</Table.Td>
                    </Table.Tr>
                  ))}
                </DataTable>
              )}
            </Section>

            <Section divided flush icon={Money} title="Sumber pembayaran" description="Rekening yang digunakan untuk PV ini">
              <Stack gap={0}>
                <Box px="lg" py="md">
                  <Text fz="xs" c="slate.6">Dibayarkan dari</Text>
                  <Text fz="md" fw={700} c="slate.9" mt={2} style={{ overflowWrap: 'anywhere' }}>
                    {source?.label ?? v.source ?? 'Belum dicatat'}
                  </Text>
                </Box>
                <Group justify="space-between" align="center" gap="md" wrap="wrap" px="lg" py="sm" bg="slate.0" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                  <Text fz="sm" c="slate.7">Saldo rekening saat ini</Text>
                  <Text fz="sm" fw={700} c="slate.9" ta="right" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    {sourceBalance === null ? 'Belum tersedia' : rupiah(sourceBalance)}
                  </Text>
                </Group>
                <Group justify="space-between" align="center" gap="md" wrap="wrap" px="lg" py="sm" bg="slate.0" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                  <Text fz="sm" c="slate.7">Nominal PV</Text>
                  <Text fz="sm" fw={700} c="slate.9" ta="right" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{rupiah(v.amount)}</Text>
                </Group>
                {v.adminFee > 0 && (
                  <>
                    <Group justify="space-between" align="center" gap="md" wrap="wrap" px="lg" py="sm" bg="slate.0" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                      <Text fz="sm" c="slate.7">Biaya admin bank</Text>
                      <Text fz="sm" fw={700} c="slate.9" ta="right" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{rupiah(v.adminFee)}</Text>
                    </Group>
                    <Group justify="space-between" align="center" gap="md" wrap="wrap" px="lg" py="sm" bg="slate.0" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                      <Text fz="sm" fw={700} c="slate.9">{paid ? 'Total keluar dari rekening' : 'Total saat dibayar'}</Text>
                      <Text fz="sm" fw={700} c="slate.9" ta="right" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{rupiah(v.amount + v.adminFee)}</Text>
                    </Group>
                  </>
                )}
              </Stack>
            </Section>

            <Section divided flush icon={Buildings} title="Penerima pembayaran" description="Vendor dan rekening tujuan PV ini">
              <Box visibleFrom="sm">
                <DataTable bare minWidth={480} head={[{ label: 'Vendor', w: '48%' }, { label: 'Rekening tujuan', w: '52%' }]}>
                  <Table.Tr>
                    <Table.Td>
                      <Text fz="sm" fw={700} c="slate.9" style={{ overflowWrap: 'anywhere' }}>{vendor?.name ?? 'Vendor tidak ditemukan'}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Text fz="sm" fw={600} c="slate.9" style={{ overflowWrap: 'anywhere' }}>
                        {bank ? [bank.bank, bank.number].filter(Boolean).join(' · ') || 'Belum dicatat' : 'Belum dicatat'}
                      </Text>
                      {bank?.holder && <Text fz="xs" c="slate.6" style={{ overflowWrap: 'anywhere' }}>a.n. {bank.holder}</Text>}
                    </Table.Td>
                  </Table.Tr>
                </DataTable>
              </Box>
              <Box hiddenFrom="sm" px="lg" py="md">
                <Text fz="sm" fw={700} c="slate.9" style={{ overflowWrap: 'anywhere' }}>{vendor?.name ?? 'Vendor tidak ditemukan'}</Text>
                <Box mt="sm">
                  <Text fz="xs" c="slate.6">Rekening tujuan</Text>
                  <Text fz="sm" fw={600} c="slate.9" style={{ overflowWrap: 'anywhere' }}>
                    {bank ? [bank.bank, bank.number].filter(Boolean).join(' · ') || 'Belum dicatat' : 'Belum dicatat'}
                  </Text>
                  {bank?.holder && <Text fz="xs" c="slate.6" style={{ overflowWrap: 'anywhere' }}>a.n. {bank.holder}</Text>}
                </Box>
              </Box>
            </Section>

            {proofs.length > 0 && (
              <Section divided flush icon={Paperclip} title="Bukti transfer" description="Lampiran yang diunggah saat pembayaran" right={count(proofs.length, 'berkas')}>
                <Box p="lg"><AttachmentList names={proofs} label="Bukti transfer" /></Box>
              </Section>
            )}
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 3.5 }}>
          <Stack gap="lg">
            {/* Judulnya memakai Section seperti kartu lain di halaman ini — CardHead
                mencetak judul 11px huruf besar, jadi kartu ini dulu terlihat lain sendiri.
                "Debit" dan "Kredit" ditulis utuh: singkatan Dr/Cr hanya terbaca oleh yang
                sudah terbiasa jurnal. */}
            <JournalCard
              lines={jurnal}
              description={`Atas ${v.number}`}
              onDetail={() => go({ name: 'journal', kind: 'pv', id: v.id })}
              empty="Jurnal kas keluar terbentuk saat pembayaran PV ini dicatat."
            />
            {!prs.some(p => p.kind === 'refund') && <PurchaseFlow pb={pb} go={go} current={{ kind: 'voucher', id: v.id }} />}
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
