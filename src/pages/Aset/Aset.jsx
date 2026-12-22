// Menu Aset Tetap: register aset, aktivasi (akun & penyusutan), dan berita acara.
//
// Data aset dan BA disimpan di store (localStorage). Jurnalnya tidak disimpan: dihitung dari
// data lewat calc.js, sama seperti modul lain, dan ikut masuk Buku Besar dan Neraca.
import { useEffect, useMemo, useState } from 'react';
import { Card, Grid, Select, Stack, Table, Text } from '@mantine/core';
import StatCards from '@/components/StatCards.jsx';
import { Archive, Briefcase, Calculator, CheckCircle, ClipboardText, Clock, Coins, Eye, Package, SignOut } from '@/components/Icon.jsx';
import { useData } from '@/lib/store.jsx';
import { DocNumber, EmptyState, ListShell, PageIntro, RowMenu, StatusPill, TabBar } from '@/pages/Pembelian/components.jsx';
import { formatDate, rupiahShort } from '@/pages/Pembelian/utils.js';
import { personLabel, TODAY } from '@/pages/Pembelian/data.js';
import { accountBalances, buildLedger } from '@/pages/LaporanKeuangan/ledger.js';
import {
  ASSET_STATUS,
  BA_STATUS,
  BA_TYPES,
  CAN_REGISTER,
  can,
  CATEGORIES,
  categoryOf,
  LAST_RUN,
  monthEnd,
  addYm,
  SOURCES,
} from './data.js';
import { assetState } from './calc.js';
import { asetTabs, formatHash, parseHash } from './routes.js';
import { num, rp } from './ui.jsx';
import ImportModal from '@/components/ImportModal.jsx';
import { toast } from '@/pages/Pembelian/usePb.js';
import { AddMenu } from '@/pages/Produk/components.jsx';
import { isPublished, openingOf } from '@/pages/SaldoAwal/opening.js';
import { assetImport } from './assetImport.js';
import ImportEffect from './ImportEffect.jsx';
import AsetEdit from './AsetEdit.jsx';
import AsetForm from './AsetForm.jsx';
import AsetDetail from './AsetDetail.jsx';
import BaForm from './BaForm.jsx';
import BaDetail from './BaDetail.jsx';
import AsetTasks, { showsAsetTasks } from './AsetTasks.jsx';
import { ACCUM_PARENT, ASSET_PARENT, CategoryCard, GlCard } from './AsetSummary.jsx';

export default function Aset({ onNavigate }) {
  const { aset, setAset, contacts, pb, pbRole: role } = useData();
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
  const ctx = { aset, contacts, purchaseVendors: pb.vendors, role, go, onNavigate, saveAsset: upsert('assets'), saveBa: upsert('bas'), setAset };
  const { view, tab } = route;

  let body;
  if (view.name === 'new') body = <AsetForm ctx={ctx} />;
  else if (view.name === 'activate') body = <AsetForm ctx={ctx} assetId={view.id} />;
  else if (view.name === 'edit') body = <AsetEdit ctx={ctx} assetId={view.id} />;
  else if (view.name === 'detail') body = <AsetDetail ctx={ctx} id={view.id} />;
  else if (view.name === 'ba-new') body = <BaForm key={view.kind} ctx={ctx} assetId={view.assetId} kind={view.kind} />;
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
  const { aset, role, go, contacts, purchaseVendors, setAset } = ctx;
  const { assets, bas } = aset;
  const [importSpec, setImportSpec] = useState(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(null);
  const [baType, setBaType] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState('10');

  const data = useData();
  const opening = openingOf(data.journals);
  const openingLines = isPublished(opening) ? opening.lines : [];
  const saveImport = (records) => {
    setAset((s) => ({ ...s, assets: [...s.assets, ...records] }));
    setImportSpec(null);
    toast(`${records.length.toLocaleString('id-ID')} aset ditambahkan.`);
    // Buka tab yang berisi hasilnya: kalau tidak ada yang langsung aktif, asetnya di tab menunggu.
    if (!records.some((a) => a.activatedAt)) go({ name: 'tab', tab: 'menunggu' });
  };
  const items = useMemo(() => assets.map((a) => ({ a, st: assetState(a, bas) })), [assets, bas]);
  const count = (s) => items.filter((x) => x.st.status === s).length;
  const booked = items.filter((x) => x.st.status === 'aktif' || x.st.status === 'lunas');
  const sum = (f) => booked.reduce((n, x) => n + f(x), 0);
  const thisMonth = booked.reduce((n, x) => n + (x.st.monthly || 0), 0);

  const cost = sum((x) => x.a.cost);
  const accum = sum((x) => x.st.accum);
  const pendingCost = items.filter((x) => x.st.status === 'menunggu' && x.a.source === 'pembelian').reduce((n, x) => n + x.a.cost, 0);
  const nextRun = addYm(LAST_RUN, 1);
  const balances = useMemo(
    () => accountBalances(buildLedger(data), TODAY),
    [data.sales, data.salesReturns, data.pb, data.stockMoves, data.products, data.aset, data.journals, data.postedLedger], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Saringan kategori dari kartu: tab Berita acara tidak punya kolom kategori, jadi pindah ke Aktif.
  const pickCategory = (v) => {
    setCategory(category === v ? null : v);
    setPage(1);
    if (tab === 'ba') go({ name: 'tab', tab: 'aktif' });
  };

  const withTasks = showsAsetTasks(role, assets, bas);

  // Kartu ringkas, sama dengan Hutang Usaha dan Piutang Usaha: angka singkat, klik untuk menyaring.
  const stats = [
    {
      label: 'Total Aset',
      value: String(items.length - count('dilepas')),
      hint: `${count('aktif')} aktif · ${count('menunggu')} belum aktif · ${count('lunas')} habis disusutkan`,
      icon: Package,
      onClick: () => { setCategory(null); go({ name: 'tab', tab: 'aktif' }); },
      active: tab === 'aktif' && !category,
    },
    {
      label: 'Nilai Perolehan',
      value: rupiahShort(cost),
      hint: `${booked.length} aset di pembukuan`,
      icon: Briefcase,
    },
    {
      label: 'Nilai Buku',
      value: rupiahShort(cost - accum),
      hint: `Akumulasi penyusutan ${rupiahShort(accum)}`,
      icon: Coins,
    },
    {
      label: 'Penyusutan Bulan Ini',
      value: rupiahShort(thisMonth),
      hint: `Dijurnal ${formatDate(monthEnd(nextRun))}`,
      icon: Calculator,
    },
  ];

  // Tab sama dengan fitur lain: ikon di kiri, jumlah di dalam label.
  const TAB_ICONS = { aktif: CheckCircle, menunggu: Clock, lunas: Archive, dilepas: SignOut, ba: ClipboardText };
  const tabs = asetTabs.map((t) => ({
    ...t,
    icon: TAB_ICONS[t.value],
    label: `${t.label} (${t.value === 'ba' ? bas.length : count(t.value)})`,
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
          <Table.Td><RowMenu label={b.number} items={[{ label: 'Lihat detail', icon: Eye, onClick: () => go({ name: 'ba', id: b.id }) }]} /></Table.Td>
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
          </>
        }
        head={[{ label: 'Nomor' }, { label: 'Aset' }, { label: 'Jenis' }, { label: 'Tgl kejadian' }, { label: 'Dokumen' }, { label: 'Diajukan oleh' }, { label: 'Status' }, { label: 'Aksi', w: 60 }]}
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
        </Table.Td>
        <Table.Td>
          {/* Daftar hanya untuk melihat; aktifkan dan ajukan berita acara ada di detail aset. */}
          <RowMenu label={a.code} items={[{ label: 'Lihat detail', icon: Eye, onClick: () => go({ name: 'detail', id: a.id }) }]} />
        </Table.Td>
      </Table.Tr>
    ));
    const head = [
      { label: 'Aset' }, { label: 'Kategori' }, { label: 'Lokasi' }, { label: 'Diperoleh' }, { label: 'Nilai perolehan', align: 'right' },
      ...(waiting ? [{ label: 'Sumber' }] : [{ label: 'Akumulasi', align: 'right' }, { label: 'Nilai buku', align: 'right' }]),
      { label: 'Status' }, { label: 'Aksi', w: 60 },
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
        minWidth={1000}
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
          <AddMenu addLabel="Catat aset" importLabel="Impor aset" onAdd={() => go({ name: 'new' })} onImport={() => setImportSpec(assetImport({ assets, contacts, purchaseVendors, by: personLabel(role) }))} />
        )}
      />
      {importSpec && (
        <ImportModal
          spec={importSpec}
          summary={(rows) => <ImportEffect items={rows} spec={importSpec} assets={assets} openingLines={openingLines} />}
          onClose={() => setImportSpec(null)}
          onSave={saveImport}
        />
      )}
      <StatCards items={stats} />
      {/* Perlu tindakan di kiri, ringkasan nilai di kanan (kategori di atas, buku besar di bawah). */}
      {(withTasks || booked.length > 0) && (
        <Grid gutter="lg" align="stretch">
          {withTasks && (
            <Grid.Col span={{ base: 12, lg: booked.length ? 7 : 12 }}>
              <AsetTasks role={role} assets={assets} bas={bas} go={go} />
            </Grid.Col>
          )}
          {booked.length > 0 && (
            <Grid.Col span={{ base: 12, lg: withTasks ? 5 : 12 }}>
              <Stack gap="lg">
                <CategoryCard items={booked} active={category} onPick={pickCategory} />
                <GlCard cost={cost} accum={accum} ledgerCost={balances[ASSET_PARENT] ?? 0} ledgerAccum={balances[ACCUM_PARENT] ?? 0} pendingCost={pendingCost} />
              </Stack>
            </Grid.Col>
          )}
        </Grid>
      )}
      <Card withBorder radius="lg" padding={0} bg="white" style={{ overflow: 'hidden' }}>
        <TabBar tabs={tabs} value={tab} onChange={setTab} />
        {shell}
      </Card>
    </>
  );
}
