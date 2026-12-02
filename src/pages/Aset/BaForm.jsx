// Ajukan berita acara aset. Dua pintu masuk dengan form yang sama:
//   - kind 'lepas': Ajukan pelepasan aset (dijual, dihibahkan, dimusnahkan, rusak berat, hilang).
//   - kind 'mutasi': Pindah lokasi / PIC, jenisnya langsung terpilih.
//
// Datanya (jenis, tanggal, nilai, akun) selalu diisi di sini: itulah yang disetujui dan
// dijurnal. Dokumennya ada dua jalan, sesuai Pengaturan BA:
//   - Buat dari ProApps: PDF disusun dari data ini, tanda tangan dibubuhkan pada tiap persetujuan.
//   - Pakai dokumen sendiri: BA template klien yang sudah ditandatangani, diunggah di sini.
// Dokumen BA dipisah dari bukti pendukung (foto, laporan polisi, surat vendor).
import { useState } from 'react';
import { Box, Button, Card, Checkbox, Collapse, Grid, Group, SegmentedControl, Select, SimpleGrid, Stack, Text, Switch, Textarea, TextInput, ThemeIcon, UnstyledButton } from '@mantine/core';
import DateField from '@/components/DateField.jsx';
import SignaturePad from '@/components/SignaturePad.jsx';
import { DropField } from '@/components/DropField.jsx';
import NumberField from '@/components/NumberField.jsx';
import { CaretDown, ClipboardText, FilePdf, FileText, HandCoins, Handshake, Info, MagnifyingGlass, MapPin, Money, Paperclip, Trash, UploadSimple, Warning } from '@/components/Icon.jsx';
import { BackLink, Callout, CardHead, EmptyState, PageIntro } from '@/pages/Pembelian/components.jsx';
import JournalCard from '@/pages/Pembelian/JournalCard.jsx';
import { personLabel } from '@/pages/Pembelian/data.js';
import { logEntry, roleLabel } from '@/pages/Pembelian/permissions.js';
import { toast } from '@/pages/Pembelian/usePb.js';
import { formatDate, uid } from '@/pages/Pembelian/utils.js';
import {
  BA_TYPES,
  CAN_SUBMIT_BA,
  can,
  DOC_MODES,
  nextBaNumber,
  RECEIPT_ACCOUNTS,
  RESULT_ACCOUNTS,
  DONATION_ACCOUNTS,
  resultAccountOf,
  TODAY,
} from './data.js';
import { assetState, disposalLines, disposalValues, openDate } from './calc.js';
import { row, rp } from './ui.jsx';
import BaDocumentPreview from './BaDocumentPreview.jsx';

const DOC_ICONS = { sistem: FilePdf, unggah: UploadSimple };
const TYPE_ICONS = { jual: HandCoins, hibah: Handshake, musnah: Trash, rusak: Warning, hilang: MagnifyingGlass, mutasi: MapPin };

export default function BaForm({ ctx, assetId, kind = 'lepas' }) {
  const isMutasi = kind === 'mutasi';
  const typeOptions = Object.entries(BA_TYPES).filter(([value]) => (value === 'mutasi') === isMutasi);
  const { aset, role, go, saveBa } = ctx;
  const { settings } = aset;
  const eligible = aset.assets
    .map((a) => ({ a, st: assetState(a, aset.bas) }))
    .filter(({ a, st }) => a.activatedAt && st.status !== 'dilepas' && !st.pending);
  const [assetPick] = useState(eligible.some((x) => x.a.id === assetId) ? assetId : null);
  const [type, setType] = useState(isMutasi ? 'mutasi' : null);
  const [eventDate, setEventDate] = useState(TODAY);
  const [story, setStory] = useState('');
  const [proceeds, setProceeds] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [hasMoney, setHasMoney] = useState(false);
  const [resultAcc, setResultAcc] = useState(null);
  const [advanced, setAdvanced] = useState(false);
  const [location, setLocation] = useState('');
  const [pic, setPic] = useState('');
  const [docMode, setDocMode] = useState(settings.docMode === 'keduanya' ? 'sistem' : settings.docMode);
  const [docFiles, setDocFiles] = useState([]);
  const [docSignedConfirmed, setDocSignedConfirmed] = useState(false);
  const [clientNo, setClientNo] = useState('');
  const [evidence, setEvidence] = useState([]);
  const [signature, setSignature] = useState(null);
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
  // Berita acara selalu dibuka dari detail aset, jadi asetnya sudah pasti.
  if (!asset) {
    return (
      <>
        <BackLink label="Kembali" onClick={back} />
        <Card withBorder radius="lg" bg="white">
          <EmptyState icon={ClipboardText} title="Aset tidak bisa diajukan" text="Buka dari detail aset. Aset yang belum aktif, sudah dilepas, atau masih punya berita acara menunggu tidak bisa diajukan." />
        </Card>
      </>
    );
  }
  const t = type ? BA_TYPES[type] : null;
  const askMoney = t?.proceeds === 'required' || (t?.proceeds === 'optional' && hasMoney);
  const money = askMoney ? Number(proceeds) || 0 : 0;
  const journalDate = eventDate ? openDate(eventDate, TODAY) : TODAY;
  const v = asset && t?.journal ? disposalValues(asset, { journalDate, proceeds: money, type }) : null;
  const draftBa = { type, receiptAccount: receipt, proceeds: money, resultAccount: resultAcc };
  const resultLabel = type === 'hibah' ? 'Akun beban hibah' : 'Akun laba/rugi pelepasan';
  const lines = v && (money === 0 || receipt) ? disposalLines(asset, draftBa, v) : [];

  // --- Validasi
  const e = {};
  if (!asset) e.asset = 'Pilih aset';
  if (!type) e.type = 'Pilih jenis pelepasan';
  if (!eventDate) e.eventDate = 'Tanggal kejadian wajib diisi';
  else if (eventDate > TODAY) e.eventDate = 'Tidak boleh lewat dari hari ini';
  else if (asset && eventDate < asset.acqDate) e.eventDate = `Tidak boleh sebelum tanggal perolehan (${formatDate(asset.acqDate)})`;
  if (story.trim().length < 10) e.story = 'Ceritakan kejadiannya (minimal 10 karakter)';
  if (askMoney && !(money > 0)) e.proceeds = `${t.proceedsLabel ?? 'Uang diterima'} wajib diisi`;
  if (money > 0 && !receipt) e.receipt = 'Pilih akun penerimaan';
  if (type === 'mutasi') {
    const sameLoc = !location.trim() || location.trim() === asset?.location;
    const samePic = !pic.trim() || pic.trim() === asset?.pic;
    if (sameLoc && samePic) e.mutasi = 'Isi lokasi atau PIC baru yang berbeda dari sekarang';
  }
  if (docMode === 'sistem' && !signature?.strokes?.length) e.signature = 'Bubuhkan tanda tangan Anda';
  if (docMode === 'unggah' && !docFiles.length) e.docFiles = 'Unggah dokumen BA yang sudah ditandatangani';
  if (docMode === 'unggah' && !docSignedConfirmed) e.docSignedConfirmed = 'Pastikan berkas sudah ditandatangani lengkap';
  if (t?.evidenceRequired && !evidence.length) e.evidence = 'Lampirkan laporan kehilangan dari kepolisian atau pengelola';
  const ok = Object.keys(e).length === 0;
  // Tombol ajukan nonaktif selama isian belum lengkap, jadi pesan baru muncul di kolom yang
  // sudah mulai diisi (mis. kronologi yang masih terlalu pendek), bukan di semua kolom kosong.
  const touched = { eventDate: !!eventDate, story: !!story.trim(), proceeds: proceeds !== '', receipt: money > 0, mutasi: !!(location.trim() || pic.trim()) };
  const err = (k) => (tried || touched[k]) && e[k];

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
      resultAccount: t.journal && resultAcc ? resultAcc : undefined,
      mutasi: type === 'mutasi'
        ? { location: location.trim() || asset.location, pic: pic.trim() || asset.pic, fromLocation: asset.location, fromPic: asset.pic }
        : undefined,
      docMode,
      docFiles: docMode === 'unggah' ? docFiles : [],
      docSignedConfirmed: docMode === 'unggah' ? docSignedConfirmed : undefined,
      signature: docMode === 'sistem' ? signature : undefined,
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

  return (
    <>
      <BackLink label={assetId ? 'Kembali ke detail aset' : 'Kembali ke daftar berita acara'} onClick={back} />
      <PageIntro
        icon={ClipboardText}
        title={`${isMutasi ? 'Pindah lokasi / PIC' : 'Ajukan pelepasan aset'} · ${asset.code}`}
        description={isMutasi
          ? 'Catat serah terima ke ruangan atau penanggung jawab baru. Setelah disetujui Chief Finance dan Building Manager, lokasi aset diperbarui. Tidak ada jurnal.'
          : 'Isi kejadiannya di sini. Setelah disetujui Chief Finance dan Building Manager, aset keluar dari pembukuan dan jurnalnya dibuat otomatis.'}
      />

      <Grid gutter="lg" align="stretch">
        <Grid.Col span={{ base: 12, lg: 8.5 }}>
          <Stack gap="lg">
            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={ClipboardText} desc={isMutasi ? 'Tujuan baru, tanggal, dan kronologinya' : 'Jenis pelepasan, tanggal, dan kronologinya. Judul dokumen mengikuti jenisnya'}>
                  {isMutasi ? 'Pindah ke mana?' : 'Apa yang terjadi?'}
                </CardHead>
              </Box>
              <Stack gap="md" p="lg">
                {!isMutasi && (
                <Box>
                  <Text fz="sm" fw={500} mb={6}>Jenis pelepasan <Text span c="red">*</Text></Text>
                  <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="sm">
                    {typeOptions.map(([value, bt]) => {
                      const on = type === value;
                      const Icon = TYPE_ICONS[value] ?? ClipboardText;
                      return (
                        <UnstyledButton
                          key={value}
                          onClick={() => { setType(value); setResultAcc(null); }}
                          aria-pressed={on}
                          p="sm"
                          style={{
                            border: `1px solid var(--mantine-color-${on ? 'primary-9' : 'gray-3'})`,
                            borderRadius: 'var(--mantine-radius-md)',
                            background: on ? 'var(--mantine-color-primary-0)' : 'white',
                          }}
                        >
                          <Group gap="sm" wrap="nowrap" align="flex-start">
                            <ThemeIcon variant={on ? 'filled' : 'light'} color={on ? 'primary' : 'secondary'} size={36} radius="md" style={{ flexShrink: 0 }}>
                              <Icon size={18} />
                            </ThemeIcon>
                            <Box style={{ minWidth: 0 }}>
                              <Text fz="sm" fw={700} c={on ? 'primary.9' : 'slate.9'}>{bt.label}</Text>
                              <Text fz={11} c="slate.6" lh={1.4}>{bt.desc}</Text>
                            </Box>
                          </Group>
                        </UnstyledButton>
                      );
                    })}
                  </SimpleGrid>
                  {err('type') && <Text fz="xs" c="red.7" mt={4}>{e.type}</Text>}
                </Box>
                )}
                {type === 'mutasi' && (
                  <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                    <TextInput {...fieldProps} label="Lokasi baru" placeholder={asset?.location} value={location} onChange={(ev) => setLocation(ev.currentTarget.value)} error={err('mutasi')} />
                    <TextInput {...fieldProps} label="PIC baru" placeholder={asset?.pic} value={pic} onChange={(ev) => setPic(ev.currentTarget.value)} />
                  </SimpleGrid>
                )}
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                  <DateField {...fieldProps} label="Tanggal kejadian" withAsterisk value={eventDate} min={asset?.acqDate} max={TODAY} onChange={(ev) => setEventDate(ev.currentTarget.value)} error={err('eventDate')} />
                </SimpleGrid>
                <Textarea {...fieldProps} label="Kronologi" withAsterisk autosize minRows={3} placeholder="Apa yang terjadi, kapan, siapa yang memeriksa, dan di mana asetnya sekarang" value={story} onChange={(ev) => setStory(ev.currentTarget.value)} error={err('story')} />
              </Stack>
            </Card>

            {t?.journal && (
              <Card withBorder radius="lg" padding={0} bg="white">
                <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                  <CardHead icon={Money} desc={t.proceeds === 'none' ? 'Akun yang dipakai jurnal pelepasan' : 'Isi bila ada uang masuk dari aset ini'}>
                    {t.proceeds === 'none' ? 'Akun jurnal' : 'Uang yang diterima'}
                  </CardHead>
                </Box>
                <Stack gap="md" p="lg">
                {t?.proceeds === 'optional' && (
                  <Switch
                    label="Ada uang yang diterima?"
                    description="Misalnya hasil jual rongsokan atau klaim asuransi"
                    checked={hasMoney}
                    onChange={(ev) => setHasMoney(ev.currentTarget.checked)}
                  />
                )}
                {askMoney && (
                  <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                    <NumberField {...fieldProps} money label={t.proceedsLabel ?? 'Uang diterima'} withAsterisk value={proceeds} onChange={setProceeds} error={err('proceeds')} placeholder="0" />
                    <Select {...fieldProps} searchable label="Diterima di" withAsterisk data={RECEIPT_ACCOUNTS} value={receipt} onChange={setReceipt} error={err('receipt')} placeholder="Pilih kas, bank, atau piutang" description="Kas, bank, atau piutang bila belum dibayar" />
                  </SimpleGrid>
                )}
                  <Box style={t.proceeds !== 'none' ? { borderTop: '1px solid var(--mantine-color-gray-2)' } : undefined} pt={t.proceeds !== 'none' ? 'sm' : 0}>
                    <UnstyledButton onClick={() => setAdvanced((o) => !o)} aria-expanded={advanced}>
                      <Group gap={6}>
                        <CaretDown size={14} style={{ transform: advanced ? 'none' : 'rotate(-90deg)', transition: 'transform 150ms' }} />
                        <Text fz="sm" fw={600} c="slate.8">Pengaturan lanjutan</Text>
                        {resultAcc && <Text fz="xs" c="primary.7">· akun diubah</Text>}
                      </Group>
                    </UnstyledButton>
                    <Collapse expanded={advanced}>
                      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md" pt="sm">
                        <Select
                          {...fieldProps}
                          searchable
                          label={resultLabel}
                          data={type === 'hibah' ? DONATION_ACCOUNTS : RESULT_ACCOUNTS}
                          value={resultAccountOf(draftBa)}
                          onChange={(val) => setResultAcc(val === resultAccountOf({ type }) ? null : val)}
                          allowDeselect={false}
                          description={resultAcc ? 'Diubah dari akun bawaan' : 'Akun bawaan. Ganti bila gedung ini memakai akun sendiri'}
                        />
                      </SimpleGrid>
                      <Text fz="xs" c="slate.6" mt="xs">Akun aset dan akumulasi penyusutan selalu mengikuti akun aset ini, supaya saldonya habis saat dilepas.</Text>
                    </Collapse>
                  </Box>
                </Stack>
              </Card>
            )}

            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={FileText} desc="Dokumen resmi yang ditandatangani">Dokumen berita acara</CardHead>
              </Box>
              <Stack gap="md" p="lg">
                {modes.length > 1 ? (
                  <SegmentedControl
                    radius="md"
                    fullWidth
                    value={docMode}
                    onChange={setDocMode}
                    data={modes.map((m) => {
                      const Icon = DOC_ICONS[m.value] ?? FileText;
                      return {
                        value: m.value,
                        label: (
                          <Group gap={8} justify="center" wrap="nowrap" py={2}>
                            <Icon size={18} />
                            <Text fz="sm" fw={600} span>{m.label}</Text>
                          </Group>
                        ),
                      };
                    })}
                  />
                ) : (
                  <Text fz="xs" c="slate.6">Pengaturan perusahaan: {modes[0].label.toLowerCase()}.</Text>
                )}
                <Callout tone="info" title="Informasi dokumen">
                  {DOC_MODES.find((m) => m.value === docMode).hint}
                </Callout>
                {docMode === 'unggah' ? (
                  <Stack gap="md">
                    <DropField label="Berkas BA" withAsterisk value={docFiles} onChange={setDocFiles} error={err('docFiles')} accept=".pdf,image/*" hint="PDF atau foto BA yang sudah ditandatangani" />
                    <TextInput {...fieldProps} label="Nomor BA perusahaan" placeholder="mis. BA-ENG/11/2026/007" value={clientNo} onChange={(ev) => setClientNo(ev.currentTarget.value)} description="Opsional. Nomor ProApps tetap dibuat untuk jurnal." />
                    <Checkbox
                      checked={docSignedConfirmed}
                      onChange={(ev) => setDocSignedConfirmed(ev.currentTarget.checked)}
                      label="BA yang diunggah sudah ditandatangani pengaju, Chief Finance, dan Building Manager"
                      description="Dokumen ini menjadi arsip final setelah diverifikasi dan disetujui di aplikasi."
                      error={tried && e.docSignedConfirmed}
                    />
                  </Stack>
                ) : (
                  <Stack gap="md">
                    {t ? (
                      <BaDocumentPreview
                        asset={asset}
                        settings={settings}
                        ba={{
                          number: 'Nomor diberikan saat diajukan',
                          type,
                          status: 'draft',
                          eventDate,
                          journalDate,
                          story: story.trim(),
                          proceeds: money,
                          receiptAccount: money > 0 ? receipt : undefined,
                          mutasi: isMutasi ? { location: location.trim() || asset.location, pic: pic.trim() || asset.pic, fromLocation: asset.location, fromPic: asset.pic } : undefined,
                          createdBy: personLabel(role),
                          createdRole: role,
                          signature,
                          evidence,
                        }}
                      />
                    ) : (
                      <Stack align="center" gap={4} py={40} bg="slate.0" style={{ borderRadius: 'var(--mantine-radius-md)' }}>
                        <FilePdf size={28} color="var(--mantine-color-slate-5)" />
                        <Text fz="sm" fw={600} c="slate.7">Pratinjau berita acara</Text>
                        <Text fz="xs" c="slate.6">Muncul setelah jenis pelepasan dipilih.</Text>
                      </Stack>
                    )}
                    <SignaturePad
                      label="Tanda tangan Anda"
                      withAsterisk
                      description={`Tanda tangan ini muncul di berita acara atas nama pengaju: ${personLabel(role).split(' · ')[0]}.`}
                      value={signature}
                      onChange={setSignature}
                      error={tried && e.signature}
                    />
                    <Text fz={11} c="slate.6">Chief Finance dan Building Manager membubuhkan tanda tangan saat menyetujui. PDF final bisa diunduh setelah keduanya setuju.</Text>
                  </Stack>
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
          <Stack gap="lg" style={{ position: 'sticky', top: 76 }}>
            <Card withBorder radius="lg" padding={0} bg="white">
              <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <CardHead icon={Info} desc={v ? 'Perkiraan, dihitung ulang saat disetujui' : 'Dihitung dari isian di kiri'}>Ringkasan</CardHead>
              </Box>
              <Stack gap={6} p="lg">
                {row('Aset', asset?.code ?? '–')}
                {row('Jenis', t?.label ?? '–')}
                {row('Tanggal kejadian', eventDate ? formatDate(eventDate) : '–')}
                <Box my={4} style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }} />
                {!asset || !t ? (
                  <Text fz="xs" c="slate.6">{isMutasi ? 'Lokasi dan PIC baru muncul setelah aset dipilih.' : 'Nilai buku dan laba/rugi muncul setelah aset dan jenis dipilih.'}</Text>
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
              {/* Tombol ajukan ada di sini, aktif setelah semua isian wajib lengkap. */}
              <Stack gap="xs" px="lg" pb="lg" pt="md" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                <Button radius="md" fullWidth disabled={!ok} onClick={submit}>Ajukan ke Chief Finance</Button>
                <Button radius="md" fullWidth variant="default" onClick={back}>Batal</Button>
              </Stack>
            </Card>
            {t?.journal && (
              <JournalCard title="Jurnal saat disetujui" lines={lines} description={asset ? `Tanggal ${formatDate(journalDate)}` : undefined} empty="Lengkapi aset, jenis, dan akun penerimaan untuk melihat jurnalnya." />
            )}
            <Callout tone="info" title="Persetujuan">Disetujui berurutan: Chief Finance, lalu Building Manager. Pengaju tidak bisa menyetujui BA-nya sendiri.</Callout>
          </Stack>
        </Grid.Col>
      </Grid>
    </>
  );
}
