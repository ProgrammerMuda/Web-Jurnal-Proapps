// Halaman Tambah Transaksi Jurnal Umum (#daftar-akun/transaksi-baru?akun=<kode>), mengikuti
// general-journal/add-transaction-journal di aplikasi ProApps. Jurnalnya disimpan lewat
// `addJournal` di store dan langsung tampil di semua laporan.
import { Accordion, ActionIcon, Badge, Box, Button, Card, Grid, Group, List, Progress, Select, SimpleGrid, Stack, Text, TextInput, Textarea, ThemeIcon, Tooltip } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMemo, useState } from 'react';
import { BackLink, PageIntro } from '@/components/common.jsx';
import { DropField } from '@/components/DropField.jsx';
import { CalendarBlank, Check, CheckCircle, DotsSixVertical, FileText, ListNumbers, Notebook, Paperclip, Plus, Trash } from '@/components/Icon.jsx';
import NumberField from '@/components/NumberField.jsx';
import { useData } from '@/lib/store.jsx';
import { accountSelectData, nextJournalNumber } from '@/pages/KasBank/journals.js';
import { accountsByCode, closingAccounts, LABA_DITAHAN } from '@/pages/LaporanKeuangan/ledger.js';
import { Section } from '@/pages/Pembelian/components.jsx';
import TagField, { tagsOf } from '@/pages/Pembelian/TagField.jsx';
import { lockedMessage, periodLocked, TODAY } from '@/pages/Penjualan/data.js';
import { nowIso, rupiah } from '@/pages/Penjualan/utils.js';
import { fromAccounts, parentCodes } from './accounts.js';

const MAX_AMOUNT = 9_999_999_999_999;
const COLUMNS = '28px minmax(150px, 1.5fr) minmax(130px, 1.2fr) minmax(128px, 1fr) minmax(128px, 1fr) 36px';
const rowGrid = { display: 'grid', gridTemplateColumns: COLUMNS, gap: 8, alignItems: 'start' };
const framed = { border: '1px solid var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)' };

const newId = () => `j${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const emptyLine = (code = null) => ({ key: newId(), code, debit: 0, credit: 0, memo: '' });
const cents = (n) => Math.round(n * 100);

// Akun induk yang punya sub-akun hanya menjumlahkan; jurnal dicatat ke sub-akunnya.
const postable = (a) => !parentCodes.has(a.code) && !a.header;
const accountData = fromAccounts(() => accountSelectData(postable));

// Mutasi ekuitas yang tidak bisa ditebak dari akunnya saja, supaya Laporan Perubahan Ekuitas benar.
function equityChoices(lines) {
  const reserve = lines.find((l) => l.code === '3-10001');
  const retained = lines.find((l) => l.code === LABA_DITAHAN);
  if (closingAccounts(lines)) return [['closing', 'Penutupan laba rugi'], ['adjustment', 'Koreksi laba rugi']];
  if (reserve && retained && ((reserve.credit && retained.debit) || (reserve.debit && retained.credit)))
    return reserve.credit
      ? [['allocation', 'Alokasi baru dari operasional'], ['transfer', 'Pemindahan hasil sinking fund yang sudah ditutup']]
      : [['release', 'Penggunaan cadangan'], ['reverse', 'Pembalikan pemindahan hasil sinking fund']];
  if (retained && !reserve && lines.every((l) => l.code !== '3-10000'))
    return [['owner', 'Setoran atau penarikan pemilik / dividen'], ['equityCorrection', 'Penyesuaian saldo laba']];
  return [];
}

const goBack = () => {
  if (window.history.length > 1) window.history.back();
  else window.location.hash = 'daftar-akun';
};

export default function JournalForm({ defaultAccount = null }) {
  const { journals, pb, addJournal } = useData();
  const [date, setDate] = useState(TODAY);
  const [reference, setReference] = useState('');
  const [tags, setTags] = useState([]);
  const [lines, setLines] = useState(() => {
    const account = accountsByCode[defaultAccount];
    return [emptyLine(account && postable(account) ? defaultAccount : null), emptyLine()];
  });
  const [memo, setMemo] = useState('');
  const [files, setFiles] = useState([]);
  const [action, setAction] = useState(null);
  const [dragged, setDragged] = useState(null);
  const suggestions = useMemo(() => tagsOf([...journals, ...(pb?.invoices ?? [])]), [journals, pb]);

  const set = (key, patch) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const move = (key, to) => setLines((ls) => {
    const from = ls.findIndex((l) => l.key === key);
    if (from < 0 || to < 0 || to >= ls.length || from === to) return ls;
    const next = [...ls];
    next.splice(to, 0, ...next.splice(from, 1));
    return next;
  });

  const debit = lines.reduce((n, l) => n + l.debit, 0);
  const credit = lines.reduce((n, l) => n + l.credit, 0);
  const diff = Math.abs(cents(debit) - cents(credit)) / 100;
  const empty = !debit && !credit;
  const balanced = !empty && diff === 0;
  const debitCodes = new Set(lines.filter((l) => l.debit).map((l) => l.code));
  const bothSides = (l) => !!l.code && l.credit > 0 && debitCodes.has(l.code);
  const choices = equityChoices(lines);
  const equityAction = choices.find(([value]) => value === action)?.[0];

  const checks = [
    ['Tanggal transaksi telah dipilih', !!date],
    ['Tanggal tidak berada di periode terkunci', !!date && !periodLocked(date)],
    ['Minimal 2 baris akun', lines.length >= 2],
    ['Setiap baris telah memilih akun', lines.every((l) => l.code)],
    ['Setiap baris terisi nominal debit atau kredit', lines.every((l) => l.debit || l.credit)],
    ['Total debit dan kredit seimbang', balanced],
    ['Akun debit dan kredit tidak sama', !lines.some(bothSides)],
    ...(choices.length ? [['Jenis mutasi ekuitas telah dipilih', !!equityAction]] : []),
  ];
  const passed = checks.filter(([, ok]) => ok).length;
  const ready = passed === checks.length;

  const save = () => {
    if (!ready) return;
    const journal = {
      id: newId(),
      kind: 'umum',
      equityAction,
      number: nextJournalNumber(journals, 'umum', date),
      date,
      reference: reference.trim(),
      tags,
      memo: memo.trim(),
      files,
      createdAt: nowIso(),
      lines: lines.map((l) => ({
        code: l.code,
        debit: l.debit,
        credit: l.credit,
        memo: l.memo.trim() || null,
      })),
    };
    addJournal(journal);
    notifications.show({
      color: 'green',
      icon: <CheckCircle size={18} />,
      title: `Transaksi jurnal ${journal.number} tersimpan`,
      message: 'Jurnalnya sudah masuk buku besar dan laporan keuangan.',
      radius: 'md',
      withBorder: true,
    });
    // replace: tombol kembali di detail jurnal tidak membuka form yang sudah disimpan.
    window.location.replace(`#daftar-akun/jurnal/ju-${journal.id}`);
    window.scrollTo({ top: 0 });
  };

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" w="100%" className="pb-form">
      <BackLink label="Kembali" onClick={goBack} />
      <PageIntro
        icon={Notebook}
        title="Tambah Transaksi Jurnal Umum"
        description="Catat jurnal penyesuaian atau transaksi operasional secara manual. Total debit dan kredit harus seimbang."
      />

      <Grid gutter="lg" align="flex-start">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Stack gap="lg">
            <Section icon={FileText} title="Informasi transaksi jurnal" description="Waktu pembukuan, referensi bukti transaksi, dan label penanda">
              <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
                <TextInput
                  type="date"
                  label="Tanggal transaksi"
                  withAsterisk
                  radius="md"
                  leftSection={<CalendarBlank size={16} />}
                  value={date}
                  onChange={(e) => setDate(e.currentTarget.value)}
                  error={periodLocked(date) ? `${lockedMessage(date)}. Pilih tanggal lain.` : null}
                />
                <TextInput
                  label="Nomor referensi (opsional)"
                  placeholder="Contoh: BKK-2026-001"
                  description="Nomor bukti Anda sendiri. Nomor jurnal dibuat otomatis."
                  radius="md"
                  maxLength={100}
                  value={reference}
                  onChange={(e) => setReference(e.currentTarget.value)}
                />
                <TagField label="Tag transaksi" value={tags} onChange={setTags} suggestions={suggestions} description="Pilih tag atau ketik tag baru, lalu Enter." />
              </SimpleGrid>
            </Section>

            <Section
              icon={ListNumbers}
              title="Ayat jurnal (double-entry)"
              description={`Minimal 2 baris akun. Debit dan kredit harus seimbang, paling besar Rp ${MAX_AMOUNT.toLocaleString('id-ID')} per baris.`}
              right={<Badge variant="light" color="slate" radius="sm" tt="none" style={{ flexShrink: 0 }}>{lines.length} baris</Badge>}
            >
              <Box style={{ overflowX: 'auto' }}>
                <Stack gap="xs" miw={670}>
                  <Box style={{ ...rowGrid, ...framed }} bg="slate.0" px="sm" py="xs">
                    <Text fz="xs" fw={600} c="slate.7" ta="center">#</Text>
                    {[['Akun rekening', true], ['Deskripsi / keterangan'], ['Debit (Rp)', true, 'right'], ['Kredit (Rp)', true, 'right']].map(([label, required, align]) => (
                      <Text key={label} fz="xs" fw={600} c="slate.7" ta={align}>
                        {label}{required && <Text span inherit c="red.7"> *</Text>}
                      </Text>
                    ))}
                  </Box>

                  {lines.map((l, i) => (
                    <Box
                      key={l.key}
                      role="group"
                      aria-label={`Baris ${i + 1}`}
                      px="sm"
                      py="xs"
                      bg={dragged === l.key ? 'primary.0' : 'white'}
                      style={{ ...rowGrid, ...framed }}
                      onDragOver={(e) => {
                        if (!dragged) return;
                        e.preventDefault();
                        if (dragged !== l.key) move(dragged, i);
                      }}
                      onDrop={(e) => e.preventDefault()}
                    >
                      <Tooltip label="Geser untuk mengubah urutan" withArrow fz="xs">
                        <ActionIcon
                          variant="subtle"
                          color="slate"
                          size={36}
                          w={28}
                          miw={28}
                          draggable
                          aria-label={`Geser baris ${i + 1}, pakai panah atas atau bawah`}
                          style={{ cursor: 'grab' }}
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', l.key);
                            setDragged(l.key);
                          }}
                          onDragEnd={() => setDragged(null)}
                          onKeyDown={(e) => {
                            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                            e.preventDefault();
                            move(l.key, i + (e.key === 'ArrowUp' ? -1 : 1));
                          }}
                        >
                          <DotsSixVertical size={18} />
                        </ActionIcon>
                      </Tooltip>
                      <Select
                        aria-label={`Akun baris ${i + 1}`}
                        placeholder="Pilih akun"
                        searchable
                        radius="md"
                        nothingFoundMessage="Akun tidak ditemukan"
                        data={accountData}
                        value={l.code}
                        onChange={(code) => set(l.key, { code })}
                        error={bothSides(l) ? 'Akun ini sudah dipakai di sisi debit.' : null}
                        comboboxProps={{ withinPortal: true, width: 360, position: 'bottom-start' }}
                      />
                      <TextInput
                        aria-label={`Deskripsi baris ${i + 1}`}
                        placeholder="Deskripsi (opsional)"
                        radius="md"
                        value={l.memo}
                        onChange={(e) => set(l.key, { memo: e.currentTarget.value })}
                      />
                      {[['debit', 'credit', 'Debit'], ['credit', 'debit', 'Kredit']].map(([side, other, label]) => (
                        <NumberField
                          key={side}
                          money
                          hideControls
                          radius="md"
                          placeholder="0"
                          aria-label={`${label} baris ${i + 1}`}
                          max={MAX_AMOUNT}
                          clampBehavior="strict"
                          disabled={l[other] > 0}
                          value={l[side] || ''}
                          onChange={(v) => set(l.key, { [side]: Number(v) || 0 })}
                          styles={{ input: { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } }}
                        />
                      ))}
                      <Tooltip label={lines.length <= 2 ? 'Minimal 2 baris' : 'Hapus baris'} withArrow fz="xs">
                        <ActionIcon
                          variant="subtle"
                          color="red"
                          size={36}
                          radius="md"
                          aria-label={`Hapus baris ${i + 1}`}
                          disabled={lines.length <= 2}
                          onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                        >
                          <Trash size={16} />
                        </ActionIcon>
                      </Tooltip>
                    </Box>
                  ))}

                  <Box style={{ ...rowGrid, ...framed }} bg="slate.0" px="sm" py="sm">
                    <Box style={{ gridColumn: '2 / 4' }} role="status">
                      <Text fz="sm" fw={700} c="slate.9">Total ayat jurnal</Text>
                      <Text fz="xs" fw={600} c={empty ? 'slate.6' : balanced ? 'green.8' : 'red.7'}>
                        {empty ? 'Belum terisi' : balanced ? 'Seimbang' : `Selisih ${rupiah(diff)}. Samakan debit dan kredit sebelum disimpan.`}
                      </Text>
                    </Box>
                    {[['Total debit', debit], ['Total kredit', credit]].map(([label, value]) => (
                      <Box key={label} ta="right">
                        <Text fz="xs" c="slate.6">{label}</Text>
                        <Text fz="sm" fw={700} c="slate.9" style={{ fontVariantNumeric: 'tabular-nums' }}>{rupiah(value)}</Text>
                      </Box>
                    ))}
                  </Box>
                </Stack>
              </Box>
              <Button
                fullWidth
                mt="xs"
                variant="default"
                radius="md"
                leftSection={<Plus size={16} />}
                style={{ borderStyle: 'dashed' }}
                onClick={() => setLines((ls) => [...ls, emptyLine()])}
              >
                Tambah baris akun
              </Button>
              {choices.length > 0 && (
                <Select
                  mt="md"
                  label="Jenis mutasi ekuitas"
                  placeholder="Pilih tujuan pencatatan"
                  description="Menentukan baris jurnal ini di Laporan Perubahan Ekuitas."
                  withAsterisk
                  radius="md"
                  value={equityAction ?? null}
                  data={choices.map(([value, label]) => ({ value, label }))}
                  onChange={setAction}
                />
              )}
            </Section>

            <Section icon={Paperclip} title="Catatan memo & bukti transaksi" description="Keterangan latar belakang dan dokumen pendukung transaksi">
              <Stack gap="md">
                <Textarea
                  label="Catatan memo / penjelasan"
                  placeholder="Contoh: Penyesuaian amortisasi biaya sewa kantor bulan Mei 2026"
                  radius="md"
                  autosize
                  minRows={3}
                  value={memo}
                  onChange={(e) => setMemo(e.currentTarget.value)}
                />
                <DropField label="Lampiran dokumen bukti (opsional)" value={files} onChange={setFiles} multiple accept=".pdf,.png,.jpg,.jpeg" hint="PDF, PNG, atau JPG" maxMb={30} />
              </Stack>
            </Section>
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Stack gap="lg">
            <Card withBorder radius="lg" padding="lg" bg="white">
              <Group justify="space-between" align="flex-start" wrap="nowrap">
                <Box>
                  <Text fz="sm" fw={700} c="slate.9">Verifikasi validitas jurnal</Text>
                  <Text fz="xs" c="slate.6">Diperiksa otomatis saat Anda mengisi</Text>
                </Box>
                <Text fz="sm" fw={700} c="slate.7">{passed}/{checks.length}</Text>
              </Group>
              <Progress mt="sm" size="xs" value={(passed / checks.length) * 100} color={ready ? 'green.7' : 'primary.9'} aria-label="Syarat jurnal yang terpenuhi" />
              <Text mt={6} fz="xs" fw={600} c={ready ? 'green.8' : 'slate.6'} role="status">{ready ? 'Siap disimpan' : 'Belum lengkap'}</Text>
              <Stack gap={10} my="md" component="ul" p={0} style={{ listStyle: 'none' }}>
                {checks.map(([label, ok]) => (
                  <Group key={label} component="li" gap="sm" wrap="nowrap" aria-label={`${label}: ${ok ? 'terpenuhi' : 'belum'}`}>
                    <ThemeIcon size={18} radius="xl" color={ok ? 'green.7' : 'gray.2'}>{ok ? <Check size={11} weight="bold" /> : <span />}</ThemeIcon>
                    <Text fz="sm" c={ok ? 'slate.9' : 'slate.6'}>{label}</Text>
                  </Group>
                ))}
              </Stack>
              <Button fullWidth radius="md" leftSection={<Check size={16} />} disabled={!ready} onClick={save}>Simpan transaksi jurnal</Button>
            </Card>

            <Card withBorder radius="lg" padding="lg" bg="white">
              <Text fz="sm" fw={700} c="slate.9">Panduan jurnal transaksi</Text>
              <Text fz="xs" c="slate.6">Prinsip akuntansi berpasangan (double-entry)</Text>
              <Accordion mt="xs" styles={{ label: { fontSize: 'var(--mantine-font-size-sm)', fontWeight: 600 }, control: { paddingInline: 0 }, content: { paddingInline: 0 } }}>
                <Accordion.Item value="saldo">
                  <Accordion.Control>Aturan saldo normal</Accordion.Control>
                  <Accordion.Panel>
                    <Stack gap={8}>
                      {[['Aset & beban', 'Debit', 'kredit'], ['Kewajiban & ekuitas', 'Kredit', 'debit'], ['Pendapatan', 'Kredit', 'debit']].map(([name, up, down]) => (
                        <Group key={name} justify="space-between" gap="sm" wrap="nowrap">
                          <Text fz="xs" fw={600} c="slate.9">{name}</Text>
                          <Text fz="xs" c="slate.7">{up} menambah, {down} mengurangi</Text>
                        </Group>
                      ))}
                    </Stack>
                  </Accordion.Panel>
                </Accordion.Item>
                <Accordion.Item value="syarat" style={{ borderBottom: 0 }}>
                  <Accordion.Control>Syarat sah transaksi jurnal</Accordion.Control>
                  <Accordion.Panel>
                    <List fz="xs" c="slate.7" spacing={6}>
                      <List.Item>Minimal terdiri dari <b>2 baris akun</b>.</List.Item>
                      <List.Item>Total debit harus <b>persis sama</b> dengan total kredit.</List.Item>
                      <List.Item>Tanggal transaksi diisi sesuai waktu terjadinya mutasi.</List.Item>
                      <List.Item>Lampirkan bukti kuitansi atau invoice jika tersedia.</List.Item>
                    </List>
                  </Accordion.Panel>
                </Accordion.Item>
              </Accordion>
            </Card>
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
