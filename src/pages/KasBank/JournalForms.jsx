// Form pencatatan langsung ke buku besar:
// - JournalFormModal: Transaksi Jurnal manual (debit/kredit bebas, harus seimbang)
// - CashTxModal: Terima uang, Kirim uang, Transfer dana dari menu Kas & Bank
// Hasilnya disimpan lewat `addJournal` di store dan langsung tampil di semua laporan.
import { ActionIcon, Button, Select, SimpleGrid, Table, Text, TextInput, Textarea } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMemo, useState } from 'react';
import { FormModal } from '@/components/common.jsx';
import NumberField from '@/components/NumberField.jsx';
import { ArrowsLeftRight, CalendarBlank, CheckCircle, HandCoins, Notebook, PaperPlaneTilt, Plus, Trash } from '@/components/Icon.jsx';
import { useData } from '@/lib/store.jsx';
import { accountsByCode, accountBalances, buildLedger, closingAccounts, LABA_DITAHAN } from '@/pages/LaporanKeuangan/ledger.js';
import { TODAY } from '@/pages/Penjualan/data.js';
import { nowIso, rupiah } from '@/pages/Penjualan/utils.js';
import { fromAccounts, parentCodes } from '@/pages/DaftarAkun/accounts.js';
import { accountSelectData, cashAccounts, JOURNAL_KIND, nextJournalNumber } from './journals.js';

const newId = () => `j${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
// Akun induk yang punya sub-akun hanya menjumlahkan; jurnal dicatat ke sub-akunnya.
const postable = (a) => !parentCodes.has(a.code);
const accountData = fromAccounts(() => accountSelectData(postable));
const cashData = fromAccounts(() => cashAccounts.map((a) => ({ value: a.code, label: `${a.code} · ${a.name}` })));
const nonCashData = fromAccounts(() => accountSelectData((a) => postable(a) && a.category !== 'Kas & Bank'));

function saved(j) {
  notifications.show({
    color: 'green',
    icon: <CheckCircle size={18} />,
    title: `${JOURNAL_KIND[j.kind].label} ${j.number} tersimpan`,
    message: 'Jurnalnya sudah masuk buku besar dan laporan keuangan.',
    radius: 'md',
    withBorder: true,
  });
}

function useBalances() {
  const data = useData();
  return useMemo(() => accountBalances(buildLedger(data), TODAY), [data.sales, data.salesReturns, data.pb, data.stockMoves, data.products, data.aset, data.journals, data.postedLedger]); // eslint-disable-line react-hooks/exhaustive-deps
}

const emptyLine = (code = null) => ({ key: newId(), code, debit: 0, credit: 0, memo: '' });

export function JournalFormModal({ opened, onClose, defaultAccount = null }) {
  const { journals, addJournal } = useData();
  const [date, setDate] = useState(TODAY);
  const [memo, setMemo] = useState('');
  const [lines, setLines] = useState(() => [emptyLine(defaultAccount), emptyLine()]);
  const [tried, setTried] = useState(false);

  const set = (key, patch) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const debit = lines.reduce((n, l) => n + (Number(l.debit) || 0), 0);
  const credit = lines.reduce((n, l) => n + (Number(l.credit) || 0), 0);
  const used = lines.filter((l) => l.debit || l.credit);
  const [action, setAction] = useState(null);
  const reserve = used.find((l) => l.code === '3-10001');
  const retained = used.find((l) => l.code === LABA_DITAHAN);
  const options = closingAccounts(used)
    ? [['closing', 'Penutupan laba rugi'], ['adjustment', 'Koreksi laba rugi']]
    : reserve && retained && ((reserve.credit && retained.debit) || (reserve.debit && retained.credit))
      ? reserve.credit
        ? [['allocation', 'Alokasi baru dari operasional'], ['transfer', 'Pemindahan hasil sinking fund yang sudah ditutup']]
        : [['release', 'Penggunaan cadangan'], ['reverse', 'Pembalikan pemindahan hasil sinking fund']]
      : retained && !reserve && used.every((l) => l.code !== '3-10000')
        ? [['owner', 'Setoran atau penarikan pemilik / dividen'], ['equityCorrection', 'Penyesuaian saldo laba']]
        : [];
  const equityAction = options.find(([value]) => value === action)?.[0];
  const problem = !date
    ? 'Isi tanggal transaksi.'
    : used.length < 2
      ? 'Isi minimal dua baris: satu debit dan satu kredit.'
      : used.some((l) => !l.code)
        ? 'Pilih akun di setiap baris yang berisi nilai.'
        : Math.round(debit * 100) !== Math.round(credit * 100)
          ? `Debit dan kredit belum seimbang, selisih ${rupiah(Math.abs(debit - credit))}.`
          : options.length && !equityAction ? 'Pilih jenis mutasi ekuitas.' : null;

  const submit = () => {
    setTried(true);
    if (problem) return;
    const j = {
      id: newId(),
      kind: 'umum',
      equityAction,
      number: nextJournalNumber(journals, 'umum', date),
      date,
      memo: memo.trim(),
      createdAt: nowIso(),
      lines: used.map((l) => ({ code: l.code, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0, memo: l.memo.trim() || null })),
    };
    addJournal(j);
    saved(j);
    onClose();
  };

  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      title="Buat Transaksi Jurnal"
      subtitle="Dicatat langsung ke buku besar"
      icon={Notebook}
      size={880}
      footer={
        <>
          <Button variant="default" radius="md" onClick={onClose} mr="auto">Batal</Button>
          <Button radius="md" onClick={submit}>Simpan jurnal</Button>
        </>
      }
    >
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput type="date" label="Tanggal transaksi" withAsterisk radius="md" value={date} onChange={(e) => setDate(e.currentTarget.value)} leftSection={<CalendarBlank size={14} />} />
        <TextInput label="Keterangan" placeholder="mis. Setoran modal pemilik" radius="md" value={memo} onChange={(e) => setMemo(e.currentTarget.value)} />
      </SimpleGrid>

      <Table withTableBorder verticalSpacing={6} horizontalSpacing="xs">
        <Table.Thead>
          <Table.Tr>
            <Table.Th w="38%">Akun</Table.Th>
            <Table.Th>Memo</Table.Th>
            <Table.Th w={150}>Debit</Table.Th>
            <Table.Th w={150}>Kredit</Table.Th>
            <Table.Th w={36} />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {lines.map((l) => (
            <Table.Tr key={l.key}>
              <Table.Td>
                <Select
                  searchable
                  radius="md"
                  placeholder="Pilih akun"
                  data={accountData}
                  value={l.code}
                  onChange={(v) => set(l.key, { code: v })}
                  error={tried && (l.debit || l.credit) && !l.code}
                  comboboxProps={{ withinPortal: true }}
                />
              </Table.Td>
              <Table.Td>
                <TextInput radius="md" value={l.memo} onChange={(e) => set(l.key, { memo: e.currentTarget.value })} />
              </Table.Td>
              <Table.Td>
                <NumberField money radius="md" value={l.debit || ''} onChange={(v) => set(l.key, { debit: Number(v) || 0, credit: Number(v) ? 0 : l.credit })} />
              </Table.Td>
              <Table.Td>
                <NumberField money radius="md" value={l.credit || ''} onChange={(v) => set(l.key, { credit: Number(v) || 0, debit: Number(v) ? 0 : l.debit })} />
              </Table.Td>
              <Table.Td>
                <ActionIcon variant="subtle" color="gray" aria-label="Hapus baris" disabled={lines.length <= 2} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                  <Trash size={16} />
                </ActionIcon>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
        <Table.Tfoot>
          <Table.Tr>
            <Table.Td colSpan={2}>
              <Button variant="subtle" size="compact-sm" leftSection={<Plus size={14} />} onClick={() => setLines((ls) => [...ls, emptyLine()])}>
                Tambah baris
              </Button>
            </Table.Td>
            <Table.Td><Text fz="sm" fw={600} c="slate.9">{rupiah(debit)}</Text></Table.Td>
            <Table.Td><Text fz="sm" fw={600} c="slate.9">{rupiah(credit)}</Text></Table.Td>
            <Table.Td />
          </Table.Tr>
        </Table.Tfoot>
      </Table>
      {options.length > 0 && (
        <Select
          label="Jenis mutasi ekuitas"
          placeholder="Pilih tujuan pencatatan"
          withAsterisk
          radius="md"
          value={equityAction ?? null}
          data={options.map(([value, label]) => ({ value, label }))}
          onChange={setAction}
        />
      )}
      {tried && problem && <Text fz="sm" c="red.7">{problem}</Text>}
    </FormModal>
  );
}

const CASH_MODE = {
  terima: { title: 'Terima uang', icon: HandCoins, account: 'Ke rekening', party: 'Diterima dari', other: 'Akun sumber dana', otherHint: 'mis. pendapatan lain-lain, setoran modal, atau pinjaman', save: 'Simpan penerimaan' },
  kirim: { title: 'Kirim uang', icon: PaperPlaneTilt, account: 'Dari rekening', party: 'Dibayar ke', other: 'Akun tujuan dana', otherHint: 'mis. beban, pembayaran pinjaman, atau prive', save: 'Simpan pengeluaran' },
  transfer: { title: 'Transfer dana', icon: ArrowsLeftRight, account: 'Dari rekening', save: 'Simpan transfer' },
};

export function CashTxModal({ mode, opened, onClose, defaultAccount = null, defaultTarget = null, defaultAmount = 0, strictBalance = false, onSaved }) {
  const { journals, addJournal } = useData();
  const balances = useBalances();
  const cfg = CASH_MODE[mode];
  const [account, setAccount] = useState(defaultAccount);
  const [target, setTarget] = useState(defaultTarget);
  const [date, setDate] = useState(TODAY);
  const [party, setParty] = useState('');
  const [amount, setAmount] = useState(defaultAmount);
  const [memo, setMemo] = useState('');
  const [tried, setTried] = useState(false);

  const saldo = (code) => (code ? `Saldo ${rupiah(balances[code] ?? 0)}` : undefined);
  const outgoing = mode !== 'terima';
  const over = outgoing && account && amount > (balances[account] ?? 0);
  const errors = {
    account: !account && 'Pilih rekening.',
    target: !target && (mode === 'transfer' ? 'Pilih rekening tujuan.' : 'Pilih akun.') || (mode === 'transfer' && target === account && 'Rekening tujuan harus berbeda.'),
    date: !date && 'Isi tanggal.',
    amount: !(amount > 0) ? 'Isi jumlah lebih dari nol.' : strictBalance && over ? 'Jumlah melebihi saldo rekening asal.' : null,
  };
  const err = (k) => (tried ? errors[k] || null : null);

  const submit = () => {
    setTried(true);
    if (Object.values(errors).some(Boolean)) return;
    const text = memo.trim() || (party.trim() ? `${mode === 'terima' ? 'Dari' : 'Ke'} ${party.trim()}` : mode === 'transfer' ? `${accountsByCode[account].name} ke ${accountsByCode[target].name}` : '');
    const [dr, cr] = mode === 'terima' ? [account, target] : [target, account];
    const j = {
      id: newId(),
      kind: mode,
      number: nextJournalNumber(journals, mode, date),
      date,
      memo: text,
      party: party.trim() || null,
      createdAt: nowIso(),
      lines: [
        { code: dr, debit: amount, credit: 0, memo: text || null },
        { code: cr, debit: 0, credit: amount, memo: text || null },
      ],
    };
    addJournal(j);
    saved(j);
    onSaved?.(j);
    onClose();
  };

  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      title={cfg.title}
      subtitle="Kas & Bank"
      icon={cfg.icon}
      size={620}
      footer={
        <>
          <Button variant="default" radius="md" onClick={onClose} mr="auto">Batal</Button>
          <Button radius="md" onClick={submit}>{cfg.save}</Button>
        </>
      }
    >
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <Select label={cfg.account} withAsterisk radius="md" data={cashData} value={account} onChange={setAccount} description={saldo(account)} error={err('account')} />
        {mode === 'transfer' ? (
          <Select label="Ke rekening" withAsterisk radius="md" data={cashData.filter((a) => a.value !== account)} value={target} onChange={setTarget} description={saldo(target)} error={err('target')} />
        ) : (
          <TextInput type="date" label="Tanggal" withAsterisk radius="md" value={date} onChange={(e) => setDate(e.currentTarget.value)} leftSection={<CalendarBlank size={14} />} error={err('date')} />
        )}
      </SimpleGrid>
      {mode === 'transfer' ? (
        <TextInput type="date" label="Tanggal" withAsterisk radius="md" value={date} onChange={(e) => setDate(e.currentTarget.value)} leftSection={<CalendarBlank size={14} />} error={err('date')} />
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput label={cfg.party} placeholder="Opsional" radius="md" value={party} onChange={(e) => setParty(e.currentTarget.value)} />
          <Select label={cfg.other} withAsterisk searchable radius="md" data={nonCashData} value={target} onChange={setTarget} description={cfg.otherHint} error={err('target')} comboboxProps={{ withinPortal: true }} />
        </SimpleGrid>
      )}
      <NumberField
        money
        label="Jumlah"
        withAsterisk
        radius="md"
        prefix="Rp "
        value={amount || ''}
        onChange={(v) => setAmount(Number(v) || 0)}
        description={over ? strictBalance ? 'Pilih rekening asal lain atau kurangi jumlah transfer.' : 'Melebihi saldo rekening; rekening akan minus (cerukan).' : undefined}
        error={err('amount')}
      />
      <Textarea label="Keterangan" radius="md" autosize minRows={2} value={memo} onChange={(e) => setMemo(e.currentTarget.value)} />
    </FormModal>
  );
}
