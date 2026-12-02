// Ajukan berita acara aset.
//
// Datanya (jenis, tanggal, nilai, akun) selalu diisi di sini: itulah yang disetujui dan
// dijurnal. Dokumennya ada dua jalan, sesuai Pengaturan BA:
//   - Buat dari ProApps: PDF disusun dari data ini, tanda tangan pengaju & penyetuju dari log.
//   - Pakai dokumen sendiri: BA template klien yang sudah ditandatangani, diunggah di sini.
// Dokumen BA dipisah dari bukti pendukung (foto, laporan polisi, surat vendor).
import { useState } from 'react';
import { Box, Button, Card, Grid, SegmentedControl, Select, SimpleGrid, Stack, Text, Textarea, TextInput, UnstyledButton } from '@mantine/core';
import DateField from '@/components/DateField.jsx';
import { DropField } from '@/components/DropField.jsx';
import NumberField from '@/components/NumberField.jsx';
import { ClipboardText, FileText, Info, Paperclip } from '@/components/Icon.jsx';
import { BackLink, Callout, CardHead, EmptyState, FormActions, PageIntro } from '@/pages/Pembelian/components.jsx';
import JournalCard from '@/pages/Pembelian/JournalCard.jsx';
import { personLabel, personTitle } from '@/pages/Pembelian/data.js';
import { logEntry, roleLabel } from '@/pages/Pembelian/permissions.js';
import { toast } from '@/pages/Pembelian/usePb.js';
import { formatDate, uid } from '@/pages/Pembelian/utils.js';
import {
  BA_TYPES,
  CAN_SUBMIT_BA,
  can,
  DOC_MODES,
  EXTRA_SIGNERS,
  nextBaNumber,
  RECEIPT_ACCOUNTS,
  TODAY,
} from './data.js';
import { assetState, disposalLines, disposalValues, openDate } from './calc.js';
import { row, rp } from './ui.jsx';

export default function BaForm({ ctx, assetId }) {
  const { aset, role, go, saveBa } = ctx;
  const { settings } = aset;
  const eligible = aset.assets
    .map((a) => ({ a, st: assetState(a, aset.bas) }))
    .filter(({ a, st }) => a.activatedAt && st.status !== 'dilepas' && !st.pending);
  const [assetPick, setAssetPick] = useState(eligible.some((x) => x.a.id === assetId) ? assetId : null);
  const [type, setType] = useState(null);
  const [eventDate, setEventDate] = useState(TODAY);
  const [story, setStory] = useState('');
  const [proceeds, setProceeds] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [location, setLocation] = useState('');
  const [pic, setPic] = useState('');
  const [docMode, setDocMode] = useState(settings.docMode === 'keduanya' ? 'sistem' : settings.docMode);
  const [docFiles, setDocFiles] = useState([]);
  const [clientNo, setClientNo] = useState('');
  const [evidence, setEvidence] = useState([]);
  const [tried, setTried] = useState(false);

  const back = () => (assetId ? go({ name: 'detail', id: assetId }) : go({ name: 'tab', tab: 'ba' }));
  if (!can(CAN_SUBMIT_BA, role)) {
    return (
      <>
        <BackLink label="Kembali" onClick={back} />
        <Card withBorder radius="lg" bg="white">
          <EmptyState icon={ClipboardText} title="Tidak bisa mengajukan dengan peran ini" text={`Berita acara diajukan Accounting, Gudang, atau Building Manager. Anda melihat sebagai ${roleLabel(role)}.`} />
        </Card>
      </>
    );
  }

  const asset = aset.assets.find((a) => a.id === assetPick);
  const t = type ? BA_TYPES[type] : null;
  const money = t && t.proceeds !== 'none' ? Number(proceeds) || 0 : 0;
  const journalDate = eventDate ? openDate(eventDate, TODAY) : TODAY;
  const v = asset && t?.journal ? disposalValues(asset, { journalDate, proceeds: money, type }) : null;
  const draftBa = { type, receiptAccount: receipt, proceeds: money };
  const lines = v && (money === 0 || receipt) ? disposalLines(asset, draftBa, v) : [];

  // --- Validasi
  const e = {};
  if (!asset) e.asset = 'Pilih aset';
  if (!type) e.type = 'Pilih jenis berita acara';
  if (!eventDate) e.eventDate = 'Tanggal kejadian wajib diisi';
  else if (eventDate > TODAY) e.eventDate = 'Tidak boleh lewat dari hari ini';
  else if (asset && eventDate < asset.acqDate) e.eventDate = `Tidak boleh sebelum tanggal perolehan (${formatDate(asset.acqDate)})`;
  if (story.trim().length < 10) e.story = 'Ceritakan kejadiannya (minimal 10 karakter)';
  if (t?.proceeds === 'required' && !(money > 0)) e.proceeds = `${t.proceedsLabel} wajib diisi`;
  if (money > 0 && !receipt) e.receipt = 'Pilih akun penerimaan';
  if (type === 'mutasi') {
    const sameLoc = !location.trim() || location.trim() === asset?.location;
    const samePic = !pic.trim() || pic.trim() === asset?.pic;
    if (sameLoc && samePic) e.mutasi = 'Isi lokasi atau PIC baru yang berbeda dari sekarang';
  }
  if (docMode === 'unggah' && !docFiles.length) e.docFiles = 'Unggah dokumen BA yang sudah ditandatangani';
  if (t?.evidenceRequired && !evidence.length) e.evidence = 'Lampirkan laporan kehilangan dari kepolisian atau pengelola';
  const ok = Object.keys(e).length === 0;
  const err = (k) => tried && e[k];

  const submit = () => {
    setTried(true);
    if (!ok) return;
    const number = nextBaNumber(aset.bas, TODAY);
    const doc = {
      id: uid('ba'),
      number,
      assetId: asset.id,
      type,
      eventDate,
      story: story.trim(),
      proceeds: money,
      receiptAccount: money > 0 ? receipt : undefined,
      mutasi: type === 'mutasi'
        ? { location: location.trim() || asset.location, pic: pic.trim() || asset.pic, fromLocation: asset.location, fromPic: asset.pic }
        : undefined,
      docMode,
      docFiles: docMode === 'unggah' ? docFiles : [],
      clientNo: docMode === 'unggah' ? clientNo.trim() || undefined : undefined,
      evidence,
      status: 'diajukan',
      createdBy: personLabel(role),
      createdRole: role,
      createdAt: TODAY,
      log: [logEntry(role, 'ajukan')],
    };
    saveBa(doc);
    toast(`${number} diajukan ke Chief Finance.`);
    go({ name: 'ba', id: doc.id });
  };

  const fieldProps = { size: 'sm', radius: 'md' };
  const modes = settings.docMode === 'keduanya' ? DOC_MODES : DOC_MODES.filter((m) => m.value === settings.docMode);
  const signers = [
    `Diajukan oleh: ${personLabel(role).split(' · ')[0]} (tercatat saat diajukan)`,
    ...settings.signers.map((s) => `${EXTRA_SIGNERS.find((x) => x.value === s)?.label}: kolom kosong, ditandatangani setelah dicetak`),
    `Disetujui oleh: ${personTitle('cfo')} (tercatat saat disetujui)`,
  ];

  return (
    <>
      <BackLink label={assetId ? 'Kembali ke detail aset' : 'Kembali ke daftar berita acara'} onClick={back} />
      <PageIntro icon={ClipboardText} title="Ajukan berita acara" description="Isi kejadiannya di sini. Setelah disetujui Chief Finance, jurnalnya dibuat otomatis." />

      <Grid gutter="lg" align="flex-start">
        <Grid.Col span={{ base: 12, lg: 8.5 }}>
          <Stack gap="lg">
            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={ClipboardText} desc="Aset, jenis kejadian, dan kronologinya">Kejadian</CardHead>
              </Box>
              <Stack gap="md" p="lg">
                <Select
                  {...fieldProps}
                  searchable
                  label="Aset"
                  withAsterisk
                  placeholder="Cari kode atau nama aset"
                  data={eligible.map(({ a }) => ({ value: a.id, label: `${a.code} · ${a.name}` }))}
                  value={assetPick}
                  onChange={setAssetPick}
                  error={err('asset')}
                  description={asset ? `${asset.location}${asset.pic ? ` · PIC ${asset.pic}` : ''}` : 'Aset yang sudah punya BA menunggu tidak muncul di sini'}
                />
                <Box>
                  <Text fz="sm" fw={500} mb={6}>Jenis <Text span c="red">*</Text></Text>
                  <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="sm">
                    {Object.entries(BA_TYPES).map(([value, bt]) => {
                      const on = type === value;
                      return (
                        <UnstyledButton
                          key={value}
                          onClick={() => setType(value)}
                          aria-pressed={on}
                          p="sm"
                          style={{
                            border: `1px solid var(--mantine-color-${on ? 'primary-9' : 'gray-3'})`,
                            borderRadius: 'var(--mantine-radius-md)',
                            background: on ? 'var(--mantine-color-primary-0)' : 'white',
                          }}
                        >
                          <Text fz="sm" fw={700} c={on ? 'primary.9' : 'slate.9'}>{bt.label}</Text>
                          <Text fz={11} c="slate.6" lh={1.4}>{bt.desc}</Text>
                        </UnstyledButton>
                      );
                    })}
                  </SimpleGrid>
                  {err('type') && <Text fz="xs" c="red.7" mt={4}>{e.type}</Text>}
                </Box>
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                  <DateField {...fieldProps} label="Tanggal kejadian" withAsterisk value={eventDate} min={asset?.acqDate} max={TODAY} onChange={(ev) => setEventDate(ev.currentTarget.value)} error={err('eventDate')} />
                  {t && t.proceeds !== 'none' && (
                    <NumberField {...fieldProps} money label={t.proceedsLabel} withAsterisk={t.proceeds === 'required'} value={proceeds} onChange={setProceeds} error={err('proceeds')} description={t.proceeds === 'optional' ? 'Kosongkan bila tidak ada' : undefined} />
                  )}
                  {money > 0 && (
                    <Select {...fieldProps} searchable label="Diterima di" withAsterisk data={RECEIPT_ACCOUNTS} value={receipt} onChange={setReceipt} error={err('receipt')} description="Kas, bank, atau piutang bila belum dibayar" />
                  )}
                </SimpleGrid>
                {type === 'mutasi' && (
                  <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                    <TextInput {...fieldProps} label="Lokasi baru" placeholder={asset?.location} value={location} onChange={(ev) => setLocation(ev.currentTarget.value)} error={err('mutasi')} />
                    <TextInput {...fieldProps} label="PIC baru" placeholder={asset?.pic} value={pic} onChange={(ev) => setPic(ev.currentTarget.value)} />
                  </SimpleGrid>
                )}
                <Textarea {...fieldProps} label="Kronologi" withAsterisk autosize minRows={3} placeholder="Apa yang terjadi, kapan, siapa yang memeriksa, dan di mana asetnya sekarang" value={story} onChange={(ev) => setStory(ev.currentTarget.value)} error={err('story')} />
              </Stack>
            </Card>

            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={FileText} desc="Dokumen resmi yang ditandatangani">Dokumen berita acara</CardHead>
              </Box>
              <Stack gap="md" p="lg">
                {modes.length > 1 ? (
                  <SegmentedControl radius="md" fullWidth value={docMode} onChange={setDocMode} data={modes.map((m) => ({ value: m.value, label: m.label }))} />
                ) : (
                  <Text fz="xs" c="slate.6">Pengaturan perusahaan: {modes[0].label.toLowerCase()}.</Text>
                )}
                <Text fz="xs" c="slate.7">{DOC_MODES.find((m) => m.value === docMode).hint}</Text>
                {docMode === 'unggah' ? (
                  <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                    <DropField label="Berkas BA" withAsterisk value={docFiles} onChange={setDocFiles} error={err('docFiles')} accept=".pdf,image/*" hint="PDF atau foto BA yang sudah ditandatangani" />
                    <TextInput {...fieldProps} label="Nomor BA perusahaan" placeholder="mis. BA-ENG/11/2026/007" value={clientNo} onChange={(ev) => setClientNo(ev.currentTarget.value)} description="Opsional. Nomor ProApps tetap dibuat untuk jurnal." />
                  </SimpleGrid>
                ) : (
                  <Box p="sm" bg="slate.0" style={{ borderRadius: 'var(--mantine-radius-md)' }}>
                    <Text fz="xs" fw={700} c="slate.8" mb={4}>Kolom tanda tangan di PDF</Text>
                    {signers.map((s) => <Text key={s} fz="xs" c="slate.7">· {s}</Text>)}
                    <Text fz={11} c="slate.6" mt={6}>PDF bisa diunduh setelah diajukan, dan diperbarui otomatis saat disetujui.</Text>
                  </Box>
                )}
              </Stack>
            </Card>

            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Paperclip} desc="Foto kondisi, surat vendor, laporan polisi">Bukti pendukung</CardHead>
              </Box>
              <Box p="lg">
                <DropField label={t?.evidenceRequired ? 'Laporan kehilangan & bukti lain' : 'Lampiran'} withAsterisk={t?.evidenceRequired} multiple value={evidence} onChange={setEvidence} error={err('evidence')} />
              </Box>
            </Card>
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 3.5 }}>
          <Stack gap="lg">
            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Info} desc={v ? 'Perkiraan, dihitung ulang saat disetujui' : 'Pilih aset dan jenisnya'}>Dampak</CardHead>
              </Box>
              <Stack gap={6} p="lg">
                {!asset || !t ? (
                  <Text fz="xs" c="slate.6">Nilai buku dan laba/rugi muncul setelah aset dan jenis dipilih.</Text>
                ) : type === 'mutasi' ? (
                  <>
                    {row('Lokasi', location.trim() ? `${asset.location} → ${location.trim()}` : asset.location, { style: { whiteSpace: 'normal' } })}
                    {row('PIC', pic.trim() ? `${asset.pic || '–'} → ${pic.trim()}` : asset.pic || '–')}
                    <Text fz="xs" c="slate.6" mt={4}>Tidak ada jurnal. Lokasi dan PIC berubah saat BA disetujui.</Text>
                  </>
                ) : (
                  <>
                    {row('Nilai perolehan', rp(asset.cost))}
                    {row('Akumulasi', `-${rp(v.accum)}`)}
                    {row('Nilai buku', rp(v.nbv), { fw: 700 })}
                    {money > 0 && row(t.proceedsLabel, rp(money))}
                    {type === 'hibah'
                      ? row('Beban sumbangan', rp(v.nbv), { c: 'red.7', fw: 700 })
                      : row(v.result >= 0 ? 'Laba' : 'Rugi', rp(Math.abs(v.result)), { c: v.result >= 0 ? 'green.8' : 'red.7', fw: 700 })}
                    {journalDate !== eventDate && (
                      <Text fz={11} c="orange.8" mt={4}>Tanggal kejadian ada di periode yang sudah ditutup, jadi jurnal dicatat {formatDate(journalDate)}.</Text>
                    )}
                  </>
                )}
              </Stack>
            </Card>
            {t?.journal && (
              <JournalCard title="Jurnal saat disetujui" lines={lines} description={asset ? `Tanggal ${formatDate(journalDate)}` : undefined} empty="Lengkapi aset, jenis, dan akun penerimaan untuk melihat jurnalnya." />
            )}
            <Callout tone="info" title="Persetujuan">Berita acara disetujui Chief Finance. Pengaju tidak bisa menyetujui BA-nya sendiri.</Callout>
          </Stack>
        </Grid.Col>
      </Grid>

      <FormActions error={tried && !ok ? 'Masih ada isian yang perlu dilengkapi.' : null} onCancel={back}>
        <Button radius="md" onClick={submit}>Ajukan ke Chief Finance</Button>
      </FormActions>
    </>
  );
}
