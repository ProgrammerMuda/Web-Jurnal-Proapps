// Riwayat migrasi, tampil begitu ada migrasi pertama. Sebelum itu halaman urutan yang terbuka (Guide.jsx).
import { Box, Button, Card, Group, Stack, Table, Text } from '@mantine/core';
import { useState } from 'react';
import { ArrowCounterClockwise, ArrowsLeftRight, Database, Plus } from '@/components/Icon.jsx';
import { FormModal, PageIntro } from '@/components/common.jsx';
import { DataTable, RowMenu, Section } from '@/pages/Pembelian/components.jsx';
import { toast } from '@/pages/Pembelian/usePb.js';
import { formatDate, formatDateTime } from '@/pages/Penjualan/utils.js';
import { statusOf } from './engine.js';
import { kindOf } from './kinds.js';
import { BatchModal, num, StatusPill } from './parts.jsx';
import { go } from './routes.js';
import { isNewSite } from '@/lib/site.js';
import { canApprove, canWork, emptySite, resetDemo, ROLES, sourceLabel } from './store.js';

// Yang bisa diproses sekaligus oleh peran ini: diajukan Finance, atau disetujui penyetujunya.
function Batches({ list, role }) {
  const [stage, setStage] = useState(null);
  const at = (s) => list.filter((m) => statusOf(list, m) === s);
  const groups = [
    ['siap', canWork(role), 'siap diajukan', 'Kirim ke Chief Finance dan Building Manager sekaligus.', 'Ajukan persetujuan'],
    ['cfo', canApprove(role, 'cfo'), 'menunggu persetujuan Chief Finance', 'Bisa disetujui sekaligus.', 'Tinjau'],
    ['bm', canApprove(role, 'bm'), 'menunggu persetujuan Building Manager', 'Setelah disetujui, datanya masuk ke Jurnal ProApps.', 'Tinjau'],
  ].map(([s, mine, ...rest]) => [s, mine ? at(s) : [], ...rest]).filter(([, items]) => items.length);
  return (
    <>
      {groups.map(([s, items, title, text, button]) => (
        <Card key={s} withBorder radius="lg" padding="lg" bg="primary.0" style={{ borderColor: 'var(--mantine-color-primary-3)' }}>
          <Group justify="space-between" gap="md">
            <Box style={{ minWidth: 0, flex: '1 1 260px' }}>
              <Text fz="md" fw={700} c="slate.9">{num(items.length)} migrasi {title}</Text>
              <Text fz="sm" c="slate.7">{text}</Text>
            </Box>
            <Button radius="md" size="sm" onClick={() => setStage(s)}>{button}</Button>
          </Group>
        </Card>
      ))}
      {stage && <BatchModal list={list} stage={stage} ids={at(stage).map((m) => m.id)} onClose={() => setStage(null)} />}
    </>
  );
}

function History({ list }) {
  return (
    <Section icon={Database} title="Riwayat migrasi" divided flush>
      <DataTable bare minWidth={960} head={[{ label: 'No. migrasi' }, { label: 'Jenis data' }, { label: 'Status' }, { label: 'Baris', align: 'right' }, { label: 'Dari aplikasi' }, { label: 'Tanggal pindah' }, { label: 'Dibuat' }, { label: '', w: 56 }]}>
        {[...list].reverse().map((m) => {
          const kind = kindOf(m.kind);
          const open = () => go({ name: 'detail', id: m.id });
          return (
            <Table.Tr key={m.id} style={{ cursor: 'pointer', whiteSpace: 'nowrap' }} tabIndex={0} onClick={open} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && open()}>
              <Table.Td><Text fz="sm" fw={700} c="slate.9">{m.no}</Text></Table.Td>
              <Table.Td><Text fz="sm">{kind.label}</Text></Table.Td>
              <Table.Td><StatusPill status={statusOf(list, m)} /></Table.Td>
              <Table.Td ta="right"><Text fz="sm">{num(m.data[kind.parts[0].id].rows.length)}</Text></Table.Td>
              <Table.Td><Text fz="sm">{sourceLabel(m)}</Text></Table.Td>
              <Table.Td><Text fz="sm">{formatDate(m.cutoff)}</Text></Table.Td>
              <Table.Td><Text fz="sm">{formatDateTime(m.createdAt)}</Text><Text fz={11} c="slate.6">{ROLES[m.by]}</Text></Table.Td>
              <Table.Td onClick={(e) => e.stopPropagation()}><RowMenu label={m.no} items={[{ label: 'Buka', onClick: open }]} /></Table.Td>
            </Table.Tr>
          );
        })}
      </DataTable>
    </Section>
  );
}

function DemoFooter() {
  const [open, setOpen] = useState(false);
  return (
    <Group justify="space-between">
      <Text fz="xs" c="slate.6">Setelah disetujui Building Manager, datanya masuk ke menu aslinya di browser ini.</Text>
      <Button variant="subtle" color="slate" size="xs" radius="md" leftSection={<ArrowCounterClockwise size={14} />} onClick={() => setOpen(true)}>{isNewSite ? 'Kosongkan site' : 'Hapus riwayat'}</Button>
      {open && (
        <FormModal opened onClose={() => setOpen(false)} title={isNewSite ? 'Kosongkan Site Baru?' : 'Hapus riwayat migrasi?'} icon={ArrowCounterClockwise} size={460} footer={<><Button variant="default" radius="md" size="sm" onClick={() => setOpen(false)}>Batal</Button><Button color="red" radius="md" size="sm" onClick={() => { setOpen(false); if (isNewSite) emptySite(); else if (resetDemo()) toast('Data yang sudah masuk ke menu lain tetap ada.', 'Riwayat dihapus'); }}>{isNewSite ? 'Kosongkan' : 'Hapus'}</Button></>}>
          <Text fz="sm" c="slate.8">{isNewSite ? 'Semua data di Site Baru dihapus, termasuk yang Anda isi sendiri di menu lain. Tidak bisa dikembalikan. Demo Site tidak ikut berubah.' : 'Semua migrasi di browser ini dihapus dari daftar, termasuk yang belum selesai. Data yang sudah masuk ke menu lain tetap ada.'}</Text>
        </FormModal>
      )}
    </Group>
  );
}

export default function Home({ list, role }) {
  return (
    <Stack gap="md">
      <PageIntro icon={ArrowsLeftRight} title="Migrasi Data" description="Unggah file lama, cocokkan datanya, lalu tunggu persetujuan Chief Finance dan Building Manager." actions={<><Button variant="default" radius="md" size="sm" onClick={() => go({ name: 'urutan' })}>Lihat urutan</Button>{canWork(role) && <Button radius="md" size="sm" leftSection={<Plus size={16} />} onClick={() => go({ name: 'baru' })}>Tambah migrasi</Button>}</>} />
      <Batches list={list} role={role} />
      <History list={list} />
      <DemoFooter />
    </Stack>
  );
}
