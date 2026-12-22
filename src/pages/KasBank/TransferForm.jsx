import { Accordion, Box, Button, Card, Grid, Group, Select, SimpleGrid, Stack, Table, Text, TextInput, Textarea } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMemo, useState } from 'react';
import { ArrowsLeftRight, CheckCircle, ClipboardText, Money, Paperclip, Warning } from '@/components/Icon.jsx';
import NumberField from '@/components/NumberField.jsx';
import { DropField } from '@/components/DropField.jsx';
import { useData } from '@/lib/store.jsx';
import { accountBalances, buildLedger } from '@/pages/LaporanKeuangan/ledger.js';
import { BackLink, PageIntro, Section } from '@/pages/Pembelian/components.jsx';
import { TODAY } from '@/pages/Penjualan/data.js';
import { formatDate, nowIso, rupiah } from '@/pages/Penjualan/utils.js';
import { fromAccounts } from '@/pages/DaftarAkun/accounts.js';
import { cashAccounts, nextJournalNumber } from './journals.js';

const accountOptions = fromAccounts(() => cashAccounts.map((account) => ({ value: account.code, label: `${account.code} · ${account.name}` })));
const accountName = (code) => cashAccounts.find((account) => account.code === code)?.name;
const newId = () => `j${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export default function TransferForm({ onBack, onSaved, backLabel = 'Kembali ke Kas & Bank', defaultSource = null, defaultTarget = null, defaultAmount = 0 }) {
  const data = useData();
  const ledger = useMemo(() => buildLedger(data), [data]);
  const [from, setFrom] = useState(defaultSource);
  const [to, setTo] = useState(defaultTarget);
  const [date, setDate] = useState(TODAY);
  const [amount, setAmount] = useState(defaultAmount);
  const [note, setNote] = useState('');
  const [files, setFiles] = useState([]);
  const balances = useMemo(() => accountBalances(ledger, date || TODAY), [ledger, date]);
  const fromBalance = from ? balances[from] ?? 0 : null;
  const remaining = fromBalance === null ? null : fromBalance - amount;
  const blocked = !from
    ? 'Pilih akun asal.'
    : !to
      ? 'Pilih akun tujuan.'
      : from === to
        ? 'Akun asal dan tujuan harus berbeda.'
        : !date
          ? 'Isi tanggal transfer.'
          : date > TODAY
            ? `Tanggal transfer tidak boleh setelah ${formatDate(TODAY)}.`
            : amount <= 0
              ? 'Isi nominal transfer lebih dari nol.'
              : amount > fromBalance
                ? `Saldo akun asal kurang ${rupiah(amount - fromBalance)}.`
                : null;

  const save = () => {
    if (blocked) return;
    const memo = note.trim() || `${accountName(from)} ke ${accountName(to)}`;
    const journal = {
      id: newId(),
      kind: 'transfer',
      number: nextJournalNumber(data.journals, 'transfer', date),
      date,
      memo,
      files,
      createdAt: nowIso(),
      lines: [
        { code: to, debit: amount, credit: 0, memo },
        { code: from, debit: 0, credit: amount, memo },
      ],
    };
    data.addJournal(journal);
    notifications.show({
      color: 'green',
      icon: <CheckCircle size={18} />,
      title: `Transfer ${journal.number} tersimpan`,
      message: 'Jurnal transfer sudah masuk buku besar.',
      radius: 'md',
      withBorder: true,
    });
    onSaved?.(journal);
  };

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" w="100%" className="pb-form">
      <BackLink label={backLabel} onClick={onBack} />
      <PageIntro
        icon={ArrowsLeftRight}
        title="Transfer Uang"
        description="Pindahkan saldo antar akun kas dan bank. Transfer tercatat di buku besar tanpa memengaruhi laba rugi."
      />

      <Grid gutter="lg" align="flex-start">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Stack gap="lg">
            <Section icon={ArrowsLeftRight} title="Detail transfer" description="Tentukan rekening asal, rekening tujuan, dan tanggal transfer.">
              <Stack gap="md">
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                  <Select
                    label="Dari akun"
                    withAsterisk
                    searchable
                    clearable
                    radius="md"
                    placeholder="Pilih akun asal"
                    data={accountOptions.filter((option) => option.value !== to)}
                    value={from}
                    onChange={setFrom}
                    description={fromBalance === null ? undefined : `Saldo per ${formatDate(date || TODAY)}: ${rupiah(fromBalance)}`}
                  />
                  <Select
                    label="Ke akun"
                    withAsterisk
                    searchable
                    clearable
                    radius="md"
                    placeholder="Pilih akun tujuan"
                    data={accountOptions.filter((option) => option.value !== from)}
                    value={to}
                    onChange={setTo}
                  />
                </SimpleGrid>
                <TextInput
                  type="date"
                  label="Tanggal transfer"
                  withAsterisk
                  radius="md"
                  max={TODAY}
                  value={date}
                  onChange={(event) => setDate(event.currentTarget.value)}
                />
              </Stack>
            </Section>

            <Section icon={Money} title="Nominal" description="Jumlah yang dipindahkan dari akun asal ke akun tujuan.">
              <Stack gap="md">
                <NumberField
                  money
                  prefix="Rp "
                  label="Nominal transfer"
                  withAsterisk
                  radius="md"
                  value={amount || ''}
                  onChange={(value) => setAmount(Number(value) || 0)}
                />
                <Textarea
                  label="Catatan (opsional)"
                  placeholder="Contoh: pemindahan dana untuk pembayaran vendor"
                  radius="md"
                  autosize
                  minRows={2}
                  value={note}
                  onChange={(event) => setNote(event.currentTarget.value)}
                />
              </Stack>
            </Section>

            <Section icon={Paperclip} title="Lampiran (opsional)" description="Bukti seperti nota, kuitansi, atau bukti transfer.">
              <DropField
                label="Berkas pendukung"
                value={files}
                onChange={setFiles}
                multiple
                accept=".pdf,.png,.jpg,.jpeg"
                hint="PDF, PNG, atau JPG"
                maxMb={30}
              />
            </Section>
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Stack gap="lg">
            <Section icon={ClipboardText} title="Ringkasan" description="Periksa sebelum menyimpan transfer.">
              <Stack gap="sm">
                <Box>
                  <Text fz="xs" c="slate.6">Akun asal</Text>
                  <Text fz="sm" fw={600} c="slate.9">{from ? `${from} · ${accountName(from)}` : 'Belum dipilih'}</Text>
                </Box>
                <Box>
                  <Text fz="xs" c="slate.6">Akun tujuan</Text>
                  <Text fz="sm" fw={600} c="slate.9">{to ? `${to} · ${accountName(to)}` : 'Belum dipilih'}</Text>
                </Box>
                {from && (
                  <Group justify="space-between" gap="sm" wrap="wrap">
                    <Text fz="xs" c="slate.6">Saldo asal setelah transfer</Text>
                    <Text fz="sm" fw={600} c={remaining < 0 ? 'red.7' : 'slate.9'}>{rupiah(remaining)}</Text>
                  </Group>
                )}
                <Box pt="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-3)' }}>
                  <Text fz="xs" c="slate.6">Total dipindahkan</Text>
                  <Text fz={24} fw={700} c="primary.9" style={{ fontVariantNumeric: 'tabular-nums' }}>{rupiah(amount)}</Text>
                </Box>
                {blocked && from && <Group gap="xs" align="flex-start" c="slate.7"><Warning size={16} /><Text fz="sm">{blocked}</Text></Group>}
                <Button fullWidth radius="md" mt="sm" disabled={Boolean(blocked)} onClick={save}>Simpan transfer</Button>
              </Stack>
            </Section>

            <Card withBorder radius="lg" padding={0} bg="white">
              <Accordion variant="default">
                <Accordion.Item value="journal">
                  <Accordion.Control>Lihat jurnal yang akan dibukukan</Accordion.Control>
                  <Accordion.Panel>
                    {from && to && amount > 0 ? (
                      <Box style={{ overflowX: 'auto' }}>
                        <Table fz="sm" miw={320}>
                          <Table.Thead><Table.Tr><Table.Th>Akun</Table.Th><Table.Th ta="right">Debit</Table.Th><Table.Th ta="right">Kredit</Table.Th></Table.Tr></Table.Thead>
                          <Table.Tbody>
                            <Table.Tr><Table.Td>{to} · {accountName(to)}</Table.Td><Table.Td ta="right">{rupiah(amount)}</Table.Td><Table.Td ta="right">–</Table.Td></Table.Tr>
                            <Table.Tr><Table.Td>{from} · {accountName(from)}</Table.Td><Table.Td ta="right">–</Table.Td><Table.Td ta="right">{rupiah(amount)}</Table.Td></Table.Tr>
                          </Table.Tbody>
                        </Table>
                      </Box>
                    ) : <Text fz="sm" c="slate.6">Pilih dua akun dan isi nominal untuk melihat jurnal.</Text>}
                  </Accordion.Panel>
                </Accordion.Item>
              </Accordion>
            </Card>

          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
