// Menu Biaya: daftar pengeluaran operasional tanpa PO. Susunannya sama dengan Hutang Usaha dan
// Piutang Usaha: kartu ringkas yang bisa diklik untuk menyaring, lalu satu tabel kerja.
import { useState } from 'react';
import { Card, Select, Table, Text } from '@mantine/core';
import { Clock, Eye, Money, Receipt, Wallet } from '@/components/Icon.jsx';
import ImportModal from '@/components/ImportModal.jsx';
import { useData } from '@/lib/store.jsx';
import { AddMenu } from '@/pages/Produk/components.jsx';
import { expenseImport } from './expenseImport.js';
import { toast } from './usePb.js';
import StatCards from '@/components/StatCards.jsx';
import { DocNumber, EmptyState, ListShell, PageIntro, RowMenu, StatusPill } from './components.jsx';
import PurchaseExport from './PurchaseExport.jsx';
import { TODAY } from './data.js';
import { periodEmpty, SalesPeriodSelect, useSalesPeriod } from '../Penjualan/SalesPeriod.jsx';
import { PURCHASE_ROUTE } from './period.js';
import { EXPENSE_STATUS, expenseGross, expenseLineName, expensesOf, expenseStatus } from './expenses.js';
import { canCreate } from './permissions.js';
import { expenseTasks } from './expenseTasks.js';
import { ActionsButton } from './MenuActions.jsx';
import { matchTags, TagBadges, TagFilter, tagsOf } from './TagField.jsx';
import { formatDate, invTotals, rupiah, rupiahShort, sum } from './utils.js';

const tabular = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };

// Saringan dari kartu: status tertentu, atau kelompok status.
const FILTERS = {
  all: { label: 'Semua status', match: () => true },
  draft: { label: 'Draf', match: (s) => s === 'draft' },
  verifikasi: { label: 'Menunggu verifikasi', match: (s) => s === 'verifikasi' },
  unpaid: { label: 'Belum lunas', match: (s) => ['belum', 'sebagian', 'tempo'].includes(s) },
  tempo: { label: 'Jatuh tempo', match: (s) => s === 'tempo' },
  lunas: { label: 'Lunas', match: (s) => s === 'lunas' },
  dikembalikan: { label: 'Dikembalikan', match: (s) => s === 'dikembalikan' },
  ditolak: { label: 'Ditolak', match: (s) => s === 'ditolak' },
  dibatalkan: { label: 'Dibatalkan', match: (s) => s === 'dibatalkan' },
};

export default function ExpenseList({ pb, go }) {
  const role = pb.role;
  const { companySettings } = useData();
  const [importSpec, setImportSpec] = useState(null);
  const vname = (id) => pb.vendorsById[id]?.name ?? '—';
  const rows = expensesOf(pb.invoices).map((exp) => {
    const t = invTotals(exp, pb.calc);
    return { exp, t, status: expenseStatus(exp, t), gross: expenseGross(exp) };
  });

  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [tagPick, setTagPick] = useState([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState('10');
  const period = useSalesPeriod('expenses', { withAll: true, route: PURCHASE_ROUTE, onPick: () => setPage(1) });
  const di = period.range ? ` · ${period.label}` : '';
  // Ganti peran: kembali ke halaman pertama. Disetel saat render, bukan lewat effect.
  const [pageRole, setPageRole] = useState(role);
  if (pageRole !== role) {
    setPageRole(role);
    setPage(1);
  }

  const saveImport = (list) => {
    list.forEach((doc) => pb.add('invoices', doc));
    setImportSpec(null);
    // Yang baru diimpor tidak boleh langsung tersembunyi oleh saringan.
    if (!list.every((d) => period.has(d))) period.showAll();
    setFilter('all');
    setQuery('');
    setTagPick([]);
    setPage(1);
    toast(`${list.length} biaya disimpan sebagai draf. Lampirkan buktinya, lalu ajukan.`, 'Biaya diimpor');
  };

  const tasks = expenseTasks(rows, pb, role).map((r) => {
    const date = r.since.slice(0, 10);
    const days = Math.max(0, Math.floor((Date.parse(`${TODAY}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86400000));
    return { ...r, age: days === 0 ? 'Menunggu sejak hari ini' : `Menunggu ${days} hari` };
  });
  const actionableIds = new Set(tasks.flatMap((task) => task.expenseIds));

  // Kartu dan tabel mengikuti periode; tombol "Perlu tindakan" tetap memuat semua tanggal.
  const inPeriod = rows.filter((r) => period.has(r.exp));
  const by = (key) => inPeriod.filter((r) => FILTERS[key].match(r.status));
  const verif = by('verifikasi');
  const unpaid = by('unpaid');
  const booked = inPeriod.filter((r) => r.exp.stage === 'dibukukan' && !r.exp.cancelled);

  const pick = (key) => {
    setFilter(filter === key ? 'all' : key);
    setPage(1);
  };
  const stats = [
    {
      label: 'Menunggu Verifikasi',
      value: String(verif.length),
      hint: verif.length ? `${rupiahShort(sum(verif, (r) => r.gross))} · Building Manager${di}` : `Tidak ada antrean${di}`,
      icon: Clock,
      onClick: () => pick('verifikasi'),
      active: filter === 'verifikasi',
    },
    {
      label: 'Belum Dibayar',
      value: rupiahShort(sum(unpaid, (r) => r.t.balance)),
      hint: unpaid.length ? `${unpaid.length} biaya · masuk Hutang Usaha${di}` : `Tidak ada yang belum lunas${di}`,
      icon: Wallet,
      onClick: () => pick('unpaid'),
      active: filter === 'unpaid',
    },
    {
      label: 'Biaya Dibukukan',
      value: rupiahShort(sum(booked, (r) => r.t.dpp)),
      hint: `${booked.length} biaya · sebelum pajak${di}`,
      icon: Receipt,
    },
  ];

  const q = query.trim().toLowerCase();
  // Pencarian mencakup semua tanggal, supaya biaya lama tidak terlihat hilang.
  const shown = (q ? rows : inPeriod)
    .filter((r) => FILTERS[filter].match(r.status))
    .filter((r) => matchTags(r.exp, tagPick))
    .filter((r) => !q || [r.exp.number, r.exp.vendorNo, vname(r.exp.vendorId), ...r.exp.lines.flatMap((l) => [expenseLineName(l), l.desc]), ...(r.exp.tags ?? [])].some((v) => v?.toLowerCase().includes(q)));

  const head = [
    { label: 'Biaya & tanggal' },
    { label: 'Penerima' },
    { label: 'Nama biaya' },
    { label: 'Nilai tagihan', align: 'right' },
    { label: 'Sisa dibayar', align: 'right' },
    { label: 'Jatuh tempo' },
    { label: 'Status' },
    { label: 'Aksi', w: 60 },
  ];
  const body = shown.map(({ exp, t, status, gross }) => {
    const needsAction = actionableIds.has(exp.id);
    const names = [...new Set(exp.lines.map(expenseLineName))];
    return (
      <Table.Tr key={exp.id}>
        <Table.Td>
          <DocNumber onClick={() => go({ name: 'expense', id: exp.id })}>{exp.number}</DocNumber>
          <Text fz={11} c="slate.6">{formatDate(exp.date)}</Text>
        </Table.Td>
        <Table.Td>
          <Text fz="sm" fw={600} c="slate.9">{vname(exp.vendorId)}</Text>
          <Text fz={11} c="slate.6">{exp.paidDirect ? 'Sudah dibayar' : 'Belum dibayar'}</Text>
        </Table.Td>
        <Table.Td>
          <Text fz="sm" c="slate.8">{names[0]}{names.length > 1 ? ` +${names.length - 1}` : ''}</Text>
          <TagBadges tags={exp.tags} />
        </Table.Td>
        <Table.Td ta="right"><Text fz="sm" fw={500} c="slate.9" style={tabular}>{rupiah(gross)}</Text></Table.Td>
        <Table.Td ta="right">
          <Text fz="sm" fw={600} c={status === 'tempo' ? 'red.8' : t.balance ? 'slate.9' : 'slate.4'} style={tabular}>{t.balance ? rupiah(t.balance) : '–'}</Text>
        </Table.Td>
        <Table.Td fz="sm" c="slate.8" style={{ whiteSpace: 'nowrap' }}>{exp.paidDirect ? '–' : formatDate(exp.dueDate)}</Table.Td>
        <Table.Td>
          <StatusPill map={EXPENSE_STATUS} status={status} size="xs" />
          {needsAction && <Text fz={11} fw={600} c="blue.8" mt={2}>Menunggu tindakan Anda</Text>}
          {status === 'verifikasi' && !needsAction && <Text fz={11} c="slate.6" mt={2}>Menunggu Building Manager</Text>}
        </Table.Td>
        <Table.Td ta="center">
          <RowMenu
            label={exp.number}
            items={[
              { label: 'Lihat biaya', icon: Eye, onClick: () => go({ name: 'expense', id: exp.id }) },
              canCreate(role, 'pr') && t.free > 0 && { label: 'Ajukan pembayaran', icon: Money, onClick: () => go({ name: 'pr-new', invoiceIds: [exp.id] }) },
            ]}
          />
        </Table.Td>
      </Table.Tr>
    );
  });

  return (
    <>
      <PageIntro
        icon={Receipt}
        title="Biaya"
        description="Pengeluaran operasional tanpa PO. Diverifikasi Building Manager, lalu dibukukan dan dibayar lewat Payment Request."
        actions={(
          <>
            <ActionsButton
              role={role}
              items={tasks.map(({ id, exp, gross, age, title, cta, to, number, references }) => ({
                id,
                title,
                sub: `${number} · ${vname(exp.vendorId)}`,
                note: references,
                amount: rupiah(gross),
                age,
                cta,
                onClick: () => go(to),
              }))}
            />
            {canCreate(role, 'expense') && (
              <AddMenu
                addLabel="Ajukan biaya"
                importLabel="Impor biaya"
                onAdd={() => go({ name: 'expense-new' })}
                onImport={() => setImportSpec(expenseImport({ pb, companySettings }))}
              />
            )}
          </>
        )}
      />
      {importSpec && <ImportModal spec={importSpec} onClose={() => setImportSpec(null)} onSave={saveImport} />}
      <StatCards items={stats} />
      <Card withBorder radius="lg" padding={0} bg="white" style={{ overflow: 'hidden' }}>
        <ListShell
          flexSearch
          note={period.range && q ? 'Hasil pencarian dari semua tanggal.' : null}
          query={query}
          onQuery={(v) => { setQuery(v); setPage(1); }}
          placeholder="Cari nomor, penerima, nama biaya, keterangan, atau tag..."
          filters={
            <>
              <SalesPeriodSelect period={period} />
              <Select
                size="sm"
                radius="md"
                w={190}
                allowDeselect={false}
                aria-label="Saring status"
                data={Object.entries(FILTERS).map(([value, f]) => ({ value, label: f.label }))}
                value={filter}
                onChange={(v) => { setFilter(v); setPage(1); }}
              />
              <TagFilter options={tagsOf(rows.map((r) => r.exp))} value={tagPick} onChange={(v) => { setTagPick(v); setPage(1); }} />
            </>
          }
          exportMenu={<PurchaseExport kind="expenses" pb={pb} documents={shown} />}
          head={head}
          rows={body}
          noun="biaya"
          minWidth={1120}
          page={page}
          setPage={setPage}
          pageSize={pageSize}
          setPageSize={setPageSize}
          empty={rows.length === 0 ? (
            <EmptyState icon={Receipt} title="Belum ada biaya" text="Ajukan tagihan operasional seperti listrik, air, atau internet. Isi akun dan pajaknya, lalu lampirkan bukti untuk diverifikasi Building Manager." />
          ) : periodEmpty(period, 'biaya', !q && filter === 'all' && !tagPick.length)}
        />
      </Card>
    </>
  );
}
