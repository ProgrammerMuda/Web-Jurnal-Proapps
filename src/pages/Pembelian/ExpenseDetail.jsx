import { amountTaxes, taxLabel as namedTax } from './itemTaxes.js';
// Detail Biaya: rincian, verifikasi Building Manager, pembayaran, dan jurnalnya.
// Aksi di kepala halaman mengikuti tahap dokumen dan peran yang sedang dipakai, jadi setiap
// orang hanya melihat satu langkah yang memang gilirannya.
import { useState } from 'react';
import { ActionIcon, Badge, Box, Button, Card, Grid, Group, Menu, SimpleGrid, Stack, Table, Text, ThemeIcon, Title } from '@mantine/core';
import { ArrowCounterClockwise, Calculator, Check, DotsThreeVertical, Info, Money, PencilSimple, Receipt, ShieldCheck, X } from '@/components/Icon.jsx';
import { useData } from '@/lib/store.jsx';
import AttachmentList from './Attachments.jsx';
import ApprovalLog from './ApprovalLog.jsx';
import { BackLink, Callout, CardHead, CopyDetailLink, DataTable, DocumentTypeLabel, DocNumber, FormModal, RoleChip, Section, StatusPill } from './components.jsx';
import { personLabel, personName, TODAY } from './data.js';
import { ReasonModal } from './Dialogs.jsx';
import {
  expenseLineName,
  EXPENSE_ACCOUNTS,
  EXPENSE_STATUS,
  pphOf,
  awaitsExpenseVerification,
  expenseGross,
  expenseStatus,
  lineGross,
} from './expenses.js';
import JournalCard from './JournalCard.jsx';
import PurchaseExport from './PurchaseExport.jsx';
import { lastRejectedPr, PaymentRejectedCallout } from './PaymentRejected.jsx';
import { invoiceJournal } from './journal.js';
import { PrActions } from './PoDetail.jsx';
import { canCreate, canVerify, isSuperadmin, logEntry, roleLabel, samePerson, withLog } from './permissions.js';
import { toast } from './usePb.js';
import { formatDate, invOverdue, invTotals, PR_STATUS, rupiah } from './utils.js';

const th = { th: { fontSize: 'var(--mantine-font-size-xs)', fontWeight: 600, color: 'var(--mantine-color-slate-7)', whiteSpace: 'nowrap' } };
const num = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
const taxLabel = (line) => line.taxDetails ? line.taxDetails.map(namedTax).join(' · ') || 'Tanpa pajak' : (line.ppnRate ?? 0) > 0
  ? `PPN ${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(line.ppnRate * 100)}%`
  : 'Tanpa pajak';

const row = (label, value, extra) => (
  <Group key={label} justify="space-between" wrap="nowrap" align="flex-start" gap="md">
    <Text fz="xs" c="slate.7">{label}</Text>
    <Text fz="xs" fw={600} ta="right" style={num} {...extra}>{value}</Text>
  </Group>
);

// Ringkasan nilai yang ditetapkan saat pengajuan, termasuk sebelum biaya dibukukan.
function preview(lines, pphPct) {
  const dpp = lines.reduce((n, l) => n + l.price, 0);
  const taxes = lines.some(l => l.taxDetails) ? amountTaxes(lines, { doc: { pphPct } }) : null;
  const ppn = taxes?.added ?? lines.reduce((n, l) => n + Math.round(l.price * l.ppnRate), 0);
  const pph = taxes?.deducted ?? Math.round((dpp * pphPct) / 100);
  return { dpp, ppn, pph, taxRows: taxes?.rows, net: dpp + ppn - pph };
}

// --- Verifikasi BM: periksa nilai yang diajukan tanpa mengubah akun atau pajak. -----------------
function VerifyModal({ opened, onClose, exp, onConfirm }) {
  const t = preview(exp.lines, exp.pphPct ?? 0);
  const ready = exp.lines.every((l) => !!l.account);
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={760}
      icon={ShieldCheck}
      title={`Verifikasi ${exp.number}`}
      subtitle="Periksa akun, pajak, dan bukti yang ditetapkan saat pengajuan. Setelah verifikasi, biaya langsung dibukukan."
      footer={
        <>
          <Button variant="default" radius="md" onClick={onClose}>Batal</Button>
          <Button
            radius="md"
            leftSection={<Check size={16} />}
            disabled={!ready}
            onClick={onConfirm}
          >
            Verifikasi
          </Button>
        </>
      }
    >
      <Stack gap="md">
        {!ready && <Callout tone="warn" title="Akun beban belum lengkap">Kembalikan biaya ke pengaju agar akun dan pajaknya ditetapkan pada form pengajuan.</Callout>}
        <Box style={{ border: '1px solid var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)', overflow: 'auto' }}>
          <Table verticalSpacing="xs" horizontalSpacing="sm" miw={640} styles={th}>
            <Table.Thead bg="slate.0">
              <Table.Tr>
                <Table.Th>Baris tagihan</Table.Th>
                <Table.Th>Akun beban</Table.Th>
                <Table.Th ta="right">DPP</Table.Th>
                <Table.Th>Pajak</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {exp.lines.map((l) => (
                <Table.Tr key={l.id}>
                  <Table.Td>
                    <Text fz="sm" fw={600} c="slate.9">{expenseLineName(l)}</Text>
                    <Text fz={11} c="slate.6">{l.desc} · {rupiah(lineGross(l))}</Text>
                  </Table.Td>
                  <Table.Td fz="xs">{EXPENSE_ACCOUNTS.find((a) => a.value === l.account)?.label ?? l.account ?? 'Belum ditetapkan'}</Table.Td>
                  <Table.Td ta="right" fz="xs" style={num}>{rupiah(l.price)}</Table.Td>
                  <Table.Td fz="xs">
                    <Text fz="xs" fw={600}>{taxLabel(l)}</Text>
                    {!l.taxDetails && (l.ppnRate ?? 0) > 0 && <Text fz="xs" c="slate.6" style={num}>{rupiah(Math.round(l.price * l.ppnRate))}</Text>}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Box>
        <Card withBorder radius="md" padding="md" bg="slate.0">
          <Stack gap={6}>
            {row('DPP (masuk beban)', rupiah(t.dpp))}
            {t.taxRows ? t.taxRows.map(tax => row(namedTax(tax), (tax.effect === 'add' ? '+' : '−') + rupiah(tax.amount))) : row('PPN masukan', rupiah(t.ppn))}
            {(exp.pphPct ?? 0) > 0 && row(`PPh ${exp.pphPct}% dipotong`, `-${rupiah(t.pph)}`, { c: 'red.7' })}
            {row('No. faktur pajak', exp.taxNo || '—')}
            {row('Dibayar ke penerima', rupiah(t.net), { fw: 700, c: 'slate.9' })}
          </Stack>
        </Card>
        <Text fz="xs" c="slate.6">Periksa lampiran di detail biaya. Jika ada yang keliru, kembalikan ke pengaju.</Text>
      </Stack>
    </FormModal>
  );
}

export default function ExpenseDetail({ expense: exp, pb, onBack, go, openDialog }) {
  const role = pb.role;
  const { stockMoves, products } = useData();
  const vendor = pb.vendorsById[exp.vendorId];
  const t = invTotals(exp, pb.calc);
  const status = expenseStatus(exp, t);
  const booked = exp.stage === 'dibukukan' && !exp.cancelled;
  const gross = expenseGross(exp);
  const proposed = preview(exp.lines, exp.pphPct ?? 0);
  const shown = booked ? { dpp: t.dpp, ppn: t.ppn, pph: t.pph, net: t.total, taxRows: t.taxRows } : proposed;
  const pphLabel = (exp.pphPct ?? 0) > 0
    ? (pphOf(exp.pphType).pct === exp.pphPct ? pphOf(exp.pphType).label : `PPh ${exp.pphPct}%`)
    : 'Tidak ada';
  const taxFiles = [...new Set([
    ...(exp.taxFiles ?? []),
    ...(exp.files ?? []).filter((name) => /faktur[\s._-]*pajak|tax[\s._-]*invoice/i.test(name)),
  ])];
  const proofFiles = (exp.files ?? []).filter((name) => !taxFiles.includes(name));
  const prs = pb.prs.filter((p) => p.invoiceIds?.includes(exp.id));
  const [modal, setModal] = useState(null);

  const isDraft = exp.stage === 'draft';
  const mine = isSuperadmin(role) || samePerson(role, exp.createdBy) || exp.createdBy === personLabel(role);
  const canVerifyNow = !exp.cancelled && awaitsExpenseVerification(exp) && canVerify(role, 'expense');
  const canResubmit = !exp.cancelled && ['draft', 'dikembalikan'].includes(exp.stage) && canCreate(role, 'expense') && mine;
  const cancelReq = !exp.cancelled ? exp.cancelRequest : null;
  const canPay = booked && t.free > 0 && canCreate(role, 'pr') && !cancelReq;
  const activePr = prs.some((p) => p.status !== 'ditolak');
  // PR terakhir ditolak dan belum ada PR pengganti: tampilkan alasannya dan langkah berikutnya.
  const rejectedPr = booked && !exp.paidDirect && t.free > 0 ? lastRejectedPr(pb.prs, exp.id) : null;
  const askedToCancel = rejectedPr?.rejectKind === 'batal';
  // Belum dibukukan: pengaju / verifikator membatalkan langsung. Sudah dibukukan: pembatalan
  // membalik jurnal beban dan hutang, jadi Accounting mengajukannya dan Chief Finance memutuskan.
  const canCancel = !exp.cancelled && !booked && exp.stage !== 'ditolak' && (mine || canVerify(role, 'expense'));
  const canRequestCancel = booked && !exp.opening && !cancelReq && !activePr && !exp.paidDirect && t.paid === 0 && canCreate(role, 'invoice');
  const canDecideCancel = !!cancelReq && (role === 'cfo' || isSuperadmin(role)) && !samePerson(role, cancelReq.by);
  const returnedBy = exp.returnedBy ?? 'bm';
  const canCopy = !exp.cancelled && exp.stage === 'ditolak' && !exp.redoneAs && canCreate(role, 'expense') && (mine || canVerify(role, 'expense'));

  const update = (fn) => pb.update('invoices', exp.id, fn);
  const verify = () => {
    if (exp.lines.some((l) => !l.account)) return;
    update((d) => withLog({ ...d, stage: 'dibukukan', bookedAt: TODAY, bookedBy: personLabel(role) }, logEntry(role, 'verifikasi')));
    setModal(null);
    toast(exp.paidDirect
      ? `${exp.number} diverifikasi dan dibukukan sebagai lunas.`
      : `${exp.number} diverifikasi dan dibukukan. Sekarang masuk Hutang Usaha.`);
  };
  // Setelah diperbaiki pengaju, biaya diverifikasi ulang oleh Building Manager.
  const sendBack = (note) => {
    const step = 'bm';
    update((d) => withLog({ ...d, stage: 'dikembalikan', returnNote: note, returnedBy: step }, logEntry(role, 'kembalikan', { note, step })));
    setModal(null);
    toast(`${exp.number} dikembalikan ke pengaju.`);
  };
  const requestCancel = (note) => {
    update((d) => withLog({ ...d, cancelRequest: { note, by: personLabel(role), role, at: TODAY } }, logEntry(role, 'ajukan', { note: 'Pembatalan diajukan', reason: note })));
    setModal(null);
    toast(`Pembatalan ${exp.number} diajukan ke ${roleLabel('cfo')}.`);
  };
  const approveCancel = () => {
    update((d) => withLog(
      { ...d, cancelled: true, cancelledAt: TODAY, cancelNote: d.cancelRequest.note, cancelledBy: personLabel(role), cancelRequest: { ...d.cancelRequest, approvedBy: personLabel(role) } },
      logEntry(role, 'batal', { note: 'Pembatalan disetujui. Jurnal beban dan hutang dibalik.', step: 'cfo' }),
    ));
    setModal(null);
    toast(`${exp.number} dibatalkan. Jurnalnya dibalik hari ini.`);
  };
  const rejectCancel = (note) => {
    update((d) => withLog({ ...d, cancelRequest: undefined }, logEntry(role, 'tolak', { note: `Pembatalan ditolak: ${note}`, step: 'cfo' })));
    setModal(null);
    toast('Pembatalan ditolak. Biaya tetap menjadi hutang.', 'Ditolak');
  };
  const cancel = (note) => {
    update((d) => withLog({ ...d, cancelled: true, cancelledAt: TODAY, cancelNote: note, cancelledBy: personLabel(role) }, logEntry(role, 'batal', { note })));
    setModal(null);
    toast(`${exp.number} dibatalkan.`);
  };

  // Tampilkan pengajuan terakhir dan verifikasi BM; pengajuan pembatalan bukan pengajuan biaya.
  const submitted = [...(exp.log ?? [])].reverse().find((e) => e.action === 'ajukan' && e.note !== 'Pembatalan diajukan' && !e.reason);
  const submittedBy = (submitted?.by ?? exp.createdBy)?.split(' · ')[0] ?? 'Pengaju belum tercatat';
  const bmLog = (exp.log ?? []).filter((e) => e.action === 'verifikasi' && e.role === 'bm');
  const decisionLog = [...(submitted ? [submitted] : []), ...bmLog];
  const legacyBooked = booked && bmLog.length === 0;
  const steps = [
    {
      key: 'submit',
      verb: 'Diajukan',
      role: submitted?.role,
      label: isDraft ? `Pengajuan ${submittedBy}` : `Diajukan oleh ${submittedBy}`,
      done: isDraft ? null : submitted ?? {},
      state: !isDraft ? 'done' : exp.cancelled ? 'idle' : 'current',
    },
    ...(legacyBooked ? [] : [{
      key: 'verify',
      verb: 'Verifikasi',
      role: 'bm',
      label: `Verifikasi ${personName('bm')}`,
      done: booked ? {} : null,
      state: booked ? 'done' : exp.cancelled || isDraft ? 'idle' : ['dikembalikan', 'ditolak'].includes(exp.stage) ? 'rejected' : 'current',
      rejectedLabel: exp.stage === 'ditolak' ? 'Ditolak' : 'Dikembalikan',
    }]),
  ];

  const overdue = booked && invOverdue(exp, t);
  const cells = [
    ['Penerima', vendor?.name ?? '—'],
    ['No. tagihan', exp.vendorNo || '—'],
    ['Tanggal tagihan', formatDate(exp.date)],
    exp.paidDirect
      ? ['Dibayar', `${formatDate(exp.paidDirect.date)} · ${exp.paidDirect.source}`]
      : ['Jatuh tempo', <Text key="d" span fz="sm" fw={700} c={overdue ? 'red.7' : 'slate.9'}>{formatDate(exp.dueDate)}{overdue && ' · lewat jatuh tempo'}</Text>],
    ...(exp.dept ? [['Departemen', exp.dept]] : []),
    [isDraft ? 'Dibuat oleh' : 'Diajukan oleh', exp.createdBy || '—'],
    ['Catatan', exp.note || '—'],
  ];

  const primary = canDecideCancel ? (
    <Button radius="md" color="red" leftSection={<X size={16} />} onClick={() => setModal('cancel-approve')}>Setujui pembatalan</Button>
  ) : canVerifyNow ? (
    <Button radius="md" leftSection={<ShieldCheck size={16} />} onClick={() => setModal('verify')}>Verifikasi</Button>
  ) : canResubmit ? (
    <Button radius="md" leftSection={<PencilSimple size={16} />} onClick={() => go({ name: 'expense-edit', id: exp.id })}>{exp.stage === 'draft' ? 'Lengkapi & ajukan' : 'Ubah & ajukan ulang'}</Button>
  ) : canCopy ? (
    <Button radius="md" variant="default" leftSection={<PencilSimple size={16} />} onClick={() => go({ name: 'expense-new', copyFrom: exp.id })}>Buat ulang dari biaya ini</Button>
  ) : askedToCancel && canRequestCancel ? (
    <Button radius="md" color="red" leftSection={<X size={16} />} onClick={() => setModal('cancel-request')}>Ajukan pembatalan</Button>
  ) : canPay ? (
    <Button radius="md" leftSection={<Money size={16} />} onClick={() => go({ name: 'pr-new', invoiceIds: [exp.id] })}>{rejectedPr ? 'Ajukan ulang pembayaran' : 'Ajukan Pembayaran'}</Button>
  ) : null;
  const waiting = !primary && !exp.cancelled && (
    awaitsExpenseVerification(exp) ? 'bm'
      : ['draft', 'dikembalikan'].includes(exp.stage) ? null
        : cancelReq ? 'cfo'
          : booked && t.free > 0 ? 'accounting' : null
  );
  const menu = [
    canVerifyNow && { label: 'Kembalikan ke pengaju', icon: ArrowCounterClockwise, onClick: () => setModal('back') },
    canDecideCancel && { label: 'Tolak pembatalan', icon: ArrowCounterClockwise, onClick: () => setModal('cancel-reject') },
    askedToCancel && canPay && { label: 'Tetap ajukan pembayaran', icon: Money, onClick: () => go({ name: 'pr-new', invoiceIds: [exp.id] }) },
    canRequestCancel && !askedToCancel && { label: 'Ajukan pembatalan', icon: X, color: 'red', onClick: () => setModal('cancel-request') },
    canCancel && { label: 'Batalkan biaya', icon: X, color: 'red', onClick: () => setModal('cancel') },
  ].filter(Boolean);

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" className="pb-form">
      <BackLink label="Kembali ke daftar biaya" onClick={onBack} />

      <Card withBorder radius="lg" padding="lg" bg="white">
        <Group justify="space-between" align="center" gap="md">
          <Group gap="md" wrap="nowrap" style={{ minWidth: 0 }}>
            <ThemeIcon size={52} radius="md" color="primary.9"><Receipt size={26} /></ThemeIcon>
            <Box style={{ minWidth: 0 }}>
              <DocumentTypeLabel>Biaya</DocumentTypeLabel>
              <Group gap="xs" wrap="wrap">
                <Title order={2} fz={{ base: 20, md: 24 }} c="slate.9">{exp.number}</Title>
                <CopyDetailLink view={{ name: 'expense', id: exp.id }} number={exp.number} />
                <StatusPill map={EXPENSE_STATUS} status={status} />
                {exp.paidDirect && <Badge size="sm" radius="sm" variant="light" color="slate" tt="none">Sudah dibayar perusahaan</Badge>}
              </Group>
              <Text fz="sm" c="slate.6">{vendor?.name} · {rupiah(gross)}</Text>
            </Box>
          </Group>
          <Group gap="xs">
            <PurchaseExport
              kind="expense"
              doc={exp}
              meta={{ vendor, shown, gross, status, pphLabel, taxLabel, taxFiles, proofFiles }}
              onPdfSaved={() => toast('Biaya diunduh sebagai PDF.')}
            />
            {waiting && <Group gap={6}><Text fz="xs" c="slate.7">Menunggu</Text><RoleChip role={waiting} /></Group>}
            {primary}
            {menu.length > 0 && (
              <Menu position="bottom-end" width={220} shadow="md" withinPortal>
                <Menu.Target>
                  <ActionIcon variant="default" size={36} radius="md" aria-label="Aksi lainnya"><DotsThreeVertical size={18} /></ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  {menu.map((m) => (
                    <Menu.Item key={m.label} color={m.color} leftSection={<m.icon size={16} />} onClick={m.onClick}>{m.label}</Menu.Item>
                  ))}
                </Menu.Dropdown>
              </Menu>
            )}
          </Group>
        </Group>
      </Card>

      {exp.cancelled && (
        <Callout tone="stop" title="Biaya dibatalkan">
          {exp.cancelNote}{exp.cancelledBy && <> — {exp.cancelledBy}</>}{exp.cancelledAt && <>, {formatDate(exp.cancelledAt)}</>}
        </Callout>
      )}
      {exp.opening && (
        <Callout tone="info" title="Biaya lama">
          Hutangnya sudah tercatat lewat migrasi {exp.migration.no}, jadi biaya ini tidak membuat jurnal.
          {exp.opening.paid > 0 && ` ${rupiah(exp.opening.paid)} sudah dibayar sebelum pindah ke Jurnal.`}
        </Callout>
      )}
      {!exp.cancelled && isDraft && (
        <Callout tone="info" title="Belum diajukan">
          Lampirkan tagihan atau bukti bayarnya, lalu ajukan untuk diverifikasi Building Manager.
        </Callout>
      )}
      {!exp.cancelled && exp.stage === 'dikembalikan' && (
        <Callout tone="warn" title={`Dikembalikan oleh ${roleLabel(returnedBy)}`}>
          {exp.returnNote} Perbaiki lalu ajukan ulang untuk diverifikasi Building Manager.
        </Callout>
      )}
      {!exp.cancelled && exp.stage === 'ditolak' && (
        <Callout tone="stop" title="Biaya ditolak">
          {exp.rejectNote} Biaya ini tidak dibukukan dan tidak dibayar. Dokumennya ditutup.
          {exp.redoneAs && pb.invoicesById[exp.redoneAs] && (
            <> Sudah dibuat ulang sebagai <DocNumber onClick={() => go({ name: 'expense', id: exp.redoneAs })}>{pb.invoicesById[exp.redoneAs].number}</DocNumber>.</>
          )}
        </Callout>
      )}
      {exp.copiedFrom && pb.invoicesById[exp.copiedFrom] && (
        <Callout tone="info" title="Dibuat ulang dari biaya yang ditolak">
          Salinan dari <DocNumber onClick={() => go({ name: 'expense', id: exp.copiedFrom })}>{pb.invoicesById[exp.copiedFrom].number}</DocNumber>. Alasan penolakannya: {pb.invoicesById[exp.copiedFrom].rejectNote || '—'}
        </Callout>
      )}
      {cancelReq && (
        <Callout tone={canDecideCancel ? 'stop' : 'wait'} title={canDecideCancel ? 'Perlu keputusan Anda: pembatalan biaya' : `Pembatalan menunggu ${roleLabel('cfo')}`}>
          Diajukan {cancelReq.by?.split(' · ')[0]}, {formatDate(cancelReq.at)}. Alasan: {cancelReq.note}
          {' '}Bila disetujui, jurnal beban dan hutangnya dibalik hari ini dan biaya ini tidak dibayar. Selama menunggu, payment request baru tidak bisa diajukan.
        </Callout>
      )}
      {rejectedPr && !cancelReq && (
        <PaymentRejectedCallout
          pr={rejectedPr}
          onOpen={() => go({ name: 'pr', id: rejectedPr.id })}
          next={askedToCancel
            ? 'Hutangnya masih tercatat. Bila tagihan ini memang tidak sah, ajukan pembatalan ke Chief Finance supaya jurnalnya dibalik.'
            : 'Hutangnya tetap terbuka dan umurnya terus berjalan. Ajukan payment request baru setelah masalahnya diperbaiki.'}
        />
      )}

      <Grid gutter="lg" align="flex-start">
        <Grid.Col span={{ base: 12, lg: 8.5 }}>
          <Stack gap="lg">
            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Info} desc="Penerima, tanggal, dan pengajunya">Informasi biaya</CardHead>
              </Box>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={1} verticalSpacing={1} bg="gray.2">
                {cells.map(([k, v], index) => (
                  <Box key={k} px="lg" py="md" bg="white" style={{ minWidth: 0, gridColumn: cells.length % 2 && index === cells.length - 1 ? '1 / -1' : undefined }}>
                    <Text fz={11} fw={600} c="slate.6">{k}</Text>
                    <Text fz="sm" fw={700} c="slate.9" lh={1.35} component="div" style={{ overflowWrap: 'anywhere' }}>{v}</Text>
                  </Box>
                ))}
              </SimpleGrid>
            </Card>

            <Section divided flush icon={Receipt} title="Rincian biaya" description="Akun beban dan pajak ditetapkan saat pengajuan">
              <Box style={{ overflow: 'auto' }}>
                <Table verticalSpacing="xs" horizontalSpacing="sm" miw={620} styles={th}>
                  <Table.Thead bg="slate.0">
                    <Table.Tr>
                      <Table.Th>Nama biaya</Table.Th>
                      <Table.Th>Akun beban</Table.Th>
                      <Table.Th ta="right">DPP</Table.Th>
                      <Table.Th>Pajak</Table.Th>
                      <Table.Th ta="right">Jumlah</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {exp.lines.map((l) => (
                      <Table.Tr key={l.id}>
                        <Table.Td>
                          <Text fz="sm" fw={600} c="slate.9">{expenseLineName(l)}</Text>
                          <Text fz={11} c="slate.6">{l.desc}</Text>
                        </Table.Td>
                        <Table.Td fz="xs" c="slate.8">{EXPENSE_ACCOUNTS.find((a) => a.value === l.account)?.label ?? l.account ?? 'Belum ditetapkan'}</Table.Td>
                        <Table.Td ta="right" fz="sm" style={num}>{rupiah(l.price)}</Table.Td>
                        <Table.Td>
                          <Text fz="sm" fw={600} c="slate.9">{taxLabel(l)}</Text>
                          {!l.taxDetails && (l.ppnRate ?? 0) > 0 && <Text fz="xs" c="slate.6" style={num}>{rupiah(Math.round(l.price * l.ppnRate))}</Text>}
                        </Table.Td>
                        <Table.Td ta="right" fz="sm" fw={700} style={num}>{rupiah(lineGross(l))}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Box>
              <Box px="lg" py="lg" bg="slate.0" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                <Stack gap={8} maw={440} ml="auto" style={{ fontVariantNumeric: 'tabular-nums' }}>
                  <Group justify="space-between" wrap="nowrap"><Text fz="sm" c="slate.7">{shown.ppn > 0 ? 'Nilai sebelum pajak' : 'Nilai biaya'}</Text><Text fz="sm" fw={600}>{rupiah(shown.dpp)}</Text></Group>
                  {shown.taxRows ? shown.taxRows.filter(t => t.effect === 'add').map(t => row(namedTax(t), '' + rupiah(t.amount))) : shown.ppn > 0 && <Group justify="space-between" wrap="nowrap"><Text fz="sm" c="slate.7">PPN</Text><Text fz="sm" fw={600}>{rupiah(shown.ppn)}</Text></Group>}
                  <Group justify="space-between" wrap="nowrap" pt="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-3)' }}><Text fz="sm" fw={600}>Jumlah tagihan</Text><Text fz="sm" fw={700}>{rupiah(gross)}</Text></Group>
                  {shown.taxRows ? shown.taxRows.filter(t => t.effect === 'deduct').map(t => row(namedTax(t), '−' + rupiah(t.amount))) : shown.pph > 0 && <Group justify="space-between" wrap="nowrap"><Text fz="sm" c="slate.7">{pphLabel} dipotong</Text><Text fz="sm" fw={600} c="red.7">-{rupiah(shown.pph)}</Text></Group>}
                  <Group justify="space-between" wrap="nowrap" pt="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-3)' }}><Text fz="sm" fw={700}>Total pembayaran</Text><Text fz="lg" fw={700} c="primary.9">{rupiah(shown.net)}</Text></Group>
                </Stack>
              </Box>
            </Section>

            {booked && !exp.paidDirect && (
              <Section divided flush icon={Money} title="Pembayaran" description="Payment Request yang melunasi biaya ini">
                {prs.length === 0 ? (
                  <Text fz="xs" c="slate.6" p="lg">Belum ada Payment Request. {canPay ? 'Ajukan dari tombol di atas.' : 'Accounting yang mengajukannya.'}</Text>
                ) : (
                  <DataTable bare head={[{ label: 'Nomor' }, { label: 'Status' }, { label: 'Nominal', align: 'right' }, { label: 'Aksi', w: 160 }]} minWidth={520}>
                    {prs.map((p) => (
                      <Table.Tr key={p.id}>
                        <Table.Td><DocNumber onClick={() => go({ name: 'pr', id: p.id })}>{p.number}</DocNumber></Table.Td>
                        <Table.Td><StatusPill map={PR_STATUS} status={p.status} size="xs" approval={{ doc: p, kind: 'pr' }} /></Table.Td>
                        <Table.Td ta="right" fz="sm" fw={700}>{rupiah(p.alloc?.[exp.id] ?? p.amount)}</Table.Td>
                        <Table.Td ta="right"><PrActions pr={p} pb={pb} openDialog={openDialog} /></Table.Td>
                      </Table.Tr>
                    ))}
                  </DataTable>
                )}
              </Section>
            )}

            <Section divided flush icon={Receipt} title="Bukti" description="Tagihan dan dokumen faktur pajak">
              <Stack gap="md" p="lg">
                <Box>
                  <Text fz="xs" fw={700} c="slate.7" mb="xs">Tagihan / bukti bayar</Text>
                  {proofFiles.length ? <AttachmentList names={proofFiles} label="Bukti biaya" /> : <Text fz="xs" c="slate.6">Tidak ada lampiran.</Text>}
                </Box>
                {(shown.ppn > 0 || exp.taxNo || taxFiles.length > 0) && (
                  <Box pt="md" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                    <Text fz="xs" fw={700} c="slate.7" mb="xs">Faktur pajak</Text>
                    <Text fz="xs" c="slate.6">No. faktur pajak</Text>
                    <Text fz="sm" fw={600} c="slate.9" style={{ overflowWrap: 'anywhere' }}>{exp.taxNo || 'Belum diisi'}</Text>
                    <Box mt="sm">
                      {taxFiles.length ? <AttachmentList names={taxFiles} label="Faktur pajak" /> : <Text fz="xs" c="slate.6">Berkas faktur pajak belum dilampirkan.</Text>}
                    </Box>
                  </Box>
                )}
              </Stack>
            </Section>
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 3.5 }}>
          <Stack gap="lg">
            {booked && <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Calculator} desc="Pembayaran kepada penerima">Status pembayaran</CardHead>
              </Box>
              <Stack gap={6} p="lg">
                {row('Tagihan ke penerima', rupiah(shown.net))}
                {row('Sudah dibayar', rupiah(t.paid), { c: 'green.8' })}
              </Stack>
              <Group justify="space-between" px="lg" py="md" bg={t.balance ? 'primary.0' : 'green.0'} style={{ borderTop: '1px solid var(--mantine-color-gray-2)', borderRadius: '0 0 var(--mantine-radius-lg) var(--mantine-radius-lg)' }}>
                <Text fz="sm" fw={600} c={t.balance ? 'primary.9' : 'green.9'}>Sisa tagihan</Text>
                <Text fz="lg" fw={700} c={t.balance ? 'primary.9' : 'green.9'} style={num}>{t.balance ? rupiah(t.balance) : 'Lunas'}</Text>
              </Group>
            </Card>}
            <ApprovalLog steps={steps} log={decisionLog} title="Log keputusan" hideEmptyHistory />
            <JournalCard
              lines={booked ? invoiceJournal(exp, pb, { stockMoves, products }) : []}
              description={`Atas ${exp.number}`}
              onDetail={booked ? () => go({ name: 'journal', kind: 'invoice', id: exp.id }) : undefined}
              empty={exp.opening ? 'Biaya lama tidak membuat jurnal baru.' : exp.stage !== 'dibukukan' ? 'Jurnal dibuat setelah biaya diverifikasi Building Manager.' : `Biaya dibatalkan — jurnalnya dibalik pada ${formatDate(exp.cancelledAt)}.`}
            />
          </Stack>
        </Grid.Col>
      </Grid>

      {modal === 'verify' && <VerifyModal opened onClose={() => setModal(null)} exp={exp} onConfirm={verify} />}
      <ReasonModal opened={modal === 'back'} onClose={() => setModal(null)} title={`Kembalikan ${exp.number}`} label="Apa yang perlu diperbaiki pengaju?" confirmLabel="Kembalikan" onConfirm={sendBack} />
      <ReasonModal opened={modal === 'cancel'} onClose={() => setModal(null)} title={`Batalkan ${exp.number}`} label="Alasan pembatalan" confirmLabel="Batalkan biaya" onConfirm={cancel} />
      <ReasonModal opened={modal === 'cancel-request'} onClose={() => setModal(null)} title={`Ajukan pembatalan ${exp.number}`} label={`Alasan pembatalan. ${roleLabel('cfo')} yang memutuskan; bila disetujui, jurnal beban dan hutangnya dibalik.`} confirmLabel="Ajukan pembatalan" onConfirm={requestCancel} />
      <ReasonModal opened={modal === 'cancel-reject'} onClose={() => setModal(null)} title={`Tolak pembatalan ${exp.number}`} label="Alasan. Biaya tetap menjadi hutang dan bisa dibayar." confirmLabel="Tolak pembatalan" onConfirm={rejectCancel} />
      <FormModal
        opened={modal === 'cancel-approve'}
        onClose={() => setModal(null)}
        size={460}
        icon={X}
        title={`Setujui pembatalan ${exp.number}?`}
        footer={<><Button variant="default" radius="md" onClick={() => setModal(null)}>Kembali</Button><Button radius="md" color="red" onClick={approveCancel}>Setujui pembatalan</Button></>}
      >
        <Text fz="sm" c="slate.8">Jurnal beban dan hutang {rupiah(gross)} ke {vendor?.name} dibalik hari ini ({formatDate(TODAY)}). Biaya ini tidak akan dibayar dan tidak bisa diaktifkan lagi.</Text>
      </FormModal>
    </Stack>
  );
}
