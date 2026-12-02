// Payment Request yang ditolak.
//
// Menolak PR tidak menghapus hutang: faktur atau biaya di baliknya sudah sah dan sudah dijurnal.
// Yang ditolak hanya "bayar sekarang dengan cara ini". Karena itu approver memilih alasannya:
//   - tunda:  kas belum cukup, rekening salah, belum jatuh tempo, minta dipecah. Hutang tetap
//             terbuka dan Accounting mengajukan PR baru.
//   - batal:  tagihan ini memang tidak seharusnya dibayar (dobel tagih, vendor salah, sudah
//             dibayar lewat jalur lain). Penyelesaiannya membatalkan biaya / fakturnya, yang
//             membalik jurnal beban dan hutang.
import { useState } from 'react';
import { Button, Radio, Stack, Text, Textarea } from '@mantine/core';
import { Warning } from '@/components/Icon.jsx';
import { Callout, FormModal } from './components.jsx';
import { stampLabel } from './ApprovalLog.jsx';

export const PR_REJECT_KINDS = [
  { value: 'tunda', label: 'Tunda atau perbaiki pembayaran', hint: 'Kas belum cukup, rekening tujuan salah, belum jatuh tempo, atau perlu dipecah. Hutang tetap terbuka; Accounting mengajukan payment request baru.' },
  { value: 'batal', label: 'Tagihan ini tidak seharusnya dibayar', hint: 'Dobel tagih, vendor salah, atau sudah dibayar lewat jalur lain. Accounting diminta membatalkan tagihannya supaya jurnal hutangnya dibalik.' },
];
export const prRejectKind = (pr) => PR_REJECT_KINDS.find((k) => k.value === (pr?.rejectKind ?? 'tunda'));

const rejectEntry = (pr) => [...(pr.log ?? [])].reverse().find((e) => e.action === 'tolak');

// PR terakhir yang ditolak untuk satu faktur/biaya, selama belum ada PR lain yang berjalan.
export function lastRejectedPr(prs, docId) {
  const mine = prs.filter((p) => p.invoiceIds?.includes(docId));
  if (mine.some((p) => p.status !== 'ditolak')) return null;
  return mine
    .filter((p) => p.status === 'ditolak')
    .sort((a, b) => String(rejectEntry(b)?.at ?? b.date).localeCompare(String(rejectEntry(a)?.at ?? a.date)))[0] ?? null;
}

// Callout di detail faktur / biaya: siapa menolak, kenapa, dan langkah berikutnya.
export function PaymentRejectedCallout({ pr, next, onOpen }) {
  const e = rejectEntry(pr);
  const kind = prRejectKind(pr);
  return (
    <Callout tone={kind.value === 'batal' ? 'stop' : 'warn'} title={`Pembayaran ditolak: ${kind.label.toLowerCase()}`}>
      <Text span fz="xs">
        <Text span fw={700} c="primary.9" style={{ cursor: 'pointer' }} onClick={onOpen}>{pr.number}</Text>
        {' '}ditolak{e ? ` oleh ${e.by?.split(' · ')[0]}, ${stampLabel(e.at)}` : ''}. Alasan: {pr.note || '—'}
      </Text>
      {next && <Text fz="xs" mt={4}>{next}</Text>}
    </Callout>
  );
}

// Dialog tolak PR. PR uang muka (tanpa faktur) hanya bisa ditunda: membatalkan uang muka punya
// alurnya sendiri di PO/SPK.
export function PrRejectModal({ pr, onClose, onConfirm }) {
  const withDocs = (pr.invoiceIds ?? []).length > 0;
  const [kind, setKind] = useState('tunda');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const submit = () => {
    setTried(true);
    if (!note.trim()) return;
    onConfirm({ kind: withDocs ? kind : 'tunda', note: note.trim() });
  };
  return (
    <FormModal
      opened
      onClose={onClose}
      size={520}
      icon={Warning}
      title={`Tolak ${pr.number}`}
      subtitle="Menolak payment request tidak menghapus hutangnya."
      footer={
        <>
          <Button variant="default" radius="md" onClick={onClose}>Batal</Button>
          <Button radius="md" color="red" onClick={submit}>Tolak</Button>
        </>
      }
    >
      {withDocs && (
        <Radio.Group label="Kenapa ditolak?" withAsterisk value={kind} onChange={setKind}>
          <Stack gap="sm" mt="xs">
            {PR_REJECT_KINDS.map((k) => (
              <Radio key={k.value} value={k.value} label={k.label} description={k.hint} />
            ))}
          </Stack>
        </Radio.Group>
      )}
      <Textarea
        label="Catatan untuk Accounting"
        withAsterisk
        size="sm"
        radius="md"
        autosize
        minRows={3}
        placeholder={kind === 'batal' ? 'mis. Tagihan ini sama dengan EXP/2026/10/0003' : 'mis. Bayar setelah tanggal 25, saldo rekening operasional belum cukup'}
        value={note}
        error={tried && !note.trim() && 'Catatan wajib diisi'}
        onChange={(e) => setNote(e.currentTarget.value)}
      />
    </FormModal>
  );
}
