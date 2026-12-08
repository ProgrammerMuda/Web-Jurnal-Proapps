// "Perlu tindakan Anda" di halaman daftar satu jenis dokumen (Permintaan, Pesanan, Penerimaan,
// Tagihan Vendor, Pembayaran). Isinya potongan dari daftar di Ringkasan Pembelian: tugas yang
// sama, umur dan warnanya sama, hanya yang dikerjakan di menu ini. Tidak tampil bila kosong.
import { useState } from 'react';
import { Box, Button, Card, Group, Pagination, Stack, Text } from '@mantine/core';
import { roleOf } from './data.js';
import { formatDate } from './utils.js';
import { actionsForMenu } from './selectors.js';

const PER_PAGE = 5;
const LEVEL = {
  warn: { bg: 'var(--mantine-color-orange-0)', edge: 'var(--mantine-color-orange-5)', text: 'orange.9', btn: 'orange' },
  stale: { bg: 'var(--mantine-color-red-0)', edge: 'var(--mantine-color-red-6)', text: 'red.8', btn: 'red' },
};

function ageLine(a) {
  if (!a.due) return a.waiting > 0 ? `Menunggu ${a.waiting} hari` : null;
  if (a.late > 0) return `Lewat ${a.late} hari dari batas ${formatDate(a.due)}`;
  return `Batas ${formatDate(a.due)} · ${a.late === 0 ? 'hari ini' : `${-a.late} hari lagi`}`;
}

export default function MenuActions({ menu, pb, go, openDialog }) {
  const [page, setPage] = useState(1);
  const todo = actionsForMenu(pb.role, pb, menu);
  if (!todo.length) return null;
  const telat = todo.filter((a) => a.late > 0).length;
  const total = Math.ceil(todo.length / PER_PAGE);
  const current = Math.min(page, total);
  const rows = todo.slice((current - 1) * PER_PAGE, current * PER_PAGE);

  return (
    <Card withBorder radius="lg" padding="lg" bg="white">
      <Group justify="space-between" align="flex-start" mb="xs">
        <Box>
          <Text fw={700} fz="sm" c="slate.9">Perlu tindakan Anda</Text>
          <Text fz="xs" c="slate.6">{roleOf(pb.role).label} · Yang paling lama menunggu ditampilkan lebih dulu.</Text>
        </Box>
        <Text fz="sm" fw={600} c={telat ? 'red.7' : 'slate.7'} style={{ whiteSpace: 'nowrap' }}>
          {todo.length} tindakan{telat ? ` · ${telat} lewat batas` : ''}
        </Text>
      </Group>
      <Stack gap={4}>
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
              style={lv
                ? { background: lv.bg, borderLeft: `3px solid ${lv.edge}`, borderRadius: 'var(--mantine-radius-md)' }
                : { borderBottom: '1px solid var(--mantine-color-gray-2)' }}
            >
              <Box style={{ minWidth: 0 }}>
                <Text fz="sm" fw={600} c="slate.9" truncate>{a.title}</Text>
                <Text fz={11} fw={600} c="primary.7" truncate>{a.sub}</Text>
                {umur && <Text fz={11} fw={lv ? 700 : 400} c={lv ? lv.text : 'slate.5'}>{umur}</Text>}
              </Box>
              <Button size="compact-xs" radius="md" variant={lv ? 'filled' : 'light'} color={lv?.btn} onClick={() => { go(a.to); if (a.dialog) openDialog?.(a.dialog); }}>
                {a.cta ?? 'Buka'}
              </Button>
            </Group>
          );
        })}
      </Stack>
      {total > 1 && (
        <Group justify="space-between" gap="sm" pt="sm">
          <Text fz="xs" c="slate.7">
            Menampilkan {(current - 1) * PER_PAGE + 1}–{(current - 1) * PER_PAGE + rows.length} dari {todo.length} tindakan
          </Text>
          <Pagination size="sm" radius="md" total={total} value={current} onChange={setPage} />
        </Group>
      )}
    </Card>
  );
}
