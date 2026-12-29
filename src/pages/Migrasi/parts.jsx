import { Badge, Button, Checkbox, Group, Table, Text, Textarea } from '@mantine/core';
import { useState } from 'react';
import { ShieldCheck, X } from '@/components/Icon.jsx';
import { FormModal } from '@/components/common.jsx';
import { Callout, DataTable } from '@/pages/Pembelian/components.jsx';
import { toast } from '@/pages/Pembelian/usePb.js';
import { formatDate, formatDateTime, rupiah } from '@/pages/Penjualan/utils.js';
import { bundlesOf, isInvoice, checksOf, chosenText, holdsFor, issuesOf, kindState, reconcile, resultOf, viewOf } from './engine.js';
import { kindOf } from './kinds.js';
import { go } from './routes.js';
import { useData } from '@/lib/store.jsx';
import { saveApp } from './apply.js';
import { approveAll, inOrder, ROLES, sendBack, stoppedBy, submitAll } from './store.js';

export const num = (n) => Number(n ?? 0).toLocaleString('id-ID');
export const Pill = ({ color = 'gray', children }) => <Badge size="sm" radius="sm" variant="light" color={color} fw={700} tt="none" style={{ flexShrink: 0 }}>{children}</Badge>;
const STATUS = {
  cocok: ['Perlu dicocokkan', 'orange'], siap: ['Siap diajukan', 'teal'], perbaikan: ['Perlu perbaikan', 'red'],
  cfo: ['Menunggu Chief Finance', 'primary'], bm: ['Menunggu Building Manager', 'primary'], selesai: ['Selesai', 'green'], batal: ['Dibatalkan', 'gray'],
};
export const StatusPill = ({ status }) => <Pill color={STATUS[status][1]}>{STATUS[status][0]}</Pill>;
export const RolePill = ({ role }) => <Pill color={{ kepala: 'grape', bm: 'indigo', finance: 'primary', tim: 'teal', super: 'dark' }[role] ?? 'gray'}>{ROLES[role]}</Pill>;

// ---- Pengajuan dan persetujuan ----
function ResultSummary({ p }) {
  const { kind } = kindState(p);
  const r = resultOf(p);
  const rows = [[isInvoice(p.kind) ? 'Bisa dibayar di ProApps' : 'Masuk ke Jurnal ProApps', r.ok], ['Lunas, masuk arsip', r.archived], ['Dipasangkan ke akun yang sudah ada', r.linked], ['Tidak dipindah', r.skipped], ['Sudah lunas, tidak dipindah', r.paid], ['Sudah ada, dilewati', r.repeated]].filter(([, n], i) => !i || n);
  const merged = bundlesOf(p).filter((b) => b.on);
  const line = (label, value) => <Group key={label} justify="space-between"><Text fz="sm" c="slate.7">{label}</Text><Text fz="sm" fw={700} c="slate.9">{value}</Text></Group>;
  return [...rows.map(([label, n]) => line(label, `${num(n)} ${kind.noun}`)), merged.length > 0 && line('Faktur yang digabung', `${num(merged.reduce((t, b) => t + b.invoices.length, 0))} jadi ${num(merged.length)}`)];
}
function BalanceSummary({ p }) {
  const rows = reconcile(p);
  if (!rows.length) return null;
  const noted = rows.filter((r) => r.note);
  return (
    <>
      <Text fz="sm" c="slate.8">{num(rows.length - noted.length)} dari {num(rows.length)} saldo sama dengan aplikasi lama per {formatDate(p.cutoff)}.{noted.length > 0 && ' Sisanya dijelaskan Finance:'}</Text>
      {noted.map((r) => (
        <Callout key={r.key} tone="wait" title={`${r.label}: ${r.diff ? `selisih ${rupiah(r.diff)}` : r.issue}`}>{r.note.text}</Callout>
      ))}
    </>
  );
}

function MapSummary({ p }) {
  const { questions } = kindState(p);
  const manual = questions.filter((q) => q.answered || !q.auto);
  const rules = checksOf(p).filter((c) => c.applied);
  return (
    <>
      {questions.length > 0 && <Text fz="sm" c="slate.8">{num(questions.length - manual.length)} nama cocok otomatis{manual.length ? `, ${num(manual.length)} dipilih Finance:` : '.'}</Text>}
      {manual.length > 0 && (
        <DataTable minWidth={460} head={[{ label: 'Di aplikasi lama' }, { label: 'Menjadi di ProApps' }]}>
          {manual.map((q) => (
            <Table.Tr key={`${q.type}:${q.value}`}>
              <Table.Td><Text fz="sm" fw={600} c="slate.9">{q.label}</Text><Text fz={11} c="slate.6">{{ akun: 'Akun', pelanggan: 'Pelanggan', vendor: p.kind === 'biaya' ? 'Penerima' : 'Vendor', produk: 'Produk', gudang: 'Gudang' }[q.type]}</Text></Table.Td>
              <Table.Td><Text fz="sm" c="slate.8">{chosenText(q)}</Text></Table.Td>
            </Table.Tr>
          ))}
        </DataTable>
      )}
      {rules.length > 0 && (
        <div>
          <Text fz="sm" fw={700} c="slate.9" mb={4}>Keputusan untuk data yang bermasalah</Text>
          {rules.map((c) => <Text key={c.id} fz="sm" c="slate.8">{c.title} ({num(c.count)}): {c.action}</Text>)}
        </div>
      )}
    </>
  );
}

/** Beberapa migrasi diajukan (`siap`) atau disetujui (`cfo`, `bm`) sekaligus. Isi lengkapnya tetap di halaman masing-masing. */
export function BatchModal({ list, ids, stage, onClose }) {
  const data = useData();
  const [off, setOff] = useState([]);
  const items = inOrder(list.filter((m) => ids.includes(m.id)));
  // Yang menunggu data lain tetap bisa ikut selama data itu juga dipilih di sini.
  const ok = [];
  const rows = items.map((m) => {
    const holds = holdsFor(list, m, stage).filter((x) => !ok.includes(x.id));
    const issues = issuesOf(viewOf(list, m));
    const stop = [holds.length > 0 && `Butuh ${holds.map((x) => `${kindOf(x.kind).label} ${x.no}`).join(' dan ')}`, ...issues].filter(Boolean);
    const on = !stop.length && !off.includes(m.id);
    if (on) ok.push(m.id);
    return { m, p: viewOf(list, m), stop, on };
  });
  const chosen = rows.filter((r) => r.on).map((r) => r.m.id);
  const submit = stage === 'siap';
  const next = { siap: 'Menunggu Chief Finance.', cfo: 'Sekarang menunggu Building Manager.', bm: 'Datanya sudah masuk ke Jurnal ProApps.' }[stage];
  const confirm = () => {
    const n = submit ? submitAll(chosen) : approveAll(chosen, stage, (next) => saveApp(data, next));
    const left = chosen.length - n;
    toast(`${n ? next : ''}${left ? ` ${left} belum bisa diproses, buka migrasinya untuk melihat alasannya.` : ''}`.trim(), `${n} migrasi ${submit ? 'diajukan' : 'disetujui'}`);
    onClose();
  };
  return (
    <FormModal
      opened
      onClose={onClose}
      title={submit ? 'Ajukan persetujuan' : 'Setujui migrasi'}
      subtitle={submit ? 'Diperiksa Chief Finance, lalu Building Manager' : stage === 'cfo' ? 'Setelah ini giliran Building Manager' : 'Chief Finance sudah setuju'}
      icon={ShieldCheck}
      footer={<><Button variant="default" radius="md" size="sm" onClick={onClose}>Batal</Button><Button radius="md" size="sm" disabled={!chosen.length} onClick={confirm}>{{ siap: 'Ajukan', cfo: 'Setujui', bm: 'Setujui dan masukkan data' }[stage]} ({chosen.length})</Button></>}
    >
      {rows.map(({ m, p, stop, on }) => {
        const { kind } = kindState(p);
        const r = resultOf(p);
        const balances = reconcile(p);
        const noted = balances.filter((b) => b.note);
        const bundles = bundlesOf(p);
        const merged = bundles.filter((b) => b.on);
        const loose = bundles.filter((b) => !b.on && !b.doubts.length).length;
        return (
          <Group key={m.id} gap="sm" wrap="nowrap" align="flex-start" justify="space-between">
            <Checkbox
              checked={on}
              disabled={stop.length > 0}
              onChange={() => setOff(on ? [...off, m.id] : off.filter((x) => x !== m.id))}
              label={kind.label}
              description={[m.no, `${num(r.ok)} ${kind.noun} masuk`, r.archived > 0 && `${num(r.archived)} masuk arsip`, r.skipped > 0 && `${num(r.skipped)} tidak dipindah`, r.repeated > 0 && `${num(r.repeated)} sudah ada`, r.linked > 0 && `${num(r.linked)} dipasangkan ke akun yang ada`, merged.length > 0 && `${num(merged.reduce((t, b) => t + b.invoices.length, 0))} faktur digabung jadi ${num(merged.length)}`, submit && loose > 0 && `${num(loose)} usulan gabungan belum dipakai`, balances.length > 0 && (noted.length ? `${num(noted.length)} selisih dijelaskan Finance` : 'saldo cocok')].filter(Boolean).join(', ')}
              error={stop.join(', ') || undefined}
              styles={{ label: { fontWeight: 600 }, description: { color: 'var(--mantine-color-slate-7)' } }}
            />
            <Button variant="subtle" size="compact-xs" style={{ flexShrink: 0 }} aria-label={`Lihat ${m.no}`} onClick={() => go({ name: 'detail', id: m.id })}>Lihat</Button>
          </Group>
        );
      })}
      <Text fz="xs" c="slate.6">{submit ? 'Selama menunggu, datanya tidak bisa diubah.' : `Untuk minta perbaikan, klik Lihat.${stage === 'bm' ? ' Setelah masuk ke Jurnal ProApps, migrasinya tidak bisa diubah lagi.' : ''}`}</Text>
    </FormModal>
  );
}

export function ApproveModal({ list, p, status, onClose }) {
  const data = useData();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const last = status === 'bm';
  const stop = stoppedBy(list, p, status);
  const approve = () => {
    if (!approveAll([p.id], status, (next) => saveApp(data, next))) return;
    if (last) toast('Datanya sudah masuk ke Jurnal ProApps.', `${p.no} selesai`);
    else toast('Sekarang menunggu Building Manager.', `${p.no} disetujui`);
    onClose();
  };
  const reject = () => {
    // Setelah diperbaiki, persetujuannya diulang dari Chief Finance.
    sendBack(p.id, `Minta perbaikan: ${reason.trim()}`, (m, by) => { m.returned = { reason: reason.trim(), ...by }; });
    toast('Finance akan memperbaikinya.', 'Dikembalikan');
    onClose();
  };
  return (
    <FormModal
      opened
      onClose={onClose}
      title={`Setujui ${p.no}`}
      subtitle={last ? `Chief Finance menyetujui ${formatDateTime(p.gates.cfo.at)}` : 'Setelah ini giliran Building Manager'}
      icon={ShieldCheck}
      footer={rejecting ? (
        <>
          <Button variant="default" radius="md" size="sm" onClick={() => setRejecting(false)}>Kembali</Button>
          <Button color="red" radius="md" size="sm" disabled={!reason.trim()} onClick={reject}>Kembalikan</Button>
        </>
      ) : (
        <>
          <Button variant="default" radius="md" size="sm" onClick={() => setRejecting(true)}>Minta perbaikan</Button>
          <Button radius="md" size="sm" disabled={stop.length > 0} onClick={approve}>{last ? 'Setujui dan masukkan data' : 'Setujui'}</Button>
        </>
      )}
    >
      {rejecting ? (
        <Textarea label="Apa yang perlu diperbaiki?" description="Dibaca Finance di halaman migrasi ini." inputWrapperOrder={['label', 'input', 'description', 'error']} withAsterisk autosize minRows={3} data-autofocus value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
      ) : (
        <>
          {stop.length > 0 && <Callout tone="wait" title="Belum bisa disetujui">{stop.join(', ')}.</Callout>}
          <ResultSummary p={p} />
          <BalanceSummary p={p} />
          <MapSummary p={p} />
          {last && <Text fz="xs" c="slate.6">Setelah masuk ke Jurnal ProApps, migrasi ini tidak bisa diubah lagi.</Text>}
        </>
      )}
    </FormModal>
  );
}

function ConfirmModal({ title, icon, button, color, text, onConfirm, onClose }) {
  return (
    <FormModal opened onClose={onClose} title={title} icon={icon} size={480} footer={<><Button variant="default" radius="md" size="sm" onClick={onClose}>Kembali</Button><Button color={color} radius="md" size="sm" onClick={() => { onConfirm(); onClose(); }}>{button}</Button></>}>
      <Text fz="sm" c="slate.8">{text}</Text>
    </FormModal>
  );
}
/** Data yang dipakai di sini dan belum diajukan ikut diajukan, misalnya Kontak untuk Faktur. */
export function SubmitModal({ list, p, onClose }) {
  const ids = new Set([p.id]);
  for (const id of ids) holdsFor(list, list.find((m) => m.id === id), 'siap').forEach((x) => ids.add(x.id)); // Set ikut memutari yang baru ditambah
  return <BatchModal list={list} stage="siap" onClose={onClose} ids={[...ids]} />;
}
export const WithdrawModal = ({ p, onClose }) => (
  <ConfirmModal title="Tarik pengajuan?" icon={ShieldCheck} button="Tarik" onClose={onClose} text="Datanya bisa diubah lagi. Persetujuan yang sudah ada batal dan diulang dari Chief Finance." onConfirm={() => { sendBack(p.id, 'Menarik pengajuan'); toast('Datanya bisa diubah lagi.', 'Pengajuan ditarik'); }} />
);
export const CancelModal = ({ p, onClose }) => (
  <ConfirmModal title={`Batalkan ${p.no}?`} icon={X} button="Batalkan migrasi" color="red" onClose={onClose} text="Datanya tidak dimasukkan. Migrasinya tetap ada di riwayat dengan status Dibatalkan." onConfirm={() => { sendBack(p.id, 'Membatalkan migrasi', (m, by) => { m.canceledAt = by.at; }); toast('Anda bisa membuat migrasi baru untuk data ini.', 'Migrasi dibatalkan'); }} />
);
