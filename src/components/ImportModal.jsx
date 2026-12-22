// Modal impor Excel / CSV: unduh template, pilih file, periksa pratinjau, simpan sekaligus.
// Tidak tahu isi datanya; aturan kolom, pemeriksaan, dan bentuk hasilnya datang dari `spec`
// (lihat Produk/productImport.js).
import { useMemo, useRef, useState } from 'react';
import { Badge, Box, Button, Group, Pagination, ScrollArea, SegmentedControl, Table, Text } from '@mantine/core';
import { FormModal, blockedProps } from '@/components/common.jsx';
import { DropField } from '@/components/DropField.jsx';
import { DownloadSimple, UploadSimple } from '@/components/Icon.jsx';
import { dataRows } from '@/lib/importSheet.js';
import { readSheets, SheetError } from '@/lib/readSheet.js';
import { downloadXlsx } from '@/lib/xlsx.js';

const PER_PAGE = 25;
const num = (n) => n.toLocaleString('id-ID');
const frame = { border: '1px solid var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)', overflow: 'hidden' };

// Data prototype tersimpan di localStorage. Kalau tidak muat, tolak di awal daripada datanya
// hilang setelah halaman dimuat ulang.
const fitsStorage = (records) => {
  const key = 'proapps.impor.cek';
  try {
    localStorage.setItem(key, JSON.stringify(records));
    return true;
  } catch {
    return false;
  } finally {
    localStorage.removeItem(key);
  }
};

export default function ImportModal({ spec, summary, onClose, onSave }) {
  const [names, setNames] = useState([]);
  const [rows, setRows] = useState(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState(null);
  const [show, setShow] = useState('all');
  const [page, setPage] = useState(1);
  const latest = useRef(0);

  const reset = () => {
    latest.current += 1;
    setRows(null);
    setError(null);
    setReading(false);
    setPage(1);
  };

  const read = async ([file]) => {
    reset();
    const turn = latest.current;
    setReading(true);
    try {
      const found = dataRows(await readSheets(file), spec.fields);
      if (turn !== latest.current) return;
      // Diperiksa sebelum disimpan ke state, karena check() boleh menolak seluruh file.
      const failed = spec.check(found).some((r) => r.errors.length);
      setRows(found);
      setShow(failed ? 'bad' : 'all');
    } catch (e) {
      if (turn !== latest.current) return;
      setError(e instanceof SheetError ? e.message : 'File tidak bisa dibaca. Coba simpan ulang lalu unggah lagi.');
    }
    setReading(false);
  };

  const { fields, check } = spec;
  // fields/check dibuat ulang tiap render halaman, tetapi datanya tidak berubah selama modal terbuka.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(() => (rows ? check(rows) : []), [rows, fields.length]);
  // Beberapa baris bisa membentuk satu data (mis. jurnal), jadi jumlah yang disimpan bisa berbeda.
  const count = spec.count?.(items) ?? items.length;
  const [verb, ready] = spec.verb ?? ['Simpan', 'disimpan'];
  const bad = items.filter((r) => r.errors.length);
  const visible = show === 'bad' ? bad : items;
  const pages = Math.max(1, Math.ceil(visible.length / PER_PAGE));
  const shown = visible.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const filter = (v) => {
    setShow(v);
    setPage(1);
  };

  const save = () => {
    const records = spec.build(items);
    if (fitsStorage(records)) onSave(records);
    else setError('Penyimpanan browser tidak cukup untuk data sebanyak ini. Tidak ada yang disimpan.');
  };

  return (
    <FormModal
      opened
      onClose={onClose}
      title={spec.title}
      subtitle={spec.subtitle ?? 'Tambah banyak data sekaligus dari file Excel'}
      icon={UploadSimple}
      size={1000}
      footer={
        <>
          <Button variant="default" radius="md" onClick={onClose}>
            Batal
          </Button>
          <Button radius="md" disabled={!items.length} onClick={save} {...blockedProps(bad.length > 0, () => filter('bad'))}>
            {items.length ? `${verb} ${num(count)} ${spec.noun}` : `${verb} ${spec.noun}`}
          </Button>
        </>
      }
    >
      <Group justify="space-between" gap="sm" p="sm" bg="slate.0" style={frame}>
        <Box>
          <Text fz="sm" fw={700} c="slate.9">
            Belum punya file isiannya?
          </Text>
          <Text fz="xs" c="slate.6">
            {spec.hint ?? 'Unduh template, isi mulai baris 6, lalu unggah di bawah.'}
          </Text>
        </Box>
        <Button variant="default" radius="md" leftSection={<DownloadSimple size={16} />} onClick={() => downloadXlsx(spec.file, spec.template())}>
          Unduh template
        </Button>
      </Group>

      <DropField
        label="File isian"
        withAsterisk
        accept=".xlsx,.csv"
        hint="Excel (.xlsx) atau CSV"
        value={names}
        onChange={(v) => {
          setNames(v);
          if (!v.length) reset();
        }}
        onFiles={read}
        readyText={reading ? 'Sedang dibaca…' : error ? 'Tidak bisa diimpor' : `${num(items.length)} baris terbaca`}
        error={error}
      />

      {items.length > 0 && (
        <Box>
          <Group justify="space-between" gap="sm" mb="sm">
            <Text fz="sm" fw={600} c={bad.length ? 'red.8' : 'green.9'} role="status">
              {bad.length
                ? `${num(bad.length)} dari ${num(items.length)} baris perlu diperbaiki. Perbaiki di file, lalu unggah lagi.`
                : `Semua ${num(items.length)} baris siap ${ready}${spec.count ? ` menjadi ${num(count)} ${spec.noun}` : ''}.`}
            </Text>
            {bad.length > 0 && (
              <SegmentedControl
                size="xs"
                radius="md"
                value={show}
                onChange={filter}
                data={[
                  { value: 'bad', label: `Perlu diperbaiki (${num(bad.length)})` },
                  { value: 'all', label: `Semua (${num(items.length)})` },
                ]}
              />
            )}
          </Group>
          {!bad.length && summary?.(items)}
          <Box style={frame}>
            <ScrollArea type="auto">
              <Table verticalSpacing="xs" horizontalSpacing="md" miw={spec.columns.length > 3 ? 900 : 560} styles={{ th: { fontSize: 'var(--mantine-font-size-xs)', color: 'var(--mantine-color-slate-7)', whiteSpace: 'nowrap' } }}>
                <Table.Thead bg="slate.0">
                  <Table.Tr>
                    <Table.Th w={64}>Baris</Table.Th>
                    {spec.columns.map((c) => (
                      <Table.Th key={c.label} ta={c.right ? 'right' : undefined}>{c.label}</Table.Th>
                    ))}
                    <Table.Th w={280}>Hasil periksa</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {shown.map((r) => (
                    <Table.Tr key={r.n} style={{ verticalAlign: 'top' }}>
                      <Table.Td><Text fz="sm" c="slate.7">{r.n}</Text></Table.Td>
                      {spec.columns.map((c) => (
                        <Table.Td key={c.label} ta={c.right ? 'right' : undefined}>
                          <Text fz="sm" fw={c.strong ? 700 : 400} c={c.strong ? 'slate.9' : 'slate.7'} lineClamp={2} style={c.right || c.nowrap ? { whiteSpace: 'nowrap' } : undefined}>{c.render(r.values) || '—'}</Text>
                          {c.sub?.(r.values) && <Text fz={11} c="slate.6" style={c.nowrap ? { whiteSpace: 'nowrap' } : undefined}>{c.sub(r.values)}</Text>}
                        </Table.Td>
                      ))}
                      <Table.Td>
                        {r.errors.length ? (
                          r.errors.map((e) => <Text key={e} fz="xs" c="red.8">{e}</Text>)
                        ) : (
                          <Badge size="sm" radius="sm" variant="light" color="green" tt="none">Siap</Badge>
                        )}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </ScrollArea>
            {pages > 1 && (
              <Group justify="flex-end" px="md" py="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-3)' }}>
                <Pagination size="sm" radius="md" total={pages} value={page} onChange={setPage} />
              </Group>
            )}
          </Box>
        </Box>
      )}
    </FormModal>
  );
}
