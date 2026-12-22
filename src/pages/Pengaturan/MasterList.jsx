// Kerangka halaman master di Pengaturan: daftar dengan cari dan saring, form di panel kanan, dan
// konfirmasi hapus. Dipakai Metode Pembayaran, Penomoran Dokumen, dan Tag Transaksi.
import { useState } from 'react';
import { ActionIcon, Box, Button, Card, Drawer, Group, Pagination, Select, Stack, Table, Text, TextInput } from '@mantine/core';
import { FormModal, PageIntro } from '@/components/common.jsx';
import { MagnifyingGlass, PencilSimple, Plus, Trash } from '@/components/Icon.jsx';
import { AddMenu } from '@/pages/Produk/components.jsx';
import { DataTable, EmptyState } from '@/pages/Pembelian/components.jsx';

const PER_PAGE = 10;

/** filters: [{ value, label, test }]; columns: [{ label, align, w, render }]; empty: { title, text, action }.
 *  Dengan onImport, tombol tambah jadi dropdown: isi satu atau impor Excel. */
export function MasterList({ icon, title, description, addLabel, onAdd, importLabel, onImport, addBlocked, searchHint, searchText, filters, items, noun, columns, empty, onEdit, onDelete }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const q = query.trim().toLowerCase();
  const test = filters.find((f) => f.value === filter)?.test ?? (() => true);
  const visible = items.filter((it) => test(it) && searchText(it).toLowerCase().includes(q));
  const pages = Math.max(1, Math.ceil(visible.length / PER_PAGE));
  const at = Math.min(page, pages);
  const shown = visible.slice((at - 1) * PER_PAGE, at * PER_PAGE);
  const change = (set) => (v) => {
    set(v);
    setPage(1);
  };

  return (
    <Stack p="lg" gap="lg" maw={1440} mx="auto">
      <PageIntro
        icon={icon}
        title={title}
        description={description}
        actions={
          onImport && !addBlocked
            ? <AddMenu addLabel={addLabel} importLabel={importLabel} onAdd={onAdd} onImport={onImport} width={240} />
            : <Button radius="md" leftSection={<Plus size={16} />} disabled={addBlocked} onClick={onAdd}>{addLabel}</Button>
        }
      />
      <Card withBorder radius="lg" padding={0} bg="white">
        <Group gap="sm" px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
          <TextInput
            radius="md"
            w={{ base: '100%', sm: 280 }}
            aria-label={searchHint}
            placeholder={searchHint}
            leftSection={<MagnifyingGlass size={16} />}
            value={query}
            onChange={(e) => change(setQuery)(e.currentTarget.value)}
          />
          <Select
            radius="md"
            w={{ base: '100%', sm: 190 }}
            aria-label={`Saring ${noun}`}
            allowDeselect={false}
            data={[{ value: 'all', label: 'Semua' }, ...filters.map(({ value, label }) => ({ value, label }))]}
            value={filter}
            onChange={change(setFilter)}
          />
        </Group>
        {!items.length ? (
          <EmptyState
            icon={icon}
            title={empty.title}
            text={empty.text}
            actions={<Button radius="md" leftSection={<Plus size={16} />} onClick={onAdd}>{empty.action}</Button>}
          />
        ) : (
          <>
            <DataTable
              bare
              minWidth={columns.length > 3 ? 880 : 520}
              head={[...columns, { label: 'Aksi', align: 'right', w: 110 }]}
              empty={!visible.length && <Text p="lg" size="sm" c="slate.6">Tidak ada {noun} yang cocok.</Text>}
            >
              {shown.map((it) => (
                <Table.Tr key={it.id}>
                  {columns.map((c) => <Table.Td key={c.label} ta={c.align}>{c.render(it)}</Table.Td>)}
                  <Table.Td>
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      <ActionIcon variant="subtle" color="primary" size={32} radius="md" aria-label={`Ubah ${searchText(it)}`} onClick={() => onEdit(it)}>
                        <PencilSimple size={16} />
                      </ActionIcon>
                      <ActionIcon variant="subtle" color="red" size={32} radius="md" aria-label={`Hapus ${searchText(it)}`} onClick={() => onDelete(it)}>
                        <Trash size={16} />
                      </ActionIcon>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </DataTable>
            <Group justify="space-between" px="lg" py="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
              <Text fz="xs" c="slate.6">
                Menampilkan {visible.length ? (at - 1) * PER_PAGE + 1 : 0} - {(at - 1) * PER_PAGE + shown.length} dari {visible.length} {noun}
              </Text>
              {pages > 1 && <Pagination size="sm" radius="md" total={pages} value={at} onChange={setPage} />}
            </Group>
          </>
        )}
      </Card>
    </Stack>
  );
}

/** Form di panel kanan. Judul dan tombol tetap di tempat; hanya isinya yang bergulir. */
export function EntryDrawer({ title, submitLabel, canSubmit, onSubmit, onClose, children }) {
  return (
    <Drawer
      opened
      onClose={onClose}
      position="right"
      size="min(620px, 100vw)"
      padding={0}
      title={<Text fw={700} fz="md" c="slate.9">{title}</Text>}
      styles={{
        content: { display: 'flex', flexDirection: 'column', overflow: 'hidden' },
        header: { flexShrink: 0, padding: 'var(--mantine-spacing-lg)', borderBottom: '1px solid var(--mantine-color-gray-3)' },
        body: { flex: 1, minHeight: 0 },
      }}
    >
      <form
        noValidate
        style={{ height: '100%', display: 'flex', flexDirection: 'column' }}
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmit) onSubmit();
        }}
      >
        <Box p="lg" style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          <Stack gap="md">{children}</Stack>
        </Box>
        <Group justify="flex-end" gap="sm" px="lg" py="md" style={{ flexShrink: 0, borderTop: '1px solid var(--mantine-color-gray-3)' }}>
          <Button variant="default" radius="md" onClick={onClose}>Batal</Button>
          <Button type="submit" radius="md" disabled={!canSubmit}>{submitLabel}</Button>
        </Group>
      </form>
    </Drawer>
  );
}

export function DeleteDialog({ title, onClose, onConfirm, children }) {
  return (
    <FormModal
      opened
      onClose={onClose}
      title={title}
      icon={Trash}
      size={460}
      footer={
        <>
          <Button variant="default" radius="md" data-autofocus onClick={onClose}>Batal</Button>
          <Button color="red" radius="md" onClick={onConfirm}>Hapus</Button>
        </>
      }
    >
      <Text size="sm" c="slate.7">{children}</Text>
    </FormModal>
  );
}

/** Kotak pratinjau di dalam form. */
export function Preview({ label, children }) {
  return (
    <Box p="sm" bg="slate.0" style={{ border: '1px solid var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)' }}>
      <Text fz="xs" fw={600} c="slate.7" mb={6}>{label}</Text>
      {children}
    </Box>
  );
}
