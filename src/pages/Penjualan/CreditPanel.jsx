import { useMemo, useState } from 'react';
import {
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Group,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import NumberField from '@/components/NumberField.jsx';
import { HandCoins } from '@/components/Icon.jsx';
import { Section } from '../Pembelian/components.jsx';
import DateField from '@/components/DateField.jsx';
import { useData } from '@/lib/store.jsx';
import { accountBalances, buildLedger } from '../LaporanKeuangan/ledger.js';
import { usePb } from '../Pembelian/usePb.js';
import { SOURCE_ACCOUNTS } from '../Pembelian/journal.js';
import { canCreate, logEntry } from '../Pembelian/permissions.js';
import { personLabel } from '../Pembelian/data.js';
import { nextNumber, PR_STATUS, pvStatus, uid } from '../Pembelian/utils.js';
import { FormModal } from './components.jsx';
import PaymentModal from './PaymentModal.jsx';
import { formatHash } from './routes.js';
import { TODAY } from './data.js';
import { availableCredit, creditPart } from './returns.js';
import { toast, useSaleActions } from './saleActions.jsx';
import { computeTotals, formatDate, rupiah, statusOf } from './utils.js';

function CreditModal({ ret, name, pb, onClose }) {
  const data = useData();
  const { recordPayment } = useSaleActions();
  const available = availableCredit(ret);
  const invoices = data.sales.filter(
    (s) =>
      s.customerId === ret.customerId &&
      s.date <= TODAY &&
      ['issued', 'partial'].includes(statusOf(s)) &&
      computeTotals(s).balance > 0,
  );
  const banks = data.contactsById[ret.customerId]?.banks?.filter((b) => b.number) ?? [];
  const [mode, setMode] = useState('invoice');
  const [invoiceId, setInvoiceId] = useState(null);
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState(available);
  const [source, setSource] = useState(null);
  const [date, setDate] = useState(TODAY);
  const [reason, setReason] = useState('');
  const [bank, setBank] = useState(banks[0]?.bank ?? '');
  const [number, setNumber] = useState(banks[0]?.number ?? '');
  const [holder, setHolder] = useState(banks[0]?.holder || name);
  const refund = mode === 'refund';
  const invoice = invoices.find((s) => s.id === invoiceId);
  const valid = Number.isSafeInteger(amount) && amount > 0 && amount <= available;
  const balances = useMemo(
    () => (refund ? accountBalances(buildLedger(data), TODAY) : {}),
    [data, refund],
  );
  const balance = balances[source] ?? 0;
  const canRefund = canCreate(pb.role, 'pr');
  const ready =
    available > 0 &&
    ret.date <= TODAY &&
    (refund
      ? valid &&
        canRefund &&
        source &&
        balance >= amount &&
        date >= TODAY &&
        bank.trim() &&
        holder.trim() &&
        /^\d+$/.test(number.replace(/[ -]/g, '')) &&
        reason.trim()
      : invoice);
  if (paying && invoice) {
    return (
      <PaymentModal
        sale={invoice}
        sourceReturn={ret}
        onClose={() => setPaying(false)}
        onSave={(payment) => {
          if (!recordPayment(invoice, payment, ret.id)) return;
          onClose();
          window.location.assign(formatHash({ name: 'invoice', id: invoice.id }));
          window.scrollTo({ top: 0 });
          toast('Kredit digunakan', rupiah(payment.amount) + ' untuk ' + invoice.number);
        }}
      />
    );
  }
  function submit() {
    if (!ready) return;
    if (!refund) {
      setPaying(true);
      return;
    } else {
      const id = uid('pr');
      const recipientSnapshot = {
        id: 'refund:' + id,
        contactId: ret.customerId,
        name,
        bank: { bank: bank.trim(), number: number.trim(), holder: holder.trim() },
      };
      const prNumber = nextNumber('PR', pb.prs);
      pb.add('prs', {
        id,
        number: prNumber,
        kind: 'refund',
        refundReturnId: ret.id,
        returnNumber: ret.number,
        vendorId: recipientSnapshot.id,
        vendorIds: [recipientSnapshot.id],
        recipientSnapshot,
        invoiceIds: [],
        alloc: {},
        amount,
        date: TODAY,
        scheduledPayDate: date,
        sourceAccount: source,
        sourceBalanceAtSubmission: balance,
        source: SOURCE_ACCOUNTS.find((x) => x.account === source).label,
        status: 'diajukan',
        createdBy: personLabel(pb.role),
        note: reason.trim(),
        refundReason: reason.trim(),
        ref: ret.number,
        log: [logEntry(pb.role, 'ajukan')],
      });
      toast('Refund diajukan', prNumber + ' menunggu persetujuan.');
    }
    onClose();
  }
  return (
    <FormModal
      opened
      onClose={onClose}
      title="Gunakan kredit pelanggan"
      subtitle={name + ' · ' + ret.number}
      size={580}
      footer={
        <>
          <Button variant="default" onClick={onClose}>
            Batal
          </Button>
          <Button disabled={!ready} onClick={submit}>
            {refund ? 'Ajukan refund' : 'Lanjutkan'}
          </Button>
        </>
      }
    >
      <Group justify="space-between">
        <Text size="sm">Kredit tersedia</Text>
        <Text fw={700} c="primary.9">
          {rupiah(available)}
        </Text>
      </Group>
      <SegmentedControl
        fullWidth
        value={mode}
        onChange={setMode}
        data={[
          { value: 'invoice', label: 'Bayar faktur' },
          { value: 'refund', label: 'Kembalikan dana (refund)' },
        ]}
      />
      {ret.date > TODAY && (
        <Alert color="orange">Kredit tersedia mulai {formatDate(ret.date)}.</Alert>
      )}
      {!refund &&
        (invoices.length ? (
          <Select
            searchable
            required
            label="Faktur pelanggan"
            placeholder="Pilih faktur yang belum lunas"
            value={invoiceId}
            data={invoices.map((s) => ({
              value: s.id,
              label: s.number + ' · Sisa ' + rupiah(computeTotals(s).balance),
            }))}
            onChange={setInvoiceId}
          />
        ) : (
          <Text size="sm" c="slate.7">
            Tidak ada faktur terbuka untuk pelanggan ini. Kredit bisa disimpan atau dikembalikan.
          </Text>
        ))}
      {refund && !canRefund && (
        <Alert color="orange">Pengajuan refund dilakukan oleh Accounting.</Alert>
      )}
      {refund && canRefund && (
        <>
          <Select
            required
            label="Dibayarkan dari"
            placeholder="Pilih kas atau bank"
            value={source}
            onChange={setSource}
            data={SOURCE_ACCOUNTS.map((x) => ({ value: x.account, label: x.label }))}
            description={source ? 'Saldo ' + rupiah(balance) : undefined}
            error={
              source && amount > balance
                ? 'Saldo tidak cukup. Pilih rekening lain atau transfer dana terlebih dahulu.'
                : null
            }
          />
          {banks.length > 1 && (
            <Select
              label="Rekening tersimpan"
              data={banks.map((b, i) => ({ value: String(i), label: b.bank + ' · ' + b.number }))}
              onChange={(i) => {
                const b = banks[i];
                if (b) {
                  setBank(b.bank);
                  setNumber(b.number);
                  setHolder(b.holder || name);
                }
              }}
            />
          )}
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput
              required
              label="Bank tujuan"
              placeholder="Contoh: BCA"
              value={bank}
              onChange={(e) => setBank(e.target.value)}
            />
            <TextInput
              required
              label="No. rekening tujuan"
              placeholder="Contoh: 1234567890"
              inputMode="numeric"
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              error={
                number && !/^\d+$/.test(number.replace(/[ -]/g, ''))
                  ? 'Masukkan nomor rekening yang valid.'
                  : null
              }
            />
          </SimpleGrid>
          <TextInput
            required
            label="Atas nama"
            value={holder}
            onChange={(e) => setHolder(e.target.value)}
          />
          <DateField
            required
            label="Jadwal pembayaran"
            min={TODAY}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            error={date && date < TODAY ? 'Pilih hari ini atau setelahnya.' : null}
          />
          <Textarea
            required
            label="Alasan refund"
            placeholder="Contoh: Pelanggan meminta pengembalian dana karena tagihan dibayar dua kali."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </>
      )}
      {refund && canRefund && (
        <>
          <NumberField
            money
            hideControls
            required
            label="Nominal refund"
            prefix="Rp "
            value={amount}
            onChange={(value) => setAmount(Number(value) || 0)}
            error={!valid ? 'Masukkan nominal lebih dari nol hingga ' + rupiah(available) : null}
          />
          {valid && (
            <Stack gap={6} bg="slate.0" p="sm">
              <Group justify="space-between">
                <Text size="sm">Sisa kredit tersedia</Text>
                <Text size="sm" fw={700}>
                  {rupiah(available - amount)}
                </Text>
              </Group>
            </Stack>
          )}
          {refund && (
            <Text size="xs" c="slate.7">
              Kredit ditahan selama Payment Request diproses. Dana keluar saat Payment Voucher
              dibayar. Jika pengajuan ditolak, kredit tersedia kembali.
            </Text>
          )}
        </>
      )}
    </FormModal>
  );
}

export default function CreditPanel({ ret, customer, opened, onClose }) {
  const { sales } = useData();
  const pb = usePb();
  const history = sales.flatMap((s) =>
    (s.payments ?? []).flatMap((p) => {
      const allocation = p.creditAllocations?.find((a) => a.returnId === ret.id);
      return allocation
        ? [
            {
              date: p.date,
              label: 'Bayar faktur',
              number: s.number,
              href: '#penjualan/invoice/' + s.id,
              amount: allocation.amount,
              status: p.cancelledAt ? 'Dibatalkan' : 'Digunakan',
              color: p.cancelledAt ? 'gray' : 'green',
            },
          ]
        : [];
    }),
  );
  for (const pr of pb.prs.filter((p) => p.kind === 'refund' && p.refundReturnId === ret.id)) {
    const pv = pb.voucherOfPr(pr.id);
    const status = PR_STATUS[pr.status];
    history.push({
      date: pr.paidAt || pr.date,
      label: 'Refund',
      number: pr.number,
      href: '#pembelian/pr/' + pr.id,
      pv: pv && pvStatus(pv) !== 'ditolak' ? pv : null,
      amount: pr.amount,
      status: status?.label ?? pr.status,
      color: status?.color,
    });
  }
  history.sort((a, b) => b.date.localeCompare(a.date));
  return (
    <Section
      divided
      icon={HandCoins}
      title="Saldo kredit pelanggan"
      description="Kredit tersedia untuk pembayaran faktur atau refund"
      right={
        <Text fw={700} c="primary.9" ta="right" style={{ overflowWrap: 'anywhere' }}>
          {rupiah(availableCredit(ret))}
        </Text>
      }
    >
      <SimpleGrid cols={{ base: 2, md: 4 }}>
        {[
          ['Kredit awal', creditPart(ret)],
          ['Untuk faktur', ret.creditUsed],
          ['Refund diproses', ret.refundPending],
          ['Sudah dikembalikan', ret.refunded],
        ].map(([label, value]) => (
          <Box key={label}>
            <Text size="xs" c="slate.6">
              {label}
            </Text>
            <Text size="sm" fw={600}>
              {rupiah(value ?? 0)}
            </Text>
          </Box>
        ))}
      </SimpleGrid>
      {history.length > 0 && (
        <>
          <Text mt="lg" mb="xs" size="sm" fw={700}>
            Riwayat penggunaan kredit
          </Text>
          <Table.ScrollContainer minWidth={620}>
            <Table verticalSpacing="sm" fz="sm">
              <Table.Thead>
                <Table.Tr>
                  {['Tanggal', 'Penggunaan', 'Dokumen', 'Status', 'Nominal'].map((h) => (
                    <Table.Th
                      key={h}
                      tt="uppercase"
                      fz="xs"
                      ta={h === 'Nominal' ? 'right' : 'left'}
                    >
                      {h}
                    </Table.Th>
                  ))}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {history.map((h, i) => (
                  <Table.Tr key={i}>
                    <Table.Td>{formatDate(h.date)}</Table.Td>
                    <Table.Td>{h.label}</Table.Td>
                    <Table.Td>
                      <Anchor size="sm" fw={600} href={h.href}>
                        {h.number}
                      </Anchor>
                      {h.pv && (
                        <Anchor display="block" size="sm" href={'#pembelian/pv/' + h.pv.id}>
                          {h.pv.number}
                        </Anchor>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Badge variant="light" tt="none" color={h.color}>
                        {h.status}
                      </Badge>
                    </Table.Td>
                    <Table.Td ta="right" fw={600}>
                      {rupiah(h.amount)}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </>
      )}
      {opened && (
        <CreditModal ret={ret} name={customer?.name || ret.customerId} pb={pb} onClose={onClose} />
      )}
    </Section>
  );
}
