// "Perlu tindakan Anda" di halaman daftar satu jenis dokumen (Permintaan, Pesanan, Penerimaan,
// Tagihan Vendor, Pembayaran). Tampil sebagai tombol di kepala halaman; klik membuka modal berisi
// tugas yang sama dengan Ringkasan Pembelian, hanya yang dikerjakan di menu ini. Tidak tampil bila kosong.
import { useState } from 'react';
import { Badge, Box, Button, Group, Pagination, Stack, Text } from '@mantine/core';
import { Bell } from '@/components/Icon.jsx';
import { roleOf } from './data.js';
import { formatDate } from './utils.js';
import { actionsForMenu } from './selectors.js';
import { FormModal } from './components.jsx';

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

// Tombol "Perlu tindakan" + modal berpaginasi. Dipakai bersama oleh menu Pembelian dan Biaya.
// items: [{ id, title, sub, note?, amount?, age?, level?, late?, cta, onClick }]
export function ActionsButton({ role, items }) {
  const [opened, setOpened] = useState(false);
  const [page, setPage] = useState(1);
  if (!items.length) return null;
  const telat = items.filter((a) => a.late > 0).length;
  const total = Math.ceil(items.length / PER_PAGE);
  const current = Math.min(page, total);
  const rows = items.slice((current - 1) * PER_PAGE, current * PER_PAGE);
  const tone = telat ? 'red' : items.some((a) => a.level === 'warn') ? 'orange' : 'primary';

  const footer = (
    <Group justify="space-between" gap="sm" w="100%">
      <Text fz="xs" c="slate.7">
        Menampilkan {(current - 1) * PER_PAGE + 1}–{(current - 1) * PER_PAGE + rows.length} dari {items.length} tindakan
      </Text>
      {total > 1 && <Pagination size="sm" radius="md" total={total} value={current} onChange={setPage} />}
    </Group>
  );

  return (
    <>
      <Button
        variant="light"
        color={tone}
        radius="md"
        leftSection={<Bell size={16} />}
        rightSection={<Badge size="sm" circle color={tone} variant="filled">{items.length}</Badge>}
        onClick={() => { setPage(1); setOpened(true); }}
      >
        Perlu tindakan
      </Button>
      <FormModal
        opened={opened}
        onClose={() => setOpened(false)}
        icon={Bell}
        title="Perlu tindakan Anda"
        subtitle={`${roleOf(role).label} · ${items.length} tindakan${telat ? ` · ${telat} lewat batas` : ''} · yang paling lama menunggu di atas`}
        size={640}
        footer={footer}
      >
        <Stack gap={4}>
          {rows.map((a) => {
            const lv = LEVEL[a.level];
            return (
              <Group
                key={a.id}
                justify="space-between"
                wrap="nowrap"
                gap="md"
                py="sm"
                px={lv ? 'sm' : 0}
                style={lv
                  ? { background: lv.bg, borderLeft: `3px solid ${lv.edge}`, borderRadius: 'var(--mantine-radius-md)' }
                  : { borderBottom: '1px solid var(--mantine-color-gray-2)' }}
              >
                <Box style={{ minWidth: 0, flex: 1 }}>
                  <Text fz="sm" fw={600} c="slate.9" truncate>{a.title}</Text>
                  <Text fz={11} fw={600} c="primary.7" truncate>{a.sub}</Text>
                  {a.note && <Text fz={11} c="slate.6" truncate>{a.note}</Text>}
                  {a.age && <Text fz={11} fw={lv ? 700 : 400} c={lv ? lv.text : 'slate.5'}>{a.age}</Text>}
                </Box>
                {a.amount && <Text fz="sm" fw={600} c="slate.9" style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{a.amount}</Text>}
                <Button
                  size="compact-xs"
                  radius="md"
                  variant={lv ? 'filled' : 'light'}
                  color={lv?.btn}
                  onClick={() => { setOpened(false); a.onClick(); }}
                >
                  {a.cta ?? 'Buka'}
                </Button>
              </Group>
            );
          })}
        </Stack>
      </FormModal>
    </>
  );
}

export default function MenuActions({ menu, pb, go, openDialog }) {
  const items = actionsForMenu(pb.role, pb, menu).map((a) => ({
    ...a,
    age: ageLine(a),
    onClick: () => { go(a.to); if (a.dialog) openDialog?.(a.dialog); },
  }));
  return <ActionsButton role={pb.role} items={items} />;
}
