// Laporan Laba Rugi Anggaran: anggaran yang berlaku vs realisasi jurnal dalam susunan laba rugi.
// Angka dan tabelnya sama dengan halaman Perencanaan Anggaran (compare + BudgetStatement), di sini
// sebagai laporan resmi yang bisa diekspor PDF / Excel / CSV.
import { Box, Button, Card, Group, Menu, SegmentedControl, Select, Stack, Switch, Text } from '@mantine/core';
import { useMemo, useState } from 'react';
import { BackLink, PageIntro } from '@/components/common.jsx';
import { CaretDown, DownloadSimple, FileCsv, FilePdf, FileXls, Scales } from '@/components/Icon.jsx';
import { COMPANY } from '@/lib/company.js';
import { TODAY } from '@/pages/Penjualan/data.js';
import { formatDate } from '@/pages/Penjualan/utils.js';
import { actualsByMonth, compare, DEFAULT_THRESHOLD, MONTHS, periodLabel } from '@/pages/Anggaran/budget.js';
import { BudgetStatement } from '@/pages/Anggaran/ui.jsx';
import { currentMonthOf, THIS_YEAR, useBudget } from '@/pages/Anggaran/useBudget.js';
import { exportStatementCsv, exportStatementPdf, exportStatementXlsx } from './statementExport.js';
import { num } from './StatementParts.jsx';
import { useTagFilter } from './tagFilter.jsx';

const RESULTS = {
  hpp: ['labaKotor', 'Laba kotor'],
  beban: ['labaOperasional', 'Laba operasional'],
  lainKeluar: ['labaSebelumPajak', 'Laba sebelum pajak penghasilan'],
};

export default function LabaRugiAnggaran({ onBack }) {
  const [year, setYear] = useState(THIS_YEAR);
  const { ledger, budget: b, years } = useBudget(year);
  // Anggaran disusun per akun, tidak per tag: hanya realisasinya yang mengikuti filter.
  const tags = useTagFilter(ledger);
  const actuals = useMemo(() => actualsByMonth(tags.ledger, year, TODAY), [tags.ledger, year]);
  const tagNote = tags.active ? 'Filter tag hanya menyaring realisasi. Anggaran tetap untuk seluruh transaksi.' : '';
  const currentMonth = currentMonthOf(year);
  const [period, setPeriod] = useState({ mode: 'ytd', month: Math.max(0, currentMonth) });
  const [showOriginal, setShowOriginal] = useState(false);
  const threshold = b?.threshold ?? DEFAULT_THRESHOLD;
  const cmp = useMemo(() => compare({ lines: b?.active ?? {}, original: b?.original, actuals, period, threshold }), [b, actuals, period, threshold]);
  const pLabel = periodLabel(period, year);

  const exportAs = (format) => {
    const lines = [];
    cmp.sections.forEach((sec) => {
      const rows = [...sec.rows, ...sec.extra];
      if (rows.length) {
        lines.push({ type: 'section', label: sec.label });
        rows.forEach((r) => lines.push({ type: 'account', code: r.code, label: r.name, sub: r.budgeted ? '' : 'Tidak dianggarkan', a: r.actual, b: r.plan }));
        lines.push({ type: 'total', label: `Total ${sec.label.toLowerCase()}`, a: sec.actual, b: sec.plan });
      }
      const res = RESULTS[sec.key];
      if (res) lines.push({ type: 'result', label: res[1], a: cmp.actual[res[0]], b: cmp.plan[res[0]] });
    });
    lines.push({ type: 'grand', label: 'Laba bersih setelah pajak', a: cmp.actual.labaBersih, b: cmp.plan.labaBersih });
    const spec = {
      filename: `laba-rugi-anggaran-${year}-${period.mode}-${String(period.month + 1).padStart(2, '0')}.${format}`,
      title: 'Laba Rugi Anggaran',
      company: COMPANY.name,
      period: `${pLabel} · Anggaran Revisi ${b.revision}${tags.suffix}`,
      headers: ['Kode', 'Akun', 'Realisasi', 'Anggaran', 'Selisih', '%'],
      compare: true,
      lines,
      footnote: `${tagNote && `${tagNote} `}Selisih = realisasi − anggaran. Untuk beban, selisih positif berarti melewati anggaran. Realisasi dari jurnal yang diposting s.d. ${formatDate(TODAY)}. Diekspor ${formatDate(TODAY)}.`,
      num,
    };
    if (format === 'pdf') exportStatementPdf(spec);
    else if (format === 'xlsx') exportStatementXlsx(spec);
    else exportStatementCsv(spec);
  };

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" w="100%">
      <BackLink label="Kembali ke laporan" onClick={onBack} />
      <PageIntro
        icon={Scales}
        title="Laba Rugi Anggaran"
        description="Realisasi laba rugi dibanding anggaran yang berlaku, per akun, untuk satu bulan, akumulasi, atau setahun."
        actions={
          b?.active && (
            <Menu position="bottom-end" withinPortal shadow="md">
              <Menu.Target>
                <Button color="primary.9" leftSection={<DownloadSimple size={16} />} rightSection={<CaretDown size={14} />}>Ekspor</Button>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item leftSection={<FilePdf size={18} />} onClick={() => exportAs('pdf')}>Dokumen PDF (.pdf)</Menu.Item>
                <Menu.Item leftSection={<FileXls size={18} />} onClick={() => exportAs('xlsx')}>Spreadsheet Excel (.xlsx)</Menu.Item>
                <Menu.Item leftSection={<FileCsv size={18} />} onClick={() => exportAs('csv')}>Data CSV (.csv)</Menu.Item>
              </Menu.Dropdown>
            </Menu>
          )
        }
      />

      <Card withBorder radius="lg" padding="md" bg="white">
        <Group justify="space-between" wrap="wrap" gap="sm">
          <Group gap="sm" wrap="wrap">
            <Select aria-label="Tahun" w={104} data={years.map(String)} value={String(year)} allowDeselect={false} onChange={(v) => setYear(Number(v))} />
            <SegmentedControl
              radius="md"
              value={period.mode}
              onChange={(mode) => setPeriod((p) => ({ ...p, mode }))}
              data={[
                { label: 'Bulanan', value: 'month' },
                { label: 'Sampai bulan ini', value: 'ytd' },
                { label: 'Setahun', value: 'year' },
              ]}
            />
            <Select
              aria-label="Bulan"
              w={150}
              disabled={period.mode === 'year'}
              data={MONTHS.map((m, i) => ({ value: String(i), label: m }))}
              value={String(period.month)}
              allowDeselect={false}
              onChange={(v) => setPeriod((p) => ({ ...p, month: Number(v) }))}
            />
            {tags.control({ w: { base: '100%', sm: 280 } })}
          </Group>
          {b?.revision > 1 && <Switch size="sm" label="Tampilkan anggaran awal" checked={showOriginal} onChange={(e) => setShowOriginal(e.currentTarget.checked)} />}
        </Group>
      </Card>

      {!b?.active ? (
        <Card withBorder radius="lg" padding="xl" bg="white">
          <Text fz="sm" c="slate.6" ta="center">Belum ada anggaran {year} yang disetujui. Susun di menu Perencanaan Anggaran.</Text>
        </Card>
      ) : (
        <Card withBorder radius="lg" padding={0} bg="white">
          <Box px="lg" py="md" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
            <Text fw={700} fz="sm" c="slate.9">{COMPANY.name} · {pLabel}{tags.suffix}</Text>
            <Text fz="xs" c="slate.6">Anggaran Revisi {b.revision}, berlaku sejak {formatDate(b.activeAt)}. Selisih + berarti menguntungkan dibanding anggaran.</Text>
            {tagNote && <Text fz="xs" c="slate.6">{tagNote}</Text>}
          </Box>
          <BudgetStatement cmp={cmp} threshold={threshold} showOriginal={showOriginal} />
        </Card>
      )}
    </Stack>
  );
}
