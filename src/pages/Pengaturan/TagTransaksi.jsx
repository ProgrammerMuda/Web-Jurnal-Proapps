// Pengaturan → Transaksi & Dokumen → Tag Transaksi. Tag yang diketik langsung di dokumen ikut tampil
// di sini. Mengganti nama atau menghapus tag ikut memperbarui dokumen yang memakainya.
import { useState } from 'react';
import { ColorSwatch, Group, Text, TextInput, UnstyledButton } from '@mantine/core';
import { Check, Tag } from '@/components/Icon.jsx';
import { useData } from '@/lib/store.jsx';
import { TagBadge } from '@/pages/Pembelian/TagField.jsx';
import { toast } from '@/pages/Pembelian/usePb.js';
import { DeleteDialog, EntryModal, MasterList, Preview } from './MasterList.jsx';
import { DEFAULT_COLOR, replaceTag, sameName, savedTags, TAG_COLORS, tagList } from './transactionMaster.js';

const usageOf = (t) => [t.used && `${t.used} transaksi`, t.products && `${t.products} produk`].filter(Boolean).join(' dan ');

const blank = { name: '', color: DEFAULT_COLOR };

function TagForm({ initial, tags, onClose, onSave }) {
  const [form, setForm] = useState(initial);
  const name = form.name.trim();
  // Koma memisahkan tag saat diketik di dokumen, jadi tidak bisa menjadi bagian dari namanya.
  const nameError = name.includes(',')
    ? 'Nama tag tidak boleh memakai koma.'
    : tags.some((t) => t.id !== initial.id && sameName(t.name, name)) && 'Tag ini sudah ada.';
  return (
    <EntryModal
      icon={Tag}
      subtitle="Nama dan warna label"
      title={initial.id ? 'Ubah tag transaksi' : 'Tambah tag transaksi'}
      submitLabel="Simpan tag"
      canSubmit={!!name && !nameError}
      onSubmit={() => onSave({ ...form, name })}
      onClose={onClose}
    >
      <TextInput
        data-autofocus
        label="Nama Tag"
        withAsterisk
        radius="md"
        maxLength={40}
        placeholder="Contoh: Monthly, Project Alpha, Cabang Bali..."
        value={form.name}
        onChange={(e) => setForm({ ...form, name: e.currentTarget.value })}
        error={name && nameError}
      />
      <div role="radiogroup" aria-label="Pilihan warna label">
        <Text fz="sm" fw={500} mb={6}>Pilihan Warna Label</Text>
        <Group gap="xs">
          {TAG_COLORS.map((c) => (
            <UnstyledButton key={c.value} type="button" role="radio" aria-checked={form.color === c.value} aria-label={c.label} title={c.label} onClick={() => setForm({ ...form, color: c.value })}>
              <ColorSwatch color={c.value} size={32}>{form.color === c.value && <Check size={16} color="white" />}</ColorSwatch>
            </UnstyledButton>
          ))}
        </Group>
      </div>
      <Preview label="Pratinjau badge">
        <TagBadge name={name || 'Contoh tag'} color={form.color} size="sm" />
      </Preview>
    </EntryModal>
  );
}

export default function TagTransaksi() {
  const data = useData();
  const tags = tagList(data);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const write = (fn) => data.setCompanySettings((s) => ({ ...s, tags: fn(savedTags(s)) }));

  const save = ({ id, name, color }) => {
    const isSaved = (list) => list.some((t) => t.id === id);
    if (id && name !== editing.name) replaceTag(data, editing.name, name);
    write((list) => (isSaved(list) ? list.map((t) => (t.id === id ? { id, name, color } : t)) : [...list, { id: crypto.randomUUID(), name, color }]));
    setEditing(null);
    toast(`Tag ${name} ${id ? 'diperbarui' : 'ditambahkan'}.`);
  };
  const remove = () => {
    if (usageOf(deleting)) replaceTag(data, deleting.name, null);
    write((list) => list.filter((t) => t.id !== deleting.id));
    toast(`Tag ${deleting.name} dihapus.`);
    setDeleting(null);
  };

  return (
    <>
      <MasterList
        icon={Tag}
        title="Tag Transaksi"
        description="Kelola label untuk mengelompokkan transaksi lintas modul: pembayaran penjualan, faktur pembelian, biaya, dan jurnal. Dipakai juga untuk mengelompokkan produk."
        addLabel="Tambah Tag Baru"
        onAdd={() => setEditing(blank)}
        searchHint="Cari nama tag..."
        searchText={(t) => t.name}
        filters={[
          { value: 'default', label: 'Warna default', test: (t) => t.color === DEFAULT_COLOR },
          { value: 'other', label: 'Warna lain', test: (t) => t.color !== DEFAULT_COLOR },
        ]}
        items={tags}
        noun="tag"
        empty={{ title: 'Belum ada tag', text: 'Buat tag untuk mengelompokkan transaksi, misalnya per proyek, lantai, atau unit usaha.', action: 'Tambah Tag' }}
        columns={[
          { label: 'Nama Tag', render: (t) => <Group gap="xs" wrap="nowrap"><ColorSwatch color={t.color} size={14} withShadow={false} /><Text fz="sm" fw={600} c="slate.9">{t.name}</Text></Group> },
          { label: 'Tampilan Badge', render: (t) => <TagBadge name={t.name} color={t.color} size="sm" /> },
          { label: 'Dipakai', render: (t) => <Text fz="sm" c={usageOf(t) ? 'slate.9' : 'slate.6'}>{usageOf(t) || 'Belum dipakai'}</Text> },
        ]}
        onEdit={({ id, name, color }) => setEditing({ id, name, color })}
        onDelete={setDeleting}
      />
      {editing && <TagForm initial={editing} tags={tags} onClose={() => setEditing(null)} onSave={save} />}
      {deleting && (
        <DeleteDialog title="Hapus tag?" onClose={() => setDeleting(null)} onConfirm={remove}>
          <strong>{deleting.name}</strong> akan dihapus
          {usageOf(deleting) ? ` dan dilepas dari ${usageOf(deleting)} yang memakainya. Datanya tidak ikut terhapus.` : ' dari daftar tag.'}
        </DeleteDialog>
      )}
    </>
  );
}
