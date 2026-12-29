// Pencocokan satu migrasi: masalah di data, nama yang berbeda, saldo, dan hasil penyesuaiannya.
// Nilai yang meragukan dipilih sekali dan berlaku untuk semua baris yang sama.
import { Box, Button, Center, CloseButton, Group, Pagination, SegmentedControl, Select, SimpleGrid, Stack, Switch, Table, Text, Textarea, UnstyledButton } from '@mantine/core';
import { Fragment, useState } from 'react';
import { CaretDown, CaretRight, CheckCircle, DownloadSimple, Receipt, PencilSimple, Scales, Shuffle, Table as TableIcon, Warning } from '@/components/Icon.jsx';
import { FormModal } from '@/components/common.jsx';
import { downloadXlsx } from '@/lib/xlsx.js';
import { Callout, DataTable, Section } from '@/pages/Pembelian/components.jsx';
import { toast } from '@/pages/Pembelian/usePb.js';
import { formatDate, formatDateTime, rupiah } from '@/pages/Penjualan/utils.js';
import { bundlesOf, checksOf, chosenText, documentDiffs, OWED, mapKey, NEW, previewOf, reconcile } from './engine.js';
import { kindOf } from './kinds.js';
import { num, Pill } from './parts.jsx';
import { sumOf } from './reader.js';
import { go } from './routes.js';
import { change } from './store.js';

const show = (v) => (typeof v === 'number' ? num(v) : /^\d{4}-\d{2}-\d{2}$/.test(v) ? formatDate(v) : v || '—');
const PER_PAGE = 10;
export function PartRow({ part, file, dated, onRemove }) {
  const sums = part.sum?.filter((k) => file.columns.find((c) => c.to === part.fields.find((f) => f.key === k).label)?.from).map((k) => [part.fields.find((f) => f.key === k).label, sumOf(file.rows, k), file.printed?.[k]]);
  const off = sums?.filter(([, got, want]) => want !== undefined && want !== null && Math.abs(got - want) > 0.005);
  return (
    <Box p="sm" style={{ border: '1px solid var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)' }}>
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Group gap="sm" wrap="nowrap" align="flex-start" style={{ minWidth: 0 }}>
          <CheckCircle size={20} color="var(--mantine-color-green-7)" style={{ flexShrink: 0 }} />
          <Box style={{ minWidth: 0 }}>
            <Text fz="sm" fw={600} c="slate.9">{part.label}</Text>
            <Text fz="xs" c="slate.6" style={{ overflowWrap: 'anywhere' }}>{`${file.name}, ${num(file.rows.length)} baris terbaca`}</Text>
            {dated && <Text fz="xs" c="slate.6">{file.asOf ? `Data per ${formatDate(file.asOf)}` : 'Tanggal data tidak tertulis di file ini'}</Text>}
            {sums?.map(([label, got, want]) => (
              <Text key={label} fz="xs" c="slate.6">{label}: {rupiah(got)}{want === got ? ', sama dengan total di file' : ''}</Text>
            ))}
            {/\.pdf/i.test(file.name) && <Text fz="xs" c="slate.6">Dari PDF, cocokkan jumlah baris dan totalnya dengan file.</Text>}
            {file.skipped > 0 && <Text fz="xs" c="slate.6">{num(file.skipped)} baris tanpa {part.fields.find((f) => f.key === part.key).from[0]} dilewati</Text>}
          </Box>
        </Group>
        {onRemove && <CloseButton size="sm" aria-label={`Hapus ${file.name}`} onClick={onRemove} />}
      </Group>
      {off?.length > 0 && <Box mt="xs"><Callout tone="warn" title="Total berbeda dari yang tertulis di file">{off.map(([l, got, want]) => `${l} terbaca ${rupiah(got)}, tertulis ${rupiah(want)}.`).join(' ')} Pastikan semua barisnya ikut terekspor.</Callout></Box>}
    </Box>
  );
}

export function Questions({ p, state, editable }) {
  const manual = state.questions.filter((q) => !q.auto);
  const auto = state.questions.filter((q) => q.auto);
  const [tab, setTab] = useState(manual.length ? 'manual' : 'auto');
  if (!state.questions.length) return null;
  const list = tab === 'manual' ? manual : auto;
  const pick = (q, value) => {
    const label = q.options().find((o) => o.value === value)?.label;
    change(p.id, `Memasangkan ${q.label} ke ${label}`, (x) => { x.map[mapKey(q.type, q.value)] = value; });
  };
  // Nama yang belum ada sama sekali: tawarkan migrasi masternya, atau dibuat sekaligus.
  const missing = manual.filter((q) => q.open && q.missing);
  const masters = [...new Set(missing.map((q) => ({ pelanggan: 'kontak', vendor: 'kontak', produk: 'produk', gudang: 'gudang', akun: 'akun' })[q.type]))].filter((k) => k !== p.kind).map(kindOf);
  const fresh = missing.filter((q) => q.options().some((o) => o.value === NEW));
  const createAll = () => change(p.id, `Membuat baru ${num(fresh.length)} nama yang belum ada`, (x) => { for (const q of fresh) x.map[mapKey(q.type, q.value)] = NEW; });
  return (
    <Section
      icon={Shuffle}
      title="Pasangkan nama yang berbeda"
      description="Pilih sekali untuk semua baris yang sama."
      divided
      flush
      right={<SegmentedControl style={{ flexShrink: 0 }} size="xs" radius="md" value={tab} onChange={setTab} data={[{ value: 'manual', label: `Perlu dipilih (${state.open.length})` }, { value: 'auto', label: `Cocok otomatis (${auto.length})` }]} />}
    >
      {editable && masters.length > 0 && (
        <Box p="md">
          <Callout tone="info" title={`${num(missing.length)} nama belum ada di ProApps`}>
            {masters.some((k) => k.key === 'akun') ? 'Pasangkan ke akun yang ada, atau migrasikan Daftar Akun dulu untuk membuat akun baru.' : 'Yang dibuat dari sini hanya berisi nama. Kalau jumlahnya banyak, migrasikan datanya dulu supaya lengkap dan cocok otomatis.'}
            <Group gap="xs" mt="xs">
              {masters.map((k) => <Button key={k.key} size="xs" radius="md" variant="default" onClick={() => go({ name: 'baru', kind: k.key })}>Migrasi {k.label}</Button>)}
              {fresh.length > 0 && <Button size="xs" radius="md" variant="default" onClick={createAll}>Buat baru semua ({num(fresh.length)})</Button>}
            </Group>
          </Callout>
        </Box>
      )}
      <DataTable bare minWidth={620} head={[{ label: 'Di file lama' }, { label: 'Alasan' }, { label: 'Di ProApps', w: 300 }]} empty={!list.length && <Center py="lg"><Text fz="sm" c="slate.6">{tab === 'manual' ? 'Semua nama cocok otomatis.' : 'Belum ada yang cocok otomatis.'}</Text></Center>}>
        {list.map((q) => (
          <Table.Tr key={`${q.type}:${q.value}`}>
            <Table.Td>
              <Text fz="sm" fw={600} c="slate.9">{q.label}</Text>
              {(q.count || q.amount > 0) && <Text fz={11} c="slate.6">{[q.count && `${num(q.count)} baris`, q.amount > 0 && `${['pelanggan', 'vendor'].includes(q.type) ? 'sisa tagihan ' : ''}${rupiah(q.amount)}`].filter(Boolean).join(', ')}</Text>}
            </Table.Td>
            <Table.Td><Text fz="xs" c="slate.7">{q.reason}</Text></Table.Td>
            <Table.Td>
              {editable ? (
                <>
                  <Select size="xs" radius="md" searchable allowDeselect={false} nothingFoundMessage="Tidak ditemukan" placeholder="Pilih" aria-label={`Pasangan untuk ${q.label}`} data={q.options()} value={q.chosen} onChange={(v) => v && pick(q, v)} comboboxProps={{ width: 380, position: 'bottom-end' }} />
                  {!q.chosen && q.suggest && <Button variant="subtle" size="compact-xs" mt={4} onClick={() => pick(q, q.suggest)}>Pakai {q.options().find((o) => o.value === q.suggest)?.label}</Button>}
                </>
              ) : <Text fz="sm" c={q.chosen ? 'slate.8' : 'orange.8'}>{chosenText(q) || 'Belum dipilih'}</Text>}
            </Table.Td>
          </Table.Tr>
        ))}
      </DataTable>
    </Section>
  );
}

// Isi file apa adanya di kiri, hasilnya di kanan.
function Compare({ r }) {
  const side = (title, color, pairs, extra) => (
    <Box p="sm" bg="white" style={{ border: `1px solid var(--mantine-color-${color})`, borderRadius: 'var(--mantine-radius-md)' }}>
      <Text fz="xs" fw={700} c="slate.9" mb={6}>{title}</Text>
      {pairs.map(([k, v]) => (
        <Group key={k} justify="space-between" wrap="nowrap" gap="md" py={2}>
          <Text fz="xs" c="slate.6" style={{ flexShrink: 0 }}>{k}</Text>
          <Text fz="xs" c="slate.9" ta="right" style={{ overflowWrap: 'anywhere' }}>{v}</Text>
        </Group>
      ))}
      {extra}
    </Box>
  );
  const items = r.items && (
    <Box mt={6} pt={6} style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
      {r.items.length ? r.items.map((l, x) => (
        <Group key={x} justify="space-between" wrap="nowrap" gap="md" py={2}>
          <Text fz="xs" c="slate.8">{l.product}, {num(l.qty)} {l.unit}{l.ref && <Text span inherit c="slate.6"> ({l.ref})</Text>}</Text>
          <Text fz="xs" c="slate.9" style={{ flexShrink: 0 }}>{num(l.amount)}</Text>
        </Group>
      )) : <Text fz="xs" c="orange.8">Belum ada rincian produk.</Text>}
    </Box>
  );
  return (
    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm" w="min(660px, calc(100vw - 100px))" style={{ position: 'sticky', left: 16 }}>
      {r.sources
        ? side(`File lama, ${r.sources.length} faktur`, 'gray-3', r.sources.map((i) => [i.number, `${rupiah(i.total)}${i.open === i.total ? '' : i.open ? `, sisa ${rupiah(i.open)}` : ', lunas'}`]))
        : side(`${r.file ?? 'File lama'}, baris ${r.n}`, 'gray-3', r.src.map(([k, v]) => [k, v || '—']))}
      {side('Jurnal ProApps', 'primary-2', Object.entries(r.out).map(([k, v]) => [k, show(v)]), items)}
    </SimpleGrid>
  );
}

export function Preview({ p, kind }) {
  const rows = previewOf(p);
  const [only, setOnly] = useState('all');
  const [page, setPage] = useState(1);
  const [openRow, setOpenRow] = useState(() => (rows.length ? `${rows[0].n}-0` : null)); // baris pertama terbuka sebagai contoh
  if (!rows.length) return null;
  const bad = rows.filter((r) => r.bad);
  const list = only === 'bad' && bad.length ? bad : rows;
  const pages = Math.ceil(list.length / PER_PAGE);
  const current = Math.min(page, pages);
  const shown = list.slice((current - 1) * PER_PAGE, current * PER_PAGE);
  const right = Object.keys(rows[0].out).filter((k) => k !== 'Asal'); // sama di semua baris, cukup di perbandingannya
  const shownKeys = right.filter((k) => k !== 'Akun Biaya'); // tetap ada di perbandingan dan file unduhan, supaya Sisa Tagihan tidak keluar layar
  const isMoney = (k) => kind.parts.some((x) => x.fields.some((f) => ['money', 'count'].includes(f.type) && f.label === k)) || ['Total', 'Sudah Dibayar', 'Sisa Tagihan'].includes(k);
  const save = () =>
    downloadXlsx(`proapps-${kind.key}-hasil-penyesuaian.xlsx`, {
      sheet: kind.label, gridLines: true, freezeRows: 1, columns: right.map(() => ({ width: 26 })),
      rows: [{ cells: right.map((v) => ({ v, s: { bold: true, color: 'FFFFFF', fill: '002B7F' } })) }, ...rows.map((r) => ({ cells: right.map((k) => ({ v: r.out[k] ?? '', s: isMoney(k) ? { numFmt: '#,##0.00' } : { numFmt: '@' } })) }))],
    });
  return (
    <Section
      icon={TableIcon}
      title="Hasil penyesuaian"
      description={'Klik baris untuk membandingkan dengan file lama.'}
      divided
      flush
      right={
        <Group gap="xs" wrap="nowrap" style={{ flexShrink: 0 }}>
          {bad.length > 0 && <SegmentedControl size="xs" radius="md" value={only} onChange={(v) => { setOnly(v); setPage(1); }} data={[{ value: 'all', label: 'Semua' }, { value: 'bad', label: `Perlu dicek (${bad.length})` }]} />}
          <Button variant="default" size="xs" radius="md" leftSection={<DownloadSimple size={14} />} onClick={save}>Unduh hasil</Button>
        </Group>
      }
    >
      <DataTable bare minWidth={Math.max(560, shownKeys.length * 125 + 130)} head={[...shownKeys.map((k) => ({ label: k, align: isMoney(k) ? 'right' : undefined })), { label: 'Keterangan' }]}>
        {shown.map((r, i) => {
          const id = `${r.n}-${i}`;
          const open = openRow === id;
          const toggle = () => setOpenRow(open ? null : id);
          return (
            <Fragment key={id}>
              <Table.Tr style={{ cursor: 'pointer' }} tabIndex={0} aria-expanded={open} onClick={toggle} onKeyDown={(e) => e.key === 'Enter' && toggle()}>
                {shownKeys.map((k, x) => (
                  <Table.Td key={k} ta={isMoney(k) ? 'right' : undefined}>
                    <Group gap={6} wrap="nowrap" justify={isMoney(k) ? 'flex-end' : 'flex-start'}>
                      {x === 0 && (open ? <CaretDown size={12} /> : <CaretRight size={12} />)}
                      <Text fz="xs" c="slate.9" fw={x ? 400 : 600} style={{ whiteSpace: 'nowrap' }}>{show(r.out[k])}</Text>
                    </Group>
                  </Table.Td>
                ))}
                <Table.Td>{r.bad ? <Text fz="xs" fw={600} c="orange.8" style={{ whiteSpace: 'nowrap' }}>{r.bad}</Text> : r.fate ? <Pill color={r.sources || r.fate === 'Bisa dibayar' ? 'primary' : 'gray'}>{r.fate}</Pill> : <Pill color="green">Siap</Pill>}</Table.Td>
              </Table.Tr>
              {open && <Table.Tr bg="slate.0"><Table.Td colSpan={shownKeys.length + 1}><Compare r={r} /></Table.Td></Table.Tr>}
            </Fragment>
          );
        })}
      </DataTable>
      <Group justify="space-between" px="md" py="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-3)' }}>
        <Text fz="xs" c="slate.7">{num(list.length)} {kind.noun}{p.paid > 0 && `, ${num(p.paid)} yang sudah lunas tidak dipindah`}</Text>
        {pages > 1 && <Pagination size="sm" radius="md" total={pages} value={current} onChange={setPage} />}
      </Group>
    </Section>
  );
}

// ---- Data yang sudah masuk lewat migrasi sebelumnya ----
export function Repeats({ p }) {
  const [page, setPage] = useState(1);
  const list = p.repeats.filter((r) => r.same);
  const pages = Math.ceil(list.length / PER_PAGE);
  return (
    <Section icon={CheckCircle} title="Sudah ada" description="Isinya sama, jadi tidak dimasukkan lagi." divided flush>
      <DataTable bare minWidth={420} head={[{ label: 'Data' }, { label: 'Baris di file', align: 'right' }, { label: 'Sudah ada di' }]}>
        {list.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((r) => (
          <Table.Tr key={`${r.label}-${r.n}`}>
            <Table.Td><Text fz="sm" fw={600} c="slate.9">{r.label}</Text></Table.Td>
            <Table.Td ta="right"><Text fz="sm">{num(r.n)}</Text></Table.Td>
            <Table.Td><Text fz="sm">{r.from.id ? r.from.no : 'Jurnal ProApps'}</Text></Table.Td>
          </Table.Tr>
        ))}
      </DataTable>
      {pages > 1 && <Group justify="flex-end" px="md" py="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-3)' }}><Pagination size="sm" radius="md" total={pages} value={page} onChange={setPage} /></Group>}
    </Section>
  );
}

// ---- Gabungan faktur ----
const monthText = (m) => formatDate(`${m}-01`).replace(/^\d+ /, '');
export function Bundles({ p, editable }) {
  const [page, setPage] = useState(1);
  const all = bundlesOf(p);
  const list = editable ? all : all.filter((b) => b.on);
  if (!list.length) return null;
  const clean = all.filter((b) => !b.on && !b.doubts.length);
  const on = all.filter((b) => b.on);
  const pages = Math.ceil(list.length / PER_PAGE);
  const current = Math.min(page, pages);
  const count = (bs) => num(bs.reduce((t, b) => t + b.invoices.length, 0));
  const set = (bs, value) => change(p.id, `${value ? 'Menggabungkan' : 'Memisahkan lagi'} ${count(bs)} faktur ${bs.length === 1 ? `${bs[0].customer}, ${monthText(bs[0].month)}` : `jadi ${num(bs.length)}`}`, (x) => {
    x.merge ??= {};
    for (const b of bs) {
      if (value) x.merge[b.key] = b.sign;
      else delete x.merge[b.key];
    }
  });
  return (
    <Section
      icon={Receipt}
      title="Gabungkan faktur"
      description={on.length ? `${count(on)} faktur lama jadi ${num(on.length)} faktur di ProApps.` : 'Faktur dengan kontak dan bulan yang sama bisa dijadikan satu.'}
      divided
      flush
      right={editable && clean.length > 0 && <Button size="xs" radius="md" style={{ flexShrink: 0 }} onClick={() => set(clean, true)}>Gabungkan semua ({num(clean.length)})</Button>}
    >
      <DataTable bare minWidth={680} head={[{ label: 'Kontak' }, { label: 'Faktur lama' }, { label: 'Total', align: 'right' }, { label: 'Sisa tagihan', align: 'right' }, ...(editable ? [{ label: 'Gabungkan', w: 110 }] : [])]}>
        {list.slice((current - 1) * PER_PAGE, current * PER_PAGE).map((b) => (
          <Table.Tr key={b.key}>
            <Table.Td>
              <Text fz="sm" fw={600} c="slate.9">{b.customer}</Text>
              <Text fz={11} c="slate.6">{monthText(b.month)}</Text>
              {b.on && <Text fz={11} c="slate.6">{b.number}</Text>}
            </Table.Td>
            <Table.Td>
              {b.invoices.map((i) => <Text key={i.number} fz="xs" c="slate.8"><Text span inherit fw={600}>{i.number}</Text> {[...new Set(i.items.map((l) => l.product))].join(', ')}{!i.open && ' (lunas)'}</Text>)}
              {b.doubts.map((d) => <Text key={d} fz={11} c="orange.8">{d}</Text>)}
            </Table.Td>
            <Table.Td ta="right"><Text fz="sm" style={{ whiteSpace: 'nowrap' }}>{rupiah(b.total)}</Text></Table.Td>
            <Table.Td ta="right"><Text fz="sm" style={{ whiteSpace: 'nowrap' }}>{rupiah(b.open)}</Text></Table.Td>
            {editable && <Table.Td><Switch aria-label={`Gabungkan faktur ${b.customer}, ${monthText(b.month)}`} checked={b.on} onChange={(e) => set([b], e.currentTarget.checked)} /></Table.Td>}
          </Table.Tr>
        ))}
      </DataTable>
      {pages > 1 && <Group justify="flex-end" px="md" py="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-3)' }}><Pagination size="sm" radius="md" total={pages} value={current} onChange={setPage} /></Group>}
    </Section>
  );
}

// ---- Masalah di data: satu keputusan menyelesaikan semua baris yang kena ----
function Check({ p, c, editable }) {
  const [open, setOpen] = useState(false);
  const decide = (on) => change(p.id, on ? `Memutuskan "${c.action}" untuk ${c.title.toLowerCase()}` : `Membatalkan "${c.action}" untuk ${c.title.toLowerCase()}`, (x) => { x.rules[c.rule] = on; });
  return (
    <Box p="lg" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
      <Group justify="space-between" align="flex-start" gap="md">
        <Box style={{ flex: '1 1 320px', minWidth: 0 }}>
          <Group gap="xs">
            <Text fz="sm" fw={700} c="slate.9">{c.title}</Text>
            {c.applied ? <Pill color="green">Diputuskan</Pill> : c.level === 'warn' ? <Pill>Boleh dilanjutkan</Pill> : <Pill color="red">Harus diputuskan</Pill>}
          </Group>
          <Text fz="xs" c="slate.6" mt={2}>{c.text}</Text>
          <UnstyledButton mt={6} onClick={() => setOpen(!open)} aria-expanded={open}>
            <Group gap={4}>{open ? <CaretDown size={12} /> : <CaretRight size={12} />}<Text fz="xs" fw={600} c="primary.9">{num(c.count)} {c.kind === 'saldo' ? 'masalah' : kindOf(c.kind).noun}</Text></Group>
          </UnstyledButton>
        </Box>
        {editable && (c.rule
          ? <Button size="xs" radius="md" variant={c.applied ? 'subtle' : 'default'} color={c.applied ? 'slate' : undefined} onClick={() => decide(!c.applied)}>{c.applied ? 'Batalkan' : c.action}</Button>
          : <Button size="xs" radius="md" variant="default" onClick={() => go({ name: 'file', id: p.id })}>Ganti file</Button>)}
      </Group>
      {c.applied && <Text fz="xs" c="green.8" mt={6}>Keputusan: {c.action}</Text>}
      {open && (
        <Stack gap={4} mt="sm">
          {c.items.slice(0, 20).map((i, x) => (
            <Group key={x} justify="space-between" wrap="nowrap" gap="md">
              <Text fz="xs" c="slate.8" style={{ minWidth: 0 }}>{i.label}{i.sub ? `, ${i.sub}` : ''}{i.n ? ` (baris ${i.n})` : ''}</Text>
              {i.amount !== undefined && <Text fz="xs" c="slate.8" style={{ flexShrink: 0 }}>{rupiah(i.amount)}</Text>}
            </Group>
          ))}
          {c.items.length > 20 && <Text fz="xs" c="slate.6">dan {num(c.items.length - 20)} lainnya</Text>}
        </Stack>
      )}
    </Box>
  );
}

export function Checks({ p, editable }) {
  const checks = checksOf(p);
  if (!checks.length) return null;
  const open = checks.filter((c) => c.level === 'block' && !c.applied).length;
  return (
    <Section icon={open ? Warning : CheckCircle} title={open ? `${open} masalah perlu diputuskan` : 'Tidak ada masalah tersisa'} description="Satu keputusan berlaku untuk semua baris yang kena." divided flush>
      {checks.map((c) => <Check key={c.id} p={p} c={c} editable={editable} />)}
    </Section>
  );
}

// ---- Saldo aplikasi lama dibanding ProApps, sampai ke dokumen dan baris filenya ----
function NoteModal({ p, row, onClose }) {
  const [text, setText] = useState(row.note?.text ?? '');
  const save = () => {
    change(p.id, `Menjelaskan selisih ${row.label}: ${text.trim()}`, (x, g) => { x.notes[row.key] = { text: text.trim(), sign: row.sign, by: g.by, at: g.at }; });
    toast('Penyetuju akan melihatnya.', 'Penjelasan disimpan');
    onClose();
  };
  return (
    <FormModal opened onClose={onClose} title={`Jelaskan ${row.label}`} subtitle={row.diff ? `Selisih ${rupiah(row.diff)}` : row.issue} icon={PencilSimple} size={520} footer={<><Button variant="default" radius="md" size="sm" onClick={onClose}>Batal</Button><Button radius="md" size="sm" disabled={!text.trim()} onClick={save}>Simpan penjelasan</Button></>}>
      <Textarea label="Penjelasan" description="Berlaku selama angkanya tidak berubah." withAsterisk autosize minRows={3} data-autofocus value={text} onChange={(e) => setText(e.currentTarget.value)} />
    </FormModal>
  );
}

function BalanceDetail({ p, r, editable, onNote }) {
  const owed = OWED[r.type];
  // Laporan pembandingnya hanya ada di migrasi faktur, tidak di migrasi biaya.
  const from = owed && p.kind !== 'biaya' && (owed.from.find((k) => p.data[k]?.banding) ?? owed.from.find((k) => p.data[k] && k !== 'biaya'));
  const docs = from ? documentDiffs(p, from) : undefined;
  return (
    <Stack gap="sm" p="xs">
      <Box>
        <Text fz="xs" fw={700} c="slate.9">Saldo di aplikasi lama</Text>
        {r.sources.map((s) => <Text key={s.label} fz="xs" c="slate.7">{s.label}: {rupiah(s.net)} (baris {s.n}), masuk ke {s.to}</Text>)}
        {!r.sources.length && <Text fz="xs" c="slate.7">{p.data.saldo ? `Tidak ada akun ${r.type} di Neraca Saldo.` : `Dari ${owed?.report}: ${rupiah(r.mekari)}`}</Text>}
      </Box>
      {r.absent && <Text fz="xs" c="slate.7">Selisihnya bisa berasal dari {kindOf(r.absent).label}. Kalau ada, tambahkan migrasinya dan totalnya dihitung ulang.</Text>}
      {docs !== undefined && (docs === null ? (
        <Text fz="xs" c="slate.7">Tambahkan {owed.report} di Ganti file untuk melihat faktur mana yang berbeda.</Text>
      ) : docs.length > 0 && (
        <DataTable minWidth={720} head={[{ label: 'Faktur' }, { label: 'Masalah' }, { label: 'Aplikasi lama', align: 'right' }, { label: 'ProApps', align: 'right' }, { label: 'Asal baris' }]}>
          {docs.slice(0, 50).map((d) => (
            <Table.Tr key={`${d.number}-${d.type}`}>
              <Table.Td><Text fz="xs" fw={600} c="slate.9">{d.number}</Text><Text fz={11} c="slate.6">{d.customer}{d.date ? `, ${formatDate(d.date)}` : ''}</Text></Table.Td>
              <Table.Td><Pill color="orange">{d.type}</Pill></Table.Td>
              <Table.Td ta="right"><Text fz="xs">{rupiah(d.mekari)}</Text></Table.Td>
              <Table.Td ta="right"><Text fz="xs">{rupiah(d.proapps)}</Text></Table.Td>
              <Table.Td><Text fz="xs" c="slate.7">{d.at}</Text></Table.Td>
            </Table.Tr>
          ))}
        </DataTable>
      ))}
      {docs?.length > 50 && <Text fz="xs" c="slate.6">Menampilkan 50 dari {num(docs.length)} faktur.</Text>}
      {r.note && <Callout tone="wait" title="Sudah dijelaskan">{r.note.text} <Text span fz="xs" c="slate.6">({formatDateTime(r.note.at)})</Text></Callout>}
      {editable && r.issue && (
        <Group gap="xs">
          {p.kind !== 'saldo' && <Button size="xs" radius="md" onClick={() => go({ name: 'file', id: p.id })}>Ganti file</Button>}
          <Button size="xs" radius="md" variant="default" onClick={onNote}>{r.note ? 'Ubah penjelasan' : 'Jelaskan'}</Button>
        </Group>
      )}
    </Stack>
  );
}

export function Balances({ p, editable }) {
  const rows = reconcile(p);
  const [open, setOpen] = useState(() => rows.find((r) => !r.ok)?.key ?? null);
  const [note, setNote] = useState(null);
  if (!rows.length) return null;
  const left = rows.filter((r) => !r.ok).length;
  return (
    <Section icon={Scales} title="Cocokkan saldo" description={left ? `${left} saldo berbeda. Ganti filenya atau jelaskan selisihnya.` : 'Semua saldo sudah sama atau dijelaskan.'} divided flush>
      {p.otherDates.length > 0 && (
        <Box p="md"><Callout tone="warn" title="Tanggal datanya berbeda">{p.otherDates.map((o) => `${kindOf(o.kind).label} per ${formatDate(o.cutoff)}`).join(', ')}, sedangkan file ini per {formatDate(p.cutoff)}. Selisih bisa muncul karena itu.</Callout></Box>
      )}
      <DataTable bare minWidth={820} head={[{ label: 'Saldo' }, { label: 'Status' }, { label: 'Aplikasi lama', align: 'right' }, { label: 'ProApps', align: 'right' }, { label: 'Selisih', align: 'right' }]}>
        {rows.map((r) => {
          const isOpen = open === r.key;
          return (
            <Fragment key={r.key}>
              <Table.Tr style={{ cursor: 'pointer' }} tabIndex={0} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.key)} onKeyDown={(e) => e.key === 'Enter' && setOpen(isOpen ? null : r.key)}>
                <Table.Td>
                  <Group gap={6} wrap="nowrap">
                    {isOpen ? <CaretDown size={12} /> : <CaretRight size={12} />}
                    <Box><Text fz="sm" fw={600} c="slate.9">{r.label}</Text><Text fz={11} c="slate.6">{r.basis}</Text></Box>
                  </Group>
                </Table.Td>
                <Table.Td>{!r.issue ? <Pill color="green">Cocok</Pill> : r.note ? <Pill color="primary">Dijelaskan</Pill> : <Pill color={r.diff ? 'red' : 'orange'}>{r.issue}</Pill>}</Table.Td>
                <Table.Td ta="right"><Text fz="sm" style={{ whiteSpace: 'nowrap' }}>{rupiah(r.mekari)}</Text></Table.Td>
                <Table.Td ta="right"><Text fz="sm" style={{ whiteSpace: 'nowrap' }}>{rupiah(r.proapps)}</Text></Table.Td>
                <Table.Td ta="right"><Text fz="sm" fw={r.diff ? 700 : 400} c={r.diff ? 'red.7' : 'slate.6'} style={{ whiteSpace: 'nowrap' }}>{rupiah(r.diff)}</Text></Table.Td>
              </Table.Tr>
              {isOpen && <Table.Tr bg="slate.0"><Table.Td colSpan={5}><BalanceDetail p={p} r={r} editable={editable} onNote={() => setNote(r)} /></Table.Td></Table.Tr>}
            </Fragment>
          );
        })}
      </DataTable>
      {note && <NoteModal p={p} row={note} onClose={() => setNote(null)} />}
    </Section>
  );
}
