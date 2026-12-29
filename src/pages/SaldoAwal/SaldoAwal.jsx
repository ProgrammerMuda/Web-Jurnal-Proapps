// Halaman Saldo Awal (#saldo-awal), mengikuti general-journal/beginning-balance di aplikasi ProApps.
import { ActionIcon, Badge, Box, Button, Card, Group, ScrollArea, Select, Stack, Switch, Table, Text, TextInput, Tooltip } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { memo, useCallback, useMemo, useState } from 'react';
import { blockedProps, FormModal, PageIntro } from '@/components/common.jsx';
import DateField from '@/components/DateField.jsx';
import { ArrowCounterClockwise, CheckCircle, ClockCounterClockwise, MagnifyingGlass, Scales, UploadSimple, X } from '@/components/Icon.jsx';
import ImportModal from '@/components/ImportModal.jsx';
import NumberField from '@/components/NumberField.jsx';
import { useData } from '@/lib/store.jsx';
import { relink, saveApp } from '@/pages/Migrasi/apply.js';
import { MAX_AMOUNT } from '@/pages/DaftarAkun/journalRules.js';
import { buildLedger } from '@/pages/LaporanKeuangan/ledger.js';
import { AccountLink, Stat } from '@/pages/LaporanKeuangan/StatementParts.jsx';
import { Callout } from '@/pages/Pembelian/components.jsx';
import { personLabel } from '@/pages/Pembelian/data.js';
import { CLOSED_BEFORE, periodLocked } from '@/pages/Penjualan/data.js';
import { formatDate, formatDateTime, rupiah } from '@/pages/Penjualan/utils.js';
import { BALANCING, CLASSES, dateError, dropDraft, historyOf, isPublished, openingAccounts, openingOf, publish, saveDraft, totalsOf, valuesOf } from './opening.js';
import { openingImport } from './openingImport.js';

const NONE = { debit: 0, credit: 0 };
const line = '1px solid var(--mantine-color-gray-3)';
const signature = (date, values) => JSON.stringify([date, Object.entries(values).filter(([, v]) => v.debit || v.credit).sort(([a], [b]) => a.localeCompare(b))]);
const isAllowed = ({ floatValue }) => floatValue === undefined || floatValue <= MAX_AMOUNT;
const toast = (title, message) =>
  notifications.show({ color: 'green', icon: <CheckCircle size={18} />, title, message, radius: 'md', withBorder: true });

// memo: ada ratusan isian; hanya baris yang diketik yang digambar ulang.
const Row = memo(function Row({ account, debit, credit, onChange, onClear }) {
  const cell = (side, label, value, normal) => (
    <Table.Td w={210}>
      <NumberField
        money
        hideControls
        radius="md"
        aria-label={`${label} ${account.code}`}
        placeholder="0"
        leftSection={<Text fz="xs" c="slate.6">Rp</Text>}
        value={value || ''}
        isAllowed={isAllowed}
        onChange={(v) => onChange(account.code, side, Number(v) || 0)}
        styles={{ input: { textAlign: 'right', fontWeight: value ? 700 : 400, ...(!normal && !value && { background: 'var(--mantine-color-slate-1)' }) } }}
      />
    </Table.Td>
  );
  return (
    <Table.Tr>
      <Table.Td w={120}><AccountLink code={account.code}>{account.code}</AccountLink></Table.Td>
      <Table.Td>
        <Text fz="sm" c="slate.9">{account.name}</Text>
        {account.contra && <Text fz={11} c="slate.6">Akun kontra</Text>}
      </Table.Td>
      {cell('debit', 'Debit', debit, account.normal === 'debit')}
      {cell('credit', 'Kredit', credit, account.normal === 'kredit')}
      <Table.Td w={48}>
        {(debit > 0 || credit > 0) && (
          <Tooltip label="Kosongkan baris ini">
            <ActionIcon variant="subtle" color="slate" radius="md" aria-label={`Kosongkan baris ${account.code}`} onClick={() => onClear(account.code)}>
              <X size={14} />
            </ActionIcon>
          </Tooltip>
        )}
      </Table.Td>
    </Table.Tr>
  );
});

function HistoryModal({ history, onClose }) {
  return (
    <FormModal
      opened
      onClose={onClose}
      icon={ClockCounterClockwise}
      title="Riwayat Perubahan Saldo Awal"
      subtitle="Setiap publikasi, terbaru di atas"
      size={640}
      footer={<Button variant="default" radius="md" onClick={onClose}>Tutup</Button>}
    >
      {!history.length && <Text fz="sm" c="slate.6" ta="center" py="lg">Saldo awal belum pernah dipublikasikan.</Text>}
      {history.map((h, i) => (
        <Box key={i} p="md" style={{ border: line, borderRadius: 'var(--mantine-radius-md)' }}>
          <Group justify="space-between" gap="sm">
            <Group gap="xs">
              <Badge radius="sm" variant="light" tt="none" color={h.type === 'Dikosongkan' ? 'red' : 'primary'}>{h.type}</Badge>
              <Text fz="xs" c="slate.6">{formatDateTime(h.at)}</Text>
            </Group>
            <Text fz="xs" c="slate.6">Tanggal konversi {formatDate(h.date)}</Text>
          </Group>
          <Text fz="sm" fw={600} c="slate.9" mt="xs">{h.by}</Text>
          <Group justify="space-between" gap="sm" mt={4}>
            <Text fz="xs" c="slate.6">{h.count} akun dicatat</Text>
            <Text fz="xs" c="slate.8">Debit {rupiah(h.debit)} · Kredit {rupiah(h.credit)}</Text>
          </Group>
        </Box>
      ))}
    </FormModal>
  );
}

function PublishModal({ journal, date, values, onClose, onConfirm }) {
  const data = useData();
  const { count, debit, credit, diff } = totalsOf(values);
  const published = isPublished(journal);
  const early = useMemo(() => buildLedger(data).filter((e) => !e.opening && e.date < date).length, [data, date]);
  return (
    <FormModal
      opened
      onClose={onClose}
      icon={Scales}
      title={count ? (published ? 'Perbarui saldo awal?' : 'Publikasikan saldo awal?') : 'Kosongkan saldo awal yang terpublikasi?'}
      subtitle={count ? `Tanggal konversi ${formatDate(date)}` : 'Semua akun kembali ke Rp 0'}
      size={520}
      footer={
        <>
          <Button variant="default" radius="md" onClick={onClose}>Batal</Button>
          <Button radius="md" color={count ? undefined : 'red'} onClick={onConfirm}>{count ? (published ? 'Perbarui & publikasikan' : 'Publikasikan') : 'Kosongkan & publikasikan'}</Button>
        </>
      }
    >
      <Text fz="sm" c="slate.8">
        {count
          ? `${count} akun masuk pembukuan: debit ${rupiah(debit)} dan kredit ${rupiah(credit)}.${published ? ' Saldo awal lama diganti, bukan ditambah.' : ''}`
          : 'Jurnal saldo awal dikeluarkan dari pembukuan. Riwayatnya tetap tersimpan.'}
      </Text>
      {diff !== 0 && (
        <Callout tone="warn" title={`Selisih ${rupiah(Math.abs(diff))}`}>
          Selisih ini otomatis dicatat di sisi {diff > 0 ? 'kredit' : 'debit'} {BALANCING} · Ekuitas Saldo Awal. Batalkan dulu jika ada akun yang belum diisi.
        </Callout>
      )}
      {published && periodLocked(journal.date) && (
        <Callout tone="warn" title="Laporan periode tertutup ikut berubah">
          Saldo awal yang berlaku bertanggal {formatDate(journal.date)}, sebelum tutup buku. Setelah diperbarui, saldo itu tidak lagi ada di laporan sebelum {count ? formatDate(date) : formatDate(CLOSED_BEFORE)}.
        </Callout>
      )}
      {count > 0 && early > 0 && (
        <Callout title={`${early.toLocaleString('id-ID')} jurnal bertanggal sebelum tanggal konversi`}>
          Jurnal itu tetap dihitung di laporan. Pastikan nilainya belum termasuk di saldo awal, supaya tidak tercatat dua kali.
        </Callout>
      )}
    </FormModal>
  );
}

export default function SaldoAwal() {
  const data = useData();
  const { journals, setJournals, pb } = data;
  const journal = openingOf(journals);
  const published = isPublished(journal);
  const draft = journal?.draft;
  const start = useMemo(
    () =>
      draft
        ? { date: draft.date, values: valuesOf(draft.lines) }
        : { date: published ? journal.date : CLOSED_BEFORE, values: published ? valuesOf(journal.lines) : {} },
    [draft, published, journal],
  );

  const [date, setDate] = useState(start.date);
  const [values, setValues] = useState(start.values);
  const [query, setQuery] = useState('');
  const [kelas, setKelas] = useState('all');
  // Akun yang tampil saat "Hanya yang terisi" dinyalakan. Dibekukan supaya baris yang sedang
  // dihapus angkanya tidak hilang di tengah pengetikan.
  const [pinned, setPinned] = useState(null);
  const [modal, setModal] = useState(null);
  const [importSpec, setImportSpec] = useState(null);

  const load = (next) => {
    setDate(next.date);
    setValues(next.values);
    setPinned((p) => p && new Set(Object.keys(next.values)));
  };
  const change = useCallback((code, side, amount) => {
    // Satu akun hanya punya satu sisi: mengisi kredit mengosongkan debit, dan sebaliknya.
    setValues((v) => ({ ...v, [code]: amount ? { ...NONE, [side]: amount } : { ...(v[code] ?? NONE), [side]: 0 } }));
  }, []);
  const clear = useCallback((code) => setValues((v) => ({ ...v, [code]: NONE })), []);

  const rows = useMemo(() => openingAccounts(start.values), [start]);
  const totals = totalsOf(values);
  const dirty = signature(date, values) !== signature(start.date, start.values);
  // Mengosongkan saldo awal tidak memakai tanggal konversi. Tanggal lama yang belum disentuh tidak ditegur.
  const invalidDate = totals.count && (dirty || draft) ? dateError(date) : null;
  const words = query.trim().toLowerCase();
  const shown = rows.filter(
    (a) =>
      (kelas === 'all' || a.code[0] === kelas) &&
      (!words || `${a.code} ${a.name}`.toLowerCase().includes(words)) &&
      (!pinned || pinned.has(a.code) || values[a.code]?.debit || values[a.code]?.credit),
  );
  const groups = CLASSES.map(([key, label]) => [key, label, shown.filter((a) => a.code[0] === key)]).filter(([, , list]) => list.length);

  const canPublish = (dirty || !!draft) && (totals.count > 0 || published);
  const store = () => {
    setJournals((list) => saveDraft(list, date, values));
    toast('Draf saldo awal tersimpan', 'Draf belum masuk pembukuan sampai dipublikasikan.');
  };
  const discard = () => {
    if (dirty) return load(start);
    setJournals(dropDraft);
    load({ date: published ? journal.date : CLOSED_BEFORE, values: published ? valuesOf(journal.lines) : {} });
  };
  const confirm = () => {
    const next = publish(journals, date, values, personLabel(pb.role));
    saveApp(data, relink({ ...data, journals: next })); // akun hutang dan piutang faktur lama ikut saldo yang baru
    const saved = openingOf(next);
    load({ date, values: valuesOf(saved.lines) });
    setModal(null);
    toast(
      totals.count ? 'Saldo awal terpublikasi' : 'Saldo awal dikosongkan',
      totals.count ? `${totals.count} akun tercatat di jurnal ${saved.number}.` : 'Jurnal saldo awal sudah keluar dari pembukuan.',
    );
  };

  const fill = (imported) => {
    setImportSpec(null);
    setValues(imported);
    setQuery('');
    setKelas('all');
    setPinned(new Set(Object.keys(imported)));
    toast(`${Object.keys(imported).length} akun terisi dari file`, 'Periksa angkanya, lalu publikasikan.');
  };

  const status = published ? 'Terpublikasi' : draft ? 'Draf' : 'Belum dipublikasikan';
  const note = dirty ? 'Ada perubahan belum disimpan' : draft ? `Draf disimpan ${formatDateTime(draft.at)}, belum dipublikasikan` : null;

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" w="100%">
      <PageIntro
        icon={Scales}
        title="Saldo Awal"
        description={
          <>
            Posisi awal setiap akun pada tanggal konversi. Selisih yang belum terlacak dicatat ke Ekuitas Saldo Awal saat dipublikasikan.
            <Text span display="block" fz="xs" c="slate.6" mt={6}>
              <Text span inherit fw={700} c="slate.9">{status}</Text>
              {published && ` · Tanggal konversi ${formatDate(journal.date)}`}
              {note && ` · ${note}`}
            </Text>
          </>
        }
        actions={
          <>
            <Button variant="default" radius="md" leftSection={<UploadSimple size={16} />} onClick={() => setImportSpec(openingImport(rows, values))}>
              Impor dari Excel
            </Button>
            <Button variant="default" radius="md" leftSection={<ClockCounterClockwise size={16} />} onClick={() => setModal('history')}>
              Riwayat
            </Button>
          </>
        }
      />

      <Card withBorder radius="lg" padding={0} bg="white">
        <Box className="bs-stats">
          <Stat label="Total debit" value={rupiah(totals.debit)} delta="Jumlah seluruh sisi debit" />
          <Stat label="Total kredit" value={rupiah(totals.credit)} delta="Jumlah seluruh sisi kredit" />
          <Stat
            label="Keseimbangan"
            value={!totals.count ? 'Belum terisi' : totals.diff ? 'Belum seimbang' : 'Seimbang'}
            tone={!totals.count ? undefined : totals.diff ? 'orange.8' : 'green.8'}
            delta={totals.diff ? `Selisih ${rupiah(Math.abs(totals.diff))} masuk Ekuitas Saldo Awal` : totals.count ? 'Debit dan kredit sama' : 'Isi saldo akun di bawah'}
          />
          <Stat label="Akun terisi" value={totals.count} delta={`dari ${rows.length} akun`} />
        </Box>
      </Card>

      <Card withBorder radius="lg" padding={0} bg="white">
        <Stack gap="xs" p="md" style={{ borderBottom: line }}>
          <Group gap="md" align="flex-start">
            <TextInput aria-label="Cari akun" placeholder="Cari kode atau nama akun" radius="md" w={{ base: '100%', sm: 240 }} leftSection={<MagnifyingGlass size={16} />} value={query} onChange={(e) => setQuery(e.currentTarget.value)} />
            <Select aria-label="Kelas akun" radius="md" w={{ base: '100%', sm: 220 }} allowDeselect={false} value={kelas} onChange={setKelas} data={[{ value: 'all', label: 'Semua kelas' }, ...CLASSES.map(([value, label]) => ({ value, label: `${value} · ${label}` }))]} />
            <DateField aria-label="Tanggal konversi" radius="md" w={{ base: '100%', sm: 230 }} value={date} min={CLOSED_BEFORE} onChange={(e) => setDate(e.currentTarget.value)} description="Tanggal konversi" inputWrapperOrder={['label', 'input', 'error', 'description']} error={invalidDate} />
            <Switch
              mt={8}
              label="Hanya yang terisi"
              checked={!!pinned}
              onChange={(e) => setPinned(e.currentTarget.checked ? new Set(Object.keys(values).filter((c) => values[c].debit || values[c].credit)) : null)}
            />
            <Button ml="auto" variant="subtle" color="slate" radius="md" leftSection={<ArrowCounterClockwise size={16} />} disabled={!totals.count} onClick={() => setModal('clear')}>
              Kosongkan nilai
            </Button>
          </Group>
          <Text fz="xs" c="slate.6">
            Kolom putih adalah sisi normal akun. Kolom abu-abu tetap bisa diisi bila perlu. Aset tetap dan stok yang saldo awalnya sudah dicatat di menu Aset Tetap atau Mutasi Stok tidak perlu diisi lagi di sini.
          </Text>
        </Stack>

        <ScrollArea type="auto">
          <Table verticalSpacing={6} horizontalSpacing="md" miw={780}>
            <Table.Thead bg="slate.0">
              <Table.Tr>
                <Table.Th>Kode</Table.Th>
                <Table.Th>Nama akun</Table.Th>
                <Table.Th ta="right">Debit (Rp)</Table.Th>
                <Table.Th ta="right">Kredit (Rp)</Table.Th>
                <Table.Th aria-label="Aksi" />
              </Table.Tr>
            </Table.Thead>
            {groups.map(([key, label, list]) => (
              <Table.Tbody key={key}>
                <Table.Tr bg="slate.0">
                  <Table.Td colSpan={5}><Text fz="sm" fw={700} c="slate.9">{label}</Text></Table.Td>
                </Table.Tr>
                {list.map((a) => (
                  <Row key={a.code} account={a} debit={values[a.code]?.debit ?? 0} credit={values[a.code]?.credit ?? 0} onChange={change} onClear={clear} />
                ))}
              </Table.Tbody>
            ))}
          </Table>
        </ScrollArea>
        {!groups.length && <Text fz="sm" c="slate.6" ta="center" py="xl">Tidak ada akun yang cocok dengan filter ini.</Text>}
      </Card>

      {(dirty || draft) && (
        <Card withBorder radius="lg" padding="sm" px="lg" bg="white" shadow="md" style={{ position: 'sticky', bottom: 'calc(var(--app-shell-footer-height, 0px) + 12px)', zIndex: 5 }}>
          <Group justify="space-between" gap="sm">
            <Text fz="sm" fw={600} c="slate.9" role="status">{invalidDate ? 'Perbaiki tanggal konversi sebelum mempublikasikan' : note}</Text>
            <Group gap="xs">
              <Button variant="subtle" color="slate" radius="md" onClick={discard}>{dirty ? 'Batalkan perubahan' : 'Buang draf'}</Button>
              <Button variant="default" radius="md" disabled={!dirty} onClick={store}>Simpan draf</Button>
              <Button radius="md" disabled={!canPublish} onClick={() => setModal('publish')} {...blockedProps(canPublish && !!invalidDate, () => document.querySelector('[aria-label="Tanggal konversi"]')?.focus())}>
                {published ? 'Perbarui & publikasikan' : 'Publikasikan'}
              </Button>
            </Group>
          </Group>
        </Card>
      )}

      {importSpec && <ImportModal spec={importSpec} onClose={() => setImportSpec(null)} onSave={fill} />}
      {modal === 'history' && <HistoryModal history={historyOf(journal)} onClose={() => setModal(null)} />}
      {modal === 'publish' && <PublishModal journal={journal} date={date} values={values} onClose={() => setModal(null)} onConfirm={confirm} />}
      {modal === 'clear' && (
        <FormModal
          opened
          onClose={() => setModal(null)}
          icon={ArrowCounterClockwise}
          title="Kosongkan semua nilai?"
          subtitle={`${totals.count} akun terisi`}
          size={460}
          footer={
            <>
              <Button variant="default" radius="md" onClick={() => setModal(null)}>Batal</Button>
              <Button radius="md" color="red" onClick={() => { setValues({}); setModal(null); }}>Kosongkan semua</Button>
            </>
          }
        >
          <Text fz="sm" c="slate.8">Semua isian di halaman ini menjadi 0. {published ? 'Pembukuan baru berubah setelah Anda mempublikasikannya.' : 'Tanggal konversi tidak berubah.'}</Text>
        </FormModal>
      )}
    </Stack>
  );
}
