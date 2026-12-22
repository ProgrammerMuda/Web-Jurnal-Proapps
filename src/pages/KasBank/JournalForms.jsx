// Form pencatatan langsung ke buku besar:
// (Transaksi Jurnal manual ada di DaftarAkun/JournalForm.jsx)
// - CashTxModal: Terima uang, Kirim uang, Transfer dana dari menu Kas & Bank
// Hasilnya disimpan lewat `addJournal` di store dan langsung tampil di semua laporan.
import { Button, Select, SimpleGrid, TextInput, Textarea } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMemo, useState } from 'react';
import { FormModal } from '@/components/common.jsx';
import NumberField from '@/components/NumberField.jsx';
import { ArrowsLeftRight, CalendarBlank, CheckCircle, HandCoins, PaperPlaneTilt } from '@/components/Icon.jsx';
import { useData } from '@/lib/store.jsx';
import { accountsByCode, accountBalances, buildLedger } from '@/pages/LaporanKeuangan/ledger.js';
import { TODAY } from '@/pages/Penjualan/data.js';
import { nowIso, rupiah } from '@/pages/Penjualan/utils.js';
import { fromAccounts, parentCodes } from '@/pages/DaftarAkun/accounts.js';
import { accountSelectData, cashAccounts, JOURNAL_KIND, nextJournalNumber } from './journals.js';

const newId = () => `j${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
// Akun induk yang punya sub-akun hanya menjumlahkan; jurnal dicatat ke sub-akunnya.
const postable = (a) => !parentCodes.has(a.code);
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
