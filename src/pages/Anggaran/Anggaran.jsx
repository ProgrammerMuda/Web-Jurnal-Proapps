// Perencanaan Anggaran: pemantauan anggaran laba rugi vs realisasi, alur persetujuan, dan
// riwayat revisi. Rute: #anggaran[/<tahun>] (pemantauan) dan #anggaran/ubah/<tahun> (isian).
// Aturan hitung dan alur ada di budget.js; komponen tampilan di ui.jsx.
import {
  Anchor,
  Badge,
  Box,
  Button,
  Card,
  Drawer,
  Group,
  Menu,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  Textarea,
  ThemeIcon,
} from '@mantine/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FormModal, PageIntro } from '@/components/common.jsx';
import {
  ArrowCounterClockwise,
  ChartBar,
  CaretDown,
  Check,
  CheckCircle,
  ClockCounterClockwise,
  DownloadSimple,
  FileCsv,
  FilePdf,
  FileXls,
  Info,
  Money,
  PaperPlaneTilt,
  PencilSimple,
  Plus,
  Scales,
  Trash,
  X,
} from '@/components/Icon.jsx';
import { roleOf } from '@/pages/Pembelian/data.js';
import { TODAY } from '@/pages/Penjualan/data.js';
import { formatDate, formatDateTime, nowIso } from '@/pages/Penjualan/utils.js';
import {
  APPROVAL_CHAIN,
  actualEntries,
  approveDraft,
  budgetStatus,
  canApprove,
  canEdit,
  changesByAccount,
  compare,
  DEFAULT_THRESHOLD,
  diffLines,
  discardDraft,
  draftProblems,
  DRAFT_STATUS,
  isIncome,
  MONTHS,
  MONTHS_SHORT,
  monthlyTotals,
  nextApprover,
  periodLabel,
  rejectDraft,
  submitDraft,
  sum,
} from './budget.js';
import Editor from './Editor.jsx';
import DraftPreview from './DraftPreview.jsx';
import { exportBudgetCsv, exportBudgetPdf, exportBudgetXlsx } from './export.js';
import { BudgetOverviewStatement, Meter, money, signed, stateOf, tabular } from './ui.jsx';
import { currentMonthOf, THIS_YEAR, useBudget } from './useBudget.js';
import s from './anggaran.module.css';

export const goAnggaran = (path = '') => {
  window.location.hash = `anggaran${path ? `/${path}` : ''}`;
  window.scrollTo({ top: 0 });
};
const person = (role) => roleOf(role)?.person?.name ?? roleOf(role)?.label ?? role;
const roleName = (role) => roleOf(role)?.label ?? role;

export default function Anggaran() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const parts = hash.replace(/^#anggaran\/?/, '').split('/').filter(Boolean);
  const editing = parts[0] === 'ubah';
  const year = Number(editing ? parts[1] : parts[0]) || THIS_YEAR;
  return editing ? <Editor key={`e${year}`} year={year} /> : <Overview key={year} year={year} />;
}

// =================================================================================================
// Pemantauan
// =================================================================================================
function Overview({ year }) {
  const { role, ledger, actuals, budget: b, update, years } = useBudget(year);
  const currentMonth = currentMonthOf(year);
  const [period, setPeriod] = useState({ mode: 'range', start: 0, month: Math.max(0, currentMonth) });
  const [metric, setMetric] = useState('laba');
  const [analysisView, setAnalysisView] = useState('month');
  const [attention, setAttention] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [openCode, setOpenCode] = useState(null);
  const [modal, setModal] = useState(null);
  const analysisRef = useRef(null);
  const accountTabRef = useRef(null);

  const lines = useMemo(() => b?.active ?? {}, [b]);
  const threshold = b?.threshold ?? DEFAULT_THRESHOLD;
  const cmp = useMemo(() => compare({ lines, original: b?.original, actuals, period, threshold }), [lines, b?.original, actuals, period, threshold]);
  const trend = useMemo(() => monthlyTotals(lines, actuals), [lines, actuals]);
  const st = budgetStatus(b);
  const pLabel = periodLabel(period, year);
  const openRow = cmp.rows.find((r) => r.code === openCode) ?? null;

  const exportAs = (format) => {
    const spec = { budget: b, cmp, year, period: pLabel };
    if (format === 'pdf') exportBudgetPdf(spec);
    else if (format === 'xlsx') exportBudgetXlsx(spec);
    else exportBudgetCsv(spec);
  };

  // Tombol utama halaman, hanya untuk penyusun (Accounting).
  let primary = null;
  if (canEdit(role)) {
    if (!b) primary = <Button color="primary.9" leftSection={<Plus size={16} />} onClick={() => goAnggaran(`ubah/${year}`)}>Susun anggaran {year}</Button>;
    else if (!b.draft) primary = <Button color="primary.9" leftSection={<PencilSimple size={16} />} onClick={() => goAnggaran(`ubah/${year}`)}>Revisi anggaran</Button>;
  }

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" w="100%">
      <PageIntro
        icon={Money}
        title="Perencanaan Anggaran"
        description="Target pendapatan dan batas beban per akun per bulan, dipantau terhadap realisasi dari jurnal yang sudah diposting."
        actions={
          <>
            <Select
              aria-label="Tahun anggaran"
              w={104}
              data={years.map(String)}
              value={String(year)}
              allowDeselect={false}
              onChange={(v) => goAnggaran(v)}
            />
            {b?.active && (
              <Menu position="bottom-end" withinPortal shadow="md" width={230}>
                <Menu.Target>
                  <Button variant="default" leftSection={<DownloadSimple size={16} />} rightSection={<CaretDown size={14} />}>Ekspor</Button>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Label>Pilih format ekspor</Menu.Label>
                  <Menu.Item leftSection={<FilePdf size={18} />} onClick={() => exportAs('pdf')}>Dokumen PDF (.pdf)</Menu.Item>
                  <Menu.Item leftSection={<FileXls size={18} />} onClick={() => exportAs('xlsx')}>Spreadsheet Excel (.xlsx)</Menu.Item>
                  <Menu.Item leftSection={<FileCsv size={18} />} onClick={() => exportAs('csv')}>Data CSV (.csv)</Menu.Item>
                </Menu.Dropdown>
              </Menu>
            )}
            {primary}
          </>
        }
      />

      <StatusCard b={b} st={st} role={role} threshold={threshold} update={update} setModal={setModal} />

      {!b?.active ? (
        !b?.draft && <EmptyBudget year={year} b={b} role={role} />
      ) : (
        <>
          <PeriodFilter period={period} setPeriod={setPeriod} pLabel={pLabel} year={year} currentMonth={currentMonth} />

          <Summary cmp={cmp} pLabel={pLabel} />

          <Card ref={analysisRef} className={s.analysisCard} withBorder radius="lg" padding={0} bg="white">
            <Tabs value={analysisView} onChange={(view) => setAnalysisView(view ?? 'month')}>
              <div className={s.analysisIntro}>
                <Text fw={700} fz="md" c="slate.9">Anggaran vs realisasi</Text>
                <Text fz="xs" c="slate.6">Lihat perubahan tiap bulan, lalu telusuri akun penyebab selisih.</Text>
              </div>
              <Tabs.List className={s.analysisTabs}>
                <Tabs.Tab value="month">Per bulan</Tabs.Tab>
                <Tabs.Tab ref={accountTabRef} value="account">Per akun</Tabs.Tab>
              </Tabs.List>
              <Tabs.Panel value="month">
                <MonthlyComparison
                  year={year}
                  trend={trend}
                  metric={metric}
                  setMetric={setMetric}
                  selectedMonth={period.mode === 'month' ? period.month : null}
                  currentMonth={currentMonth}
                  onPick={(month) => {
                    setPeriod((p) => ({ ...p, mode: 'month', month }));
                    setAnalysisView('account');
                    window.requestAnimationFrame(() => {
                      analysisRef.current?.scrollIntoView({ block: 'start' });
                      accountTabRef.current?.focus({ preventScroll: true });
                    });
                  }}
                />
              </Tabs.Panel>
              <Tabs.Panel value="account">
                <div className={s.statementHeader}>
                  <Box>
                    <Text fw={700} fz="sm" c="slate.9">Rincian per akun</Text>
                    <Text fz="xs" c="slate.6">{pLabel} · Pilih akun untuk melihat rincian bulan dan jurnal.</Text>
                  </Box>
                  <SegmentedControl
                    size="xs"
                    radius="md"
                    aria-label="Tampilkan akun"
                    value={attention ? 'attention' : 'all'}
                    onChange={(value) => setAttention(value === 'attention')}
                    data={[{ label: 'Semua akun', value: 'all' }, { label: 'Perlu perhatian', value: 'attention' }]}
                  />
                </div>
                {b.revision > 1 && (
                  <div className={s.statementOptions}>
                    <Switch size="sm" label="Tampilkan anggaran awal" checked={showOriginal} onChange={(e) => setShowOriginal(e.currentTarget.checked)} />
                  </div>
                )}
                <BudgetOverviewStatement
                  cmp={cmp}
                  onOpen={(r) => setOpenCode(r.code)}
                  showOriginal={showOriginal}
                  filter={attention ? (r) => ['over', 'near', 'unbudgeted', 'under'].includes(r.state) : null}
                />
              </Tabs.Panel>
            </Tabs>
          </Card>

          <History b={b} />
        </>
      )}

      <AccountDrawer key={openRow?.code ?? 'closed'} row={openRow} onClose={() => setOpenCode(null)} b={b} year={year} ledger={ledger} cmp={cmp} currentMonth={currentMonth} threshold={threshold} pLabel={pLabel} />
      <DiffModal opened={modal === 'diff'} onClose={() => setModal(null)} b={b} />
      <RejectModal
        opened={modal === 'reject'}
        onClose={() => setModal(null)}
        onConfirm={(reason) => {
          update((cur) => rejectDraft(cur, role, nowIso(), reason));
          setModal(null);
        }}
      />
      <FormModal
        opened={modal === 'discard'}
        onClose={() => setModal(null)}
        title="Hapus draf anggaran?"
        size={460}
        footer={
          <>
            <Button variant="default" onClick={() => setModal(null)}>Batal</Button>
            <Button color="red" onClick={() => { update(discardDraft); setModal(null); }}>Hapus draf</Button>
          </>
        }
      >
        <Text fz="sm" c="slate.7">
          {b?.active ? `Isian revisi dibuang. Anggaran yang berlaku (Revisi ${b.revision}) tidak berubah.` : 'Isian anggaran yang belum diajukan dibuang.'}
        </Text>
      </FormModal>
    </Stack>
  );
}

// --- Status dan tindakan anggaran -----------------------------------------------------------------
function StatusCard({ b, st, role, threshold, update, setModal }) {
  const d = b?.draft;
  return (
    <Card withBorder radius="lg" padding={0} bg="white" className={s.budgetStatusCard}>
      <div className={s.budgetStatusTop}>
        <div className={s.budgetStatusHeading}>
          {b && <Text fw={700} fz="md" c="slate.9">{b.active ? b.name : b.draft?.name ?? b.name}</Text>}
          <Text fz="sm" c="slate.7" mt={b ? 4 : 0}>
            {b?.active
              ? `Disetujui ${formatDate(b.activeAt)}. Angka pemantauan memakai versi ini.`
              : d
                ? 'Anggaran mulai berlaku setelah persetujuan Chief Finance dan Building Manager.'
                : 'Belum ada anggaran yang disetujui untuk tahun ini.'}
          </Text>
        </div>
        <div className={s.budgetStatusMeta}>
          {b?.active ? (
            <div className={s.budgetActiveVersion} aria-label={`Anggaran berlaku, versi ${b.revision}`}>
              <Text fz="sm" fw={700} c="slate.9">Berlaku</Text>
              <span className={s.budgetVersionDivider} aria-hidden="true" />
              <Text fz="sm" c="slate.6">Versi {b.revision}</Text>
            </div>
          ) : (
            <Badge size="lg" radius="md" variant="light" color={st.color} tt="none" fw={700}>{st.label}</Badge>
          )}
          {b?.active && <Text fz="xs" c="slate.6">Peringatan beban mulai {threshold}%</Text>}
        </div>
      </div>
      {d && <DraftPanel b={b} role={role} update={update} setModal={setModal} />}
    </Card>
  );
}

function DraftPanel({ b, role, update, setModal }) {
  const d = b.draft;
  const rev = b.revision + 1;
  const next = nextApprover(d);
  const changes = changesByAccount(b.active ? diffLines(b.active, d.lines) : []);
  const problems = draftProblems(b, d.lines, d.note);
  const canAct = canApprove(role, d);
  const hasActions = (canEdit(role) && d.status !== 'diajukan') || canAct;
  return (
    <div className={s.draftPanel}>
      <div className={s.draftContent}>
        <div className={s.draftSummary}>
          <div className={s.draftHeadline}>
            <div>
              <Group gap="sm" wrap="wrap">
                <Text fw={700} fz="sm" c="slate.9">{b.active ? `Revisi ${rev}` : 'Anggaran awal'}</Text>
                {b.active && <Badge size="sm" radius="xl" variant="light" color={DRAFT_STATUS[d.status].color} tt="none" fw={600}>{DRAFT_STATUS[d.status].label}</Badge>}
                {b.active && changes.length > 0 && (
                  <Anchor component="button" fz="xs" onClick={() => setModal('diff')}>
                    {changes.length} akun berubah · lihat perubahan
                  </Anchor>
                )}
              </Group>
              {d.status === 'diajukan' && d.at && <Text fz="xs" c="slate.6" mt={4}>Diajukan {formatDate(d.at)}</Text>}
              {d.approvals?.cfo?.at && <Text fz="xs" c="slate.6" mt={4}>Disetujui Chief Finance pada {formatDate(d.approvals.cfo.at)}</Text>}
            </div>
            {d.status === 'diajukan' && next && (
              <div className={s.draftPending}>
                <Text fz="xs" c="slate.6">{canAct ? 'Perlu keputusan Anda' : 'Menunggu tindakan'}</Text>
                <Text fz="sm" fw={700} c="slate.9">{roleName(next)}</Text>
                <Text fz="xs" c="slate.6">{person(next)}</Text>
              </div>
            )}
          </div>
          {b.active && d.name && d.name !== b.name && <Text fz="sm" c="slate.8" mt="md">Nama usulan: {d.name}</Text>}
          {d.note && (
            <div className={s.draftNote}>
              <Text fz="xs" fw={600} c="slate.6">{b.active ? 'Alasan revisi' : 'Catatan penyusunan'}</Text>
              <Text fz="sm" c="slate.9" mt={4} className={s.draftNoteText}>{d.note}</Text>
            </div>
          )}
          {d.status === 'ditolak' && (
            <Text fz="sm" c="red.8" mt="md">
              Dikembalikan oleh {roleName(d.rejectedBy)} ({formatDateTime(d.rejectedAt)}): {d.rejectNote}
            </Text>
          )}
          {b.active && <Text fz="xs" c="slate.6" mt="md">Pemantauan tetap memakai Revisi {b.revision} sampai revisi ini disetujui.</Text>}
          {d.status === 'ditolak' && <Text fz="xs" c="slate.7" mt="sm">Perbaiki draf, lalu ajukan kembali.</Text>}
        </div>
      </div>

      <DraftPreview lines={d.lines} hasActive={!!b.active} status={d.status} />

      {hasActions && <div className={s.draftActions}><Group className={s.draftActionGroup} justify="flex-end" gap="xs">
        {canEdit(role) && d.status !== 'diajukan' && (
          <>
            <Button variant="subtle" color="red" leftSection={<Trash size={16} />} onClick={() => setModal('discard')}>Hapus draf</Button>
            <Button variant="default" leftSection={<PencilSimple size={16} />} onClick={() => goAnggaran(`ubah/${b.year}`)}>Ubah draf</Button>
            <Button
              color="primary.9"
              leftSection={<PaperPlaneTilt size={16} />}
              onClick={() => (problems.length ? goAnggaran(`ubah/${b.year}`) : update((cur) => submitDraft(cur, role, nowIso())))}
            >
              Ajukan persetujuan
            </Button>
          </>
        )}
        {canAct && (
          <>
            <Button variant="default" c="red.7" leftSection={<ArrowCounterClockwise size={16} />} onClick={() => setModal('reject')}>Kembalikan</Button>
            <Button color="primary.9" leftSection={<CheckCircle size={16} />} onClick={() => update((cur) => approveDraft(cur, role, nowIso()))}>
              Setujui {next === APPROVAL_CHAIN.at(-1) ? '& berlakukan' : ''}
            </Button>
          </>
        )}
      </Group></div>}
    </div>
  );
}

function EmptyBudget({ year, b, role }) {
  const draftTitle = b?.draft?.status === 'diajukan'
    ? 'menunggu persetujuan'
    : b?.draft?.status === 'ditolak'
      ? 'perlu diperbaiki'
      : 'sedang disusun';
  return (
    <Card withBorder radius="lg" padding="xl" bg="white">
      <Stack align="center" gap="xs" py="lg">
        <ThemeIcon size={44} radius="xl" variant="light" color="slate"><Scales size={22} /></ThemeIcon>
        <Text fw={700} fz="sm" c="slate.9">{b?.draft ? `${b.draft.name ?? b.name} ${draftTitle}` : `Belum ada anggaran ${year}`}</Text>
        <Text fz="sm" c="slate.6" ta="center" maw={520}>
          {b?.draft
            ? 'Pemantauan anggaran vs realisasi tampil setelah anggaran disetujui Chief Finance dan Building Manager.'
            : canEdit(role)
              ? 'Susun target pendapatan dan batas beban per akun per bulan. Tambah akun satu per satu, pakai Isi cepat dari realisasi tahun lalu, atau impor dari Excel.'
              : 'Accounting belum menyusun anggaran untuk tahun ini.'}
        </Text>
      </Stack>
    </Card>
  );
}

// --- Periode, ringkasan, dan perbandingan bulanan -------------------------------------------------
const amount = (value) => `${value < 0 ? '−' : ''}Rp ${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Math.abs(Math.round(value)))}`;
const monthOptions = MONTHS.map((label, i) => ({ value: String(i), label }));

function PeriodFilter({ period, setPeriod, pLabel, year, currentMonth }) {
  const modes = [
    { label: 'Satu bulan', value: 'month' },
    { label: 'Rentang bulan', value: 'range' },
    { label: 'Setahun', value: 'year' },
  ];
  const changeStart = (value) => setPeriod((p) => {
    const start = Number(value);
    return { ...p, start, month: Math.max(start, p.month) };
  });
  const changeEnd = (value) => setPeriod((p) => {
    const month = Number(value);
    return { ...p, start: p.mode === 'range' ? Math.min(p.start, month) : p.start, month };
  });
  return (
    <Card withBorder radius="lg" padding={0} bg="white">
      <div className={s.periodHeader}>
        <Box>
          <Text fw={700} fz="sm" c="slate.9">Periode laporan</Text>
          <Text fz="xs" c="slate.6">Pilih bulan yang ingin dibandingkan dengan realisasi jurnal.</Text>
        </Box>
        <div className={s.periodCurrent}>
          <Text className={s.periodFieldLabel}>Periode terpilih</Text>
          <Text fz="sm" fw={700} c="primary.9">{pLabel}</Text>
        </div>
      </div>
      <div className={s.periodControls}>
        <div className={s.periodModes}>
          <Text className={s.periodFieldLabel}>Tampilkan</Text>
          <div className={s.periodModeGroup} role="group" aria-label="Jenis periode">
            {modes.map(({ label, value }) => (
              <button
                key={value}
                type="button"
                className={s.periodModeButton}
                aria-pressed={period.mode === value}
                onClick={() => setPeriod((p) => ({ ...p, mode: value }))}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {period.mode === 'range' && (
          <div className={s.periodMonthField}>
            <Text className={s.periodFieldLabel}>Dari bulan</Text>
            <Select aria-label="Dari bulan" classNames={{ input: s.periodSelectInput }} data={monthOptions} value={String(period.start)} allowDeselect={false} onChange={changeStart} />
          </div>
        )}
        {period.mode !== 'year' && (
          <div className={s.periodMonthField}>
            <Text className={s.periodFieldLabel}>{period.mode === 'month' ? 'Bulan' : 'Sampai bulan'}</Text>
            <Select
              aria-label={period.mode === 'month' ? 'Bulan' : 'Sampai bulan'}
              classNames={{ input: s.periodSelectInput }}
              data={monthOptions}
              value={String(period.month)}
              allowDeselect={false}
              onChange={changeEnd}
            />
          </div>
        )}
      </div>
      {year === THIS_YEAR && currentMonth >= 0 && (
        <Text fz="xs" c="slate.6" className={s.periodFootnote}>
          {period.mode === 'year'
            ? `Rencana mencakup 12 bulan. Realisasi jurnal tersedia sampai ${formatDate(TODAY)}; bulan setelahnya belum berjalan.`
            : `Realisasi jurnal tersedia sampai ${formatDate(TODAY)}. Bulan yang belum berjalan ditandai pada rincian bulanan.`}
        </Text>
      )}
    </Card>
  );
}

function Summary({ cmp, pLabel }) {
  const p = cmp.plan;
  const a = cmp.actual;
  const [profit, ...drivers] = [
    { label: 'Laba bersih', plan: p.labaBersih, actual: a.labaBersih, kind: 'laba', delta: a.labaBersih - p.labaBersih },
    { label: 'Pendapatan', plan: p.pendapatan + p.lainMasuk, actual: a.pendapatan + a.lainMasuk, kind: 'pendapatan', delta: a.pendapatan + a.lainMasuk - p.pendapatan - p.lainMasuk },
    { label: 'Beban', plan: p.hpp + p.beban + p.lainKeluar + p.pajak, actual: a.hpp + a.beban + a.lainKeluar + a.pajak, kind: 'beban', delta: p.hpp + p.beban + p.lainKeluar + p.pajak - a.hpp - a.beban - a.lainKeluar - a.pajak },
  ];
  const variance = (value) => signed(value) === '–' ? amount(0) : signed(value);
  return (
    <Card withBorder radius="lg" padding={0} bg="white">
      <div className={s.summaryHeading}>
        <Box>
          <Text fw={700} fz="sm" c="slate.9">Ringkasan anggaran</Text>
          <Text fz="xs" c="slate.6">Anggaran adalah rencana yang disetujui. Realisasi berasal dari jurnal yang sudah diposting.</Text>
        </Box>
        <Text fz="sm" fw={700} c="slate.9">{pLabel}</Text>
      </div>
      <div className={s.summaryLayout}>
        <section className={s.summaryFocus} aria-label="Laba bersih">
          <Text fz="sm" fw={700} c="slate.9">Laba bersih</Text>
          <Text fz="xs" c="slate.6">Pendapatan dikurangi seluruh beban</Text>
          <div className={s.summaryProfitMain}>
            <Text fz="xs" c="slate.6">Realisasi</Text>
            <Text className={s.summaryProfitValue} c={profit.actual < 0 ? 'red.7' : 'slate.9'} style={tabular} title={amount(profit.actual)}>{amount(profit.actual)}</Text>
          </div>
          <div className={s.summaryProfitCompare}>
            <div><Text fz="xs" c="slate.6">Anggaran</Text><Text fz="sm" fw={700} style={tabular}>{amount(profit.plan)}</Text></div>
            <div><Text fz="xs" c="slate.6">Selisih</Text><Text fz="sm" fw={700} c={profit.delta < 0 ? 'red.7' : profit.delta > 0 ? 'green.8' : 'slate.9'} style={tabular}>{variance(profit.delta)}</Text></div>
          </div>
        </section>
        <div className={s.summaryDrivers}>
          {drivers.map((r) => {
            const status = r.kind === 'beban' && r.plan === 0 && r.actual > 0
              ? 'Belum dianggarkan'
              : r.delta < 0 ? (r.kind === 'beban' ? 'Melewati anggaran' : 'Di bawah anggaran')
                : r.delta > 0 ? (r.kind === 'beban' ? 'Di bawah anggaran' : 'Di atas anggaran') : 'Sesuai anggaran';
            return (
              <section key={r.kind} className={s.summaryDriver} aria-label={r.label}>
                <div className={s.summaryDriverHeading}>
                  <Text fz="sm" fw={700} c="slate.9">{r.label}</Text>
                  <Text fz="xs" fw={600} c={r.delta < 0 ? 'red.7' : r.delta > 0 ? 'green.8' : 'slate.6'}>{status}</Text>
                </div>
                <div className={s.summaryDriverBody}>
                  <div className={s.summaryDriverActual}>
                    <Text fz="xs" c="slate.6">Realisasi</Text>
                    <Text className={s.summaryDriverValue} fw={700} c="slate.9" style={tabular} title={amount(r.actual)}>{amount(r.actual)}</Text>
                  </div>
                  <div className={s.summaryDriverCompare}>
                    <div><Text fz="xs" c="slate.6">Anggaran</Text><Text fz="sm" fw={600} style={tabular}>{amount(r.plan)}</Text></div>
                    <div><Text fz="xs" c="slate.6">Selisih</Text><Text fz="sm" fw={700} c={r.delta < 0 ? 'red.7' : r.delta > 0 ? 'green.8' : 'slate.9'} style={tabular}>{variance(r.delta)}</Text></div>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      </div>
      <div className={s.summaryExplanation} role="note">
        <Info size={17} aria-hidden="true" />
        <Text fz="xs" fw={500}>Selisih merah berarti hasil kurang baik dari anggaran: laba atau pendapatan lebih rendah, atau beban lebih tinggi.</Text>
      </div>
    </Card>
  );
}

function MonthlyComparison({ year, trend, metric, setMetric, selectedMonth, currentMonth, onPick }) {
  const selected = trend[metric];
  return (
    <div>
      <Group justify="space-between" align="center" px="lg" py="md" gap="sm" wrap="wrap" className={s.analysisPanelHeader}>
        <Box>
          <Text fw={700} fz="sm" c="slate.9">Perbandingan bulanan</Text>
          <Text fz="xs" c="slate.6">Seluruh bulan {year}. Pilih bulan untuk melihat akun pada periode itu.</Text>
        </Box>
        <SegmentedControl size="xs" radius="md" value={metric} onChange={setMetric} data={[
          { label: 'Laba bersih', value: 'laba' },
          { label: 'Pendapatan', value: 'pendapatan' },
          { label: 'Beban', value: 'beban' },
        ]} />
      </Group>
      <Box className={s.monthTableWrap}>
        <Table horizontalSpacing="lg" verticalSpacing="xs" miw={820}>
          <Table.Thead><Table.Tr><Table.Th>Bulan</Table.Th><Table.Th ta="right">Anggaran</Table.Th><Table.Th ta="right">Realisasi</Table.Th><Table.Th ta="right">Selisih</Table.Th><Table.Th w={200} ta="right">Kondisi anggaran</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>
            {MONTHS.map((name, i) => {
              const plan = selected.plan[i];
              const actual = selected.actual[i];
              const future = i > currentMonth;
              const delta = metric === 'beban' ? plan - actual : actual - plan;
              const note = future ? 'Belum berjalan' : metric === 'beban' && plan === 0 && actual > 0 ? 'Beban belum dianggarkan' : delta > 0 ? (metric === 'beban' ? 'Di bawah anggaran' : 'Di atas anggaran') : delta < 0 ? (metric === 'beban' ? 'Melewati anggaran' : 'Di bawah anggaran') : 'Sesuai anggaran';
              const noteColor = future || delta === 0 ? 'gray' : delta < 0 ? 'red' : 'green';
              return (
                <Table.Tr key={name} className={i === selectedMonth ? s.monthSelected : undefined}>
                  <Table.Td><button type="button" className={s.monthPick} onClick={() => onPick(i)} aria-label={`Lihat rincian akun ${name} ${year}`} aria-current={i === selectedMonth ? 'date' : undefined}>{name}</button></Table.Td>
                  <Table.Td ta="right"><Text fz="sm" style={tabular}>{amount(plan)}</Text></Table.Td>
                  <Table.Td ta="right"><Text fz="sm" c={future ? 'slate.6' : 'slate.9'} style={tabular}>{future ? '–' : amount(actual)}</Text></Table.Td>
                  <Table.Td ta="right"><Text fz="sm" fw={600} c={future ? 'slate.6' : delta < 0 ? 'red.7' : delta > 0 ? 'green.8' : 'slate.7'} style={tabular}>{future ? '–' : signed(delta) === '–' ? amount(0) : signed(delta)}</Text></Table.Td>
                  <Table.Td ta="right"><Badge size="sm" radius="sm" variant="light" color={noteColor} tt="none" fw={600}>{note}</Badge></Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Box>
      <Text fz="xs" c="slate.6" px="lg" py="sm" className={s.monthNote}>Selisih positif berarti hasil lebih baik dari anggaran. Untuk beban, lebih hemat berarti selisih positif.</Text>
    </div>
  );
}

// --- Riwayat --------------------------------------------------------------------------------------
const historyAction = (item) => {
  if (item.kind === 'diajukan') return 'Diajukan';
  if (item.kind === 'dikembalikan') return 'Dikembalikan';
  if (item.step === 'cfo') return 'Disetujui Chief Finance';
  if (item.step === 'bm') return 'Disetujui Building Manager';
  return 'Disetujui';
};
function History({ b }) {
  const [all, setAll] = useState(false);
  const history = b.history ?? [];
  const visible = (all ? history : history.slice(0, 5)).slice().reverse();
  const pending = nextApprover(b.draft);
  const approvedRevisions = new Set(history.filter((item) => item.kind === 'disetujui').map((item) => item.rev));
  return (
    <Card withBorder radius="lg" padding={0} bg="white">
      <div className={s.historyHeader}>
        <Group gap="sm" wrap="nowrap">
          <ThemeIcon variant="light" size={32} radius="md"><ClockCounterClockwise size={18} /></ThemeIcon>
          <Box>
            <Text fw={700} fz="sm" c="slate.9">Riwayat anggaran</Text>
            <Text fz="xs" c="slate.6">Jejak pengajuan, persetujuan, dan perubahan anggaran.</Text>
          </Box>
        </Group>
        <Text fz="xs" c="slate.6">{history.length} aktivitas</Text>
      </div>
      <ol className={s.historyTimeline}>
        {visible.length === 0 && !pending && <li className={s.historyEmpty}>Belum ada pengajuan anggaran.</li>}
        {visible.map((item, index) => {
          const changes = changesByAccount(item.changes ?? []);
          const showChanges = item.kind === 'disetujui' || (item.kind === 'diajukan' && !approvedRevisions.has(item.rev));
          const nameChanged = showChanges && item.nameFrom && item.nameTo && item.nameFrom !== item.nameTo;
          const showVersion = index === 0 || visible[index - 1].rev !== item.rev;
          return (
            <li className={s.historyEntry} data-kind={item.kind} key={`${item.rev}-${item.at}-${item.kind}-${index}`}>
              <div className={s.historyRail} aria-hidden="true">
                <span className={s.historyMarker}>{item.kind === 'dikembalikan' ? <X size={14} /> : <Check size={14} />}</span>
                {(index < visible.length - 1 || pending) && <span className={s.historyRailLine} />}
              </div>
              <div className={s.historyEntryContent}>
                <div className={s.historyEntryTop}>
                  <Group gap="sm" wrap="wrap">
                    <Text fz="sm" fw={700} c="slate.9">{historyAction(item)}</Text>
                    {item.kind === 'disetujui' && <Badge size="sm" radius="sm" variant="light" color={item.rev === b.revision ? 'green' : 'gray'} tt="none" fw={600}>{item.rev === b.revision ? 'Berlaku' : 'Disetujui'}</Badge>}
                    {item.kind === 'dikembalikan' && <Badge size="sm" radius="sm" variant="light" color="red" tt="none" fw={600}>Dikembalikan</Badge>}
                  </Group>
                  <Text fz="xs" c="slate.6">{formatDateTime(item.at)}</Text>
                </div>
                <Text fz="xs" c="slate.6">{showVersion && <>{item.rev === 1 ? 'Anggaran awal' : `Revisi ${item.rev}`} · </>}{person(item.by)} · {roleName(item.by)}</Text>
                {item.note && (item.kind === 'diajukan' || item.kind === 'dikembalikan') && (
                  <div className={s.historyNote} data-rejected={item.kind === 'dikembalikan' ? 'true' : undefined}>
                    <Text fz="xs" fw={600} c={item.kind === 'dikembalikan' ? 'red.7' : 'slate.6'}>{item.kind === 'dikembalikan' ? 'Alasan dikembalikan' : item.rev === 1 ? 'Catatan penyusunan' : 'Alasan revisi'}</Text>
                    <Text fz="sm" c="slate.8">{item.note}</Text>
                  </div>
                )}
                {nameChanged && <Text fz="sm" c="slate.8" mt="sm">Nama berubah dari {item.nameFrom} menjadi {item.nameTo}.</Text>}
                {showChanges && changes.length > 0 && (
                  <div className={s.historyChanges}>
                    <Text className={s.historyChangesTitle} fz="xs" fw={600} c="slate.6">{item.kind === 'diajukan' ? 'Perubahan diajukan' : 'Perubahan disetujui'} · {changes.length} akun</Text>
                    {changes.slice(0, 4).map((change) => (
                      <div className={s.historyChange} key={change.code}>
                        <Text fz="sm" c="slate.8" truncate title={change.name}>{change.name}</Text>
                        <Text fz="sm" fw={600} c="slate.9" style={tabular}>{signed(change.to - change.from)}</Text>
                      </div>
                    ))}
                    {changes.length > 4 && <Text fz="xs" c="slate.6" px="sm" pb="xs">+{changes.length - 4} akun lainnya</Text>}
                  </div>
                )}
              </div>
            </li>
          );
        })}
        {pending && (
          <li className={s.historyEntry} data-kind="pending">
            <div className={s.historyRail} aria-hidden="true">
              <span className={s.historyMarker}>{pending === 'cfo' ? 2 : 3}</span>
            </div>
            <div className={s.historyEntryContent}>
              <div className={s.historyEntryTop}>
                <Text fz="sm" fw={700} c="slate.9">Persetujuan {pending === 'cfo' ? 'Chief Finance' : 'Building Manager'}</Text>
                <Badge size="sm" radius="sm" variant="light" color="orange" tt="none" fw={600}>Menunggu</Badge>
              </div>
              <Text fz="xs" c="slate.6">{b.revision === 0 ? 'Anggaran awal' : `Revisi ${b.revision + 1}`}</Text>
            </div>
          </li>
        )}
      </ol>
      {history.length > 5 && (
        <div className={s.historyFooter}><Anchor component="button" fz="sm" onClick={() => setAll((value) => !value)}>{all ? 'Tampilkan lebih sedikit' : `Lihat semua aktivitas (${history.length})`}</Anchor></div>
      )}
    </Card>
  );
}

// --- Rincian akun ---------------------------------------------------------------------------------
const detailMoney = (value) => Math.round(value) === 0 ? 'Rp 0' : money(value);
const detailDifference = (value) => Math.round(value) === 0 ? 'Rp 0' : signed(value);

function AccountDrawer({ row, onClose, b, year, ledger, cmp, currentMonth, threshold, pLabel }) {
  const entries = useMemo(
    () => (row ? actualEntries(ledger, row.code, year, cmp.range[0], cmp.range[1], TODAY).sort((x, y) => (x.entry.date < y.entry.date ? 1 : -1)) : []),
    [row, ledger, year, cmp.range],
  );
  const [more, setMore] = useState(false);
  if (!row) return <Drawer opened={false} onClose={onClose} />;
  const revs = (b?.history ?? []).filter((h) => h.kind === 'disetujui' && h.changes?.some((c) => c.code === row.code));
  const shown = more ? entries : entries.slice(0, 8);
  const selectedMonth = cmp.range[0] === cmp.range[1] ? cmp.range[0] : null;
  const status = stateOf(row);
  const statusColor = row.state === 'ok' && !row.income ? 'gray' : status.color;
  const yearPlan = sum(row.monthsPlan);
  const yearActual = sum(row.monthsActual);
  const yearDifference = row.income ? yearActual - yearPlan : yearPlan - yearActual;
  const yearFinished = year < THIS_YEAR;
  return (
    <Drawer
      opened
      onClose={onClose}
      position="right"
      size={760}
      title={
        <Box>
          <Text fz="xs" c="slate.6" style={tabular}>Akun {row.code}</Text>
          <Text fw={700} fz="lg" c="slate.9" lh={1.3}>{row.name}</Text>
        </Box>
      }
    >
      <Stack gap="md" className={s.accountDrawer}>
        <section className={s.accountFocus} aria-label={`Ringkasan ${pLabel}`}>
          <div className={s.accountFocusHeader}>
            <Box>
              <Text fz="xs" c="slate.6">Periode terpilih</Text>
              <Text fz="md" fw={700} c="slate.9">{pLabel}</Text>
            </Box>
            <Badge size="sm" radius="sm" variant="light" color={statusColor} tt="none" fw={600}>{status.label}</Badge>
          </div>
          <div className={s.accountFigures}>
            <div className={s.accountFigureMain}>
              <Text fz="xs" c="slate.6">Realisasi</Text>
              <Text fw={700} c="slate.9" className={s.accountFigureValue} style={tabular}>{detailMoney(row.actual)}</Text>
            </div>
            <div>
              <Text fz="xs" c="slate.6">Anggaran</Text>
              <Text fw={600} c="slate.9" className={s.accountFigureSecondary} style={tabular}>{row.budgeted ? detailMoney(row.plan) : 'Tidak dianggarkan'}</Text>
            </div>
            <div>
              <Text fz="xs" c="slate.6">Selisih</Text>
              <Text fw={600} c={row.fav > 0 ? 'green.8' : row.fav < 0 ? 'red.7' : 'slate.9'} className={s.accountFigureSecondary} style={tabular}>{detailDifference(row.fav)}</Text>
            </div>
          </div>
          <div className={s.accountMeter}>
            <Meter row={row} threshold={threshold} />
            <Text fz="xs" c="slate.6" mt="xs">Selisih positif berarti hasil lebih baik dari anggaran.</Text>
          </div>
          {!row.budgeted && <Text fz="xs" c="orange.8" mt="sm">Akun ini belum dianggarkan. Tambahkan melalui revisi jika menjadi pos rutin.</Text>}
        </section>

        <section className={s.accountPanel} aria-label="Rincian per bulan">
          <div className={s.accountPanelHeader}>
            <Box>
              <Text fz="sm" fw={700} c="slate.9">Rincian per bulan</Text>
              <Text fz="xs" c="slate.6">Anggaran dan realisasi {year} untuk akun ini.</Text>
            </Box>
          </div>
          <div className={s.accountMonthsScroll}>
          <Table className={s.accountMonthsTable} horizontalSpacing="md" verticalSpacing="sm" fz="sm" miw={610}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Bulan</Table.Th>
                <Table.Th ta="right">Anggaran</Table.Th>
                <Table.Th ta="right">Realisasi</Table.Th>
                <Table.Th ta="right">Selisih</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {MONTHS_SHORT.map((m, i) => {
                const p = row.monthsPlan[i] ?? 0;
                const a = row.monthsActual[i] ?? 0;
                const f = row.income ? a - p : p - a;
                const future = i > currentMonth;
                return (
                  <Table.Tr key={m} data-selected={selectedMonth === i ? 'true' : undefined} data-future={future ? 'true' : undefined}>
                    <Table.Td fw={selectedMonth === i ? 700 : 400}>
                      <Group gap="xs" wrap="nowrap">
                        <Text span fz="sm">{MONTHS[i]}</Text>
                        {i === currentMonth && year === THIS_YEAR && <Badge size="xs" radius="sm" variant="light" color="orange" tt="none">Berjalan</Badge>}
                      </Group>
                    </Table.Td>
                    <Table.Td ta="right" style={tabular}>{row.budgeted ? detailMoney(p) : '–'}</Table.Td>
                    <Table.Td ta="right" style={tabular} c={future ? 'slate.6' : 'slate.9'}>{future ? 'Belum berjalan' : detailMoney(a)}</Table.Td>
                    <Table.Td ta="right" style={tabular} c={future ? 'slate.6' : f > 0 ? 'green.8' : f < 0 ? 'red.7' : 'slate.7'}>{future ? '–' : detailDifference(f)}</Table.Td>
                  </Table.Tr>
                );
              })}
              <Table.Tr className={s.accountYearRow}>
                <Table.Td fw={700}>Setahun</Table.Td>
                <Table.Td ta="right" fw={700} style={tabular}>{row.budgeted ? detailMoney(yearPlan) : '–'}</Table.Td>
                <Table.Td ta="right" fw={700} style={tabular}>{currentMonth < 0 ? '–' : detailMoney(yearActual)}</Table.Td>
                <Table.Td ta="right" fw={700} style={tabular} c={!yearFinished ? 'slate.6' : yearDifference > 0 ? 'green.8' : yearDifference < 0 ? 'red.7' : 'slate.7'}>{yearFinished ? detailDifference(yearDifference) : '–'}</Table.Td>
              </Table.Tr>
            </Table.Tbody>
          </Table>
          </div>
          <Text fz="xs" c="slate.6" className={s.accountPanelFoot}>{currentMonth < 0 ? `Tahun ${year} belum berjalan; realisasi dan selisih tahunan belum tersedia.` : yearFinished ? `Selisih setahun dihitung dari seluruh bulan ${year}.` : `Realisasi sampai ${MONTHS[currentMonth]} ${year}. Selisih setahun dihitung setelah tahun berakhir.`}</Text>
        </section>

        <section className={s.accountPanel} aria-label="Jurnal pembentuk realisasi">
          <div className={s.accountPanelHeader}>
            <Box>
              <Text fz="sm" fw={700} c="slate.9">Jurnal pembentuk realisasi</Text>
              <Text fz="xs" c="slate.6">{pLabel}</Text>
            </Box>
            <Text fz="xs" c="slate.6">{entries.length} jurnal</Text>
          </div>
          {!entries.length ? <Text fz="sm" c="slate.6" className={s.accountEmpty}>Belum ada jurnal untuk akun ini pada periode terpilih.</Text> : (
            <div className={s.accountJournalList}>
              {shown.map(({ entry, amount }, i) => (
                <div className={s.accountJournalRow} key={`${entry.id}-${i}`}>
                  <Box className={s.accountJournalInfo}>
                    <Anchor href={entry.journalHref} fz="sm" fw={600} c="primary.8">{entry.ref || entry.title}</Anchor>
                    <Text fz="xs" c="slate.6">{formatDate(entry.date)} · {entry.module} · {entry.title}</Text>
                  </Box>
                  <Text fz="sm" fw={600} c={amount < 0 ? 'red.7' : 'slate.9'} style={tabular}>{money(amount)}</Text>
                </div>
              ))}
              {entries.length > 8 && (
                <div className={s.accountMore}><Anchor component="button" fz="sm" onClick={() => setMore((v) => !v)}>{more ? 'Tampilkan lebih sedikit' : `Tampilkan ${entries.length - 8} jurnal lainnya`}</Anchor></div>
              )}
            </div>
          )}
        </section>

        {revs.length > 0 && (
          <section className={s.accountPanel} aria-label="Perubahan anggaran akun ini">
            <div className={s.accountPanelHeader}>
              <Box>
                <Text fz="sm" fw={700} c="slate.9">Perubahan anggaran akun ini</Text>
                <Text fz="xs" c="slate.6">Nilai setahun sebelum dan sesudah perubahan.</Text>
              </Box>
            </div>
            <div className={s.accountRevisionList}>
              {revs.map((h) => {
                const c = changesByAccount(h.changes).find((x) => x.code === row.code);
                return (
                  <div className={s.accountRevision} key={h.at}>
                    <div className={s.accountRevisionHead}>
                      <Text fz="sm" fw={700} c="slate.9">{h.rev === 1 ? 'Anggaran awal' : `Revisi ${h.rev}`}</Text>
                      <Text fz="xs" c="slate.6">{formatDate(h.at)}</Text>
                    </div>
                    <div className={s.accountRevisionValues}>
                      <Box><Text fz="xs" c="slate.6">Sebelum</Text><Text fz="sm" c="slate.8" style={tabular}>{detailMoney(c.from)}</Text></Box>
                      <Box><Text fz="xs" c="slate.6">Sesudah</Text><Text fz="sm" fw={700} c="slate.9" style={tabular}>{detailMoney(c.to)}</Text></Box>
                      <Box><Text fz="xs" c="slate.6">Perubahan</Text><Text fz="sm" fw={600} c="slate.9" style={tabular}>{detailDifference(c.to - c.from)}</Text></Box>
                    </div>
                    <Text fz="xs" c="slate.6" className={s.accountRevisionMonths}>Bulan berubah: {c.months.length === 12 ? 'Seluruh bulan' : c.months.map((m) => MONTHS[m]).join(', ')}</Text>
                    {h.note && <Text fz="xs" c="slate.7" className={s.accountRevisionNote}>Catatan: {h.note}</Text>}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </Stack>
    </Drawer>
  );
}

// --- Modal ----------------------------------------------------------------------------------------
function DiffModal({ opened, onClose, b }) {
  const changes = b?.draft ? changesByAccount(diffLines(b.active ?? {}, b.draft.lines)) : [];
  const delta = (k) => changes.filter((c) => (k === 'in' ? isIncome(c.code) : !isIncome(c.code))).reduce((n, c) => n + c.to - c.from, 0);
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      icon={ChartBar}
      size={680}
      title={`Perubahan Revisi ${(b?.revision ?? 0) + 1}`}
      subtitle={`Dibanding Revisi ${b?.revision} yang berlaku sekarang`}
      footer={<Button variant="default" onClick={onClose}>Tutup</Button>}
    >
      <Table withTableBorder verticalSpacing={8} fz="sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Akun</Table.Th>
            <Table.Th ta="right">Sebelum</Table.Th>
            <Table.Th ta="right">Sesudah</Table.Th>
            <Table.Th ta="right">Perubahan</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {changes.map((c) => (
            <Table.Tr key={c.code}>
              <Table.Td>
                <Text fz="sm" fw={500}>{c.code} · {c.name}</Text>
                <Text fz="xs" c="slate.6">{c.added ? 'Akun baru · ' : c.removed ? 'Dihapus dari anggaran · ' : ''}{c.months.length === 12 ? 'semua bulan' : c.months.map((m) => MONTHS_SHORT[m]).join(', ')}</Text>
              </Table.Td>
              <Table.Td ta="right" style={tabular}>{money(c.from)}</Table.Td>
              <Table.Td ta="right" style={tabular}>{money(c.to)}</Table.Td>
              <Table.Td ta="right" style={tabular} fw={600}>{signed(c.to - c.from)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Group gap="xl">
        <Text fz="sm" c="slate.7">Target pendapatan setahun <b style={tabular}>{signed(delta('in'))}</b></Text>
        <Text fz="sm" c="slate.7">Batas beban setahun <b style={tabular}>{signed(delta('out'))}</b></Text>
      </Group>
    </FormModal>
  );
}

function RejectModal({ opened, onClose, onConfirm }) {
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const close = () => { setReason(''); setTried(false); onClose(); };
  return (
    <FormModal
      opened={opened}
      onClose={close}
      icon={ArrowCounterClockwise}
      size={460}
      title="Kembalikan ke Accounting"
      footer={
        <>
          <Button variant="default" onClick={close}>Batal</Button>
          <Button
            color="red"
            onClick={() => {
              setTried(true);
              if (!reason.trim()) return;
              onConfirm(reason.trim());
              setReason('');
              setTried(false);
            }}
          >
            Kembalikan
          </Button>
        </>
      }
    >
      <Textarea
        label="Alasan"
        description="Dibaca Accounting saat memperbaiki anggaran. Anggaran yang berlaku tidak berubah."
        inputWrapperOrder={['label', 'input', 'description', 'error']}
        autosize
        minRows={3}
        value={reason}
        onChange={(e) => setReason(e.currentTarget.value)}
        error={tried && !reason.trim() ? 'Alasan wajib diisi' : null}
        data-autofocus
      />
    </FormModal>
  );
}
