// Kartu "Perlu tindakan" di daftar Aset Tetap. Tampilan dan aturan umurnya sama dengan kartu
// "Perlu tindakan" di Ringkasan Pembelian: baris oranye lewat batas wajar, merah berlarut, yang
// paling lama di atas, dan tiap baris punya tombol Buka ke dokumennya.
import { useState } from 'react';
import { Box, Button, Card, Group, Pagination, SegmentedControl, Stack, Text, ThemeIcon } from '@mantine/core';
import { CheckCircle } from '@/components/Icon.jsx';
import { Callout, RoleChip } from '@/pages/Pembelian/components.jsx';
import { roleOf } from '@/pages/Pembelian/data.js';
import { isApproverTurn, samePerson } from '@/pages/Pembelian/permissions.js';
import { taskAge } from '@/pages/Pembelian/selectors.js';
import { formatDate } from '@/pages/Pembelian/utils.js';
import { BA_TYPES, CAN_ACTIVATE, can, SOURCES } from './data.js';
import { rp } from './ui.jsx';

const LEVEL = {
  warn: { bg: 'var(--mantine-color-orange-0)', edge: 'var(--mantine-color-orange-5)', text: 'orange.9', btn: 'orange' },
  stale: { bg: 'var(--mantine-color-red-0)', edge: 'var(--mantine-color-red-6)', text: 'red.8', btn: 'red' },
};
const ORDER = { stale: 0, warn: 1, ok: 2 };
const PER_PAGE = 6;

// Batas wajar (hari) tiap tugas sebelum ditandai terlambat.
const LIMIT = { activate: 7, approve: 3 };

function ageLine(a) {
  if (a.late > 0) return `Lewat ${a.late} hari dari batas ${formatDate(a.due)}`;
  if (a.due) return `Batas ${formatDate(a.due)} · ${a.late === 0 ? 'hari ini' : `${-a.late} hari lagi`}`;
  return a.waiting > 0 ? `Menunggu ${a.waiting} hari` : null;
}

// Tugas aset untuk satu peran.
export function asetTasks(role, assets, bas) {
  const byId = Object.fromEntries(assets.map((a) => [a.id, a]));
  const out = [];
  if (can(CAN_ACTIVATE, role)) {
    for (const a of assets.filter((x) => !x.activatedAt)) {
      out.push({
        id: `act-${a.id}`,
        title: `Aktifkan ${a.name}`,
        sub: `${a.code} · ${SOURCES[a.source]?.label ?? 'Aset'} · ${rp(a.cost)}`,
        since: a.createdAt ?? a.acqDate,
        limit: LIMIT.activate,
        to: { name: 'activate', id: a.id },
      });
    }
  }
  // Berita acara yang sedang menunggu giliran peran ini (Chief Finance dulu, lalu Building Manager).
  {
    for (const b of bas.filter((x) => x.status === 'diajukan' && isApproverTurn(role, x, 'assetBa') && !samePerson(role, x.createdBy))) {
      const a = byId[b.assetId];
      out.push({
        id: `ba-${b.id}`,
        title: `${b.docMode === 'unggah' ? 'Verifikasi & setujui' : 'Tanda tangani & setujui'} berita acara ${BA_TYPES[b.type]?.label.toLowerCase() ?? ''}`.trim(),
        sub: `${b.number} · ${a?.name ?? '–'}`,
        since: b.createdAt,
        limit: LIMIT.approve,
        to: { name: 'ba', id: b.id },
      });
    }
  }
  return out
    .map((t) => ({ ...t, ...taskAge(t) }))
    .sort((x, y) => ORDER[x.level] - ORDER[y.level] || (y.late ?? 0) - (x.late ?? 0) || (y.waiting ?? 0) - (x.waiting ?? 0));
}

// Peran yang memang punya pekerjaan di Aset Tetap: kartunya tetap tampil walau kosong.
const WORKERS = ['accounting', 'cfo', 'bm', 'superadmin'];

export const showsAsetTasks = (role, assets, bas) => WORKERS.includes(role) || asetTasks(role, assets, bas).length > 0;

export default function AsetTasks({ role, assets, bas, go }) {
  const [level, setLevel] = useState('all');
  const [page, setPage] = useState(1);
  const todo = asetTasks(role, assets, bas);
  if (!todo.length && !WORKERS.includes(role)) return null;

  const of = (lv) => todo.filter((a) => a.level === lv);
  const telat = todo.filter((a) => a.late > 0);
  const shown = level === 'all' ? todo : of(level);
  const totalPages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const current = Math.min(page, totalPages);
  const start = (current - 1) * PER_PAGE;
  const rows = shown.slice(start, start + PER_PAGE);
  const levelTabs = [
    { value: 'all', label: `Semua (${todo.length})` },
    { value: 'stale', label: `Berlarut (${of('stale').length})` },
    { value: 'warn', label: `Lewat batas (${of('warn').length})` },
    { value: 'ok', label: `Baru (${of('ok').length})` },
  ];

  return (
    <Card withBorder radius="lg" padding="lg" bg="white" h="100%">
      <Group justify="space-between" mb="xs" wrap="nowrap" align="flex-start">
        <Box>
          <Text fw={700} fz="sm" c="slate.9">Perlu tindakan</Text>
          <Text fz="xs" c="slate.6">Oranye: lewat batas wajar. Merah: dibiarkan berlarut. Yang paling lama di atas.</Text>
        </Box>
        <RoleChip role={role} />
      </Group>
      {telat.length > 0 && (
        <Box mb="sm">
          <Callout tone={of('stale').length ? 'stop' : 'warn'} title={`${telat.length} tindakan lewat batas waktu`}>
            Paling lama: {telat[0].title} (<b>{telat[0].sub.split(' · ')[0]}</b>), terlambat {telat[0].late} hari sejak {formatDate(telat[0].due)}.
          </Callout>
        </Box>
      )}
      {todo.length === 0 ? (
        <Stack align="center" gap={6} py={28}>
          <ThemeIcon variant="light" color="green" size={48} radius="xl"><CheckCircle size={26} /></ThemeIcon>
          <Text fz="sm" fw={700}>Semua sudah beres</Text>
          <Text fz="xs" c="slate.6">Tidak ada aset atau berita acara yang menunggu {roleOf(role)?.label ?? role}.</Text>
        </Stack>
      ) : (
        <Stack gap={4}>
          <SegmentedControl
            size="xs"
            radius="md"
            mb="xs"
            fullWidth
            data={levelTabs}
            value={level}
            onChange={(v) => { setLevel(v); setPage(1); }}
            aria-label="Saring menurut umur tugas"
          />
          {rows.length === 0 && (
            <Text fz="xs" c="slate.6" ta="center" py="lg">
              Tidak ada tindakan {levelTabs.find((t) => t.value === level)?.label.replace(/ \(\d+\)$/, '').toLowerCase()}.
            </Text>
          )}
          {rows.map((a) => {
            const lv = LEVEL[a.level];
            const umur = ageLine(a);
            return (
              <Group
                key={a.id}
                justify="space-between"
                wrap="nowrap"
                py="sm"
                px={lv ? 'sm' : 0}
                style={
                  lv
                    ? { background: lv.bg, borderLeft: `3px solid ${lv.edge}`, borderRadius: 'var(--mantine-radius-md)' }
                    : { borderBottom: '1px solid var(--mantine-color-gray-2)' }
                }
              >
                <Box style={{ minWidth: 0 }}>
                  <Text fz="sm" fw={600} c="slate.9" truncate>{a.title}</Text>
                  <Text fz={11} fw={600} c="primary.7" truncate>{a.sub}</Text>
                  {umur && <Text fz={11} fw={lv ? 700 : 400} c={lv ? lv.text : 'slate.5'}>{umur}</Text>}
                </Box>
                <Button size="compact-xs" radius="md" variant={lv ? 'filled' : 'light'} color={lv?.btn} onClick={() => go(a.to)}>Buka</Button>
              </Group>
            );
          })}
          {shown.length > PER_PAGE && (
            <Group justify="space-between" gap="sm" pt="sm">
              <Text fz="xs" c="slate.7">Menampilkan {start + 1}–{start + rows.length} dari {shown.length} tindakan</Text>
              <Pagination size="sm" radius="md" total={totalPages} value={current} onChange={setPage} />
            </Group>
          )}
        </Stack>
      )}
    </Card>
  );
}
