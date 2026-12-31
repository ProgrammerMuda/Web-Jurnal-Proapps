// Laporan Neraca (Laporan Posisi Keuangan). Angkanya dihitung dari jurnal otomatis semua modul
// transaksi (lihat ledger.js), jadi setiap dokumen yang berjurnal langsung terlihat di sini.
//
// Disajikan seperti laporan keuangan baku yang dibaca akuntan: vertikal (aset, liabilitas,
// ekuitas), kode akun di kolom sendiri, subtotal "Jumlah …" di bawah rinciannya, kolom
// pembanding beserta perubahannya, dan angka tanpa "Rp" (mata uangnya ditulis sekali di kepala).
// Klik akun untuk melihat jurnal yang membentuk saldonya.
import {
  ActionIcon,
  Box,
  Button,
  Card,
  Group,
  Menu,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  UnstyledButton,
} from '@mantine/core';
import { useLocalStorage, useMediaQuery } from '@mantine/hooks';
import { useMemo, useState } from 'react';
import { BackLink, FormModal, PageIntro } from '@/components/common.jsx';
import { CaretDown, CaretRight, DownloadSimple, FileCsv, FilePdf, FileXls, MagnifyingGlass, Notebook, Printer, Scales } from '@/components/Icon.jsx';
import { COMPANY } from '@/lib/company.js';
import { useNonprofit } from '@/lib/entity.js';
import { useData } from '@/lib/store.jsx';
import { Callout } from '@/pages/Pembelian/components.jsx';
import { TODAY } from '@/pages/Penjualan/data.js';
import { formatDate, rupiah } from '@/pages/Penjualan/utils.js';
import { PeriodCard, rangeText, usePeriodFilter } from './PeriodFilter.jsx';
import { useTagFilter } from './tagFilter.jsx';
import { AccountLink, accountHref, Amount, anyNonZero, iso, LeadCell, MutationTable, num, NumHeads, numColCount, pct, Ratio, RowCells, Stat, times, moneyShort, withVals } from './StatementParts.jsx';
import { exportStatementCsv, exportStatementPdf, exportStatementXlsx, statementLines } from './statementExport.js';
import { accountMutations, buildLedger, LABA_DITAHAN, profitBreakdown } from './ledger.js';

import { bankOptions, depositOptions, defaultMapping, financialPosition, hasRestrictedFunds } from './financialPosition.js';
import { fundReviewText } from './equity.js';

function FundModal({ target, opened, onClose, cols }) {
  const fund = target.fund;
  return (
    <FormModal opened={opened} onClose={onClose} size={760} icon={Notebook}
      title={target.name} subtitle="Rincian dari Laporan Perubahan Aset Neto"
      footer={<Button variant="default" radius="md" onClick={onClose}>Tutup</Button>}>
      {cols.map(({ funds }, index) => (
        <Stack key={index} gap="xs">
          <Text fw={600} fz="sm">{rangeText([funds.from, funds.to])}</Text>
          <Table verticalSpacing="xs" horizontalSpacing="sm">
            <Table.Tbody>
              <Table.Tr><Table.Td>Saldo awal</Table.Td><Table.Td><Amount value={funds.opening[fund]} /></Table.Td></Table.Tr>
              {funds.rows.filter(r => r.kind !== 'subtotal' && r.vals[fund] !== 0).map(r => (
                <Table.Tr key={r.key}>
                  <Table.Td>{r.label}</Table.Td>
                  <Table.Td><Amount value={r.vals[fund]} /></Table.Td>
                </Table.Tr>
              ))}
              <Table.Tr fw={700}><Table.Td>Saldo akhir</Table.Td><Table.Td><Amount value={funds.closing[fund]} /></Table.Td></Table.Tr>
            </Table.Tbody>
          </Table>
        </Stack>
      ))}
    </FormModal>
  );
}

function AccountModal({ target, opened, ledger, asOf, onClose }) {
  const yearStart = `${asOf.slice(0, 4)}-01-01`;
  const dayBefore = iso(new Date(Date.UTC(Number(asOf.slice(0, 4)), 0, 0)));
  const laba = target.code === null
    ? profitBreakdown(ledger, yearStart, asOf)
    : target.code === LABA_DITAHAN && target.extra
      ? profitBreakdown(ledger, null, dayBefore)
      : null;
  const rows = target.code ? accountMutations(ledger, target.code, asOf, target.sign) : [];

  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={920}
      icon={Notebook}
      title={target.code ? `${target.code} · ${target.name}` : target.name}
      subtitle={`Saldo per ${formatDate(asOf)}: ${target.balance < 0 ? `(${rupiah(-target.balance)})` : rupiah(target.balance)}`}
      footer={<Button variant="default" radius="md" onClick={onClose}>Tutup</Button>}
    >
      {laba && (
        <>
          <Text fz="xs" c="slate.7">
            {target.code === null
              ? `Pendapatan dikurangi beban dari ${formatDate(yearStart)} sampai ${formatDate(asOf)}. Akun laba rugi tidak tampil di neraca; hasil bersihnya masuk ke sini.`
              : `Laba rugi sampai ${formatDate(dayBefore)} yang belum ditutup ke akun Laba Ditahan.`}
          </Text>
          <Box className="table-frame" style={{ border: '1px solid var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)', overflow: 'auto' }}>
            <Table verticalSpacing="xs" horizontalSpacing="md" miw={520}>
              <Table.Thead bg="slate.0">
                <Table.Tr>
                  <Table.Th fz="xs" c="slate.7">AKUN</Table.Th>
                  <Table.Th fz="xs" c="slate.7">KATEGORI</Table.Th>
                  <Table.Th fz="xs" c="slate.7" ta="right">LABA (RUGI)</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {laba.map((r) => (
                  <Table.Tr key={r.code}>
                    <Table.Td fz="sm">{r.code} · {r.name}</Table.Td>
                    <Table.Td fz="xs" c="slate.6">{r.category}</Table.Td>
                    <Table.Td><Amount value={r.amount} /></Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
            {!laba.length && <Text fz="xs" c="slate.6" ta="center" py="md">Belum ada jurnal pendapatan atau beban di periode ini.</Text>}
          </Box>
        </>
      )}
      {target.code && (
        <>
          {laba && <Text fz="xs" fw={700} c="slate.9" mt="xs">Jurnal ke akun {target.code}</Text>}
          <MutationTable rows={rows} onOpen={onClose} />
        </>
      )}
    </FormModal>
  );
}

// --- Susunan laporan ---------------------------------------------------------------------------
// Gabungkan neraca tanggal laporan dan pembandingnya jadi satu pohon: pos → kelompok → kategori →
// akun. Tingkat yang hanya punya satu anak dengan nama yang sama dilewati (mis. Ekuitas).
// `cols`: neraca per kolom (tanggal laporan + pembanding, atau akhir tiap bulan bila `multi`).
// Kolom utama (sumber rincian akun turunan) adalah yang pertama, atau yang terakhir per bulan.
function buildTree(cols, multi) {
  const showFund = hasRestrictedFunds(cols);
  const main = multi ? cols.length - 1 : 0;
  return cols[0].sections.map((s, si) => {
    const groups = s.groups.map((g, gi) => {
      const map = new Map();
      cols.forEach((bs, k) => bs.sections[si].groups[gi].accounts.forEach((a) => {
        const key = a.code ?? a.name;
        const row = map.get(key) ?? { key, code: a.code, name: a.name, category: a.category, derived: a.derived, extra: a.extra, arr: cols.map(() => 0), src: a };
        if (a.fund) row.showFund = showFund;
        row.arr[k] = a.balance;
        if (k === main) row.src = a;
        map.set(key, row);
      }));
      const rows = [...map.values()].sort((x, y) => (x.code ?? '9').localeCompare(y.code ?? '9')).map(({ arr, ...r }) => withVals(r, arr, multi));
      const cats = [...new Set(rows.map(r => r.category))].map((c) => {
        const accounts = rows.filter((r) => r.category === c);
        return { label: c, accounts };
      });
      return withVals({ key: `${s.key}.${g.key}`, label: g.label, cats, sign: s.sign }, cols.map((bs) => bs.sections[si].groups[gi].total), multi);
    });
    return withVals({ key: s.key, label: s.label, groups, sign: s.sign }, cols.map((bs) => bs.sections[si].total), multi);
  });
}

const sumRows = (rows, side) => rows.reduce((n, r) => n + (r[side] ?? 0), 0);
const sumVals = (rows) => (rows[0]?.vals ? rows[0].vals.map((_, i) => rows.reduce((n, r) => n + (r.vals[i] ?? 0), 0)) : undefined);

// Baris-baris tabel sesuai mode, filter saldo nol, dan pencarian. Bentuknya mengikuti tabel
// neraca di aplikasi utama: nama akun rata di satu garis dengan kategorinya di bawah, dan
// baris kelompok berlatar abu yang membawa jumlah akun dan subtotalnya sendiri.
function flatten(tree, { mode, hideZero, q, compare, collapsed }) {
  const out = [];
  const keep = (r) => (!hideZero || anyNonZero(r) || r.src.fund === 'operating' || (r.src.fund === 'restricted' && r.showFund))
    && (!q || `${r.code ?? ''} ${r.name}`.toLowerCase().includes(q));
  const sentence = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  tree.forEach((s) => {
    out.push({ type: 'section', label: s.label });
    const multiGroup = s.groups.length > 1;
    s.groups.forEach((g) => {
      const all = g.cats.flatMap((c) => c.accounts);
      const rows = all.filter(keep);
      if (!rows.length && (hideZero || q) && multiGroup) return;
      const shut = collapsed.has(g.key);
      if (multiGroup) out.push({ type: 'group', key: g.key, label: sentence(g.label), count: rows.length, shut, a: g.a, b: g.b, vals: g.vals });
      if (shut) return;
      g.cats.forEach((c) => {
        const vis = c.accounts.filter(keep);
        if (!vis.length) return;
        const summary = { type: 'cat-sum', label: c.label, count: vis.length,
          a: sumRows(vis, 'a'), b: compare ? sumRows(vis, 'b') : null, vals: sumVals(vis) };
        if (mode === 'ringkas' && multiGroup) {
          out.push(summary);
          return;
        }
        vis.forEach((r) => out.push({ type: 'account', row: r, sign: g.sign }));
        if (multiGroup && !q && vis.length > 1 && vis.length < rows.length) {
          out.push({ ...summary, label: 'Subtotal ' + c.label.toLowerCase(), subtotal: true });
        }
      });
      if (!rows.length) out.push({ type: 'empty', search: !!q && all.length > 0 });
    });
    out.push({ type: 'total', label: `Total ${s.label.split(' (')[0].toLowerCase()}`, a: s.a, b: s.b, vals: s.vals });
  });
  return out;
}

function StatementRow({ r, compare, phone, onToggle, onPick, range, months }) {
  const cols = 2 + numColCount({ months, compare });
  switch (r.type) {
    case 'section':
      return (
        <Table.Tr className="bs-section">
          <Table.Td colSpan={cols}><Text fz="sm" fw={700} c="slate.9">{r.label}</Text></Table.Td>
        </Table.Tr>
      );
    case 'group':
      return (
        <Table.Tr className="bs-group">
          <LeadCell phone={phone}>
            <UnstyledButton onClick={() => onToggle(r.key)} aria-expanded={!r.shut}>
              <Group gap={6} wrap="nowrap">
                <Box c="slate.6" style={{ display: 'flex' }}>{r.shut ? <CaretRight size={12} /> : <CaretDown size={12} />}</Box>
                <Text fz="sm" fw={600} c="slate.9">{r.label}</Text>
                <Text fz="xs" c="slate.6">{r.count}</Text>
              </Group>
            </UnstyledButton>
          </LeadCell>
          <RowCells format={num} r={r} compare={compare} fw={600} />
        </Table.Tr>
      );
    case 'cat-sum':
      return (
        <Table.Tr>
          <Table.Td className="bs-code" />
          <Table.Td>
            <Text fz="sm" fw={r.subtotal ? 600 : 400} c="slate.9">{r.label}</Text>
            {!r.subtotal && <Text fz={11} c="slate.6">{r.count} akun</Text>}
          </Table.Td>
          <RowCells format={num} r={r} compare={compare} fw={r.subtotal ? 600 : 400} />
        </Table.Tr>
      );
    case 'account': {
      const a = r.row;
      // Akun turunan (Laba Tahun Berjalan, laba tahun lalu di Laba Ditahan) bukan akun buku besar:
      // rinciannya dibuka di jendela. Akun lain menuju halaman detail akun dengan periode laporan.
      const derived = a.code === null || (a.code === LABA_DITAHAN && a.extra);
      const open = derived
        ? () => onPick({ ...a.src, balance: a.a, sign: r.sign })
        : () => { window.location.hash = accountHref(a.code, range).slice(1); };
      return (
        <Table.Tr className="bs-line" onClick={open} style={{ cursor: 'pointer' }}>
          <Table.Td className="bs-code"><Text fz="xs" c="slate.6" style={{ fontVariantNumeric: 'tabular-nums' }}>{a.code ?? '–'}</Text></Table.Td>
          <Table.Td>
            {derived ? (
              <UnstyledButton fz="sm" fw={500} c="primary.9" onClick={(e) => { e.stopPropagation(); open(); }} style={{ textAlign: 'left' }}>
                {a.name}
              </UnstyledButton>
            ) : <AccountLink code={a.code} range={range}>{a.name}</AccountLink>}
            <Text fz={11} c="slate.6">{a.src.fund ? 'Dari perubahan aset neto' : a.derived ? 'Dari pendapatan dan beban' : a.category}</Text>
          </Table.Td>
          <RowCells format={num} r={a} compare={compare} />
        </Table.Tr>
      );
    }
    case 'total':
      return (
        <Table.Tr className="bs-total">
          <LeadCell phone={phone}><Text fz="sm" fw={700} c="slate.9">{r.label}</Text></LeadCell>
          <RowCells format={num} r={r} compare={compare} fw={700} />
        </Table.Tr>
      );
    case 'empty':
      return (
        <Table.Tr>
          <Table.Td colSpan={cols}><Text fz="xs" c="slate.6">{r.search ? 'Tidak ada akun yang cocok dengan pencarian.' : 'Tidak ada akun tercatat.'}</Text></Table.Td>
        </Table.Tr>
      );
    default:
      return null;
  }
}

export default function Neraca({ onBack }) {
  const data = useData();
  const phone = useMediaQuery('(max-width: 47.99em)');
  const book = useMemo(
    () => buildLedger(data),
    [data.sales, data.salesReturns, data.pb, data.stockMoves, data.products, data.aset, data.journals, data.postedLedger], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const tags = useTagFilter(book);
  const { ledger } = tags;
  // Filter sama dengan Laba Rugi; neraca memakai tanggal akhir periode sebagai tanggal posisinya.
  const { range, cmpRange, compare, months: monthCols, unit, fieldProps } = usePeriodFilter();
  const multi = !!monthCols;
  // Neraca per bulan / per tahun: posisi di akhir tiap bulan atau tahun (yang berjalan: hari ini).
  const months = monthCols?.map((m) => ({ ...m, label: formatDate(m.range[1]) }));
  const asOf = range[1];
  const cmpDate = cmpRange?.[1] ?? null;
  const periodLine = (multi
    ? `Posisi akhir ${unit === 'year' ? 'tahun' : 'bulan'}, ${formatDate(months[0].range[1])} s.d. ${formatDate(asOf)}`
    : `${rangeText(range)}${compare ? ` dibandingkan ${rangeText(cmpRange)}` : ''}`) + tags.suffix;

  const net = useNonprofit();
  const title = net ? 'Laporan Posisi Keuangan' : 'Neraca';
  const capital = net ? 'aset neto' : 'ekuitas';
  const [mapping, saveMapping] = useLocalStorage({ key: 'neraca.nirlaba.v1.' + COMPANY.name, defaultValue: defaultMapping });
  const [draft, setDraft] = useState(null);
  const [from] = range;
  const cmpFrom = cmpRange?.[0];
  const cols = useMemo(() => {
    const periods = monthCols ? monthCols.map(m => m.range)
      : [[from, asOf], ...(cmpDate ? [[cmpFrom, cmpDate]] : [])];
    return periods.map(([start, end]) => financialPosition(ledger, start, end, net, mapping));
  }, [ledger, from, asOf, cmpFrom, cmpDate, monthCols, net, mapping]);
  const bs = multi ? cols.at(-1) : cols[0];
  const prev = compare && !multi ? cols[1] : null;
  const warning = net ? fundReviewText(cols.map(c => ({ block: c.funds }))) : '';
  const issues = cols.flatMap(({ asOf: date, unmapped, negativeCash }) => [
    ...unmapped.map(a => `Belum masuk total · ${a.code || a.name} · ${formatDate(date)} · Rp ${num(a.balance)}`),
    // Saldo per tag hanya sebagian transaksi rekening, jadi minus di sini bukan kesalahan.
    ...(tags.active ? [] : negativeCash).map(a => `Saldo negatif · ${a.code} ${a.name} · ${formatDate(date)} · Rp ${num(a.debit - a.credit)}`),
  ]);
  const tree = useMemo(() => buildTree(cols, multi), [cols, multi]);

  const [mode, setMode] = useState('rinci');
  const [hideZero, setHideZero] = useState(true);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState(() => new Set());
  // Akun terakhir yang dibuka tetap disimpan saat modal ditutup, supaya isinya tidak hilang
  // selama animasi tutup.
  const [target, setTarget] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const t = bs.totals;
  const q = query.trim().toLowerCase();

  const rows = flatten(tree, { mode: q ? 'rinci' : mode, hideZero, q, compare, collapsed });
  const toggle = (key) => setCollapsed((s) => {
    const n = new Set(s);
    if (n.has(key)) n.delete(key);
    else n.add(key);
    return n;
  });
  const pick = (a) => { setTarget(a); setModalOpen(true); };
  const seimbang = Math.round(t.selisih * 100) === 0 && !issues.length;
  const pasivaA = t.liab + t.ekuitas;
  const pasiva = withVals({ label: `Total liabilitas + ${capital}` }, cols.map((c) => c.totals.liab + c.totals.ekuitas), multi);

  // Ekspor memakai baris yang sama dengan layar (mode & saldo nol ikut), tanpa filter cari/lipat.
  const exportAs = (format) => {
    const exportRows = flatten(tree, { mode, hideZero, q: '', compare, collapsed: new Set() });
    const lines = statementLines(exportRows, pasiva);
    for (const line of lines) {
      if (net && line.code && bankOptions.some(a => a.code === line.code)) {
        line.label = line.sub + ' · ' + line.label;
      }
    }
    lines.unshift(...issues.map(label => ({ type: 'section', label })));
    const spec = {
      filename: `${net ? 'posisi-keuangan-nirlaba' : 'neraca'}-${asOf}.${format}`,
      title,
      company: COMPANY.name,
      period: periodLine,
      headers: ['Kode', 'Akun', ...(multi ? months.map((m) => m.label) : [formatDate(asOf), ...(compare ? [formatDate(cmpDate), 'Perubahan', '%'] : [])])],
      compare,
      monthly: multi,
      lines,
      footnote: `${warning ? warning + " " : ""}Dihitung dari ${bs.count} jurnal sampai ${formatDate(asOf)}. Angka dalam kurung berarti minus.${bs.overdrafts.length ? ' Rekening bank bersaldo minus disajikan sebagai Cerukan Bank (liabilitas jangka pendek).' : ''} Diekspor ${formatDate(TODAY)}.`,
      num,
    };
    if (format === 'pdf') exportStatementPdf(spec);
    else if (format === 'xlsx') exportStatementXlsx(spec);
    else exportStatementCsv(spec);
  };

  const prevT = prev?.totals;
  const delta = (a, b) => {
    if (!compare || b == null) return null;
    const d = Math.round((a - b) * 100) / 100;
    const since = `sejak ${formatDate(cmpDate)}`;
    return d === 0 ? `Tetap ${since}` : `${d > 0 ? 'Naik' : 'Turun'} ${moneyShort(Math.abs(d))} ${since}`;
  };

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto" w="100%">
      <BackLink label="Kembali ke Pusat Laporan" onClick={onBack} />
      <PageIntro
        icon={Scales}
        title={title}
        description={net ? 'Lihat aset, liabilitas, dan aset neto menurut pembatasan dana. Klik saldo aset neto untuk melihat perubahannya.' : 'Lihat aset, liabilitas, dan ekuitas pada tanggal laporan. Klik akun untuk melihat jurnal pembentuknya.'}
        actions={
          <>
            {net && <Button variant="default" radius="md" onClick={() => setDraft(mapping)}>Atur rekening dan jaminan</Button>}
            <ActionIcon variant="default" size={36} radius="md" aria-label={`Cetak ${title}`} onClick={() => window.print()}><Printer size={16} /></ActionIcon>
            <Menu position="bottom-end" width={240} shadow="md" radius="md">
              <Menu.Target>
                <Button variant="default" radius="md" leftSection={<DownloadSimple size={16} />} rightSection={<CaretDown size={14} />}>Ekspor</Button>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>Pilih format ekspor</Menu.Label>
                <Menu.Item leftSection={<FilePdf size={18} />} onClick={() => exportAs('pdf')}>Dokumen PDF (.pdf)</Menu.Item>
                <Menu.Item leftSection={<FileXls size={18} />} onClick={() => exportAs('xlsx')}>Spreadsheet Excel (.xlsx)</Menu.Item>
                <Menu.Item leftSection={<FileCsv size={18} />} onClick={() => exportAs('csv')}>Data CSV (.csv)</Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </>
        }
      />

      <PeriodCard {...fieldProps} tagField={tags.field} />

      {draft && <FormModal opened onClose={() => setDraft(null)} title="Rekening dan uang jaminan"
        subtitle="Pengaturan Neraca Nirlaba tersimpan di browser ini dan berlaku untuk semua periode."
        footer={<>
          <Button variant="default" onClick={() => setDraft(null)}>Batal</Button>
          <Button onClick={() => { saveMapping(draft); setDraft(null); }}>Simpan pengaturan</Button>
        </>}>
        <Stack gap="sm">
          <Text fw={600}>Fungsi rekening</Text>
          <Text size="sm" c="slate.7">Pilih sinking fund hanya untuk rekening khusus. Saldo aset neto tetap mengikuti jurnal.</Text>
          {bankOptions.map(a => <Select key={a.code} label={a.code + ' · ' + a.name}
            value={draft.banks[a.code] ?? 'other'} allowDeselect={false}
            data={[{value:'operating',label:'Operasional'}, {value:'restricted',label:'Sinking fund'}, {value:'other',label:'Lainnya'}]}
            onChange={value => setDraft({ ...draft, banks: { ...draft.banks, [a.code]: value } })} />)}
          <Text fw={600} mt="md">Jangka waktu pengembalian jaminan</Text>
          {depositOptions.map(a => <Select key={a.code} label={a.code + ' · ' + a.name}
            value={draft.longTerm.includes(a.code) ? 'long' : 'short'} allowDeselect={false}
            data={[{value:'short',label:'Jangka pendek'}, {value:'long',label:'Jangka panjang'}]}
            onChange={value => setDraft({ ...draft, longTerm: value === 'long'
              ? [...draft.longTerm, a.code] : draft.longTerm.filter(code => code !== a.code) })} />)}
        </Stack>
      </FormModal>}

      {warning && <Callout tone="warn" title="Periksa klasifikasi dana">{warning}</Callout>}

      {issues.length > 0 && (
        <Callout tone="warn" title="Periksa akun">
          {issues.map((issue, i) => <div key={i}>{issue}</div>)}
          {cols.some(c => c.unmapped.length > 0) && <div>Periksa kategori akun yang belum masuk total di Daftar Akun.</div>}
          {!tags.active && cols.some(c => c.negativeCash.length > 0) && <div>Periksa saldo awal dan transaksi kas. Saldo negatif tetap tercatat di aset.</div>}
        </Callout>
      )}

      {bs.overdrafts.length > 0 && !tags.active && (
        <Callout tone="info" title={`${bs.overdrafts.length} rekening bank bersaldo minus disajikan sebagai cerukan`}>
          {bs.overdrafts.map((o) => `${o.name} ${rupiah(o.balance)}`).join(', ')} bersaldo kredit per {formatDate(asOf)}, jadi dicatat sebagai Cerukan Bank di Liabilitas jangka pendek, bukan aset minus. Saldo akunnya tidak berubah; periksa apakah ada penerimaan atau saldo awal yang belum dicatat.
        </Callout>
      )}

      {/* Statistik: setiap sel berbentuk sama — label, angka, perubahan, lalu rincian label-angka. */}
      <Card withBorder radius="lg" padding={0} bg="white">
        <Box className="bs-stats">
          <Stat
            label="Total aset"
            value={moneyShort(t.aset)}
            negative={Math.round(t.aset * 100) < 0}
            delta={delta(t.aset, prevT?.aset)}
            parts={[['Aset lancar', t.asetLancar], ['Aset tidak lancar', t.asetTidakLancar]]}
          />
          <Stat
            label="Total liabilitas"
            value={moneyShort(t.liab)}
            negative={Math.round(t.liab * 100) < 0}
            delta={delta(t.liab, prevT?.liab)}
            parts={[['Jangka pendek', t.liabPendek], ['Jangka panjang', t.liabPanjang]]}
          />
          <Stat
            label={`Total ${capital}`}
            value={moneyShort(t.ekuitas)}
            negative={Math.round(t.ekuitas * 100) < 0}
            delta={delta(t.ekuitas, prevT?.ekuitas)}
            parts={net ? [
              ['Tanpa pembatasan', bs.funds.closing.operating],
              ...(!hideZero || hasRestrictedFunds(cols) ? [['Dengan pembatasan', bs.funds.closing.restricted]] : []),
            ] : [['Modal & laba ditahan', t.ekuitas - bs.labaBerjalan], ['Laba tahun ini', bs.labaBerjalan]]}
          />
          <Stat
            label="Persamaan akuntansi"
            value={issues.length ? 'Periksa akun' : seimbang ? 'Seimbang' : `Selisih ${moneyShort(Math.abs(t.selisih))}`}
            tone={seimbang ? 'green.8' : 'red.8'}
            delta={`${bs.count} jurnal sampai ${formatDate(asOf)}`}
            parts={[['Aset', t.aset], [`Liabilitas + ${capital}`, pasivaA]]}
          />
        </Box>
        <Box className="bs-stats bs-ratios">
          <Ratio
            label="Rasio lancar"
            value={t.liabPendek > 0 ? times(t.asetLancar / t.liabPendek) : '–'}
            note={t.liabPendek <= 0 ? 'Belum ada liabilitas jangka pendek'
              : t.asetLancar >= t.liabPendek ? 'Aset lancar cukup menutup utang jangka pendek'
              : 'Aset lancar belum cukup menutup utang jangka pendek'}
          />
          <Ratio
            label="Rasio utang"
            value={t.aset > 0 ? pct(t.liab / t.aset) : '–'}
            note={t.aset <= 0 ? 'Belum ada aset' : t.liab > t.aset ? 'Liabilitas melebihi total aset' : 'Bagian aset yang dibiayai liabilitas'}
          />
          <Ratio
            label="Porsi aset lancar"
            value={t.aset > 0 ? pct(t.asetLancar / t.aset) : '–'}
            note="Bagian aset yang bisa cepat dicairkan"
          />
        </Box>
      </Card>

      <Card withBorder radius="lg" padding={0} bg="white">
        {/* Alat tabel di atas datanya: cari di kiri, cara tampil di kanan. */}
        <Group justify="space-between" gap="sm" px="lg" py="sm" bg="slate.0" className="no-print" style={{ borderBottom: '1px solid var(--mantine-color-gray-3)' }}>
          <TextInput
            size="sm"
            radius="md"
            w={{ base: '100%', sm: 280 }}
            aria-label="Cari akun"
            placeholder="Cari nama atau kode akun…"
            leftSection={<MagnifyingGlass size={14} />}
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
          <Group gap="lg" wrap="nowrap">
            <Switch size="sm" label="Sembunyikan saldo nol" checked={hideZero} onChange={(e) => setHideZero(e.currentTarget.checked)} />
            <SegmentedControl size="sm" radius="md" aria-label="Tampilan" value={mode} onChange={setMode} data={[{ value: 'rinci', label: 'Rinci' }, { value: 'ringkas', label: 'Ringkas' }]} />
          </Group>
        </Group>

        {/* Kepala laporan, seperti di laporan cetak. */}
        <Stack gap={2} align="center" px="lg" pt="lg" pb="md">
          <Text fz="sm" c="slate.7">{COMPANY.name}</Text>
          <Text fz="lg" fw={700} c="slate.9">{title}</Text>
          <Text fz="sm" c="slate.7" ta="center">{periodLine}</Text>
        </Stack>
        <Box className="bs-sheet">
          <Table horizontalSpacing="md" verticalSpacing="sm" miw={multi ? 376 + months.length * 120 : compare ? 900 : 560} className={multi ? 'bs-table bs-cmp bs-multi' : compare ? 'bs-table bs-cmp' : 'bs-table'}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={96} fz="xs" c="slate.7" className="bs-code">Kode</Table.Th>
                <Table.Th fz="xs" c="slate.7">Akun</Table.Th>
                <NumHeads months={months} labelA={formatDate(asOf)} labelB={cmpDate ? formatDate(cmpDate) : null} compare={compare} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((r, i) => <StatementRow key={`${r.type}-${r.key ?? r.row?.key ?? r.label}-${i}`} r={r} compare={compare} phone={phone} onToggle={toggle} onPick={pick} range={[range[0], asOf]} months={months} />)}
              <Table.Tr className="bs-total bs-grand">
                <LeadCell phone={phone}><Text fz="sm" fw={700} c="slate.9">{pasiva.label}</Text></LeadCell>
                <RowCells format={num} r={pasiva} compare={compare} fw={700} />
              </Table.Tr>
            </Table.Tbody>
          </Table>
          {q && !rows.some((r) => r.type === 'account') && (
            <Text fz="sm" c="slate.6" ta="center" py="lg">Tidak ada akun yang cocok dengan “{query}”.</Text>
          )}
        </Box>
        <Text fz="xs" c="slate.6" px="lg" py="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
          Dihitung dari {bs.count} jurnal sampai {formatDate(asOf)}: {Object.entries(bs.modules).map(([m, n]) => `${m} ${n}`).join(' · ') || 'belum ada jurnal'}. Angka dalam kurung berarti minus, tanda – berarti nol. Rekening Kas & Bank yang saldonya minus disajikan sebagai Cerukan Bank di liabilitas jangka pendek (PSAK 1: aset dan liabilitas tidak saling hapus).
        </Text>
      </Card>

      {target?.fund && net && <FundModal target={target} opened={modalOpen} cols={cols} onClose={() => setModalOpen(false)} />}
      {target && !target.fund && <AccountModal target={target} opened={modalOpen} ledger={ledger} asOf={asOf} onClose={() => setModalOpen(false)} />}
    </Stack>
  );
}
