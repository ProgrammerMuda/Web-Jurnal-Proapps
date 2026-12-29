// Pengaturan → Transaksi & Dokumen → Penomoran Dokumen. Aturan nomornya ada di lib/documentNumber.js.
import { useState } from 'react';
import { Badge, Select, SimpleGrid, Switch, Text, TextInput } from '@mantine/core';
import { Hash } from '@/components/Icon.jsx';
import NumberField from '@/components/NumberField.jsx';
import { DOC_TYPES, docType, nextFromFormat, previewNumber } from '@/lib/documentNumber.js';
import { useData } from '@/lib/store.jsx';
import { toast } from '@/pages/Pembelian/usePb.js';
import ImportModal from '@/components/ImportModal.jsx';
import { numberImport } from './settingsImport.js';
import { DeleteDialog, EntryModal, MasterList, Preview } from './MasterList.jsx';

const blank = { type: null, prefix: '', suffix: '', start: 1, active: true };
const MAX_START = 99_999_999;

// Dokumen yang nomornya dihitung untuk tiap jenis.
const docsOf = (d, type) =>
  ({
    invoice: d.sales, journal: d.journals, quote: d.quotes, order: d.orders, salesReturn: d.salesReturns,
    FPPBJ: d.pb.fppbj, PO: d.pb.pos, SPK: d.pb.pos, FPB: d.pb.receipts, BAPP: d.pb.receipts,
    FKT: d.pb.invoices, PR: d.pb.prs, PV: d.pb.vouchers, RTR: d.pb.returns,
    stockTransfer: d.stockTransfers, stockOpname: d.stockOpnames, stockOpening: d.stockOpenings,
  })[type] ?? [];

function FormatForm({ initial, formats, data, onClose, onSave }) {
  const [form, setForm] = useState(initial);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const others = formats.filter((f) => f.id !== initial.id);
  const prefix = form.prefix.trim();
  const suffix = form.suffix.trim();
  const types = DOC_TYPES.map((g) => ({
    group: g.group,
    items: g.items.map((t) => ({ value: t.value, label: t.label, disabled: others.some((f) => f.type === t.value) })),
  }));
  const clash = prefix && others.find((f) => f.prefix === prefix && f.suffix === suffix);
  // NumberField bisa mengirim teks selama pengguna masih mengetik.
  const start = Number(form.start);
  const startValid = Number.isInteger(start) && start >= 1 && start <= MAX_START;
  const next = { ...form, prefix, suffix, start };
  const number = startValid ? (form.type && prefix ? nextFromFormat(next, docsOf(data, form.type)) : previewNumber(next, start)) : '—';
  const continued = startValid && form.type && prefix && number !== previewNumber(next, start);
  return (
    <EntryModal
      icon={Hash}
      subtitle="Awalan, akhiran, dan nomor awal"
      title={initial.id ? 'Ubah format penomoran' : 'Tambah format penomoran'}
      submitLabel="Simpan format"
      canSubmit={!!form.type && !!prefix && !clash && startValid}
      onSubmit={() => onSave(next)}
      onClose={onClose}
    >
      <Select
        label="Jenis dokumen"
        description="Jenis yang sudah punya format tidak bisa dipilih lagi."
        inputWrapperOrder={['label', 'input', 'description', 'error']}
        withAsterisk
        radius="md"
        searchable
        allowDeselect={false}
        placeholder="Pilih jenis dokumen"
        nothingFoundMessage="Jenis dokumen tidak ditemukan"
        data={types}
        value={form.type}
        onChange={(v) => set({ type: v })}
      />
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput
          label="Prefix (Awalan)"
          withAsterisk
          radius="md"
          maxLength={30}
          placeholder={`Contoh: ${docType(form.type)?.hint ?? 'PRO/INV/'}`}
          value={form.prefix}
          onChange={(e) => set({ prefix: e.currentTarget.value })}
          error={clash && `Awalan dan akhiran ini sudah dipakai ${docType(clash.type)?.label}.`}
        />
        <TextInput label="Suffix (Akhiran)" radius="md" maxLength={20} placeholder="Opsional" value={form.suffix} onChange={(e) => set({ suffix: e.currentTarget.value })} />
      </SimpleGrid>
      <NumberField
        label="Nomor Awal"
        withAsterisk
        radius="md"
        min={1}
        allowDecimal={false}
        allowNegative={false}
        value={form.start}
        onChange={(v) => set({ start: v })}
        error={!startValid && `Isi bilangan bulat antara 1 dan ${MAX_START.toLocaleString('id-ID')}.`}
      />
      <Switch label="Format aktif" description="Jika dimatikan, dokumen baru kembali memakai pola nomor bawaan." checked={form.active} onChange={(e) => set({ active: e.currentTarget.checked })} />
      <Preview label="Pratinjau nomor berikutnya">
        <Text fz="md" fw={700} c="primary.9" ff="monospace" style={{ overflowWrap: 'anywhere' }}>{number}</Text>
        <Text fz="xs" c="slate.6" mt={4}>
          {continued ? 'Melanjutkan nomor terakhir yang sudah dipakai. ' : ''}
          Terdiri dari awalan, nomor urut 5 digit, lalu akhiran. Nomor urut terus naik dan tidak mengulang tiap bulan.
        </Text>
      </Preview>
    </EntryModal>
  );
}

export default function PenomoranDokumen() {
  const data = useData();
  const formats = data.companySettings.numberFormats ?? [];
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [importSpec, setImportSpec] = useState(null);
  const write = (fn) => data.setCompanySettings((s) => ({ ...s, numberFormats: fn(s.numberFormats ?? []) }));
  const label = (f) => docType(f.type)?.label ?? f.type;

  const save = (f) => {
    write((list) => (f.id ? list.map((x) => (x.id === f.id ? f : x)) : [...list, { ...f, id: crypto.randomUUID() }]));
    setEditing(null);
    toast(`Format nomor ${label(f)} ${f.id ? 'diperbarui' : 'ditambahkan'}.`);
  };
  const saveImport = (records) => {
    write((list) => [...list, ...records]);
    setImportSpec(null);
    toast(`${records.length} format penomoran ditambahkan.`);
  };
  const remove = () => {
    write((list) => list.filter((x) => x.id !== deleting.id));
    toast(`Format nomor ${label(deleting)} dihapus.`);
    setDeleting(null);
  };

  return (
    <>
      <MasterList
        icon={Hash}
        title="Penomoran Dokumen"
        description="Atur awalan, akhiran, dan nomor awal penomoran otomatis untuk setiap jenis dokumen, seperti faktur penjualan, pembelian, persediaan, dan jurnal."
        addLabel="Tambah Format Baru"
        addBlocked={formats.length >= DOC_TYPES.flatMap((g) => g.items).length}
        onAdd={() => setEditing(blank)}
        importLabel="Impor Format Penomoran"
        onImport={() => setImportSpec(numberImport({ formats, maxStart: MAX_START, nextNumber: (f) => nextFromFormat(f, docsOf(data, f.type)) }))}
        searchHint="Cari jenis atau prefix..."
        searchText={(f) => `${label(f)} ${f.prefix}`}
        filters={[
          { value: 'on', label: 'Aktif', test: (f) => f.active },
          { value: 'off', label: 'Nonaktif', test: (f) => !f.active },
        ]}
        items={formats}
        noun="format"
        empty={{ title: 'Belum ada format penomoran', text: 'Semua dokumen masih memakai pola nomor bawaan, misalnya PRO/INV/202611/00001. Tambahkan format untuk jenis dokumen yang ingin Anda atur sendiri.', action: 'Tambah Format Penomoran' }}
        columns={[
          { label: 'Jenis Dokumen', render: (f) => <Text fz="sm" fw={600} c="slate.9">{label(f)}</Text> },
          { label: 'Prefix', render: (f) => f.prefix },
          { label: 'Suffix', render: (f) => f.suffix || '—' },
          { label: 'Nomor Awal', align: 'right', render: (f) => f.start },
          { label: 'Nomor Berikutnya', render: (f) => <Text fz="sm" fw={600} c="primary.9" ff="monospace">{nextFromFormat(f, docsOf(data, f.type))}</Text> },
          { label: 'Status', render: (f) => <Badge variant="light" color={f.active ? 'green' : 'gray'} tt="none">{f.active ? 'Aktif' : 'Nonaktif'}</Badge> },
        ]}
        onEdit={setEditing}
        onDelete={setDeleting}
      />
      {importSpec && <ImportModal spec={importSpec} onClose={() => setImportSpec(null)} onSave={saveImport} />}
      {editing && <FormatForm initial={editing} formats={formats} data={data} onClose={() => setEditing(null)} onSave={save} />}
      {deleting && (
        <DeleteDialog title="Hapus format penomoran?" onClose={() => setDeleting(null)} onConfirm={remove}>
          <strong>{label(deleting)}</strong> yang baru akan kembali memakai pola nomor bawaan. Nomor dokumen yang sudah ada tidak berubah.
        </DeleteDialog>
      )}
    </>
  );
}
