// Halaman satu migrasi: statusnya, apa yang harus dilakukan, lalu pencocokan, aktivitas, dan catatan.
import { Box, Button, Card, Grid, Group, Stack, Text, Textarea } from '@mantine/core';
import { Fragment, useState } from 'react';
import { ArrowsLeftRight, ChatText, CheckCircle, ClockCounterClockwise, FileXls, UploadSimple } from '@/components/Icon.jsx';
import { BackLink, PageIntro } from '@/components/common.jsx';
import { Callout, Section } from '@/pages/Pembelian/components.jsx';
import { formatDate, formatDateTime } from '@/pages/Penjualan/utils.js';
import { bundlesOf, checksOf, EDITABLE, issuesFor, kindState, reconcile, statusOf, viewOf } from './engine.js';
import { Balances, Bundles, Checks, PartRow, Preview, Questions, Repeats } from './Match.jsx';
import { ApproveModal, CancelModal, num, RolePill, StatusPill, SubmitModal, WithdrawModal } from './parts.jsx';
import { isDated } from './kinds.js';
import { go } from './routes.js';
import { addNote, canApprove, canWork, ROLES, sourceLabel } from './store.js';

const MODALS = { ajukan: SubmitModal, tarik: WithdrawModal, batal: CancelModal, tinjau: ApproveModal };

function ActionCard({ list, p, status, role, onOpen }) {
  const worker = canWork(role);
  const issues = issuesFor(list, p);
  const editing = EDITABLE.includes(status);
  const mine = editing ? worker : canApprove(role, status);
  const loose = bundlesOf(p).filter((b) => !b.on && !b.doubts.length).length;
  const ended = p.doneAt || p.canceledAt ? formatDateTime(p.doneAt ?? p.canceledAt) : '';
  const nothing = editing && !!p.repeats.length && !kindState(p).count;
  const [title, text] = nothing ? ['Tidak ada yang perlu dipindah', 'Semua datanya sudah ada di Jurnal ProApps, jadi migrasi ini bisa dibatalkan.'] : {
    cocok: ['Cocokkan datanya', `${issues.join(', ')}.`],
    siap: ['Siap diajukan', `Semua sudah cocok. Ajukan ke Chief Finance dan Building Manager.${loose ? ` ${num(loose)} usulan gabungan faktur belum dipakai, dan fakturnya akan masuk terpisah.` : ''}`],
    perbaikan: ['Perlu perbaikan', `${ROLES[p.returned?.by]}: "${p.returned?.reason}"${issues.length ? ` Sisa: ${issues.join(', ')}.` : ''}`],
    cfo: ['Menunggu persetujuan Chief Finance', 'Setelah itu giliran Building Manager.'],
    bm: ['Menunggu persetujuan Building Manager', 'Chief Finance sudah setuju. Setelah ini data masuk ke Jurnal ProApps.'],
    selesai: ['Data sudah masuk ke Jurnal ProApps', `Selesai ${ended}.`],
    batal: ['Migrasi dibatalkan', `Dibatalkan ${ended}. Datanya tidak dimasukkan.`],
  }[status];
  return (
    <Card withBorder radius="lg" padding="lg" bg={mine ? 'primary.0' : 'white'} style={{ borderColor: mine ? 'var(--mantine-color-primary-3)' : undefined }}>
      <Group justify="space-between" gap="md">
        <Box style={{ minWidth: 0, flex: '1 1 260px' }}>
          <Text fz="md" fw={700} c="slate.9">{title}</Text>
          <Text fz="sm" c="slate.7" style={{ overflowWrap: 'anywhere' }}>{text}</Text>
        </Box>
        <Group gap="xs">
          {worker && editing && <Button variant="default" radius="md" size="sm" onClick={() => onOpen('batal')}>Batalkan</Button>}
          {worker && editing && <Button radius="md" size="sm" disabled={issues.length > 0} onClick={() => onOpen('ajukan')}>Ajukan persetujuan</Button>}
          {worker && ['cfo', 'bm'].includes(status) && <Button variant="default" radius="md" size="sm" onClick={() => onOpen('tarik')}>Tarik pengajuan</Button>}
          {canApprove(role, status) && <Button radius="md" size="sm" onClick={() => onOpen('tinjau')}>Tinjau</Button>}
        </Group>
      </Group>
    </Card>
  );
}

function Notes({ m, role }) {
  const [text, setText] = useState('');
  const send = () => {
    if (addNote(m.id, text.trim())) setText('');
  };
  return (
    <Section icon={ChatText} title="Catatan" description={role === 'tim' ? 'Bantu Finance dari sini.' : 'Tanya Tim ProApps dari sini.'}>
      <Stack gap="sm">
        {m.chat.map((c, i) => (
          <Box key={`${c.at}-${i}`}>
            <Group gap="xs"><RolePill role={c.by} /><Text fz={11} c="slate.6">{formatDateTime(c.at)}</Text></Group>
            <Text fz="sm" c="slate.8" mt={4} style={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{c.text}</Text>
          </Box>
        ))}
        {!m.chat.length && <Text fz="sm" c="slate.6">Belum ada catatan.</Text>}
        {role !== 'lihat' && <Group gap="xs" align="flex-end" wrap="nowrap">
          <Textarea aria-label="Tulis catatan" placeholder="Tulis catatan" radius="md" autosize minRows={1} maxRows={6} style={{ flex: 1 }} value={text} onChange={(e) => setText(e.currentTarget.value)} />
          <Button variant="default" radius="md" size="sm" disabled={!text.trim()} onClick={send}>Kirim</Button>
        </Group>}
      </Stack>
    </Section>
  );
}

function Activity({ m }) {
  const [all, setAll] = useState(false);
  const log = [...m.log].reverse();
  return (
    <Section icon={ClockCounterClockwise} title="Aktivitas">
      <Stack gap="xs">
        {(all ? log : log.slice(0, 5)).map((l, i) => (
          <Group key={`${l.at}-${i}`} justify="space-between" wrap="nowrap" align="flex-start" gap="md">
            <Text fz="sm" c="slate.8" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{l.text}</Text>
            <Box ta="right" style={{ flexShrink: 0 }}><RolePill role={l.by} /><Text fz={11} c="slate.6">{formatDateTime(l.at)}</Text></Box>
          </Group>
        ))}
        {log.length > 5 && <Button variant="subtle" size="xs" radius="md" style={{ alignSelf: 'flex-start' }} onClick={() => setAll(!all)}>{all ? 'Tampilkan 5 terakhir' : `Tampilkan semua (${log.length})`}</Button>}
      </Stack>
    </Section>
  );
}

// Yang masih perlu dikerjakan tampil penuh, yang sudah beres diringkas jadi satu baris. Yang dibereskan
// di kunjungan ini tetap terbuka, supaya kartunya tidak hilang saat baru saja diklik.
function Work({ m, p, state, editable }) {
  const { kind, questions, open } = state;
  const checks = checksOf(p);
  const balances = reconcile(p);
  const bundles = bundlesOf(p);
  const merged = bundles.filter((b) => b.on);
  const parts = kind.parts.filter((x) => m.data[x.id]);
  const noted = balances.filter((r) => r.note).length;
  const auto = questions.filter((q) => q.auto && !q.answered).length;
  const text = (...list) => list.filter(Boolean).join(', ');
  const replace = editable && <Button variant="default" radius="md" size="xs" leftSection={<UploadSimple size={14} />} onClick={() => go({ name: 'file', id: m.id })}>Ganti file</Button>;
  const blocks = [
    checks.length > 0 && { id: 'cek', title: 'Data bermasalah', done: checks.every((c) => c.applied), text: `${num(checks.length)} sudah diputuskan`, node: <Checks p={p} editable={editable} /> },
    questions.length > 0 && { id: 'nama', title: 'Nama', done: !open.length, text: text(auto > 0 && `${num(auto)} cocok otomatis`, questions.length > auto && `${num(questions.length - auto)} dipilih Finance`), node: <Questions p={p} state={state} editable={editable} /> },
    !open.length && (editable ? bundles : merged).length > 0 && { id: 'gabung', title: 'Gabungan faktur', done: !editable || merged.length === bundles.length, text: `${num(merged.reduce((t, b) => t + b.invoices.length, 0))} faktur lama jadi ${num(merged.length)}`, node: <Bundles p={p} editable={editable} /> },
    balances.length > 0 && { id: 'saldo', title: 'Saldo', done: balances.every((r) => r.ok), text: text(balances.length > noted && `${num(balances.length - noted)} cocok`, noted > 0 && `${num(noted)} selisih dijelaskan`), node: <Balances p={p} editable={editable} /> },
    p.repeats.some((r) => r.same) && { id: 'ulang', title: 'Sudah ada', done: true, text: `${num(p.repeats.filter((r) => r.same).reduce((t, r) => t + r.count, 0))} ${kind.noun} isinya sama, dilewati`, node: <Repeats p={p} /> },
    { id: 'file', title: 'File yang diunggah', done: true, text: parts.map((x) => m.data[x.id].name).join(', '), right: replace, node: (
      <Section icon={FileXls} title="File yang diunggah">
        <Stack gap="xs">{parts.map((part) => <PartRow key={part.id} part={part} file={m.data[part.id]} dated={isDated(kind)} />)}</Stack>
      </Section>
    ) },
  ].filter(Boolean);
  const [stay] = useState(() => blocks.filter((b) => !b.done).map((b) => b.id));
  const [shown, setShown] = useState([]);
  const todo = blocks.filter((b) => !b.done || stay.includes(b.id));
  const done = blocks.filter((b) => !todo.includes(b));
  return (
    <>
      {todo.map((b) => <Fragment key={b.id}>{b.node}</Fragment>)}
      <Card withBorder radius="lg" padding={0} bg="white">
        {done.map((b, i) => {
          const on = shown.includes(b.id);
          return (
            <Group key={b.id} justify="space-between" wrap="nowrap" gap="sm" px="lg" py="sm" style={{ borderTop: i ? '1px solid var(--mantine-color-gray-2)' : undefined }}>
              <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
                <CheckCircle size={20} color="var(--mantine-color-green-7)" style={{ flexShrink: 0 }} />
                <Box style={{ minWidth: 0 }}>
                  <Text fz="sm" fw={600} c="slate.9">{b.title}</Text>
                  <Text fz="xs" c="slate.6" truncate>{b.text}</Text>
                </Box>
              </Group>
              <Group gap="xs" wrap="nowrap" style={{ flexShrink: 0 }}>
                {b.right}
                <Button variant="subtle" size="xs" radius="md" aria-expanded={on} aria-label={`${on ? 'Tutup' : 'Lihat'} ${b.title}`} onClick={() => setShown(on ? shown.filter((x) => x !== b.id) : [...shown, b.id])}>{on ? 'Tutup' : 'Lihat'}</Button>
              </Group>
            </Group>
          );
        })}
      </Card>
      {done.filter((b) => shown.includes(b.id)).map((b) => <Fragment key={b.id}>{b.node}</Fragment>)}
      <Preview p={p} kind={kind} />
    </>
  );
}

export default function Detail({ list, m, role }) {
  const [modal, setModal] = useState(null);
  const p = viewOf(list, m);
  const status = statusOf(list, m);
  const state = kindState(p);
  const { errors } = state;
  const editable = canWork(role) && EDITABLE.includes(status);
  const Modal = MODALS[modal];
  return (
    <Stack gap="md">
      <BackLink label="Migrasi Data" onClick={() => go({ name: 'hub' })} />
      <PageIntro icon={ArrowsLeftRight} title={m.no} description={`${state.kind.label} dari ${sourceLabel(m)}, data sampai ${formatDate(m.cutoff)}`} actions={<StatusPill status={status} />} />
      <ActionCard list={list} p={p} status={status} role={role} onOpen={setModal} />
      {errors.length > 0 && (
        <Callout tone="stop" title={`${num(errors.length)} baris tidak terbaca`}>
          {errors.slice(0, 5).map((e) => <Text key={`${e.part}-${e.n}`} fz="xs">Baris {e.n}: {e.e.join('. ')}</Text>)}
          {errors.length > 5 && <Text fz="xs">dan {num(errors.length - 5)} baris lain</Text>}
        </Callout>
      )}
      <Work key={String(editable)} m={m} p={p} state={state} editable={editable} />
      <Grid gutter="md">
        <Grid.Col span={{ base: 12, lg: 7 }}><Activity m={m} /></Grid.Col>
        <Grid.Col span={{ base: 12, lg: 5 }}><Notes m={m} role={role} /></Grid.Col>
      </Grid>
      {Modal && <Modal list={list} p={p} status={status} onClose={() => setModal(null)} />}
    </Stack>
  );
}
