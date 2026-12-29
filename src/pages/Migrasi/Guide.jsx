// Urutan data yang disarankan. Terbuka sendiri selama belum ada migrasi, setelah itu lewat "Lihat urutan".
// Hanya panduan: semua data tetap bisa dimigrasi kapan saja dan boleh lebih dari sekali.
import { Button, Stack, Text, Title, UnstyledButton } from '@mantine/core';
import { AddressBook, ArrowRight, Briefcase, Check, CheckCircle, ClockCountdown, Garage, HandCoins, Invoice, ListBullets, Notebook, Package, Plus, Receipt, Ruler, Scales, SelectionAll, Tag } from '@/components/Icon.jsx';
import { BackLink } from '@/components/common.jsx';
import { progressOf } from './engine.js';
import css from './guide.module.css';
import { kindOf, KINDS, STAGES } from './kinds.js';
import { num } from './parts.jsx';
import { go } from './routes.js';
import { canWork } from './store.js';

// Ikonnya sama dengan menu di sidebar, supaya datanya langsung dikenali. Biaya beda sendiri, karena di sidebar
// ikonnya kembar dengan Tagihan Vendor.
const ICONS = {
  akun: ListBullets, kontak: AddressBook, kategori: Tag, satuan: Ruler, produk: SelectionAll, gudang: Garage,
  saldo: Scales, faktur: Invoice, pembelian: Receipt, biaya: HandCoins, stok: Package, aset: Briefcase, jurnal: Notebook,
};
const isReady = (x) => x.status === 'ada' || x.status === 'selesai';

function Tile({ kindKey, x, worker, next }) {
  const Icon = ICONS[kindKey];
  const kind = kindOf(kindKey);
  // Yang masih berjalan dibuka lagi. Saldo Awal yang sudah selesai juga, karena hanya boleh sekali.
  const to = x.open ? { name: 'detail', id: x.open.id } : worker ? { name: 'baru', kind: kindKey } : null;
  const state = x.status;
  const text = {
    belum: next ? 'Berikutnya' : 'Belum dipindah', proses: `Diproses, ${x.open?.no}`,
    selesai: `Selesai, ${num(x.count)} migrasi`, ada: x.count ? `${num(x.count)} ${kind.noun} sudah ada` : 'Sudah ada',
  }[state];
  const Mark = { selesai: CheckCircle, ada: CheckCircle, proses: ClockCountdown }[state];
  const body = (
    <>
      <span className={css.icon}><Icon size={22} aria-hidden /></span>
      <span className={css.label}>
        <Text span display="block" fz="sm" fw={600} c="slate.9">{kind.label}</Text>
        <span className={css.state}>{Mark && <Mark size={14} aria-hidden />}{text}</span>
      </span>
      {to && <ArrowRight size={16} className={css.arrow} aria-hidden />}
    </>
  );
  const props = { className: css.tile, 'data-state': state, 'data-next': next || undefined };
  return <li>{to ? <UnstyledButton {...props} onClick={() => go(to)}>{body}</UnstyledButton> : <div {...props}>{body}</div>}</li>;
}

export default function Guide({ list, role }) {
  const worker = canWork(role);
  const progress = Object.fromEntries(KINDS.map((k) => [k.key, progressOf(list, k.key)]));
  const ready = KINDS.filter((k) => isReady(progress[k.key])).length;
  const next = STAGES.flatMap((s) => s.kinds).find((k) => progress[k].status === 'belum');
  return (
    <Stack gap="md">
      {list.length > 0 && <BackLink label="Migrasi Data" onClick={() => go({ name: 'hub' })} />}
      <section className={css.hero}>
        <div className={css.intro}>
          <Title order={3} fz={22} lh="30px" c="white">Pindahkan data lama ke Jurnal ProApps</Title>
          <Text fz="sm" mt={4} className={css.soft}>Ikuti urutan ini supaya datanya cocok otomatis. Yang sudah ada boleh dilewati.</Text>
          {worker && <Button mt="md" radius="md" size="sm" variant="white" leftSection={<Plus size={16} />} onClick={() => go({ name: 'baru', kind: next })}>{next ? `Migrasi ${kindOf(next).label}` : 'Tambah migrasi'}</Button>}
        </div>
        <div className={css.score}>
          <Text fz={32} lh="38px" fw={700} c="white">{ready}<Text span fz="md" fw={600} className={css.soft}> dari {KINDS.length}</Text></Text>
          <Text fz="xs" className={css.soft}>jenis data sudah siap</Text>
          <div className={css.bar} aria-hidden>{KINDS.map((k, i) => <span key={k.key} data-on={i < ready || undefined} />)}</div>
        </div>
      </section>
      <ol className={css.stages} aria-label="Urutan migrasi">
        {STAGES.map((s, i) => {
          const done = s.kinds.every((k) => isReady(progress[k]));
          return (
            <li key={s.title} className={css.stage} data-done={done || undefined}>
              <span className={css.number} aria-label={done ? `Tahap ${i + 1}, sudah siap` : `Tahap ${i + 1}`}>{done ? <Check size={16} weight="bold" /> : i + 1}</span>
              <div className={css.card}>
                <Text fz="md" fw={700} c="slate.9">{s.title}</Text>
                <Text fz="xs" c="slate.6">{s.text}</Text>
                <ul className={css.tiles}>{s.kinds.map((k) => <Tile key={k} kindKey={k} x={progress[k]} worker={worker} next={k === next} />)}</ul>
              </div>
            </li>
          );
        })}
      </ol>
    </Stack>
  );
}
