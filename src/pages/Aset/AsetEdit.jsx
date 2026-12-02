// Ubah data aset, bisa dibuka di semua kondisi aset. Yang boleh diubah mengikuti kondisinya:
// - Data pengenal (nama, merek, tipe, nomor seri, vendor, catatan) dan foto & dokumen selalu bisa.
// - Tanggal dan nilai perolehan terkunci setelah aset aktif, karena sudah dijurnal (koreksi lewat
//   jurnal umum). Aset dari Pembelian mengikuti fakturnya.
// - Lokasi dan PIC aset aktif diubah lewat berita acara Pindah lokasi / PIC supaya ada serah terimanya.
// - Kategori menentukan kode dan akun aset, jadi tidak diubah di sini.
// Akun & penyusutan punya halamannya sendiri (Ubah akun & penyusutan) selama belum ada penyusutan dibukukan.
import { useState } from 'react';
import { Box, Button, Card, Grid, Select, SimpleGrid, Stack, Text, Textarea, TextInput } from '@mantine/core';
import DateField from '@/components/DateField.jsx';
import NumberField from '@/components/NumberField.jsx';
import { DropField } from '@/components/DropField.jsx';
import { Briefcase, Camera, Info, Lock, MapPin, Package, PencilSimple } from '@/components/Icon.jsx';
import { BackLink, Callout, CardHead, EmptyState, PageIntro } from '@/pages/Pembelian/components.jsx';
import { roleLabel } from '@/pages/Pembelian/permissions.js';
import { toast } from '@/pages/Pembelian/usePb.js';
import { CAN_ACTIVATE, CAN_REGISTER, CAN_SUBMIT_BA, can, CATEGORIES, SOURCES, TODAY } from './data.js';
import { assetState } from './calc.js';
import { row, rp } from './ui.jsx';
import VendorPicker from './VendorPicker.jsx';
import AssetTagField from './AssetTagField.jsx';

const TEXT_KEYS = ['name', 'location', 'pic', 'condition', 'brand', 'model', 'serial', 'warrantyUntil', 'tag', 'vendorContactId', 'purchaseVendorId', 'vendorName', 'vendorPhone', 'vendorEmail', 'vendorAddress', 'note'];

export default function AsetEdit({ ctx, assetId }) {
  const { aset, contacts, purchaseVendors, role, go, saveAsset } = ctx;
  const a = aset.assets.find((x) => x.id === assetId);
  const [f, setF] = useState(() => (a ? { ...Object.fromEntries(TEXT_KEYS.map((k) => [k, a[k] ?? ''])), acqDate: a.acqDate ?? '', cost: a.cost ?? '', files: a.files ?? [] } : null));
  const [tried, setTried] = useState(false);
  const back = () => go({ name: 'detail', id: assetId });

  if (!a || !can(CAN_REGISTER, role)) {
    return (
      <>
        <BackLink label="Kembali ke detail aset" onClick={a ? back : () => go({ name: 'tab', tab: 'aktif' })} />
        <Card withBorder radius="lg" bg="white">
          <EmptyState
            icon={Briefcase}
            title={a ? 'Tidak bisa dibuka dengan peran ini' : 'Aset tidak ditemukan'}
            text={a ? `Data aset diubah oleh Accounting. Anda melihat sebagai ${roleLabel(role)}.` : 'Mungkin sudah dihapus atau tautannya salah.'}
          />
        </Card>
      </>
    );
  }

  const st = assetState(a, aset.bas);
  const active = !!a.activatedAt;
  const dilepas = st.status === 'dilepas';
  const lockValue = active || a.source === 'pembelian' || dilepas;
  const lockPlace = active || dilepas;
  const valueWhy = a.source === 'pembelian' ? 'Mengikuti faktur pembelian' : 'Sudah dijurnal. Koreksi lewat jurnal umum';
  const placeWhy = dilepas ? 'Aset sudah dilepas' : 'Pindah lewat berita acara Pindah lokasi / PIC';
  const canMove = active && !dilepas && !st.pending && can(CAN_SUBMIT_BA, role);
  const canEditAccounts = active && st.posted.length === 0 && !dilepas && can(CAN_ACTIVATE, role);

  const set = (k) => (v) => {
    const value = v?.currentTarget ? v.currentTarget.value : v;
    setF((s) => ({ ...s, [k]: value }));
  };

  const e = {};
  if (!f.name.trim()) e.name = 'Nama aset wajib diisi';
  if (!f.location.trim()) e.location = 'Lokasi wajib diisi';
  if (!lockValue) {
    if (!f.acqDate) e.acqDate = 'Tanggal perolehan wajib diisi';
    else if (f.acqDate > TODAY) e.acqDate = 'Tidak boleh lewat dari hari ini';
    if (!(Number(f.cost) > 0)) e.cost = 'Nilai perolehan harus lebih dari 0';
  }
  const ok = Object.keys(e).length === 0;
  const changed =
    TEXT_KEYS.some((k) => (f[k] ?? '').trim() !== (a[k] ?? '').trim()) ||
    f.acqDate !== (a.acqDate ?? '') ||
    Number(f.cost) !== Number(a.cost) ||
    f.files.join('|') !== (a.files ?? []).join('|');
  const err = (k) => (tried || String(f[k] ?? '').trim() !== '') && e[k];

  const submit = () => {
    setTried(true);
    if (!ok || !changed) return;
    const doc = { ...a, ...Object.fromEntries(TEXT_KEYS.map((k) => [k, (f[k] ?? '').trim()])), files: f.files };
    if (!lockValue) Object.assign(doc, { acqDate: f.acqDate, cost: Number(f.cost) });
    saveAsset(doc);
    toast(`Data ${a.code} diperbarui.`);
    back();
  };

  const fieldProps = { size: 'sm', radius: 'md' };
  const locks = [
    lockValue && ['Tanggal & nilai perolehan', valueWhy],
    lockPlace && ['Lokasi & PIC', placeWhy, canMove && { label: 'Pindah lokasi / PIC', to: { name: 'ba-new', assetId: a.id, kind: 'mutasi' } }],
    ['Kategori', 'Menentukan kode dan akun aset'],
    active && !canEditAccounts && ['Akun & penyusutan', dilepas ? 'Aset sudah dilepas' : 'Penyusutan sudah dibukukan'],
  ].filter(Boolean);

  return (
    <>
      <BackLink label="Kembali ke detail aset" onClick={back} />
      <PageIntro icon={PencilSimple} title={`Ubah ${a.code}`} description="Perbarui data pengenal, tempat, serta foto & dokumen aset." />

      <Grid gutter="lg" align="stretch">
        <Grid.Col span={{ base: 12, lg: 8.5 }}>
          <Stack gap="lg">
            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Package} desc="Nama, kategori, nilai, dan tempatnya">Data aset</CardHead>
              </Box>
              <Stack gap="md" p="lg">
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                  <TextInput {...fieldProps} label="Nama aset" withAsterisk value={f.name} onChange={set('name')} error={err('name')} placeholder="mis. Genset Cummins 40 kVA" />
                  <Select {...fieldProps} label="Kategori" data={CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} value={a.category} disabled description="Menentukan kode dan akun aset" />
                  <DateField {...fieldProps} label="Tanggal perolehan" withAsterisk placeholder="Pilih tanggal" value={f.acqDate} max={TODAY} onChange={(ev) => set('acqDate')(ev.currentTarget.value)} error={err('acqDate')} disabled={lockValue} description={lockValue ? valueWhy : undefined} />
                  <NumberField {...fieldProps} money label="Nilai perolehan" withAsterisk placeholder="0" value={f.cost} onChange={set('cost')} error={err('cost')} disabled={lockValue} description={lockValue ? valueWhy : 'Harga beli + ongkos kirim & pasang'} />
                  <TextInput {...fieldProps} label="Lokasi" withAsterisk value={f.location} onChange={set('location')} error={err('location')} disabled={lockPlace} description={lockPlace ? placeWhy : undefined} placeholder="mis. Tower A · Lt. 3 · Ruang Admin" />
                  <TextInput {...fieldProps} label="Penanggung jawab (PIC)" value={f.pic} onChange={set('pic')} disabled={lockPlace} description={lockPlace ? placeWhy : undefined} placeholder="mis. Rudi Hermawan" />
                  <Select {...fieldProps} label="Kondisi saat diperoleh" data={['Baru', 'Bekas']} value={f.condition || null} onChange={set('condition')} allowDeselect={false} placeholder="Pilih kondisi" />
                  <TextInput {...fieldProps} label="Merek" value={f.brand} onChange={set('brand')} placeholder="mis. Cummins" />
                  <TextInput {...fieldProps} label="Tipe / model" value={f.model} onChange={set('model')} placeholder="mis. C40D5" />
                  <TextInput {...fieldProps} label="Nomor seri" value={f.serial} onChange={set('serial')} placeholder="Lihat label di badan aset" />
                  <DateField {...fieldProps} label="Garansi sampai" value={f.warrantyUntil} onChange={(ev) => set('warrantyUntil')(ev.currentTarget.value)} placeholder="Pilih tanggal akhir garansi" />
                  <AssetTagField assets={aset.assets} value={f.tag} onChange={set('tag')} />
                </SimpleGrid>
                <VendorPicker value={f} contacts={contacts} purchaseVendors={purchaseVendors} onChange={(patch) => setF((s) => ({ ...s, ...patch }))} />
                <Textarea {...fieldProps} label="Catatan aset" autosize minRows={2} value={f.note} onChange={set('note')} placeholder="Keterangan tambahan tentang aset" />
              </Stack>
            </Card>

            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Camera} desc="Membantu mengenali aset saat cek fisik">Foto & dokumen</CardHead>
              </Box>
              <Box p="lg">
                <DropField label="Berkas aset" multiple accept="image/*,.pdf" hint="Foto aset, label nomor seri, kartu garansi, atau manual (JPG, PNG, PDF)" value={f.files} onChange={set('files')} />
              </Box>
            </Card>
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 3.5 }}>
          <Stack gap="lg" style={{ position: 'sticky', top: 76 }}>
            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Info} desc={SOURCES[a.source]?.label}>Ringkasan</CardHead>
              </Box>
              <Stack gap={6} p="lg">
                {row('Kode', a.code)}
                {row('Nilai perolehan', rp(lockValue ? a.cost : Number(f.cost) || 0))}
                {row('Berkas', `${f.files.length} berkas`)}
              </Stack>
              <Stack gap="xs" px="lg" pb="lg" pt="md" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                <Button radius="md" fullWidth disabled={!ok || !changed} onClick={submit}>Simpan perubahan</Button>
                <Button radius="md" fullWidth variant="default" onClick={back}>Batal</Button>
              </Stack>
            </Card>

            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Lock} desc="Diubah lewat jalurnya sendiri">Tidak diubah di sini</CardHead>
              </Box>
              <Stack gap="sm" p="lg">
                {locks.map(([label, why, link]) => (
                  <Box key={label}>
                    <Text fz="sm" fw={600} c="slate.9">{label}</Text>
                    <Text fz="xs" c="slate.6">{why}</Text>
                    {link && (
                      <Button size="compact-xs" variant="light" radius="md" mt={6} leftSection={<MapPin size={13} />} onClick={() => go(link.to)}>
                        {link.label}
                      </Button>
                    )}
                  </Box>
                ))}
                {canEditAccounts && (
                  <Callout tone="info" title="Akun & penyusutan masih bisa diubah">
                    Belum ada penyusutan yang dibukukan.{' '}
                    <Text span fz="xs" fw={700} c="primary.9" style={{ cursor: 'pointer' }} onClick={() => go({ name: 'activate', id: a.id })}>Ubah akun & penyusutan</Text>
                  </Callout>
                )}
              </Stack>
            </Card>
          </Stack>
        </Grid.Col>
      </Grid>
    </>
  );
}
