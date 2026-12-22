// Pengaturan → Transaksi & Dokumen → Metode Pembayaran. Pilihan "Cara Pembayaran" saat mencatat
// pembayaran faktur penjualan diambil dari sini.
import { useState } from 'react';
import { Badge, Select, SimpleGrid, Text, TextInput } from '@mantine/core';
import { Bank, CreditCard } from '@/components/Icon.jsx';
import NumberField from '@/components/NumberField.jsx';
import { useData } from '@/lib/store.jsx';
import { accounts, fromAccounts } from '@/pages/DaftarAkun/accounts.js';
import { toast } from '@/pages/Pembelian/usePb.js';
import { depositAccounts, isPostable } from '@/pages/Penjualan/data.js';
import { rupiah } from '@/pages/Penjualan/utils.js';
import ImportModal from '@/components/ImportModal.jsx';
import { methodImport } from './settingsImport.js';
import { DeleteDialog, EntryModal, MasterList } from './MasterList.jsx';
import { CREDIT_METHOD, MAX_FEE, methodUsage, paymentMethodsOf, renameMethod, sameName } from './transactionMaster.js';

const blank = { name: '', account: null, fee: 0, feeAccount: null };
const feeAccounts = fromAccounts(() =>
  accounts.filter((a) => a.category.startsWith('Beban') && isPostable(a)).map((a) => ({ value: a.code, label: `${a.code} - ${a.name}` })));
const accountText = (code) => {
  const a = accounts.find((x) => x.code === code);
  return a ? `${a.code} - ${a.name}` : code;
};

function MethodForm({ initial, methods, onClose, onSave }) {
  const [form, setForm] = useState(initial);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const name = form.name.trim();
  const nameError = sameName(name, CREDIT_METHOD)
    ? 'Nama ini dipakai untuk pembayaran dari saldo kredit.'
    : methods.some((m) => m.id !== initial.id && sameName(m.name, name)) && 'Metode ini sudah ada.';
  // NumberField bisa mengirim teks ("2500.00") selama pengguna masih mengetik.
  const fee = form.fee === '' ? NaN : Number(form.fee);
  const feeValid = fee >= 0 && fee <= MAX_FEE;
  return (
    <EntryModal
      icon={CreditCard}
      subtitle="Akun setor dan biaya admin"
      title={initial.id ? 'Ubah metode pembayaran' : 'Tambah metode pembayaran'}
      submitLabel="Simpan metode"
      canSubmit={!!name && !nameError && feeValid}
      onSubmit={() => onSave({ ...form, name, fee })}
      onClose={onClose}
    >
      <TextInput
        data-autofocus
        label="Nama Metode Pembayaran"
        withAsterisk
        radius="md"
        maxLength={60}
        placeholder="Contoh: Midtrans, BCA Virtual Account, Tunai, Bank Mandiri..."
        value={form.name}
        onChange={(e) => set({ name: e.currentTarget.value })}
        error={name && nameError}
      />
      <Select
        label="Akun Kas & Bank Default"
        description="Opsional. Otomatis mengisi akun setor saat mencatat pembayaran penjualan."
        inputWrapperOrder={['label', 'input', 'description', 'error']}
        radius="md"
        searchable
        clearable
        placeholder="Pilih rekening atau akun kas penampung..."
        nothingFoundMessage="Akun tidak ditemukan"
        leftSection={<Bank size={14} />}
        data={depositAccounts}
        value={form.account}
        onChange={(v) => set({ account: v })}
      />
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <NumberField
          money
          label="Biaya Admin Transaksi"
          description="Isi 0 jika bebas biaya."
          inputWrapperOrder={['label', 'input', 'description', 'error']}
          withAsterisk
          radius="md"
          prefix="Rp "
          min={0}
          value={form.fee}
          onChange={(v) => set({ fee: v })}
          error={!feeValid && (form.fee === '' ? 'Biaya admin wajib diisi. Isi 0 jika bebas biaya.' : `Isi antara Rp 0 dan ${rupiah(MAX_FEE)}.`)}
        />
        <Select
          label="Akun Beban Biaya Admin"
          description="Opsional. Akun untuk beban biaya admin bank."
          inputWrapperOrder={['label', 'input', 'description', 'error']}
          radius="md"
          searchable
          clearable
          placeholder="Pilih akun beban..."
          nothingFoundMessage="Akun tidak ditemukan"
          data={feeAccounts}
          value={form.feeAccount}
          onChange={(v) => set({ feeAccount: v })}
        />
      </SimpleGrid>
    </EntryModal>
  );
}

export default function MetodePembayaran() {
  const { companySettings, setCompanySettings, sales, setSales } = useData();
  const methods = paymentMethodsOf(companySettings);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [importSpec, setImportSpec] = useState(null);
  const write = (fn) => setCompanySettings((s) => ({ ...s, paymentMethods: fn(paymentMethodsOf(s)) }));

  const save = (m) => {
    if (m.id) {
      if (m.name !== editing.name) renameMethod(setSales, editing.name, m.name);
      write((list) => list.map((x) => (x.id === m.id ? m : x)));
    } else write((list) => [...list, { ...m, id: crypto.randomUUID() }]);
    setEditing(null);
    toast(`Metode ${m.name} ${m.id ? 'diperbarui' : 'ditambahkan'}.`);
  };
  const saveImport = (records) => {
    write((list) => [...list, ...records]);
    setImportSpec(null);
    toast(`${records.length} metode pembayaran ditambahkan.`);
  };
  const remove = () => {
    write((list) => list.filter((x) => x.id !== deleting.id));
    toast(`Metode ${deleting.name} dihapus.`);
    setDeleting(null);
  };
  const used = deleting ? methodUsage(sales, deleting.name) : 0;

  return (
    <>
      <MasterList
        icon={CreditCard}
        title="Metode Pembayaran"
        description="Atur pilihan cara pembayaran seperti transfer bank, virtual account, Midtrans, atau tunai, beserta akun kas default dan akun beban biaya adminnya."
        addLabel="Tambah Metode Baru"
        onAdd={() => setEditing(blank)}
        importLabel="Impor Metode Pembayaran"
        onImport={() => setImportSpec(methodImport({ methods, depositAccounts, feeAccounts }))}
        searchHint="Cari metode pembayaran..."
        searchText={(m) => m.name}
        filters={[
          { value: 'fee', label: 'Dengan biaya', test: (m) => m.fee > 0 },
          { value: 'free', label: 'Tanpa biaya', test: (m) => !m.fee },
        ]}
        items={methods}
        noun="metode pembayaran"
        empty={{ title: 'Belum ada metode pembayaran', text: 'Tambahkan minimal satu metode supaya pembayaran faktur penjualan bisa dicatat.', action: 'Tambah Metode Pembayaran' }}
        columns={[
          { label: 'Nama Metode Pembayaran', render: (m) => <Text fz="sm" fw={600} c="slate.9">{m.name}</Text> },
          { label: 'Akun Kas & Bank Default', render: (m) => <Text fz="sm" c={m.account ? 'slate.9' : 'slate.6'}>{m.account ? accountText(m.account) : 'Belum diatur'}</Text> },
          { label: 'Biaya Admin', render: (m) => (m.fee > 0 ? <Text fz="sm" fw={600} c="slate.9">{rupiah(m.fee)}</Text> : <Badge size="sm" radius="sm" variant="light" color="gray" c="slate.7" tt="none">Gratis</Badge>) },
          { label: 'Akun Beban Admin', render: (m) => <Text fz="sm" c={m.feeAccount ? 'slate.9' : 'slate.6'}>{m.feeAccount ? accountText(m.feeAccount) : 'Tidak ada'}</Text> },
        ]}
        onEdit={setEditing}
        onDelete={setDeleting}
      />
      {importSpec && <ImportModal spec={importSpec} onClose={() => setImportSpec(null)} onSave={saveImport} />}
      {editing && <MethodForm initial={editing} methods={methods} onClose={() => setEditing(null)} onSave={save} />}
      {deleting && (
        <DeleteDialog title="Hapus metode pembayaran?" onClose={() => setDeleting(null)} onConfirm={remove}>
          <strong>{deleting.name}</strong> tidak akan muncul lagi saat mencatat pembayaran.
          {used > 0 && ` ${used} pembayaran yang sudah memakainya tidak berubah.`}
        </DeleteDialog>
      )}
    </>
  );
}
