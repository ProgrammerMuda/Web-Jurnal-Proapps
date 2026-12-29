// Form tambah migrasi: aplikasi asal, jenis data, dan file. Tanggal pindah dibaca dari filenya; kolomnya
// hanya muncul kalau tanggalnya tidak ada atau tidak pasti. Migrasinya baru dibuat
// (dan mendapat nomor) setelah Submit; pencocokannya ada di halaman migrasi itu. Dengan `m`, form ini
// mengganti file migrasi yang sudah ada.
import { Button, Card, Group, Select, SimpleGrid, Stack, Text } from '@mantine/core';
import { useMemo, useState } from 'react';
import { ArrowsLeftRight, Check } from '@/components/Icon.jsx';
import DateField from '@/components/DateField.jsx';
import { DropField } from '@/components/DropField.jsx';
import { BackLink, PageIntro } from '@/components/common.jsx';
import { readPdf } from '@/lib/readPdf.js';
import { readSheets, SheetError } from '@/lib/readSheet.js';
import { Callout } from '@/pages/Pembelian/components.jsx';
import { toast } from '@/pages/Pembelian/usePb.js';
import { existing } from './engine.js';
import { isDated, kindOf, kindOptions } from './kinds.js';
import { PartRow } from './Match.jsx';
import { joinFiles, recognise } from './reader.js';
import { go } from './routes.js';
import { change, readInto, SOURCES, submitMigration, today } from './store.js';

const BELOW = ['label', 'input', 'description', 'error'];
export default function Form({ list, m, start }) {
  const last = m ?? list.at(-1);
  const [source, setSource] = useState(last?.source ?? 'mekari');
  const [typed, setTyped] = useState(m?.cutoff ?? ''); // hanya dipakai kalau tanggalnya tidak didapat dari file
  const [kindKey, setKindKey] = useState(m?.kind ?? start ?? null);
  // Isi tiap bagian: daftar file. Saat mengganti file, file lama (`old`) lepas begitu ada penggantinya.
  const [files, setFiles] = useState(() => Object.fromEntries(Object.entries(m?.data ?? {}).map(([k, x]) => [k, [{ ...x, old: true }]])));
  const data = useMemo(() => Object.fromEntries(Object.entries(files).map(([k, list]) => [k, joinFiles(list.map((x) => ({ ...x, old: undefined })))])), [files]);
  const [warn, setWarn] = useState(null); // { files, name, other, usable }
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const kind = kindKey && kindOf(kindKey);
  const dated = !!kind && isDated(kind);
  const inFiles = kind ? [...new Set(kind.parts.map((x) => data[x.id]?.asOf).filter(Boolean))] : [];
  const fromFile = inFiles.length === 1 && inFiles[0] <= today ? inFiles[0] : null;
  const askDate = dated && !fromFile && Object.keys(data).length > 0;
  const askWhy = inFiles.length > 1 ? 'Tanggal di file-filenya berbeda. Pilih yang benar.' : inFiles.length ? 'Tanggal di file setelah hari ini. Pilih yang benar.' : 'Tanggalnya tidak tertulis di file. Saldo dan faktur dihitung sampai tanggal ini.';
  const date = dated ? fromFile ?? typed : m?.cutoff ?? today;
  const dateError = typed && (typed < '2000-01-01' ? 'Tanggal tidak valid' : typed > today && 'Tidak boleh setelah hari ini');
  const twin = !m && kind?.once && existing(list, kindKey);
  const missing = kind ? kind.parts.filter((x) => !x.optional && !data[x.id]) : [];
  const ready = kind && !twin && (!askDate || (typed && !dateError)) && !missing.length && !busy;
  const back = () => go(m ? { name: 'detail', id: m.id } : { name: 'hub' });
  const pickKind = (key) => {
    setKindKey(key);
    setFiles({});
    setTyped('');
    setWarn(null);
    setError(null);
  };

  async function take(picked, target, force) {
    setBusy(true);
    setError(null);
    setWarn(null);
    try {
      const added = [];
      for (const file of picked) {
        const sheets = await (/\.pdf$/i.test(file.name) ? readPdf : readSheets)(file);
        const found = recognise(sheets, file.name, target);
        if (found.other && !force) {
          setWarn({ files: picked, name: file.name, other: found.other, usable: found.parts.length > 0 });
          return;
        }
        if (!found.parts.length) throw new SheetError(`${file.name}: kolom ${found.missing.join(', ')} tidak ditemukan. Pastikan ini ekspor ${target.label} dari aplikasi lama.`);
        for (const part of found.parts) {
          const one = readInto(sheets, part, file.name);
          if (!one.rows.length) throw new SheetError(`${file.name}: tidak ada baris data di bawah judul kolom.`);
          added.push([part.id, one]);
        }
      }
      setFiles((now) => {
        const next = { ...now };
        // Nama file yang sama berarti versi barunya; nama lain ditambahkan.
        for (const [id, one] of added) next[id] = [...(next[id] ?? []).filter((x) => !x.old && x.name !== one.name), one];
        return next;
      });
    } catch (e) {
      setError(e instanceof SheetError ? e.message : `File tidak bisa dibaca: ${e.message}`);
    } finally {
      setBusy(false);
    }
  }
  const switchTo = () => {
    const { files: picked, other } = warn;
    pickKind(other.key);
    if (!(other.once && existing(list, other.key))) take(picked, other);
  };
  const submit = () => {
    if (m) {
      const names = [...new Set(kind.parts.map((x) => data[x.id]?.name).filter(Boolean))].join(', ');
      if (!change(m.id, `Mengganti file: ${names}`, (x) => { x.data = data; x.cutoff = date; })) return setError('Penyimpanan browser penuh. Coba file dengan baris lebih sedikit.');
      toast('Hasil pencocokannya sudah diperbarui.', 'File diganti');
      return back();
    }
    const made = submitMigration({ source, cutoff: date, kind: kindKey, data });
    if (!made) return setError('Penyimpanan browser penuh. Coba file dengan baris lebih sedikit.');
    toast('Lanjutkan dengan mencocokkan datanya.', `${made.no} dibuat`);
    return go({ name: 'hub' });
  };

  return (
    <Stack gap="md">
      <BackLink label={m?.no ?? 'Migrasi Data'} onClick={back} />
      <PageIntro icon={ArrowsLeftRight} title={m ? 'Ganti file' : 'Tambah migrasi'} description={m ? `${m.no}, ${kind.label}. File baru menggantikan file lama untuk bagian yang sama.` : 'Unggah file dari aplikasi lama, lalu submit.'} />
      <Card withBorder radius="lg" padding={0} bg="white">
        <Stack gap="md" p="lg">
          <Callout tone="info">File yang diunggah akan otomatis disesuaikan ke template impor di Jurnal ProApps.</Callout>
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
            <Stack gap="md">
              <Select label="Pindah dari aplikasi apa?" withAsterisk radius="md" allowDeselect={false} disabled={!!m} data={SOURCES} value={source} onChange={(v) => v && setSource(v)} />
              <Select label="Mau migrasi apa?" withAsterisk radius="md" placeholder="Pilih jenis data" searchable allowDeselect={false} disabled={!!m} nothingFoundMessage="Tidak ditemukan" data={kindOptions()} value={kindKey} onChange={(v) => v && v !== kindKey && pickKind(v)} maxDropdownHeight={360} />
            </Stack>
            {kind && (
              <Stack gap="xs">
                {twin ? (
                  <Callout tone="wait" title={`${kind.label} sudah ada di ${twin.no}`}>Hanya bisa dipindah sekali, supaya saldonya tidak dobel. <Button variant="subtle" size="compact-xs" onClick={() => go({ name: 'detail', id: twin.id })}>Buka migrasinya</Button></Callout>
                ) : (
                  <>
                    <DropField label="File dari aplikasi lama" withAsterisk value={[]} onChange={() => {}} onFiles={(picked) => take(picked, kind)} multiple accept=".pdf,.xlsx,.csv" hint={busy ? 'Membaca file…' : 'PDF, Excel (.xlsx), atau CSV'} maxMb={10} />
                    {kind.parts.length > 1 && <Text fz="xs" c="slate.6">Yang diunggah: {kind.parts.map((x) => x.label).join('; ')}.</Text>}
                    {kind.parts.flatMap((part) => (files[part.id] ?? []).map((file) => (
                      <PartRow key={`${part.id}-${file.name}`} part={part} dated={dated} file={file} onRemove={() => setFiles(({ [part.id]: list, ...rest }) => (list.length > 1 ? { ...rest, [part.id]: list.filter((x) => x !== file) } : rest))} />
                    )))}
                    {askDate && <DateField label="Tanggal pindah" withAsterisk radius="md" max={today} value={typed} error={dateError} onChange={(e) => setTyped(e.currentTarget.value)} inputWrapperOrder={BELOW} description={askWhy} />}
                  </>
                )}
              </Stack>
            )}
          </SimpleGrid>
          {warn && (
            <Callout tone="warn" title={`File ini sepertinya ${warn.other.label}`}>
              {warn.name} tidak seperti ekspor {kind.label}.
              <Group gap="xs" mt="xs">
                {!m && <Button size="xs" radius="md" onClick={switchTo}>Ganti ke {warn.other.label}</Button>}
                {warn.usable && <Button size="xs" radius="md" variant="default" onClick={() => take(warn.files, kind, true)}>Tetap baca sebagai {kind.label}</Button>}
              </Group>
            </Callout>
          )}
          {error && <Callout tone="stop" title="File belum bisa dipakai">{error}</Callout>}
        </Stack>
        {/* Footer mengikuti form faktur penjualan: Batal sendiri di kiri, aksi utama di kanan. */}
        <Group justify="space-between" gap="sm" px="lg" py="md" bg="white" style={{ borderTop: '1px solid var(--mantine-color-gray-3)' }}>
          <Button variant="outline" color="slate" radius="md" onClick={back}>Batal</Button>
          <Button radius="md" leftSection={<Check size={16} />} disabled={!ready} onClick={submit}>{m ? 'Simpan' : 'Submit'}</Button>
        </Group>
      </Card>
    </Stack>
  );
}
