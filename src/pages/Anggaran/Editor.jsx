// Isian anggaran: grid akun × 12 bulan seperti spreadsheet. Dipakai untuk menyusun anggaran
// baru dan revisi. Hasilnya disimpan sebagai draf, lalu diajukan untuk persetujuan; anggaran
// yang berlaku tidak berubah sampai draf disetujui.
import { ActionIcon, Box, Button, Card, Group, Menu, Select, Stack, Table, Text, Textarea, TextInput } from '@mantine/core';
import { Fragment, useMemo, useState } from 'react';
import ImportModal from '@/components/ImportModal.jsx';
import { BackLink, PageIntro } from '@/components/common.jsx';
import { ArrowsClockwise, CaretDown, Copy, DotsThreeVertical, FloppyDisk, PaperPlaneTilt, Percent, PencilSimple, Plus, Trash, UploadSimple } from '@/components/Icon.jsx';
import { accountsByCode, PL_SECTIONS } from '@/pages/LaporanKeuangan/ledger.js';
import { TODAY } from '@/pages/Penjualan/data.js';
import { nowIso } from '@/pages/Penjualan/utils.js';
import { Callout } from '@/pages/Pembelian/components.jsx';
import {
  actualsByMonth,
  budgetableAccounts,
  RARELY_BUDGETED,
  canEdit,
  diffLines,
  draftProblems,
  MONTHS,
  MONTHS_SHORT,
  monthlyTotals,
  roundTo,
  saveDraft,
  sectionOf,
  spreadEven,
  submitDraft,
  sum,
  zeros,
} from './budget.js';
import { budgetImport } from './budgetImport.js';
import { signed, tabular } from './ui.jsx';
import { useBudget } from './useBudget.js';
import s from './anggaran.module.css';

const back = (year) => {
  window.location.hash = `anggaran/${year}`;
  window.scrollTo({ top: 0 });
};
const fmt = (n) => Number(n || 0).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const currency = (n) => `${n < 0 ? '-' : ''}Rp ${fmt(Math.abs(n))}`;
const parse = (t) => (t === '' || t === '-' ? 0 : Number(t));
const wholeRupiah = (t) => `${t.trimStart().startsWith('-') ? '-' : ''}${t.split(',')[0].replace(/\D/g, '')}`;

export default function Editor({ year }) {
  const { role, ledger, budget: b, budgets, update } = useBudget(year);
  const [name, setName] = useState(b?.draft?.name ?? b?.name ?? `Anggaran ${year}`);
  const [lines, setLines] = useState(() => structuredClone(b?.draft?.lines ?? b?.active ?? {}));
  const [note, setNote] = useState(b?.draft?.note ?? '');
  const [tried, setTried] = useState(false);
  const [importSpec, setImportSpec] = useState(null);
  const [scrolledX, setScrolledX] = useState(false);
  const base = useMemo(() => b?.active ?? {}, [b]);
  const isRevision = !!b?.active;
  const locked = b?.draft?.status === 'diajukan';
  const problems = draftProblems(b, lines, note, name);
  const negative = problems.includes('Nilai anggaran tidak boleh negatif.');
  const changed = diffLines(base, lines);
  const totals = monthlyTotals(lines, {});
  const prev = budgets.find((x) => x.year === year - 1)?.active;

  if (!canEdit(role) || locked) {
    return (
      <Stack gap="lg" p="lg" maw={1440} mx="auto" w="100%">
        <BackLink label="Kembali ke anggaran" onClick={() => back(year)} />
        <Callout tone={locked ? 'wait' : 'stop'} title={locked ? 'Sedang menunggu persetujuan' : 'Hanya Accounting yang menyusun anggaran'}>
          {locked
            ? 'Draf yang sudah diajukan tidak bisa diubah. Minta penyetuju mengembalikannya bila perlu diperbaiki.'
            : 'Ganti peran ke Accounting lewat "Lihat sebagai" di kiri bawah untuk mencoba.'}
        </Callout>
      </Stack>
    );
  }

  const setRow = (code, arr) => setLines((l) => ({ ...l, [code]: arr }));
  const setCell = (code, m, v) => setLines((l) => ({ ...l, [code]: l[code].map((x, i) => (i === m ? v : x)) }));
  const removeRow = (code) => setLines((l) => Object.fromEntries(Object.entries(l).filter(([c]) => c !== code)));
  const fill = (src) => setLines(Object.fromEntries(Object.entries(src).filter(([, arr]) => sum(arr) !== 0).map(([c, arr]) => [c, arr.map((v) => roundTo(v))])));
  const lastYearActuals = () => {
    const act = actualsByMonth(ledger, year - 1, TODAY);
    fill(Object.fromEntries(Object.entries(act).filter(([c]) => !RARELY_BUDGETED.has(c) && budgetableAccounts.some((a) => a.code === c))));
  };

  const save = (submit) => {
    setTried(true);
    if (!name.trim() || negative || (submit && problems.length)) return;
    update((cur) => {
      const saved = saveDraft(cur, { year, name, lines, note }, role, nowIso());
      return submit ? submitDraft(saved, role, nowIso()) : saved;
    });
    back(year);
  };

  const option = (a) => ({ value: a.code, label: `${a.code} · ${a.name}` });
  const addable = budgetableAccounts.filter((a) => !lines[a.code]);
  const addData = [
    ...PL_SECTIONS.map((sec) => ({
      group: sec.label,
      items: addable.filter((a) => !RARELY_BUDGETED.has(a.code) && sectionOf(a.code)?.key === sec.key).map(option),
    })),
    { group: 'Jarang dianggarkan · koreksi, selisih, pajak tangguhan', items: addable.filter((a) => RARELY_BUDGETED.has(a.code)).map(option) },
  ].filter((g) => g.items.length);

  const sections = PL_SECTIONS.map((sec) => ({ ...sec, codes: Object.keys(lines).filter((c) => sectionOf(c)?.key === sec.key).sort() })).filter((sec) => sec.codes.length);
  const yearPlan = (k) => sum(totals[k].plan);
  const basePlan = monthlyTotals(base, {});

  return (
    <Stack gap="lg" p="lg" maw={1600} mx="auto" w="100%">
      <BackLink label="Kembali ke anggaran" onClick={() => back(year)} />
      <PageIntro
        icon={PencilSimple}
        title={isRevision ? `Revisi anggaran ${year} · Revisi ${b.revision + 1}` : `Susun anggaran ${year}`}
        description={
          isRevision
            ? `Ubah angka yang perlu direvisi. Revisi ${b.revision} tetap berlaku sampai revisi ini disetujui Chief Finance dan Building Manager.`
            : 'Isi target pendapatan dan batas beban per bulan. Anggaran berlaku setelah disetujui Chief Finance dan Building Manager.'
        }
        actions={
          <>
            <Button variant="default" leftSection={<UploadSimple size={16} />} onClick={() => setImportSpec(budgetImport({ year, lines }))}>Impor dari Excel</Button>
            <Button variant="default" leftSection={<FloppyDisk size={16} />} onClick={() => save(false)}>Simpan draf</Button>
            <Button color="primary.9" leftSection={<PaperPlaneTilt size={16} />} onClick={() => save(true)}>Ajukan persetujuan</Button>
          </>
        }
      />

      {importSpec && (
        <ImportModal
          spec={importSpec}
          onClose={() => setImportSpec(null)}
          onSave={(next) => {
            setLines((l) => ({ ...l, ...next }));
            setImportSpec(null);
          }}
        />
      )}

      {tried && problems.length > 0 && (
        <Callout tone="stop" title="Periksa isian anggaran">
          {problems.map((p) => <div key={p}>{p}</div>)}
        </Callout>
      )}

      <Card withBorder radius="lg" padding="lg" bg="white">
        <div className={s.editorForm}>
          <TextInput
            label="Nama anggaran"
            withAsterisk
            description="Judul yang tampil pada anggaran dan draf persetujuan."
            inputWrapperOrder={['label', 'input', 'description', 'error']}
            placeholder={`Anggaran ${year}`}
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            error={tried && !name.trim() ? 'Nama anggaran wajib diisi' : null}
          />
          <Textarea
            label={isRevision ? 'Alasan revisi' : 'Catatan penyusunan'}
            withAsterisk={isRevision}
            placeholder={isRevision ? 'Contoh: Target pendapatan disesuaikan setelah perubahan tarif.' : 'Contoh: Target pendapatan mengacu pada realisasi tahun lalu dan rencana kenaikan tarif.'}
            description={isRevision ? 'Wajib. Dibaca penyetuju dan tercatat di riwayat anggaran.' : 'Opsional, mis. dasar asumsi kenaikan tarif.'}
            inputWrapperOrder={['label', 'input', 'description', 'error']}
            autosize
            minRows={2}
            value={note}
            onChange={(e) => setNote(e.currentTarget.value)}
            error={tried && isRevision && !note.trim() ? 'Alasan revisi wajib diisi' : null}
          />
        </div>
      </Card>

      <Card withBorder radius="lg" padding={0} bg="white" className={s.editorOverview}>
        <div className={s.editorMetrics}>
          {[
            ['Target pendapatan', yearPlan('pendapatan'), sum(basePlan.pendapatan.plan)],
            ['Batas beban', yearPlan('beban'), sum(basePlan.beban.plan)],
            ['Laba bersih', yearPlan('laba'), sum(basePlan.laba.plan)],
          ].map(([label, value, previous], index) => (
            <div className={s.editorMetric} data-result={index === 2 ? 'true' : undefined} key={label}>
              <Text fz="sm" fw={600} c="slate.7">{label} setahun</Text>
              <Text className={s.editorMetricValue} c={value < 0 ? 'red.8' : 'slate.9'} title={currency(value)} style={tabular}>{currency(value)}</Text>
              {isRevision && Math.round(value - previous) !== 0 && <Text fz="xs" c="slate.6" style={tabular}>{signed(value - previous)} dari Revisi {b.revision}</Text>}
            </div>
          ))}
        </div>
      </Card>

      <Card withBorder radius="lg" padding={0} bg="white">
        <Group justify="space-between" px="lg" py="md" wrap="wrap" gap="sm" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
          <Group gap="sm" wrap="wrap">
            <Select
              w={360}
              placeholder="Tambah akun laba rugi…"
              leftSection={<Plus size={14} />}
              searchable
              data={addData}
              value={null}
              onChange={(code) => code && setRow(code, zeros())}
              nothingFoundMessage="Akun tidak ditemukan"
            />
            <Menu position="bottom-start" withinPortal shadow="md">
              <Menu.Target>
                <Button variant="default" rightSection={<CaretDown size={14} />}>Isi cepat</Button>
              </Menu.Target>
              <Menu.Dropdown>
                {prev && <Menu.Item fz="xs" leftSection={<Copy size={14} />} onClick={() => fill(prev)}>Salin anggaran {year - 1}</Menu.Item>}
                <Menu.Item fz="xs" leftSection={<ArrowsClockwise size={14} />} onClick={lastYearActuals}>Isi dari realisasi {year - 1}</Menu.Item>
                {isRevision && <Menu.Item fz="xs" leftSection={<ArrowsClockwise size={14} />} onClick={() => setLines(structuredClone(base))}>Kembalikan ke Revisi {b.revision}</Menu.Item>}
              </Menu.Dropdown>
            </Menu>
          </Group>
          <Text fz="xs" c="slate.6">
            {Object.keys(lines).length} akun{isRevision ? ` · ${changed.length} sel berubah (kuning)` : ''} · Isi angka di kotak bulan atau Setahun (dibagi rata) · Geser mendatar, kolom akun tetap terlihat
          </Text>
        </Group>

        {!sections.length ? (
          <Stack align="center" gap={4} py={48}>
            <Text fz="sm" fw={600} c="slate.8">Belum ada akun</Text>
            <Text fz="sm" c="slate.6">Tambah akun di atas, pakai Isi cepat, atau impor dari Excel.</Text>
          </Stack>
        ) : (
          <Box
            className={s.grid}
            role="region"
            aria-label="Tabel pengisian anggaran per akun"
            tabIndex={0}
            data-scrolled-x={scrolledX ? 'true' : undefined}
            onScroll={(event) => setScrolledX(event.currentTarget.scrollLeft > 0)}
          >
            <Table verticalSpacing={2} horizontalSpacing={4}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th className={s.stickyCol} px="md"><Text fz={11} fw={700} c="slate.6" tt="uppercase">Akun</Text></Table.Th>
                  {MONTHS_SHORT.map((m) => <Table.Th key={m} className={s.monthCol} ta="right" pr={12}><Text fz={11} fw={700} c="slate.6" tt="uppercase">{m}</Text></Table.Th>)}
                  <Table.Th className={s.yearCol} ta="right" pr={12}><Text fz={11} fw={700} c="slate.6" tt="uppercase">Setahun</Text></Table.Th>
                  <Table.Th className={s.actionCol} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {sections.map((sec) => {
                  const secTotal = zeros().map((_, m) => sum(sec.codes.map((c) => lines[c][m])));
                  return (
                    <Fragment key={sec.key}>
                      <Table.Tr className={s.gridSection}>
                        <Table.Td className={s.stickyCol} px="md" py={8}><Text fz="xs" fw={700} c="slate.7" tt="uppercase">{sec.label}</Text></Table.Td>
                        <Table.Td colSpan={14} />
                      </Table.Tr>
                      {sec.codes.map((code) => (
                        <GridRow key={code} code={code} arr={lines[code]} base={base[code]} isRevision={isRevision} setCell={setCell} setRow={setRow} removeRow={removeRow} tried={tried} />
                      ))}
                      <Table.Tr>
                        <Table.Td className={s.stickyCol} px="md" py={8}><Text fz="sm" fw={600} c="slate.8">Total {sec.label.toLowerCase()}</Text></Table.Td>
                        {secTotal.map((v, m) => <Table.Td key={m} ta="right" pr={12}><Text fz="sm" fw={600} c="slate.8" style={tabular}>{fmt(v)}</Text></Table.Td>)}
                        <Table.Td ta="right" pr={12}><Text fz="sm" fw={700} style={tabular}>{fmt(sum(secTotal))}</Text></Table.Td>
                        <Table.Td />
                      </Table.Tr>
                    </Fragment>
                  );
                })}
                <Table.Tr className={s.grandRow}>
                  <Table.Td className={s.stickyCol} px="md" py={10} style={{ background: 'var(--mantine-color-primary-9)' }}><Text fz="sm" fw={700} c="white">Laba bersih</Text></Table.Td>
                  {totals.laba.plan.map((v, m) => <Table.Td key={m} ta="right" pr={12}><Text fz="sm" fw={700} c="white" style={tabular}>{v < 0 ? `-${fmt(-v)}` : fmt(v)}</Text></Table.Td>)}
                  <Table.Td ta="right" pr={12}><Text fz="sm" fw={700} c="white" style={tabular}>{fmt(yearPlan('laba'))}</Text></Table.Td>
                  <Table.Td />
                </Table.Tr>
              </Table.Tbody>
            </Table>
          </Box>
        )}
      </Card>
    </Stack>
  );
}

function GridRow({ code, arr, base, isRevision, setCell, setRow, removeRow, tried }) {
  const acc = accountsByCode[code];
  const total = sum(arr);
  const bump = (pct) => setRow(code, arr.map((v) => roundTo(v * (1 + pct / 100))));
  return (
    <Table.Tr>
      <Table.Td className={s.stickyCol} px="md" py={4}>
        <Group gap={8} wrap="nowrap">
          <Text fz="xs" c="slate.6" w={58} style={{ ...tabular, flexShrink: 0 }}>{code}</Text>
          <Text fz="sm" c="slate.9" truncate title={acc?.name}>{acc?.name ?? code}</Text>
          {isRevision && !base && <Text fz={10} fw={700} c="primary.7" style={{ flexShrink: 0 }}>BARU</Text>}
        </Group>
      </Table.Td>
      {arr.map((v, m) => (
        <Table.Td key={m} className={s.inputCell}>
          <Cell
            value={v}
            label={`${acc?.name ?? code} ${MONTHS[m]}`}
            changed={isRevision && Math.round(base?.[m] ?? 0) !== Math.round(v)}
            error={tried && v < 0}
            onChange={(n) => setCell(code, m, n)}
          />
        </Table.Td>
      ))}
      <Table.Td className={s.inputCell}>
        <Cell value={total} total label={`${acc?.name ?? code} setahun`} onChange={(n) => setRow(code, spreadEven(n))} />
      </Table.Td>
      <Table.Td>
        <Menu position="bottom-end" withinPortal shadow="md" width={230}>
          <Menu.Target>
            <ActionIcon variant="subtle" color="slate" aria-label={`Aksi ${acc?.name ?? code}`}><DotsThreeVertical size={18} /></ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item fz="xs" leftSection={<ArrowsClockwise size={14} />} onClick={() => setRow(code, spreadEven(total))}>Ratakan ke 12 bulan</Menu.Item>
            <Menu.Item fz="xs" leftSection={<Copy size={14} />} onClick={() => setRow(code, Array(12).fill(arr[0]))}>Salin Januari ke semua bulan</Menu.Item>
            <Menu.Item fz="xs" leftSection={<Percent size={14} />} onClick={() => bump(5)}>Naikkan 5%</Menu.Item>
            <Menu.Item fz="xs" leftSection={<Percent size={14} />} onClick={() => bump(10)}>Naikkan 10%</Menu.Item>
            <Menu.Item fz="xs" leftSection={<Percent size={14} />} onClick={() => bump(-5)}>Turunkan 5%</Menu.Item>
            {base && <Menu.Item fz="xs" leftSection={<ArrowsClockwise size={14} />} onClick={() => setRow(code, [...base])}>Kembalikan angka berlaku</Menu.Item>}
            <Menu.Divider />
            <Menu.Item fz="xs" color="red" leftSection={<Trash size={14} />} onClick={() => removeRow(code)}>Hapus dari anggaran</Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Table.Td>
    </Table.Tr>
  );
}

// Sel angka: tampil berformat ribuan dan dua desimal, saat diketik jadi rupiah bulat. Tanda minus dibiarkan
// supaya kesalahan terlihat (ditandai merah dan menahan pengajuan), bukan diam-diam jadi 0.
function Cell({ value, onChange, label, changed, error, total }) {
  const [text, setText] = useState(null);
  return (
    <input
      className={`${s.cell} ${total ? s.totalCell : ''}`}
      type="text"
      inputMode="numeric"
      aria-label={label}
      placeholder="0,00"
      autoComplete="off"
      data-changed={changed ? 'true' : undefined}
      data-zero={!value ? 'true' : undefined}
      data-error={error || value < 0 ? 'true' : undefined}
      value={text ?? fmt(value)}
      onFocus={(e) => {
        setText(value ? String(Math.round(value)) : '');
        const el = e.currentTarget;
        el.dataset.fresh = '1';
        requestAnimationFrame(() => el.select());
      }}
      onChange={(e) => {
        const t = wholeRupiah(e.currentTarget.value);
        setText(t);
        onChange(parse(t));
      }}
      // Klik pertama memilih seluruh angka; mouseup bawaan browser akan membatalkan seleksinya.
      onMouseUp={(e) => {
        if (e.currentTarget.dataset.fresh) {
          e.preventDefault();
          delete e.currentTarget.dataset.fresh;
        }
      }}
      onBlur={() => setText(null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}
