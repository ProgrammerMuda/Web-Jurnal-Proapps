// Menu Aset Tetap: register aset, aktivasi (akun & penyusutan), dan berita acara.
//
// Data aset dan BA disimpan di store (localStorage). Jurnalnya tidak disimpan: dihitung dari
// data lewat calc.js, sama seperti modul lain, dan ikut masuk Buku Besar dan Neraca.
import { useEffect, useMemo, useState } from 'react';
import { Badge, Box, Button, Card, Checkbox, Radio, Select, Stack, Table, Text } from '@mantine/core';
import StatCards from '@/components/StatCards.jsx';
import { Briefcase, Calculator, ClipboardText, Coins, Gear, Plus, Warning } from '@/components/Icon.jsx';
import { useData } from '@/lib/store.jsx';
import { Callout, DocNumber, EmptyState, FormModal, ListShell, PageIntro, RowMenu, StatusPill, TabBar } from '@/pages/Pembelian/components.jsx';
import { formatDate } from '@/pages/Pembelian/utils.js';
import { roleLabel } from '@/pages/Pembelian/permissions.js';
import { toast } from '@/pages/Pembelian/usePb.js';
import {
  ASSET_STATUS,
  BA_STATUS,
  BA_TYPES,
  CAN_ACTIVATE,
  CAN_REGISTER,
  CAN_SUBMIT_BA,
  can,
  CATEGORIES,
  categoryOf,
  DOC_MODE_SETTING,
  EXTRA_SIGNERS,
  SOURCES,
} from './data.js';
import { assetState } from './calc.js';
import { asetTabs, formatHash, parseHash } from './routes.js';
import { num, rp } from './ui.jsx';
import AsetForm from './AsetForm.jsx';
import AsetDetail from './AsetDetail.jsx';
import BaForm from './BaForm.jsx';
import BaDetail from './BaDetail.jsx';

export default function Aset() {
  const { aset, setAset, pbRole: role } = useData();
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onHash = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const go = (v) => {
    window.location.hash = formatHash(v);
    window.scrollTo({ top: 0 });
  };
  const upsert = (key) => (doc) => setAset((s) => ({
    ...s,
    [key]: s[key].some((x) => x.id === doc.id) ? s[key].map((x) => (x.id === doc.id ? doc : x)) : [...s[key], doc],
  }));
  const ctx = { aset, role, go, saveAsset: upsert('assets'), saveBa: upsert('bas'), setAset };
  const { view, tab } = route;

  let body;
  if (view.name === 'new') body = <AsetForm ctx={ctx} />;
  else if (view.name === 'activate') body = <AsetForm ctx={ctx} assetId={view.id} />;
  else if (view.name === 'detail') body = <AsetDetail ctx={ctx} id={view.id} />;
  else if (view.name === 'ba-new') body = <BaForm ctx={ctx} assetId={view.assetId} />;
  else if (view.name === 'ba') body = <BaDetail ctx={ctx} id={view.id} />;
  else body = <AsetList ctx={ctx} tab={tab} />;
  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" className="pb-form">
      {body}
    </Stack>
  );
}

// --- Daftar ---------------------------------------------------------------------------------------
function AsetList({ ctx, tab }) {
  const { aset, role, go } = ctx;
  const { assets, bas, settings } = aset;
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(null);
  const [baType, setBaType] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState('10');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const items = useMemo(() => assets.map((a) => ({ a, st: assetState(a, bas) })), [assets, bas]);
  const count = (s) => items.filter((x) => x.st.status === s).length;
  const pendingBa = bas.filter((b) => b.status === 'diajukan');
  const booked = items.filter((x) => x.st.status === 'aktif' || x.st.status === 'lunas');
  const sum = (f) => booked.reduce((n, x) => n + f(x), 0);
  const thisMonth = booked.reduce((n, x) => n + (x.st.monthly || 0), 0);

  const stats = [
    { label: 'Nilai perolehan', value: rp(sum((x) => x.a.cost)), hint: `${booked.length} aset di pembukuan`, icon: Briefcase },
    { label: 'Akumulasi penyusutan', value: rp(sum((x) => x.st.accum)), hint: 'Sampai akhir bulan lalu', icon: Calculator },
    { label: 'Nilai buku', value: rp(sum((x) => x.st.nbv)), hint: `Penyusutan bulan ini ${rp(thisMonth)}`, icon: Coins },
    {
      label: 'Perlu tindakan',
      value: String(count('menunggu') + pendingBa.length),
      hint: `${count('menunggu')} belum aktif · ${pendingBa.length} BA menunggu`,
      icon: Warning,
      onClick: () => go({ name: 'tab', tab: count('menunggu') ? 'menunggu' : 'ba' }),
    },
  ];

  const tabs = asetTabs.map((t) => ({
    ...t,
    label: (
      <>
        {t.label}
        <Badge ml={6} size="xs" radius="sm" variant="light" color={t.value === 'menunggu' && count('menunggu') ? 'orange' : 'slate'}>
          {t.value === 'ba' ? bas.length : count(t.value)}
        </Badge>
      </>
    ),
  }));
  const q = query.trim().toLowerCase();
  const setTab = (v) => {
    setPage(1);
    go({ name: 'tab', tab: v });
  };

  let shell;
  if (tab === 'ba') {
    const byId = Object.fromEntries(assets.map((a) => [a.id, a]));
    const rows = [...bas]
      .sort((x, y) => (y.status === 'diajukan') - (x.status === 'diajukan') || (y.createdAt ?? '').localeCompare(x.createdAt ?? ''))
      .filter((b) => !baType || b.type === baType)
      .filter((b) => !q || [b.number, b.clientNo, byId[b.assetId]?.name, byId[b.assetId]?.code].some((v) => v?.toLowerCase().includes(q)));
    const body = rows.map((b) => {
      const a = byId[b.assetId];
      return (
        <Table.Tr key={b.id}>
          <Table.Td>
            <DocNumber onClick={() => go({ name: 'ba', id: b.id })}>{b.number}</DocNumber>
            {b.clientNo && <Text fz={11} c="slate.6">No. klien {b.clientNo}</Text>}
          </Table.Td>
          <Table.Td>
            <Text fz="sm" fw={600} c="slate.9">{a?.name ?? '–'}</Text>
            <Text fz={11} c="slate.6">{a?.code}</Text>
          </Table.Td>
          <Table.Td fz="sm">{BA_TYPES[b.type]?.label}</Table.Td>
          <Table.Td fz="sm" style={num}>{formatDate(b.eventDate)}</Table.Td>
          <Table.Td fz="xs" c="slate.8">{b.docMode === 'unggah' ? 'Dokumen sendiri' : 'Dari ProApps'}</Table.Td>
          <Table.Td fz="xs" c="slate.8">{b.createdBy?.split(' · ')[0]}</Table.Td>
          <Table.Td><StatusPill map={BA_STATUS} status={b.status} size="xs" approval={{ doc: b, kind: 'assetBa' }} /></Table.Td>
          <Table.Td><RowMenu label={b.number} items={[{ label: 'Lihat', icon: ClipboardText, onClick: () => go({ name: 'ba', id: b.id }) }]} /></Table.Td>
        </Table.Tr>
      );
    });
    shell = (
      <ListShell
        query={query}
        onQuery={(v) => { setQuery(v); setPage(1); }}
        placeholder="Cari nomor BA, nomor klien, atau aset…"
        filters={
          <>
            <Select size="sm" radius="md" w={200} clearable placeholder="Semua jenis" aria-label="Saring jenis BA"
              data={Object.entries(BA_TYPES).map(([value, t]) => ({ value, label: t.label }))} value={baType} onChange={(v) => { setBaType(v); setPage(1); }} />
            <Button variant="default" radius="md" ml="auto" leftSection={<Gear size={16} />} onClick={() => setSettingsOpen(true)}>Pengaturan BA</Button>
          </>
        }
        head={[{ label: 'Nomor' }, { label: 'Aset' }, { label: 'Jenis' }, { label: 'Tgl kejadian' }, { label: 'Dokumen' }, { label: 'Diajukan oleh' }, { label: 'Status' }, { label: '', w: 48 }]}
        rows={body}
        noun="berita acara"
        minWidth={1040}
        page={page} setPage={setPage} pageSize={pageSize} setPageSize={setPageSize}
        empty={bas.length === 0 ? <EmptyState icon={ClipboardText} title="Belum ada berita acara" text="Berita acara diajukan dari halaman detail aset saat aset dijual, rusak, hilang, atau pindah lokasi." /> : undefined}
      />
    );
  } else {
    const rows = items
      .filter((x) => x.st.status === tab)
      .filter((x) => !category || x.a.category === category)
      .filter(({ a }) => !q || [a.code, a.name, a.location, a.pic, a.serial].some((v) => v?.toLowerCase().includes(q)))
      .sort((x, y) => y.a.acqDate.localeCompare(x.a.acqDate));
    const waiting = tab === 'menunggu';
    const body = rows.map(({ a, st }) => (
      <Table.Tr key={a.id}>
        <Table.Td>
          <DocNumber onClick={() => go({ name: 'detail', id: a.id })}>{a.code}</DocNumber>
          <Text fz="sm" c="slate.9" lineClamp={1}>{a.name}</Text>
        </Table.Td>
        <Table.Td fz="xs" c="slate.8">{categoryOf(a.category)?.label}</Table.Td>
        <Table.Td>
          <Text fz="xs" c="slate.8" lineClamp={1}>{a.location}</Text>
          {a.pic && <Text fz={11} c="slate.6">PIC {a.pic}</Text>}
        </Table.Td>
        <Table.Td fz="sm" style={num}>{formatDate(a.acqDate)}</Table.Td>
        <Table.Td ta="right" fz="sm" style={num}>{rp(a.cost)}</Table.Td>
        {waiting ? (
          <Table.Td fz="xs" c="slate.8">{SOURCES[a.source]?.label}</Table.Td>
        ) : (
          <>
            <Table.Td ta="right" fz="sm" style={num}>{rp(st.accum)}</Table.Td>
            <Table.Td ta="right" fz="sm" fw={700} style={num}>{rp(st.nbv)}</Table.Td>
          </>
        )}
        <Table.Td>
          <StatusPill map={ASSET_STATUS} status={st.status} size="xs" />
          {st.pending && <Text fz={11} c="orange.8" mt={2}>BA {BA_TYPES[st.pending.type].label.toLowerCase()} menunggu</Text>}
        </Table.Td>
        <Table.Td>
          {waiting && can(CAN_ACTIVATE, role) ? (
            <Button size="compact-sm" radius="md" variant="light" onClick={() => go({ name: 'activate', id: a.id })}>Aktifkan</Button>
          ) : (
            <RowMenu
              label={a.code}
              items={[
                { label: 'Lihat detail', icon: ClipboardText, onClick: () => go({ name: 'detail', id: a.id }) },
                !waiting && st.status !== 'dilepas' && !st.pending && can(CAN_SUBMIT_BA, role) && { label: 'Ajukan berita acara', icon: Plus, onClick: () => go({ name: 'ba-new', assetId: a.id }) },
              ]}
            />
          )}
        </Table.Td>
      </Table.Tr>
    ));
    const head = [
      { label: 'Aset' }, { label: 'Kategori' }, { label: 'Lokasi' }, { label: 'Diperoleh' }, { label: 'Nilai perolehan', align: 'right' },
      ...(waiting ? [{ label: 'Sumber' }] : [{ label: 'Akumulasi', align: 'right' }, { label: 'Nilai buku', align: 'right' }]),
      { label: 'Status' }, { label: '', w: 96 },
    ];
    shell = (
      <ListShell
        query={query}
        onQuery={(v) => { setQuery(v); setPage(1); }}
        placeholder="Cari kode, nama, lokasi, PIC, atau nomor seri…"
        filters={
          <Select size="sm" radius="md" w={240} clearable placeholder="Semua kategori" aria-label="Saring kategori"
            data={CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} value={category} onChange={(v) => { setCategory(v); setPage(1); }} />
        }
        head={head}
        rows={body}
        noun="aset"
        minWidth={1120}
        page={page} setPage={setPage} pageSize={pageSize} setPageSize={setPageSize}
        empty={count(tab) === 0 ? (
          <EmptyState
            icon={Briefcase}
            title={{ aktif: 'Belum ada aset aktif', menunggu: 'Semua aset sudah aktif', lunas: 'Belum ada aset yang habis disusutkan', dilepas: 'Belum ada aset yang dilepas' }[tab]}
            text={{ aktif: 'Catat aset baru atau aktifkan aset yang masuk dari Pembelian.', menunggu: 'Aset dari Pembelian dan aset yang dicatat tanpa akun akan muncul di sini sampai Accounting mengaktifkannya.', lunas: 'Aset yang nilai bukunya sudah habis pindah ke sini otomatis dan tetap bisa dipakai.', dilepas: 'Aset keluar dari pembukuan lewat berita acara yang disetujui Chief Finance.' }[tab]}
          />
        ) : undefined}
      />
    );
  }

  return (
    <>
      <PageIntro
        icon={Briefcase}
        title="Aset Tetap"
        description="Daftar aset gedung, penyusutannya tiap bulan, dan berita acara saat aset dijual, rusak, hilang, atau pindah."
        actions={can(CAN_REGISTER, role) && (
          <Button radius="md" leftSection={<Plus size={16} />} onClick={() => go({ name: 'new' })}>Catat aset</Button>
        )}
      />
      <StatCards items={stats} />
      <Card withBorder radius="lg" padding={0} bg="white" style={{ overflow: 'hidden' }}>
        <TabBar tabs={tabs} value={tab} onChange={setTab} />
        {shell}
      </Card>
      {settingsOpen && <BaSettingsModal opened onClose={() => setSettingsOpen(false)} ctx={ctx} settings={settings} />}
    </>
  );
}

// --- Pengaturan BA per klien ------------------------------------------------------------------------
function BaSettingsModal({ opened, onClose, ctx, settings }) {
  const editable = can(['accounting', 'cfo'], ctx.role);
  const [docMode, setDocMode] = useState(settings.docMode);
  const [signers, setSigners] = useState(settings.signers);
  const save = () => {
    ctx.setAset((s) => ({ ...s, settings: { docMode, signers } }));
    toast('Pengaturan berita acara disimpan.');
    onClose();
  };
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={520}
      icon={Gear}
      title="Pengaturan berita acara"
      subtitle="Berlaku untuk semua BA aset di perusahaan ini."
      footer={
        <>
          <Button variant="default" radius="md" onClick={onClose}>Batal</Button>
          {editable && <Button radius="md" onClick={save}>Simpan</Button>}
        </>
      }
    >
      {!editable && <Callout tone="wait">Hanya Accounting atau Chief Finance yang bisa mengubah pengaturan ini. Anda melihat sebagai {roleLabel(ctx.role)}.</Callout>}
      <Radio.Group label="Dokumen BA" description="Data BA selalu diisi di aplikasi untuk persetujuan dan jurnal. Yang diatur di sini hanya dokumennya." value={docMode} onChange={setDocMode}>
        <Stack gap="xs" mt="xs">
          {DOC_MODE_SETTING.map((m) => <Radio key={m.value} value={m.value} label={m.label} disabled={!editable} />)}
        </Stack>
      </Radio.Group>
      <Checkbox.Group label="Penanda tangan tambahan di PDF ProApps" description="Pengaju dan Chief Finance selalu tercantum. Kolom tambahan diisi tangan setelah dicetak." value={signers} onChange={setSigners}>
        <Stack gap="xs" mt="xs">
          {EXTRA_SIGNERS.map((s) => <Checkbox key={s.value} value={s.value} label={s.label} disabled={!editable} />)}
        </Stack>
      </Checkbox.Group>
      <Box />
    </FormModal>
  );
}
