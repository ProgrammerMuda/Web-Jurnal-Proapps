// Arsip Data Lama: dokumen lama yang hanya bisa dilihat. Muncul setelah migrasinya aktif.
import { Box, Card, Group, SegmentedControl, Select, Stack, Table, Text } from '@mantine/core';
import { useState } from 'react';
import { Archive, Eye } from '@/components/Icon.jsx';
import { useData } from '@/lib/store.jsx';
import { FormModal, PageIntro } from '@/components/common.jsx';
import { DataTable, EmptyState, ListShell, RowMenu } from '@/pages/Pembelian/components.jsx';
import { formatDate, rupiah } from '@/pages/Penjualan/utils.js';
import { isBill } from './engine.js';
import { setMaster } from './master.js';
import { num, Pill } from './parts.jsx';
import { archiveOf, useMigrasi } from './store.js';

function InvoiceModal({ i, onClose }) {
  const bill = isBill(i.kind);
  return (
    <FormModal opened onClose={onClose} title={i.number} subtitle={`${i.customer}, ${formatDate(i.date)}`} icon={Archive}>
      {!bill && <DataTable minWidth={520} head={[{ label: 'Produk / jasa' }, { label: 'Qty', align: 'right' }, { label: 'Harga', align: 'right' }, { label: 'Jumlah', align: 'right' }]}>
        {i.items.map((l, x) => (
          <Table.Tr key={x}><Table.Td><Text fz="sm">{l.product}</Text></Table.Td><Table.Td ta="right"><Text fz="sm">{num(l.qty)} {l.unit}</Text></Table.Td><Table.Td ta="right"><Text fz="sm">{rupiah(l.price)}</Text></Table.Td><Table.Td ta="right"><Text fz="sm">{rupiah(l.amount)}</Text></Table.Td></Table.Tr>
        ))}
      </DataTable>}
      {i.account && <Group justify="space-between"><Text fz="sm" c="slate.7">Akun biaya</Text><Text fz="sm" fw={700}>{i.account}</Text></Group>}
      {bill && <Group justify="space-between"><Text fz="sm" c="slate.7">Jatuh tempo</Text><Text fz="sm" fw={700}>{i.due ? formatDate(i.due) : 'Tidak ada'}</Text></Group>}
      <Group justify="space-between"><Text fz="sm" c="slate.7">Total</Text><Text fz="sm" fw={700}>{rupiah(i.total)}</Text></Group>
      <Group justify="space-between"><Text fz="sm" c="slate.7">Sisa tagihan saat pindah</Text><Text fz="sm" fw={700}>{rupiah(i.open)}</Text></Group>
      <Text fz="xs" c="slate.6">Dari {i.no}, {i.file ?? 'file lama'} baris {i.n}. {i.into ? `Digabung ke faktur ${i.into} di ProApps.` : i.open ? `Pembayaran berikutnya dicatat di ${{ faktur: 'Faktur Penjualan', pembelian: 'Tagihan Vendor', biaya: 'Biaya' }[i.kind]} ProApps.` : 'Sudah lunas di aplikasi lama.'}</Text>
    </FormModal>
  );
}

function Archived() {
  setMaster(useData());
  const p = archiveOf(useMigrasi());
  const [picked, setTab] = useState(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState('10');
  const [open, setOpen] = useState(null);
  if (!p) return <Card withBorder radius="lg" bg="white"><EmptyState icon={Archive} title="Belum ada arsip" text="Arsip muncul setelah migrasi faktur, biaya, atau Saldo Awal selesai." /></Card>;
  const tab = picked ?? p.invoices[0]?.kind ?? 'saldo'; // terbuka di tab yang ada isinya
  const party = { pembelian: 'Vendor', biaya: 'Penerima' }[tab] ?? 'Pelanggan';
  const q = query.trim().toLowerCase();
  const match = (...v) => !q || v.some((x) => String(x).toLowerCase().includes(q));
  const reset = (fn) => (v) => { fn(v); setPage(1); };
  const shell = { query, onQuery: reset(setQuery), page, setPage, pageSize, setPageSize, flexSearch: true };
  const invoices = p.invoices.filter((i) => i.kind === tab && match(i.number, i.customer, i.into ?? '') && (status === 'all' || (status === 'paid') === !i.open));
  const balances = p.balances.filter((r) => match(r.v.code, r.v.name));
  return (
    <Stack gap="md">
      <PageIntro icon={Archive} title="Arsip Data Lama" description={`Data lama sampai ${formatDate(p.cutoff)}. Hanya bisa dilihat dan tidak ikut dihitung di laporan ProApps.`} />
      <Card withBorder radius="lg" padding={0} bg="white">
        <Group px="lg" py="sm" style={{ borderBottom: '1px solid var(--mantine-color-gray-3)' }}>
          <SegmentedControl size="xs" radius="md" value={tab} onChange={reset(setTab)} data={[{ value: 'faktur', label: 'Faktur Penjualan' }, { value: 'pembelian', label: 'Faktur Pembelian' }, { value: 'biaya', label: 'Biaya' }, { value: 'saldo', label: 'Neraca Saldo' }]} />
        </Group>
        {tab !== 'saldo' ? (
          <ListShell
            {...shell}
            placeholder={`Cari nomor atau ${party.toLowerCase()}`}
            filters={<Select size="sm" radius="md" w={160} allowDeselect={false} aria-label="Status" data={[{ value: 'all', label: 'Semua status' }, { value: 'paid', label: 'Lunas' }, { value: 'open', label: 'Belum lunas' }]} value={status} onChange={reset(setStatus)} />}
            noun={tab === 'biaya' ? 'biaya' : 'faktur'}
            minWidth={820}
            head={[{ label: 'Nomor' }, { label: party }, { label: 'Tanggal' }, { label: 'Total', align: 'right' }, { label: 'Status' }, { label: '', w: 56 }]}
            rows={invoices.map((i) => (
              <Table.Tr key={`${i.no}-${i.number}-${i.n}`}>
                <Table.Td><Text fz="sm" fw={700} c="slate.9">{i.number}</Text></Table.Td>
                <Table.Td><Text fz="sm">{i.customer}</Text></Table.Td>
                <Table.Td><Text fz="sm">{formatDate(i.date)}</Text></Table.Td>
                <Table.Td ta="right"><Text fz="sm">{rupiah(i.total)}</Text></Table.Td>
                <Table.Td>{i.into ? <Pill color="primary">Digabung ke {i.into}</Pill> : i.open ? <Pill color="primary">Dilanjutkan di ProApps</Pill> : <Pill color="green">Lunas</Pill>}</Table.Td>
                <Table.Td><RowMenu label={i.number} items={[{ label: 'Lihat', icon: Eye, onClick: () => setOpen(i) }]} /></Table.Td>
              </Table.Tr>
            ))}
          />
        ) : (
          <ListShell
            {...shell}
            placeholder="Cari kode atau nama akun"
            noun="akun"
            minWidth={640}
            head={[{ label: 'Kode akun lama' }, { label: 'Nama akun' }, { label: 'Debit', align: 'right' }, { label: 'Kredit', align: 'right' }]}
            rows={balances.map((r) => (
              <Table.Tr key={r.n}>
                <Table.Td><Text fz="sm" fw={600}>{r.v.code}</Text></Table.Td>
                <Table.Td><Text fz="sm">{r.v.name}</Text></Table.Td>
                <Table.Td ta="right"><Text fz="sm">{rupiah(r.v.debit)}</Text></Table.Td>
                <Table.Td ta="right"><Text fz="sm">{rupiah(r.v.credit)}</Text></Table.Td>
              </Table.Tr>
            ))}
          />
        )}
      </Card>
      {open && <InvoiceModal i={open} onClose={() => setOpen(null)} />}
    </Stack>
  );
}

export default function Arsip() {
  return <Box p="lg"><Archived /></Box>;
}
