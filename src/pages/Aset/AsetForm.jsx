// Catat aset baru, atau aktifkan aset yang sudah tercatat (atur akun & penyusutan).
//
// Akun dipilih dari daftar yang sudah disaring sesuai perannya dan dicek lagi saat menyimpan:
// akun aset harus Aktiva Tetap, akumulasi harus pasangannya, beban harus Biaya Penyusutan,
// dan akun lawan hanya kas, bank, atau hutang (saldo awal: Ekuitas Saldo Awal).
import { useState } from 'react';
import { Box, Button, Card, Grid, Group, Select, SimpleGrid, Stack, Switch, Text, Textarea, TextInput } from '@mantine/core';
import DateField from '@/components/DateField.jsx';
import NumberField from '@/components/NumberField.jsx';
import { Briefcase, Calculator, Camera, IdentificationCard, Info, MapPin, Package } from '@/components/Icon.jsx';
import { DropField } from '@/components/DropField.jsx';
import { BackLink, Callout, CardHead, EmptyState, PageIntro } from '@/pages/Pembelian/components.jsx';
import JournalCard from '@/pages/Pembelian/JournalCard.jsx';
import { personLabel } from '@/pages/Pembelian/data.js';
import { roleLabel } from '@/pages/Pembelian/permissions.js';
import { toast } from '@/pages/Pembelian/usePb.js';
import { formatDate, uid } from '@/pages/Pembelian/utils.js';
import {
  ACCUM_ACCOUNTS,
  addYm,
  ASSET_ACCOUNTS,
  CAN_ACTIVATE,
  CAN_REGISTER,
  can,
  CATEGORIES,
  categoryOf,
  defaultExpense,
  defaultStart,
  DEP_EXPENSE_ACCOUNTS,
  FIRST_OPEN,
  LAST_RUN,
  LIFE_HINT,
  METHODS,
  monthEnd,
  monthLabel,
  nextAssetCode,
  OPENING_EQUITY,
  offsetAccounts,
  pairedAccum,
  SOURCES,
  TODAY,
  validateAccounts,
  ym,
} from './data.js';
import { acquisitionLines, assetState, schedule } from './calc.js';
import { row, rp } from './ui.jsx';
import VendorPicker from './VendorPicker.jsx';
import AssetTagField from './AssetTagField.jsx';

const blank = {
  name: '', category: null, source: 'manual', acqDate: '', cost: '', location: '', pic: '',
  brand: '', model: '', serial: '', condition: 'Baru', warrantyUntil: '', tag: '',
  vendorContactId: '', purchaseVendorId: '', vendorName: '', vendorPhone: '', vendorEmail: '', vendorAddress: '', note: '', files: [],
};

const defaultsFor = (a) => {
  const cat = categoryOf(a.category);
  const asset = a.accounts?.asset ?? cat?.asset ?? null;
  return {
    accounts: a.accounts ?? {
      asset,
      offset: a.source === 'saldo_awal' ? OPENING_EQUITY : null,
      accum: pairedAccum(asset),
      expense: defaultExpense(asset),
    },
    dep: a.dep ?? { method: 'garis_lurus', life: cat?.life ?? 4, residual: 0, start: defaultStart(a.acqDate), prior: 0, recordDate: TODAY },
  };
};

export default function AsetForm({ ctx, assetId }) {
  const { aset, contacts, purchaseVendors, role, go, saveAsset } = ctx;
  const existing = assetId ? aset.assets.find((a) => a.id === assetId) : null;
  const editing = !!existing;
  const st = existing ? assetState(existing, aset.bas) : null;
  // Akun & penyusutan hanya boleh diubah selama belum ada penyusutan yang dibukukan.
  const locked = existing?.activatedAt && st.posted.length > 0;

  const [f, setF] = useState(() => ({ ...blank, ...(existing ?? {}), cost: existing?.cost ?? '', files: existing?.files ?? [] }));
  const [activate, setActivate] = useState(true);
  const init = defaultsFor(existing ?? blank);
  const [acc, setAcc] = useState(init.accounts);
  const [dep, setDep] = useState(init.dep);
  const [tried, setTried] = useState(false);
  // Nilai dibaca saat event terjadi: di dalam updater setF, event.currentTarget sudah null.
  const set = (k) => (v) => {
    const value = v?.currentTarget ? v.currentTarget.value : v;
    setF((s) => ({ ...s, [k]: value }));
  };
  const setD = (k) => (v) => setDep((s) => ({ ...s, [k]: v }));

  const allowed = editing ? can(CAN_ACTIVATE, role) : can(CAN_REGISTER, role);
  if (!allowed || (editing && locked) || (editing && st.status === 'dilepas')) {
    return (
      <>
        <BackLink label="Kembali" onClick={() => (editing ? go({ name: 'detail', id: assetId }) : go({ name: 'tab', tab: 'aktif' }))} />
        <Card withBorder radius="lg" bg="white">
          <EmptyState
            icon={Briefcase}
            title={locked ? 'Akun dan penyusutan sudah terkunci' : 'Tidak bisa dibuka dengan peran ini'}
            text={locked ? 'Penyusutan aset ini sudah dibukukan. Perbaikan akun dilakukan lewat jurnal koreksi agar periode yang sudah lewat tidak berubah.' : `Mencatat dan mengaktifkan aset dilakukan Accounting. Anda melihat sebagai ${roleLabel(role)}.`}
          />
        </Card>
      </>
    );
  }

  const source = f.source;
  const doActivate = editing || activate;
  const isSaldo = source === 'saldo_awal';
  const pickCategory = (v) => {
    set('category')(v);
    const cat = categoryOf(v);
    if (!cat) return;
    setAcc((a) => ({ ...a, asset: cat.asset, accum: pairedAccum(cat.asset), expense: defaultExpense(cat.asset) ?? a.expense }));
    setDep((d) => ({ ...d, life: cat.life }));
  };
  const pickAssetAccount = (v) => setAcc((a) => ({ ...a, asset: v, accum: pairedAccum(v) ?? a.accum, expense: defaultExpense(v) ?? a.expense }));
  const pickDate = (v) => {
    set('acqDate')(v);
    if (v) setDep((d) => ({ ...d, start: defaultStart(v) }));
  };
  const startOptions = f.acqDate
    ? [-1, 0, 1, 2].map((n) => addYm(ym(f.acqDate), n)).map((m) => ({ value: m, label: monthLabel(m) }))
    : [];

  // --- Validasi
  const e = {};
  if (!f.name.trim()) e.name = 'Nama aset wajib diisi';
  if (!f.category) e.category = 'Pilih kategori';
  if (!f.acqDate) e.acqDate = 'Tanggal perolehan wajib diisi';
  else if (f.acqDate > TODAY) e.acqDate = 'Tidak boleh lewat dari hari ini';
  if (!(Number(f.cost) > 0)) e.cost = 'Nilai perolehan harus lebih dari 0';
  if (!f.location.trim()) e.location = 'Lokasi wajib diisi';
  const accErr = doActivate ? validateAccounts(acc, source) : {};
  if (doActivate) {
    if (dep.method !== 'tidak' && !(Number(dep.life) > 0)) e.life = 'Masa manfaat wajib diisi';
    if (Number(f.cost) > 0 && Number(dep.residual) >= Number(f.cost)) e.residual = 'Nilai sisa harus lebih kecil dari nilai perolehan';
    if (dep.method !== 'tidak' && !dep.start) e.start = 'Pilih bulan mulai';
    if (isSaldo) {
      if (Number(dep.prior) < 0 || Number(dep.prior) > Number(f.cost) - Number(dep.residual || 0)) e.prior = 'Melebihi nilai yang bisa disusutkan';
      if (!dep.recordDate) e.recordDate = 'Tanggal pencatatan wajib diisi';
      else if (dep.recordDate < FIRST_OPEN) e.recordDate = `Periode sebelum ${formatDate(FIRST_OPEN)} sudah ditutup`;
      else if (dep.recordDate > TODAY) e.recordDate = 'Tidak boleh lewat dari hari ini';
      else if (f.acqDate && dep.recordDate < f.acqDate) e.recordDate = 'Tidak boleh sebelum tanggal perolehan';
    }
  }
  const errors = { ...e, ...accErr };
  const ok = Object.keys(errors).length === 0;
  // Tombol simpan nonaktif selama isian wajib (bertanda *) belum lengkap, jadi pesan "wajib diisi"
  // tidak ditampilkan di tiap kolom. Kolom yang sudah diisi tapi nilainya salah
  // (mis. tanggal di masa depan) tetap langsung menunjukkan pesannya.
  const values = { ...f, ...acc, life: dep.life, residual: dep.residual, start: dep.start, prior: dep.prior, recordDate: dep.recordDate };
  const filled = (k) => { const v = values[k]; return v !== null && v !== undefined && String(v).trim() !== '' && !(k === 'cost' && Number(v) === 0); };
  const err = (k) => (tried || filled(k)) && errors[k];

  // --- Pratinjau
  const draft = {
    ...f,
    id: existing?.id ?? 'draft',
    code: (existing?.category || !f.category ? existing?.code : null) ?? (f.category ? nextAssetCode(aset.assets, f.category) : 'AST/…'),
    cost: Number(f.cost) || 0,
    accounts: acc,
    dep: { ...dep, life: Number(dep.life) || 0, residual: Number(dep.residual) || 0, prior: isSaldo ? Number(dep.prior) || 0 : 0, recordDate: isSaldo ? dep.recordDate : undefined },
    activatedAt: TODAY,
  };
  const sched = doActivate && draft.cost ? schedule(draft) : [];
  const late = sched.filter((r) => r.ym <= LAST_RUN && monthEnd(r.ym) < TODAY);
  const lateSum = late.reduce((n, r) => n + r.amount, 0);
  const acqLines = doActivate && ok && source !== 'pembelian' && !f.migration ? acquisitionLines(draft) : [];

  const submit = () => {
    setTried(true);
    if (!ok) return;
    const by = personLabel(role);
    const doc = {
      ...draft,
      id: existing?.id ?? uid('ast'),
      code: draft.code,
      name: f.name.trim(),
      location: f.location.trim(),
      createdBy: existing?.createdBy ?? by,
      createdAt: existing?.createdAt ?? TODAY,
      ...(doActivate
        ? { activatedAt: existing?.activatedAt && !locked ? existing.activatedAt : TODAY, activatedBy: by }
        : { accounts: null, dep: null, activatedAt: undefined }),
    };
    if (!doActivate) delete doc.activatedAt;
    saveAsset(doc);
    toast(doActivate ? `${doc.code} aktif dan mulai disusutkan.` : `${doc.code} dicatat. Aktifkan saat akunnya sudah pasti.`);
    go({ name: 'detail', id: doc.id });
  };

  const fieldProps = { size: 'sm', radius: 'md' };
  const back = () => (editing ? go({ name: 'detail', id: assetId }) : go({ name: 'tab', tab: 'aktif' }));
  const saveLabel = doActivate ? (editing && existing.activatedAt ? 'Simpan perubahan' : 'Simpan & aktifkan') : 'Simpan';
  return (
    <>
      <BackLink label={editing ? 'Kembali ke detail aset' : 'Kembali ke daftar aset'} onClick={() => (editing ? go({ name: 'detail', id: assetId }) : go({ name: 'tab', tab: 'aktif' }))} />
      <PageIntro
        icon={Briefcase}
        title={editing ? (existing.activatedAt ? `Ubah akun & penyusutan ${existing.code}` : `Aktifkan ${existing.code}`) : 'Catat aset'}
        description={editing ? 'Tentukan empat akun dan cara penyusutannya. Setelah penyusutan pertama dibukukan, bagian ini terkunci.' : 'Isi data aset. Akun dan penyusutan bisa langsung diatur atau menyusul.'}
      />

      <Grid gutter="lg" align="stretch">
        <Grid.Col span={{ base: 12, lg: 8.5 }}>
          <Stack gap="lg">
            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={IdentificationCard} desc="Nama, kategori, dan nilai perolehan">Identitas aset</CardHead>
              </Box>
              <Stack gap="md" p="lg">
                {editing && source === 'pembelian' && (
                  <Callout tone="info" title="Dari Pembelian">{SOURCES.pembelian.hint}{existing.sourceRef ? ` (${existing.sourceRef}).` : '.'}</Callout>
                )}
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                  <TextInput {...fieldProps} label="Nama aset" withAsterisk value={f.name} onChange={set('name')} error={err('name')} placeholder="mis. Genset Cummins 40 kVA" />
                  <Select {...fieldProps} label="Kategori" withAsterisk data={CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} value={f.category} onChange={pickCategory} error={err('category')} disabled={editing && !!existing.category} placeholder="Pilih kategori aset" />
                  <DateField {...fieldProps} label="Tanggal perolehan" withAsterisk placeholder="Pilih tanggal" value={f.acqDate} max={TODAY} onChange={(ev) => pickDate(ev.currentTarget.value)} error={err('acqDate')} disabled={editing && source === 'pembelian'} />
                  <NumberField {...fieldProps} money label="Nilai perolehan" withAsterisk placeholder="0" value={f.cost} onChange={set('cost')} error={err('cost')} disabled={editing && source === 'pembelian'} description={source === 'pembelian' ? 'Dari faktur pembelian' : 'Harga beli + ongkos kirim & pasang'} />
                </SimpleGrid>
              </Stack>
            </Card>

            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Package} desc="Kondisi, merek, nomor seri, dan garansi">Spesifikasi</CardHead>
              </Box>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md" p="lg">
                <Select {...fieldProps} label="Kondisi saat diperoleh" data={['Baru', 'Bekas']} value={f.condition} onChange={set('condition')} allowDeselect={false} placeholder="Pilih kondisi" />
                <TextInput {...fieldProps} label="Merek" value={f.brand} onChange={set('brand')} placeholder="mis. Cummins" />
                <TextInput {...fieldProps} label="Tipe / model" value={f.model} onChange={set('model')} placeholder="mis. C40D5" />
                <TextInput {...fieldProps} label="Nomor seri" value={f.serial} onChange={set('serial')} placeholder="Lihat label di badan aset" />
                <DateField {...fieldProps} label="Garansi sampai" value={f.warrantyUntil} onChange={(ev) => set('warrantyUntil')(ev.currentTarget.value)} placeholder="Pilih tanggal akhir garansi" />
              </SimpleGrid>
            </Card>

            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={MapPin} desc="Tempat aset, PIC, vendor, dan keterangan">Lokasi & vendor aset</CardHead>
              </Box>
              <Stack gap="md" p="lg">
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                  <TextInput {...fieldProps} label="Lokasi" withAsterisk value={f.location} onChange={set('location')} error={err('location')} placeholder="mis. Tower A · Lt. 3 · Ruang Admin" />
                  <TextInput {...fieldProps} label="Penanggung jawab (PIC)" value={f.pic} onChange={set('pic')} placeholder="mis. Rudi Hermawan" />
                </SimpleGrid>
                <VendorPicker value={f} contacts={contacts} purchaseVendors={purchaseVendors} onChange={(patch) => setF((s) => ({ ...s, ...patch }))} />
                <AssetTagField assets={aset.assets} value={f.tag} onChange={set('tag')} />
                <Textarea {...fieldProps} label="Catatan aset" autosize minRows={2} value={f.note} onChange={set('note')} placeholder="Keterangan tambahan tentang aset" />
              </Stack>
            </Card>

            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Camera} desc="Opsional. Membantu mengenali aset saat cek fisik">Foto & dokumen</CardHead>
              </Box>
              <Box p="lg">
                <DropField
                  label="Berkas aset"
                  multiple
                  accept="image/*,.pdf"
                  hint="Foto aset, label nomor seri, kartu garansi, atau manual (JPG, PNG, PDF)"
                  value={f.files}
                  onChange={set('files')}
                />
              </Box>
            </Card>

            <Card withBorder radius="lg" padding={0} bg="white">
              <Group justify="space-between" px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Calculator} desc="Empat akun dan cara penyusutannya">Akun & penyusutan</CardHead>
                {!editing && <Switch label="Atur sekarang" checked={activate} onChange={(ev) => setActivate(ev.currentTarget.checked)} />}
              </Group>
              {!doActivate ? (
                <Text fz="xs" c="slate.6" p="lg">Aset dicatat dengan status Menunggu aktivasi. Belum ada jurnal dan penyusutan sampai Accounting mengaktifkannya.</Text>
              ) : (
                <Stack gap="md" p="lg">
                  <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                    <Select {...fieldProps} searchable label="Akun aset" withAsterisk data={ASSET_ACCOUNTS} value={acc.asset} onChange={pickAssetAccount} error={err('asset')} disabled={source === 'pembelian'} description={source === 'pembelian' ? 'Mengikuti akun yang sudah dijurnal di Pembelian' : undefined} placeholder="Pilih akun Aktiva Tetap" />
                    {source !== 'pembelian' ? (
                      <Select {...fieldProps} searchable label={isSaldo ? 'Akun lawan (saldo awal)' : 'Dibayar dari / terhutang ke'} withAsterisk data={offsetAccounts(source)} value={acc.offset} onChange={(v) => setAcc((a) => ({ ...a, offset: v }))} error={err('offset')} readOnly={isSaldo} placeholder="Pilih kas, bank, atau hutang" />
                    ) : (
                      <TextInput {...fieldProps} label="Akun lawan" value="Tidak perlu: sudah lewat faktur" readOnly />
                    )}
                    <Select {...fieldProps} searchable label="Akumulasi penyusutan" withAsterisk data={ACCUM_ACCOUNTS} value={acc.accum} onChange={(v) => setAcc((a) => ({ ...a, accum: v }))} error={err('accum')} description="Otomatis pasangan akun aset" placeholder="Pilih akun akumulasi" />
                    <Select {...fieldProps} searchable label="Beban penyusutan" withAsterisk data={DEP_EXPENSE_ACCOUNTS} value={acc.expense} onChange={(v) => setAcc((a) => ({ ...a, expense: v }))} error={err('expense')} placeholder="Pilih akun beban" />
                  </SimpleGrid>
                  <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }} spacing="md">
                    <Select {...fieldProps} label="Metode" allowDeselect={false} data={METHODS} value={dep.method} onChange={setD('method')} />
                    <NumberField {...fieldProps} label="Masa manfaat" unit="tahun" min={1} max={40} placeholder="4" value={dep.life} onChange={setD('life')} error={err('life')} disabled={dep.method === 'tidak'} />
                    <NumberField {...fieldProps} money label="Nilai sisa" placeholder="0" value={dep.residual} onChange={setD('residual')} error={err('residual')} disabled={dep.method === 'tidak'} />
                    <Select {...fieldProps} label="Mulai disusutkan" allowDeselect={false} data={startOptions} value={dep.start} onChange={setD('start')} error={err('start')} disabled={dep.method === 'tidak' || !f.acqDate} placeholder="Isi tanggal dulu" />
                  </SimpleGrid>
                  <Text fz="xs" c="slate.6">{LIFE_HINT}. Dibeli sampai tanggal 15 disusutkan mulai bulan itu, setelahnya mulai bulan berikutnya.</Text>
                  {isSaldo && (
                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                      <NumberField {...fieldProps} money label="Akumulasi sebelum dicatat" placeholder="0" value={dep.prior} onChange={setD('prior')} error={err('prior')} description="Dari daftar aset atau laporan keuangan lama" />
                      <DateField {...fieldProps} label="Tanggal dicatat" withAsterisk placeholder="Pilih tanggal" value={dep.recordDate ?? ''} min={FIRST_OPEN} max={TODAY} onChange={(ev) => setD('recordDate')(ev.currentTarget.value)} error={err('recordDate')} description="Penyusutan di aplikasi mulai bulan ini" />
                    </SimpleGrid>
                  )}
                </Stack>
              )}
            </Card>
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 3.5 }}>
          <Stack gap="lg" style={{ position: 'sticky', top: 76 }}>
            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Info} desc="Dihitung dari isian di kiri">Ringkasan</CardHead>
              </Box>
              <Stack gap={6} p="lg">
                {row('Kode', draft.code)}
                {row('Nilai perolehan', rp(draft.cost))}
                {doActivate && dep.method !== 'tidak' && sched.length > 0 && (
                  <>
                    {isSaldo && row('Akumulasi awal', rp(draft.dep.prior))}
                    {row('Penyusutan per bulan', rp(sched[0].amount), { fw: 700 })}
                    {row('Mulai', monthLabel(sched[0].ym))}
                    {row('Habis', monthLabel(sched[sched.length - 1].ym))}
                  </>
                )}
                {doActivate && dep.method === 'tidak' && <Text fz="xs" c="slate.6">Tidak disusutkan, mis. tanah atau aset dalam pembangunan.</Text>}
                {!doActivate && <Text fz="xs" c="slate.6">Belum ada penyusutan sampai aset diaktifkan.</Text>}
              </Stack>
              {/* Tombol simpan ada di sini, aktif setelah semua isian wajib lengkap. */}
              <Stack gap="xs" px="lg" pb="lg" pt="md" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                <Button radius="md" fullWidth disabled={!ok} onClick={submit}>{saveLabel}</Button>
                <Button radius="md" fullWidth variant="default" onClick={back}>Batal</Button>
              </Stack>
            </Card>
            {late.length > 0 && (
              <Callout tone="warn" title={`${late.length} bulan penyusutan susulan`}>
                {monthLabel(late[0].ym)}{late.length > 1 ? ` s.d. ${monthLabel(late[late.length - 1].ym)}` : ''} sudah lewat. Dibukukan sekaligus {rp(lateSum)} pada {formatDate(TODAY < FIRST_OPEN ? FIRST_OPEN : TODAY)}, tidak ditulis mundur ke bulan yang sudah ditutup.
              </Callout>
            )}
            {doActivate && (
              <JournalCard
                title="Jurnal perolehan"
                lines={acqLines}
                description={source === 'pembelian' ? undefined : `Tanggal ${formatDate(isSaldo ? dep.recordDate || TODAY : f.acqDate && f.acqDate >= FIRST_OPEN ? f.acqDate : FIRST_OPEN)}`}
                empty={source === 'pembelian' ? 'Tidak ada: nilai aset sudah dijurnal lewat faktur pembelian.' : 'Lengkapi data dan akun untuk melihat jurnalnya.'}
              />
            )}
          </Stack>
        </Grid.Col>
      </Grid>

    </>
  );
}
