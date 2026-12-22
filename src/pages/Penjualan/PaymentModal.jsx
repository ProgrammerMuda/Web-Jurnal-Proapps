import {
  Alert,
  Box,
  Button,
  Checkbox,
  Select,
  SimpleGrid,
  TagsInput,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core';
import NumberField from '@/components/NumberField.jsx';
import { DropField } from '@/components/DropField.jsx';
import { useState } from 'react';
import { useData } from '@/lib/store.jsx';
import { paymentMethodsOf, savedTags } from '@/pages/Pengaturan/transactionMaster.js';
import { availableCredit, CREDIT_ACCOUNT } from './returns.js';
import { allocateCredit, oldestCreditFirst } from './payments.js';
import { ArrowCounterClockwise, Bank, CalendarBlank, Invoice, Tag } from '@/components/Icon.jsx';
import { blockedProps, Field, FormModal } from './components.jsx';
import {
  depositAccounts,
  lockedMessage,
  periodLocked,
  TODAY,
} from './data.js';
import { accountLabel, WITHHOLDING_TYPES, withholdingType } from './journal.js';
import { computeTotals, formatDate, rupiah, useCustomer } from './utils.js';

function PaymentForm({ sale, sourceReturn, onCancel, onSave }) {
  const { salesReturns, companySettings } = useData();
  const { total, balance, taxRows } = computeTotals(sale);
  // PPh yang sudah dipilih sebagai pajak per item sudah memotong faktur ini; kalau dipotong
  // lagi di pembayaran, PPh-nya tercatat dua kali.
  const invoicePph = taxRows.filter((t) => t.effect === 'deduct' && t.amount > 0);
  const customer = useCustomer(sale.customerId);
  const [account, setAccount] = useState(null);
  const [method, setMethod] = useState(null);
  // Hari ini, kecuali fakturnya sendiri bertanggal lebih maju — form tidak boleh
  // terbuka dalam keadaan sudah salah (B2).
  const [date, setDate] = useState(sale.date > TODAY ? sale.date : TODAY);
  // B3: saldo kredit dari retur bisa dipakai menutup tagihan, bukan hanya mengendap.
  const [fromCredit, setFromCredit] = useState(!!sourceReturn);
  const [returnId, setReturnId] = useState(sourceReturn?.id ?? null);
  const sources = salesReturns
    .filter((r) => r.customerId === sale.customerId && availableCredit(r) > 0 && r.date <= TODAY)
    .sort(oldestCreditFirst);
  const selected = sources.find((r) => r.id === returnId);
  const availableOnDate = sources.filter((r) => r.date <= date);
  const credit = returnId
    ? selected
      ? availableCredit(selected)
      : 0
    : availableOnDate.reduce((sum, r) => sum + availableCredit(r), 0);
  const maksimal = Math.min(balance, credit);
  const [amount, setAmount] = useState(fromCredit ? maksimal : balance);
  const allocations = fromCredit
    ? allocateCredit(sources, sale.customerId, amount, date, returnId)
    : [];
  const [memo, setMemo] = useState(`Pembayaran faktur ${sale.number}`);
  const [proofs, setProofs] = useState([]);
  const [tags, setTags] = useState([]);
  // #25: jenis potongan yang dipakai pelanggan saat membayar; tarif dan akunnya ikut.
  const [withholding, setWithholding] = useState('none');
  const [submitted, setSubmitted] = useState(false);

  const amountError =
    !amount || amount <= 0
      ? 'Jumlah pembayaran wajib diisi'
      : amount > balance
        ? `Melebihi sisa tagihan (${rupiah(balance)})`
        : fromCredit && amount > credit
          ? `Melebihi saldo kredit pelanggan (${rupiah(credit)})`
          : null;
  // B2: pembayaran tidak boleh mendahului fakturnya — uangnya belum ditagih saat itu.
  const dateError =
    (!date && 'Tanggal wajib diisi') ||
    (date < sale.date && `Tidak boleh sebelum tanggal faktur (${formatDate(sale.date)})`) ||
    (fromCredit && date > TODAY && 'Tanggal penggunaan kredit tidak boleh setelah hari ini') ||
    (fromCredit &&
      selected &&
      date < selected.date &&
      'Kredit tersedia mulai ' + formatDate(selected.date)) ||
    (periodLocked(date) && lockedMessage(date)) ||
    null;
  const errors = {
    // Pemakaian kredit tidak menyentuh kas, jadi akun setor dan cara bayarnya kosong.
    account: !fromCredit && !account && 'Akun setor wajib dipilih',
    method: !fromCredit && !method && 'Cara pembayaran wajib dipilih',
    date: dateError,
    amount: amountError,
    credit: fromCredit && !allocations.length && 'Periksa saldo dan tanggal retur.',
  };

  // Metode yang punya akun default ikut mengisi akun setornya.
  const methods = paymentMethodsOf(companySettings);
  const pickMethod = (name) => {
    setMethod(name);
    const target = methods.find((m) => m.name === name)?.account;
    if (depositAccounts.some((a) => a.value === target)) setAccount(target);
  };

  const submit = () => {
    setSubmitted(true);
    if (Object.values(errors).some(Boolean)) return;
    onSave(
      fromCredit
        ? {
            account: null,
            method: 'Kredit pelanggan',
            date,
            amount,
            memo,
            proofs: [],
            tags,
            withholdingType: 'none',
            fromCredit: true,
          }
        : {
            account,
            method,
            date,
            amount,
            memo,
            proofs,
            tags,
            withholdingType: invoicePph.length ? 'none' : withholding,
          },
      fromCredit ? returnId : null,
    );
  };

  // Kelebihan bayar ditampilkan seketika (tidak menunggu tombol ditekan) karena
  // angkanya sudah pasti salah saat itu juga — beda dengan kolom yang belum diisi.
  const pph = withholdingType(invoicePph.length ? 'none' : withholding);
  const potongan = pph.rate ? Math.round(amount * pph.rate) : 0;

  // Kelebihan bayar dan periode tertutup ditandai seketika: dua-duanya sudah pasti
  // salah saat itu juga, beda dengan kolom yang memang belum sempat diisi.
  const err = (k) =>
    (k === 'amount' && amountError) ||
    (k === 'date' && date && dateError) ||
    (submitted && errors[k]);
  const blocked = Object.values(errors).find(Boolean) ?? null;

  return (
    <FormModal
      opened
      onClose={onCancel}
      size={560}
      icon={Invoice}
      title="Catat Pembayaran Faktur"
      subtitle={
        fromCredit
          ? 'Pembayaran dengan kredit pelanggan'
          : `Penerimaan pembayaran untuk ${sale.number}`
      }
      footer={
        <>
          <Button variant="default" radius="md" onClick={onCancel}>
            {sourceReturn ? 'Kembali' : 'Batal'}
          </Button>
          <Tooltip label={blocked} disabled={!blocked} withArrow fz="xs" position="top">
            <Button
              radius="md"
              onClick={submit}
              {...blockedProps(blocked, () => setSubmitted(true))}
            >
              Simpan Pembayaran
            </Button>
          </Tooltip>
        </>
      }
    >
      <Box
        p="sm"
        bg="slate.0"
        style={{
          border: '1px solid var(--mantine-color-gray-3)',
          borderRadius: 'var(--mantine-radius-md)',
        }}
      >
        <SimpleGrid cols={2} spacing="sm" verticalSpacing="xs">
          <Field label="Nomor Faktur">{sale.number}</Field>
          <Field label="Pelanggan">{customer?.name}</Field>
          <Field label="Total Nilai Faktur">{rupiah(total)}</Field>
          <Field label="Sisa Tagihan" valueProps={{ c: 'red.8' }}>
            {rupiah(balance)}
          </Field>
        </SimpleGrid>
      </Box>

      {!sourceReturn && (sources.length > 0 || fromCredit) && (
        <Checkbox
          radius="sm"
          checked={fromCredit}
          onChange={(e) => {
            const on = e.currentTarget.checked;
            setFromCredit(on);
            setAmount(on ? maksimal : balance);
          }}
          label={
            <Box>
              <Text fz="sm" fw={600} c="slate.9">
                Gunakan kredit pelanggan
              </Text>
              {!fromCredit && (
                <Text fz={11} c="slate.6">
                  Tersedia {rupiah(sources.reduce((sum, r) => sum + availableCredit(r), 0))}
                </Text>
              )}
            </Box>
          }
        />
      )}

      {fromCredit && (
        <>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
            <Field label="Sumber pembayaran">Kredit pelanggan</Field>
            <Field label="Akun kredit">{accountLabel(CREDIT_ACCOUNT)}</Field>
            {sourceReturn || sources.length === 1 ? (
              <Field label="Referensi retur">
                {selected?.number ?? sourceReturn?.number ?? sources[0]?.number}
              </Field>
            ) : (
              <Select
                label="Referensi retur"
                value={returnId ?? 'fifo'}
                allowDeselect={false}
                data={[
                  { value: 'fifo', label: 'Otomatis (terlama dulu)' },
                  ...sources.map((r) => ({ value: r.id, label: r.number })),
                ]}
                onChange={(id) => {
                  const next = sources.find((r) => r.id === id);
                  setReturnId(next?.id ?? null);
                  setAmount(
                    Math.min(
                      balance,
                      next
                        ? availableCredit(next)
                        : availableOnDate.reduce((sum, r) => sum + availableCredit(r), 0),
                    ),
                  );
                }}
              />
            )}
            <Field label="Saldo kredit tersedia">{rupiah(credit)}</Field>
          </SimpleGrid>
          {!returnId &&
            sources.length > 1 &&
            allocations.map((a) => (
              <Text size="xs" c="slate.7" key={a.returnId}>
                {sources.find((r) => r.id === a.returnId).number} · {rupiah(a.amount)}
              </Text>
            ))}
          <Alert
            variant="light"
            color="blue"
            radius="md"
            icon={<ArrowCounterClockwise size={16} />}
          >
            <Text fz="xs">
              Pembayaran ini mengurangi kredit pelanggan dan piutang usaha. Saldo kas dan bank tetap
              sama.
            </Text>
          </Alert>
        </>
      )}

      {!fromCredit && (
        <Select
          label="Setor ke Akun (Kas & Bank)"
          placeholder="Pilih rekening bank atau kas penerima..."
          withAsterisk
          radius="md"
          searchable
          data={depositAccounts}
          value={account}
          onChange={setAccount}
          leftSection={<Bank size={14} />}
          error={err('account')}
        />
      )}

      <SimpleGrid cols={fromCredit ? 1 : 2} spacing="sm">
        {!fromCredit && (
          <Select
            label="Cara Pembayaran"
            placeholder="Pilih metode transfer/va..."
            withAsterisk
            radius="md"
            data={methods.map((m) => m.name)}
            value={method}
            onChange={pickMethod}
            nothingFoundMessage="Belum ada metode pembayaran"
            error={err('method')}
          />
        )}
        <TextInput
          type="date"
          label="Tanggal Pembayaran"
          withAsterisk
          radius="md"
          value={date}
          min={fromCredit && selected?.date > sale.date ? selected.date : sale.date}
          max={fromCredit ? TODAY : undefined}
          onChange={(e) => setDate(e.currentTarget.value)}
          leftSection={<CalendarBlank size={14} />}
          error={err('date')}
        />
      </SimpleGrid>

      <NumberField
        money
        label="Jumlah Pembayaran"
        description={fromCredit ? 'Maksimal ' + rupiah(maksimal) : 'Dapat dicicil/dibayar sebagian'}
        withAsterisk
        radius="md"
        prefix="Rp "
        value={amount}
        onChange={(v) => setAmount(Number(v) || 0)}
        error={err('amount')}
      />
      {fromCredit && !blocked && (
        <SimpleGrid cols={2} bg="slate.0" p="sm">
          <Field label="Sisa tagihan setelah pembayaran">{rupiah(balance - amount)}</Field>
          <Field label="Sisa kredit setelah pembayaran">{rupiah(credit - amount)}</Field>
        </SimpleGrid>
      )}

      {/* #25: potongan pajak dicatat saat pembayaran, karena di situlah pelanggan
          memotongnya. Tarif dan akunnya mengikuti jenis yang dipilih. */}
      {!fromCredit && invoicePph.length > 0 && (
        <Text size="sm" c="slate.7">
          {invoicePph.map((t) => t.label).join(', ')} sudah dipotong di faktur, jadi tidak perlu
          dipotong lagi saat pembayaran.
        </Text>
      )}
      {!fromCredit && !invoicePph.length && (
        <Select
          label="Potongan pajak oleh pelanggan"
          description={
            pph.rate
              ? `${rupiah(potongan)} dipotong · masuk ${accountLabel(pph.account)}`
              : 'Pilih bila pelanggan memotong PPh saat membayar'
          }
          radius="md"
          allowDeselect={false}
          data={WITHHOLDING_TYPES.map((t) => ({ value: t.value, label: t.label }))}
          value={withholding}
          onChange={setWithholding}
        />
      )}

      {/* Tag transaksi: boleh pilih dari saran atau ketik tag baru lalu Enter. */}
      <TagsInput
        label="Tag"
        description="Untuk mengelompokkan pembayaran di laporan"
        placeholder={tags.length ? '' : 'Pilih tag atau ketik baru...'}
        radius="md"
        clearable
        data={savedTags(companySettings).map((t) => t.name)}
        value={tags}
        onChange={setTags}
        leftSection={<Tag size={14} />}
      />

      {/* Bukti transfer: komponen unggah yang sama dengan modul Pembelian. */}
      {!fromCredit && (
        <DropField
          label="Bukti pembayaran"
          multiple
          value={proofs}
          onChange={setProofs}
          accept=".pdf,image/*"
          hint="Bukti transfer: PDF atau gambar"
        />
      )}

      <Textarea
        label="Catatan / Memo"
        radius="md"
        autosize
        minRows={2}
        value={memo}
        onChange={(e) => setMemo(e.currentTarget.value)}
      />
    </FormModal>
  );
}

// key: form di-reset setiap kali dibuka untuk faktur lain.
export default function PaymentModal({ sale, sourceReturn, onClose, onSave }) {
  if (!sale) return null;
  return (
    <PaymentForm
      key={sale.id}
      sale={sale}
      sourceReturn={sourceReturn}
      onCancel={onClose}
      onSave={onSave}
    />
  );
}
