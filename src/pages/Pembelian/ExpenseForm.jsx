// Akun beban dan pajak ditetapkan saat pengajuan agar Accounting tinggal memverifikasi.
import { useState } from 'react';
import { ActionIcon, Box, Button, Card, Group, SegmentedControl, Select, SimpleGrid, Stack, Switch, Table, Text, Textarea, TextInput, ThemeIcon } from '@mantine/core';
import { AddressBook, Buildings, Calculator, Check, PaperPlaneTilt, Plus, Receipt, Trash } from '@/components/Icon.jsx';
import DateField from '@/components/DateField.jsx';
import { DropField } from '@/components/DropField.jsx';
import NumberField from '@/components/NumberField.jsx';
import { BackLink, Callout, CardHead, EmptyState, FormActions, PageIntro } from './components.jsx';
import { typeOf } from '@/pages/Kontak/data.js';
import { personLabel, TODAY } from './data.js';
import { defaultDue, expenseLineName, EXPENSE_ACCOUNTS, nextExpenseNumber, PPH_OPTIONS, pphOf, splitPpn } from './expenses.js';
import { SOURCE_ACCOUNTS } from './journal.js';
import { canCreate, logEntry, roleLabel, withLog } from './permissions.js';
import { toast } from './usePb.js';
import { rupiah } from './utils.js';

let seq = 0;
const blankLine = () => ({ id: `n${Date.now()}${seq++}`, name: '', desc: '', gross: 0, account: null, withPpn: false });

const renderRecipientOption = ({ option, checked }) => (
  <Group gap="sm" wrap="nowrap" style={{ width: '100%' }}>
    <ThemeIcon variant="light" size={32} radius="md" style={{ flexShrink: 0 }}>
      {option.source === 'contact' ? <AddressBook size={18} /> : <Buildings size={18} />}
    </ThemeIcon>
    <Box style={{ minWidth: 0, flex: 1 }}>
      <Text fz="sm" fw={600} c="slate.9" truncate>{option.label}</Text>
      <Text fz={11} c="slate.6" truncate>{option.description}</Text>
    </Box>
    {checked && <Check size={16} />}
  </Group>
);

export default function ExpenseForm({ pb, editing, copyFrom, onBack, onSaved }) {
  // Biaya yang ditolak bisa dibuat ulang: isinya disalin, nomornya baru, dan aslinya tetap tertutup.
  const src = editing ?? copyFrom;
  const [f, setF] = useState(() => ({
    vendorId: src?.vendorId ?? null,
    vendorNo: src?.vendorNo ?? '',
    date: src?.date ?? TODAY,
    dueDate: src?.dueDate ?? defaultDue(TODAY),
    paid: !!src?.paidDirect,
    source: src?.paidDirect?.source ?? SOURCE_ACCOUNTS[0].label,
    paidDate: src?.paidDirect?.date ?? TODAY,
    hasAdminFee: (Number(src?.adminFee) || 0) > 0,
    adminFee: Math.max(0, Number(src?.adminFee) || 0),
    lines: src?.lines.map((l) => ({ id: l.id, name: expenseLineName(l), desc: l.desc, gross: l.gross ?? l.price, account: l.account ?? null, withPpn: (l.ppnRate ?? 0) > 0 })) ?? [blankLine()],
    pphType: src?.pphType ?? 'none',
    taxNo: src?.taxNo ?? '',
    files: src?.files ?? [],
    note: src?.note ?? '',
  }));
  const [sub, setSub] = useState(false);
  const selectedRecipient = pb.vendorsById[f.vendorId];
  const recipients = pb.expensePayees.some((p) => p.id === f.vendorId)
    ? pb.expensePayees
    : selectedRecipient ? [...pb.expensePayees, selectedRecipient] : pb.expensePayees;
  const recipientOptions = recipients.map((p) => ({
    value: p.id,
    label: p.name,
    source: p.source,
    description: p.source === 'contact'
      ? [p.types?.map((t) => typeOf(t)?.label ?? t).join(', ') || 'Kontak', p.archived ? 'Diarsipkan' : p.company && p.company !== p.name ? p.company : null].filter(Boolean).join(' · ')
      : 'Vendor pembelian',
  }));
  const set = (patch) => setF((s) => ({ ...s, ...patch }));
  const setLine = (id, patch) => setF((s) => ({ ...s, lines: s.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
  const total = f.lines.reduce((n, l) => n + (Number(l.gross) || 0), 0);
  const amounts = f.lines.map((l) => splitPpn(Number(l.gross) || 0, l.withPpn));
  const dpp = amounts.reduce((n, l) => n + l.price, 0);
  const ppn = amounts.reduce((n, l) => n + Math.round(l.price * l.ppnRate), 0);
  const pph = pphOf(f.pphType);
  const pphAmount = Math.round((dpp * pph.pct) / 100);
  const paidToRecipient = dpp + ppn - pphAmount;
  const anyPpn = f.lines.some((l) => l.withPpn);

  const errors = {
    vendorId: !f.vendorId && 'Pilih penerima',
    date: !f.date && 'Isi tanggal tagihan',
    dueDate: !f.paid && (!f.dueDate ? 'Isi jatuh tempo' : f.dueDate < f.date && 'Jatuh tempo tidak boleh sebelum tanggal tagihan'),
    files: !f.files.length && 'Lampirkan tagihan atau bukti bayarnya',
    lines: f.lines.some((l) => !l.name.trim() || !l.desc.trim() || !(l.gross > 0)) && 'Lengkapi nama biaya, keterangan, dan jumlah tiap baris',
    accounts: f.lines.some((l) => !l.account) && 'Pilih akun beban untuk setiap baris',
    adminFee: f.hasAdminFee && !(f.adminFee > 0) && 'Isi nominal biaya admin bank',
  };
  const firstError = Object.values(errors).find(Boolean);

  const save = () => {
    setSub(true);
    if (firstError) return;
    const lines = f.lines.map((l) => ({
      id: l.id, name: l.name.trim(), desc: l.desc.trim(), gross: l.gross, account: l.account,
      kind: 'jasa', qty: 1, unit: '', received: true, ...splitPpn(l.gross, l.withPpn),
    }));
    const source = SOURCE_ACCOUNTS.find((s) => s.label === f.source);
    const recipient = pb.vendorsById[f.vendorId];
    const base = {
      type: 'biaya',
      vendorId: f.vendorId,
      recipientSnapshot: recipient?.source === 'contact' ? {
        id: recipient.id,
        contactId: recipient.contactId,
        source: 'contact',
        name: recipient.name,
        bank: recipient.bank,
        email: recipient.email,
        phone: recipient.phone,
      } : undefined,
      vendorNo: f.vendorNo.trim(),
      date: f.date,
      dueDate: f.paid ? f.paidDate : f.dueDate,
      dept: undefined,
      note: f.note.trim(),
      files: f.files,
      lines,
      adminFee: f.hasAdminFee ? Math.max(0, Math.round(Number(f.adminFee) || 0)) : 0,
      paidDirect: f.paid ? { source: source.label, account: source.account, date: f.paidDate } : null,
      stage: 'verifikasi',
      pphType: pph.value,
      pphPct: pph.pct,
      pphAccount: pph.account,
      taxNo: anyPpn ? f.taxNo.trim() : '',
      approvals: undefined,
    };
    if (editing) {
      pb.update('invoices', editing.id, (d) => withLog({ ...d, ...base, returnNote: undefined }, logEntry(pb.role, 'ajukan', { note: 'Diajukan ulang' })));
      toast(`${editing.number} diajukan ulang ke Building Manager.`);
      onSaved(editing.id);
      return;
    }
    const number = nextExpenseNumber(pb.invoices, f.date);
    const id = `exp-${number.replaceAll('/', '-')}`;
    const doc = withLog(
      { id, number, createdBy: personLabel(pb.role), ...base, copiedFrom: copyFrom?.id },
      logEntry(pb.role, 'ajukan', copyFrom ? { note: `Dibuat ulang dari ${copyFrom.number}` } : {}),
    );
    pb.add('invoices', doc);
    if (copyFrom) pb.update('invoices', copyFrom.id, (d) => ({ ...d, redoneAs: id }));
    toast(`${doc.number} diajukan. Menunggu verifikasi Building Manager.`);
    onSaved(id);
  };

  const field = { size: 'sm', radius: 'md' };
  if (!canCreate(pb.role, 'expense')) {
    return (
      <Stack gap="lg" p="lg" w="100%" className="pb-form">
        <BackLink label="Kembali" onClick={onBack} />
        <Card withBorder radius="lg" bg="white">
          <EmptyState
            icon={Receipt}
            title="Tidak bisa mengajukan biaya dengan peran ini"
            text={`Biaya diajukan oleh yang menerima tagihannya: Peminta, Gudang / PIC Jasa, atau Accounting. Anda melihat sebagai ${roleLabel(pb.role)}.`}
          />
        </Card>
      </Stack>
    );
  }
  return (
    <Stack gap="lg" p="lg" w="100%" className="pb-form">
      <BackLink label={editing ? `Kembali ke ${editing.number}` : copyFrom ? `Kembali ke ${copyFrom.number}` : 'Kembali ke daftar biaya'} onClick={onBack} />
      <PageIntro
        icon={Receipt}
        title={editing ? `Ubah ${editing.number}` : 'Ajukan biaya'}
        description="Isi tagihan, akun beban, dan pajaknya sebelum diajukan untuk verifikasi Building Manager."
      />
      {copyFrom && (
        <Callout tone="warn" title={`Disalin dari ${copyFrom.number} yang ditolak`}>
          Alasan penolakan: {copyFrom.rejectNote || '—'} Sesuaikan isinya dulu. Biaya ini mendapat nomor baru dan diverifikasi ulang dari awal; {copyFrom.number} tetap tertutup.
        </Callout>
      )}

      <Card withBorder radius="lg" padding={0} bg="white">
        <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
          <CardHead icon={Receipt} desc="Siapa yang menagih dan kapan harus dibayar">Tagihan</CardHead>
        </Box>
        <Stack gap="md" p="lg">
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
            <Select
              {...field}
              label="Penerima"
              description="Semua kontak aktif dan vendor pembelian lama. Rekening penerima diperlukan saat PV diterbitkan."
              withAsterisk
              searchable
              placeholder="Pilih kontak penerima biaya"
              data={recipientOptions}
              renderOption={renderRecipientOption}
              value={f.vendorId}
              error={sub && errors.vendorId}
              onChange={(v) => set({ vendorId: v })}
            />
            <TextInput {...field} label="No. tagihan dari penerima" placeholder="Mis. nomor rekening listrik atau invoice" value={f.vendorNo} onChange={(e) => set({ vendorNo: e.currentTarget.value })} />
            <DateField {...field} label="Tanggal tagihan" withAsterisk max={TODAY} value={f.date} error={sub && errors.date} onChange={(e) => set({ date: e.currentTarget.value })} />
          </SimpleGrid>

          <Box>
            <Text fz="sm" fw={500} mb={6}>Cara bayar</Text>
            <SegmentedControl
              radius="md"
              size="sm"
              value={f.paid ? 'paid' : 'bill'}
              onChange={(v) => set({ paid: v === 'paid' })}
              data={[
                { value: 'bill', label: 'Ditagih, dibayar nanti' },
                { value: 'paid', label: 'Sudah dibayar perusahaan' },
              ]}
            />
            <Text fz="xs" c="slate.6" mt={6}>
              {f.paid
                ? 'Mis. autodebet atau dibayar langsung dari rekening. Setelah disetujui, biaya ini langsung lunas tanpa Payment Request.'
                : 'Setelah disetujui, biaya ini masuk Hutang Usaha dan dibayar lewat Payment Request.'}
            </Text>
          </Box>
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
            {f.paid ? (
              <>
                <Select {...field} label="Dibayar dari" withAsterisk allowDeselect={false} data={SOURCE_ACCOUNTS.map((s) => s.label)} value={f.source} onChange={(v) => set({ source: v })} />
                <DateField {...field} label="Tanggal dibayar" withAsterisk max={TODAY} value={f.paidDate} onChange={(e) => set({ paidDate: e.currentTarget.value })} />
              </>
            ) : (
              <DateField {...field} label="Jatuh tempo" withAsterisk min={f.date} value={f.dueDate} error={sub && errors.dueDate} onChange={(e) => set({ dueDate: e.currentTarget.value })} />
            )}
          </SimpleGrid>
          <Switch
            size="sm"
            label="Ada biaya admin bank"
            description="Biaya transfer bank dicatat terpisah dari tagihan penerima."
            checked={f.hasAdminFee}
            onChange={(e) => set({ hasAdminFee: e.currentTarget.checked })}
          />
          {f.hasAdminFee && (
            <NumberField
              {...field}
              label="Nominal biaya admin bank"
              withAsterisk
              money
              hideControls
              min={0}
              leftSection={<Text fz="xs" c="slate.6">Rp</Text>}
              value={f.adminFee || ''}
              error={sub && errors.adminFee}
              onChange={(v) => set({ adminFee: Math.max(0, Number(v) || 0) })}
              style={{ maxWidth: 360 }}
            />
          )}
        </Stack>
      </Card>

      <Card withBorder radius="lg" padding={0} bg="white">
        <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
          <CardHead icon={Receipt} desc="Jumlah sesuai tagihan, termasuk pajak bila ada">Rincian biaya</CardHead>
        </Box>
        <Box style={{ overflow: 'auto' }}>
          <Table verticalSpacing="sm" horizontalSpacing="md" miw={720}>
            <Table.Thead bg="slate.0">
              <Table.Tr>
                <Table.Th w={260} fz="xs" c="slate.7">Nama biaya</Table.Th>
                <Table.Th fz="xs" c="slate.7">Keterangan</Table.Th>
                <Table.Th w={200} fz="xs" c="slate.7" ta="right">Jumlah sesuai tagihan</Table.Th>
                <Table.Th w={44} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {f.lines.map((l) => (
                <Table.Tr key={l.id}>
                  <Table.Td>
                    <TextInput {...field} size="xs" placeholder="Mis. Listrik gedung" value={l.name} error={sub && !l.name.trim()} onChange={(e) => setLine(l.id, { name: e.currentTarget.value })} aria-label="Nama biaya" />
                  </Table.Td>
                  <Table.Td>
                    <TextInput {...field} size="xs" placeholder="Mis. Tagihan periode Oktober 2026" value={l.desc} error={sub && !l.desc.trim()} onChange={(e) => setLine(l.id, { desc: e.currentTarget.value })} aria-label="Keterangan" />
                  </Table.Td>
                  <Table.Td>
                    <NumberField size="xs" radius="md" money hideControls leftSection={<Text fz="xs" c="slate.6">Rp</Text>} value={l.gross || ''} error={sub && !(l.gross > 0)} onChange={(v) => setLine(l.id, { gross: Number(v) || 0 })} aria-label="Jumlah" />
                  </Table.Td>
                  <Table.Td>
                    <ActionIcon variant="subtle" color="red" radius="md" aria-label="Hapus baris" disabled={f.lines.length === 1} onClick={() => set({ lines: f.lines.filter((x) => x.id !== l.id) })}>
                      <Trash size={16} />
                    </ActionIcon>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Box>
        <Group justify="space-between" px="lg" py="md" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
          <Button variant="default" radius="md" size="xs" leftSection={<Plus size={14} />} onClick={() => set({ lines: [...f.lines, blankLine()] })}>Tambah baris</Button>
          <Group gap="sm">
            <Text fz="sm" c="slate.7">Total tagihan</Text>
            <Text fz="lg" fw={700} c="slate.9" style={{ fontVariantNumeric: 'tabular-nums' }}>{rupiah(total)}</Text>
          </Group>
        </Group>
      </Card>

      <Card withBorder radius="lg" padding={0} bg="white">
        <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
          <CardHead icon={Calculator} desc="Tetapkan akun tiap biaya dan pajak sesuai tagihan">Akun & pajak</CardHead>
        </Box>
        <Stack gap="lg" p="lg">
          {f.lines.map((l, index) => (
            <Box key={l.id} pb="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
              <Group justify="space-between" gap="sm" mb="sm">
                <Text fz="sm" fw={600} c="slate.9">{l.name.trim() || `Baris biaya ${index + 1}`}</Text>
                <Text fz="sm" c="slate.7" style={{ fontVariantNumeric: 'tabular-nums' }}>{rupiah(Number(l.gross) || 0)}</Text>
              </Group>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md" verticalSpacing="sm" style={{ alignItems: 'end' }}>
                <Select {...field} label="Akun beban" withAsterisk searchable placeholder="Pilih akun beban" data={EXPENSE_ACCOUNTS} value={l.account} error={sub && !l.account ? 'Pilih akun beban' : undefined} onChange={(v) => setLine(l.id, { account: v })} />
                <Box pb={6}>
                  <Switch size="sm" label="Jumlah tagihan termasuk PPN 11%" checked={l.withPpn} onChange={(e) => setLine(l.id, { withPpn: e.currentTarget.checked })} />
                </Box>
              </SimpleGrid>
            </Box>
          ))}
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
            <Select {...field} label="PPh dipotong" allowDeselect={false} data={PPH_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} value={f.pphType} onChange={(v) => set({ pphType: v })} />
            <TextInput {...field} label="No. faktur pajak (opsional)" placeholder={anyPpn ? '010.000-26.00000000' : 'Tidak ada PPN'} disabled={!anyPpn} value={anyPpn ? f.taxNo : ''} onChange={(e) => set({ taxNo: e.currentTarget.value })} />
          </SimpleGrid>
          <Box p="md" bg="slate.0" style={{ borderRadius: 'var(--mantine-radius-md)' }}>
            <Stack gap={6}>
              <Group justify="space-between"><Text fz="sm">DPP (masuk beban)</Text><Text fz="sm" fw={600}>{rupiah(dpp)}</Text></Group>
              <Group justify="space-between"><Text fz="sm">PPN masukan</Text><Text fz="sm" fw={600}>{rupiah(ppn)}</Text></Group>
              {pph.pct > 0 && <Group justify="space-between"><Text fz="sm">{pph.label.split(' · ')[0]} dipotong</Text><Text fz="sm" fw={600} c="red.7">-{rupiah(pphAmount)}</Text></Group>}
              <Group justify="space-between" pt="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-3)' }}><Text fz="sm" fw={700}>Dibayar ke penerima</Text><Text fz="md" fw={700}>{rupiah(paidToRecipient)}</Text></Group>
              {f.hasAdminFee && <Group justify="space-between"><Text fz="sm">Biaya admin bank</Text><Text fz="sm" fw={600}>{rupiah(f.adminFee)}</Text></Group>}
              {f.hasAdminFee && <Group justify="space-between"><Text fz="sm" fw={700}>Total keluar dari rekening</Text><Text fz="md" fw={700}>{rupiah(paidToRecipient + f.adminFee)}</Text></Group>}
            </Stack>
          </Box>
        </Stack>
      </Card>

      <Card withBorder radius="lg" padding={0} bg="white">
        <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
          <CardHead icon={Receipt} desc="Tagihan wajib dilampirkan; faktur pajak bila ada">Bukti & catatan</CardHead>
        </Box>
        <Stack gap="md" p="lg">
          <Box>
            <DropField label="Tagihan / bukti bayar" withAsterisk multiple value={f.files} onChange={(v) => set({ files: v })} />
            {sub && errors.files && <Text fz="xs" c="red.7" mt={4}>{errors.files}</Text>}
          </Box>
          <Textarea {...field} label="Catatan" placeholder="Periode, lokasi, atau keterangan lain untuk Accounting" autosize minRows={4} value={f.note} onChange={(e) => set({ note: e.currentTarget.value })} />
        </Stack>
      </Card>

      <FormActions error={sub && firstError} onCancel={onBack}>
        <Button radius="md" leftSection={<PaperPlaneTilt size={16} />} onClick={save}>
          {editing ? 'Ajukan ulang' : 'Ajukan biaya'}
        </Button>
      </FormActions>
    </Stack>
  );
}
