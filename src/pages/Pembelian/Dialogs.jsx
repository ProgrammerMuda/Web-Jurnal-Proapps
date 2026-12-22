import ItemTaxSelect from './ItemTaxSelect.jsx';
import { allocateTaxLines, amountTaxes, quoteTaxes, offerAmounts, taxLabel } from './itemTaxes.js';
// Dialog pembuatan dokumen lanjutan (penawaran, penerimaan, faktur, payment request, retur, dll).
import { accountLabel, SOURCE_ACCOUNTS } from './journal.js';
import {
  Badge,
  Box,
  Divider,
  Checkbox,
  Button,
  Group,
  Input,
  Radio,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Select,
  Switch,
  Table,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { useState } from 'react';
import {
  ClipboardText,
  CurrencyCircleDollar,
  FileText,
  ArrowCounterClockwise,
  PaperPlaneTilt,
  Storefront,
  Truck,
  Warning,
} from '@/components/Icon.jsx';
import DateField from '@/components/DateField.jsx';
import NumberField from '@/components/NumberField.jsx';
import AttachmentList from './Attachments.jsx';
import { Callout, CopyIcon, Field, FormModal, StatusPill, blockedProps } from './components.jsx';
import TermBreakdown from './TermBreakdown.jsx';
import GoodsPlanFields, { initialGoodsPlan, maxGoodsStages, validGoodsPlan } from './GoodsPlanFields.jsx';
import { periodOptions, personLabel, TODAY } from './data.js';
import { logEntry, receiptKind, signApproval } from './permissions.js';
import { snapshotTerm, termFields, termMechanics } from './paymentTerms.js';
import {
  REJECT_KINDS,
  RETURN_STATUS,
  returnCreditLeft,
  returnGross,
  returnState,
  SETTLEMENT_LABEL,
  addDays,
  advancePct,
  dpInvoiceOf,
  dpBlockReason,
  dpBlocks,
  dpState,
  DP_STATE,
  poDpDpp,
  poSubtotal,
  poPpnRate,
  poPphPct,
  termText,
  bappJournalDate,
  bappProgress,
  bankOf,
  formatDate,
  invTotals,
  nextNumber,
  parseWarranty,
  itemKind,
  poAllBarang,
  poAllJasa,
  poDocLabel,
  proofFiles,
  quoteTotals,
  quoteDiscountLabel,
  lineRate,
  lineTaxes,
  poTotal,
  remainingQty,
  scheduleBase,
  scheduleExcludesDp,
  scheduleCount,
  minQuotesFor,
  rangeLabel,
  returnedQty,
  scheduleRows,
  priceBasis,
  routeSwitchEffects,
  rupiah,
  uid,
  vendorCredit,
  vendorEmail,
  poRetention,
  KUNCI_PERIODE,
  dueDaysOf,
  retentionDocName,
  pvPaid,
  pvCanPay,
  pvStatus,
  SHIPPING_MODES,
  shippingBillingText,
  shippingMode,
  shippingRowLabel,
} from './utils.js';
import { toast } from './usePb.js';
import { useData } from '@/lib/store.jsx';
import { buildMove, canIssue, getBalance } from '@/pages/Gudang/stock.js';
import { frozenMessage } from '@/pages/Gudang/opname.js';
import { freightShare, landedUnitCost } from './landedCost.js';
import { freightCapitalized } from '@/pages/Pengaturan/settings.js';
import { DropField, MAX_UPLOAD_MB } from '@/components/DropField.jsx';
import { legacyLog } from './ApprovalLog.jsx';

export { DropField, MAX_UPLOAD_MB };

const th = {
  th: {
    fontSize: 'var(--mantine-font-size-xs)',
    color: 'var(--mantine-color-slate-7)',
    fontWeight: 600,
    whiteSpace: 'nowrap',
  },
};
const tableFrame = {
  border: '1px solid var(--mantine-color-gray-3)',
  borderRadius: 'var(--mantine-radius-md)',
  overflow: 'auto',
};

const Cancel = ({ onClick }) => (
  <Button variant="default" radius="md" onClick={onClick}>
    Batal
  </Button>
);

// Berkas tunggal (nilai berupa nama berkas), tampilan sama dengan DropField.
export function FileField({ label, value, onChange, error, withAsterisk }) {
  return <DropField label={label} withAsterisk={withAsterisk} value={value ? [value] : []} error={error} onChange={(arr) => onChange(arr[0] ?? '')} />;
}

// Bobot termin default: dibagi rata, sisa pembulatan masuk ke termin terakhir supaya totalnya 100%.
function evenPcts(n) {
  const base = Math.floor((100 / n) * 10) / 10;
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? Math.round((100 - base * (n - 1)) * 10) / 10 : base));
}

// Rangkai objek termin dari isian form: hanya parameter yang dipakai jenis termin itu yang
// disimpan, plus salinan saklar mekanisnya (snapshotTerm) supaya arti dokumen tidak ikut
// berubah kalau katalog syarat pembayaran diubah belakangan.
function buildTerm(f, spec) {
  if (!spec) return { type: f.termType };
  const fields = termFields(spec);
  const t = { type: spec.id, ...snapshotTerm(spec) };
  if (spec.advance === 'full') t.dpPct = 100;
  if (fields.includes('dp')) t.dpPct = f.dpPct;
  if (fields.includes('terms')) {
    t.terms = f.terms;
    t.termPcts = f.termPcts;
  }
  if (fields.includes('retention')) {
    t.retentionPct = f.retentionPct;
    t.retentionMonths = f.retentionMonths;
  }
  if (fields.includes('period')) {
    t.period = f.period;
    t.periods = f.periods;
  }
  if (fields.includes('due')) t.dueDays = f.dueDays;
  return t;
}

// --- Penawaran vendor ------------------------------------------------------------------------
export function QuoteModal({ opened, onClose, fppbj, pb, editing, single }) {
  // Permintaan yang isinya jasa semua jadi SPK, jadi termin bayarnya pakai katalog jasa.
  const isJasa = poAllJasa(fppbj);
  const hasJasa = fppbj.items.some((i) => i.kind === 'jasa');
  const hasBarang = fppbj.items.some((i) => i.kind !== 'jasa');
  // Barang yang dilacak stoknya wajib lewat FPB: faktur langsung dari PO mendebit Persediaan
  // tanpa menambah stok di Gudang, jadi buku besar dan kartu stok tidak lagi cocok.
  const { products } = useData();
  const stockItems = fppbj.items.filter((i) => i.kind !== 'jasa' && productOfItem(products ?? [], i)?.tracked);
  // Katalog syarat pembayaran datang dari Pengaturan, bukan daftar tetap di kode.
  // Hanya termin aktif yang berlaku untuk jenis permintaan ini yang ditawarkan.
  // Termin bertahap untuk barang butuh minimal 2 qty: kirim 1 pcs tidak bisa dipecah.
  const goodsStageMax = maxGoodsStages(fppbj.items);
  const stagedGoods = (t) => hasBarang && (t.split === 'terms' || t.split === 'periods');
  const termCatalog = (pb.paymentTerms ?? []).filter(
    (t) => t.active !== false && (t.scope === 'both' || (!(hasJasa && hasBarang) && t.scope === (isJasa ? 'jasa' : 'barang'))),
  );
  const qtyBlocked = (t) => stagedGoods(t) && goodsStageMax < 2;
  const defaultTerm = termCatalog.find((t) => t.id === editing?.term?.type) ?? termCatalog.find((t) => !qtyBlocked(t)) ?? termCatalog[0] ?? null;
  const d0 = defaultTerm?.defaults ?? {};
  const initialPlanCount = defaultTerm?.split === 'terms' ? d0.goodsTerms : defaultTerm?.split === 'periods' ? d0.periods : 1;

  // Mode ubah: formulir terisi dari penawaran yang sudah ada.
  const [vendorId, setVendorId] = useState(editing?.vendorId ?? null);
  const [deliveryPlan, setDeliveryPlan] = useState(() => editing?.deliveryPlan ?? initialGoodsPlan(fppbj.items, initialPlanCount));
  const [f, setF] = useState(() => ({
    no: editing?.no ?? '',
    validUntil: editing?.validUntil ?? addDays(TODAY, 14),
    desc: editing?.desc ?? '',
    file: editing?.file ?? '',
    // Nilai awal tiap parameter diambil dari definisi termin di Pengaturan.
    termType: editing?.term?.type ?? defaultTerm?.id ?? '',
    dpPct: editing?.term?.dpPct > 0 && editing?.term?.dpPct < 100 ? editing.term.dpPct : d0.dpPct ?? 30,
    dueDays: editing?.term?.dueDays ?? d0.dueDays ?? 30,
    terms: editing?.term?.terms ?? d0.terms ?? 3,
    termPcts: editing?.term?.termPcts ?? evenPcts(editing?.term?.terms ?? d0.terms ?? 3),
    retentionPct: editing?.term?.retentionPct ?? d0.retentionPct ?? 5,
    retentionMonths: editing?.term?.retentionMonths ?? d0.retentionMonths ?? 3,
    period: editing?.term?.period ?? d0.period ?? 'bulan',
    periods: editing?.term?.periods ?? d0.periods ?? 12,
    lead: editing?.lead ?? '',
    // Ongkir dan diskon sifatnya opsional: penawaran tanpa keduanya tetap sah.
    // Diskon disimpan sebagai mode + nilai supaya diskon persen tetap persen.
    shipping: editing?.shipping ?? 0,
    shippingMode: shippingMode(editing),
    discMode: editing?.discount?.mode ?? 'rp',
    discValue: editing?.discount?.value ?? 0,
    // Apakah barang/jasanya melewati serah terima. Bawaannya ya — itu keadaan normal,
    // dan penawaran lama yang belum punya kolom ini memang berarti begitu.
    withReceipt: editing?.withReceipt ?? true,
    ...parseWarranty(editing?.warranty),
  }));
  const [lines, setLines] = useState(() =>
    Object.fromEntries(
      fppbj.items.map((i) => {
        const l = editing?.lines.find((x) => x.itemId === i.id);
        return [i.id, { price: l?.price ?? 0, spec: l?.spec ?? '', taxDetails: l ? quoteTaxes(editing, l) : [] }];
      }),
    ),
  );
  const [ppnIncl, setPpnIncl] = useState(() => editing?.lines.some(l => l.ppnIncluded ?? lineTaxes(editing, l).includes('ppn_incl')) ?? false);
  const [sub, setSub] = useState(false);
  const set = (p) => { setSub(true); setF((x) => ({ ...x, ...p })); };
  const setLine = (id, p) => { setSub(true); setLines((l) => ({ ...l, [id]: { ...l[id], ...p } })); };

  // Dasar tagihan: barang selalu lewat FPB. Jasa boleh lewat BAPP atau langsung dari SPK.
  // Permintaan campuran barang + jasa tetap lewat FPB dan BAPP; yang murni barang atau murni
  // jasa boleh ditagih langsung dari PO/SPK (barang habis pakai, lisensi, langganan, sewa).
  const canSkipReceipt = isJasa || !hasJasa;
  const poBlocked = !isJasa && stockItems.length > 0;
  const noReceipt = canSkipReceipt && !f.withReceipt;
  const docRcv = isJasa ? 'BAPP' : 'FPB';
  // Termin yang bergantung pada bukti serah terima butuh FPB/BAPP: milestone progres, tahap
  // kirim barang, dan pelepasan retensi. Tagihan berkala jasa tidak.
  const needsBapp = (t) => t.split === 'terms' || (hasBarang && t.split === 'periods') || !!t.retention;
  const blockReason = (t) => (qtyBlocked(t) ? 'qty' : noReceipt && needsBapp(t) ? 'bapp' : null);
  const termBlocked = (t) => !!blockReason(t);
  const pickDasar = (withReceipt) => {
    if (!withReceipt && poBlocked) return;
    set({ withReceipt });
    // Termin yang sedang dipilih jadi tidak sah tanpa BAPP: pindah ke termin pertama yang sah.
    const cur = termCatalog.find((t) => t.id === f.termType);
    if (!withReceipt && cur && needsBapp(cur)) {
      const next = termCatalog.find((t) => !qtyBlocked(t) && !needsBapp(t));
      if (next) pickTerm(next.id);
    }
  };

  // Spesifikasi termin yang sedang dipilih; `fields` menentukan isian tambahan yang wajib.
  const selectedSpec = termCatalog.find((t) => t.id === f.termType) ?? defaultTerm;
  // Tanpa serah terima tidak ada tanggal penerimaan, jadi jatuh tempo dihitung sejak faktur.
  const spec = selectedSpec ? { ...selectedSpec, ...(!hasJasa && { scope: 'barang', split: 'receipt' }), ...(hasBarang && { dpOutOfSchedule: false }), ...(noReceipt && { dueFrom: 'invoice' }) } : null;
  const needsGoodsPlan = hasBarang && (selectedSpec?.split === 'terms' || selectedSpec?.split === 'periods');
  const needs = (key) => termFields(spec).includes(key);
  // Ganti termin = pakai nilai awal termin yang baru, supaya definisi di Pengaturan terasa.
  const pickTerm = (id) => {
    const def = termCatalog.find((t) => t.id === id);
    const dd = def?.defaults ?? {};
    const planCount = def?.split === 'terms' ? dd.goodsTerms : def?.split === 'periods' ? dd.periods : 1;
    if (hasBarang) setDeliveryPlan(initialGoodsPlan(fppbj.items, planCount));
    set({
      termType: id,
      ...(dd.dpPct != null && { dpPct: dd.dpPct }),
      ...(dd.dueDays != null && { dueDays: dd.dueDays }),
      ...(dd.terms != null && { terms: dd.terms, termPcts: evenPcts(dd.terms) }),
      ...(dd.retentionPct != null && { retentionPct: dd.retentionPct }),
      ...(dd.retentionMonths != null && { retentionMonths: dd.retentionMonths }),
      ...(dd.period != null && { period: dd.period }),
      ...(dd.periods != null && { periods: dd.periods }),
    });
  };
  const pcts = f.termPcts.slice(0, f.terms);
  const pctSum = Math.round(pcts.reduce((n, p) => n + (Number(p) || 0), 0) * 10) / 10;
  // Nilai yang dibagi ke termin: total penawaran dikurangi uang muka (retensi ditahan di faktur).
  const quoteGross = fppbj.items.reduce((n, i) => n + i.qty * (lines[i.id]?.price || 0), 0);
  // Diskon persen mengikuti subtotal; diskon rupiah dipakai apa adanya. Keduanya opsional.
  const discRp =
    Number(f.discValue) > 0
      ? Math.min(
          f.discMode === 'pct'
            ? Math.round((quoteGross * Math.min(Number(f.discValue), 100)) / 100)
            : Math.round(Number(f.discValue)),
          quoteGross,
        )
      : 0;
  const shipInput = Math.max(0, Number(f.shipping) || 0);
  // Jumlah termin yang menanggung ongkir: tahap kirim untuk barang, termin progres/periode
  // untuk jasa. Bayar penuh di muka hanya punya satu tagihan, jadi tidak ada yang dibagi.
  const termNow = buildTerm(f, spec);
  const shipStops = termMechanics(termNow).advance === 'full' ? 1
    : hasBarang ? (needsGoodsPlan ? deliveryPlan.length : 1)
      : needs('terms') ? Number(f.terms) || 1 : needs('period') ? Number(f.periods) || 1 : 1;
  const shipModeNow = shipInput > 0 && shipStops > 1 ? f.shippingMode : 'once';
  const shipRp = shipModeNow === 'perTerm' ? shipInput * shipStops : shipInput;
  // Teks cara tagih ongkir ditulis untuk barang; jasa memakai BAPP, dan tanpa BAPP acuannya tagihan.
  const shipWords = (txt) => (noReceipt
    ? txt.replace('di termin pertama setelah barang diterima', 'di tagihan pertama').replace('Dibagi ke termin penerimaan', 'Dibagi ke semua tagihan').replace(/termin penerimaan/g, 'tagihan').replace('Per termin', 'Per tagihan')
    : hasBarang ? txt
      : txt.replace('barang diterima', 'BAPP').replace(/termin penerimaan/g, 'termin BAPP'));
  const offer = offerAmounts(fppbj.items.map(i => ({ ...lines[i.id], qty: i.qty, ppnIncluded: ppnIncl })), discRp, shipRp);
  const quoteNet = quoteGross - discRp + shipRp;
  // Termin dibagi dari nilai yang benar-benar ditagih vendor, jadi sesudah diskon dan ongkir.
  const jasaGross = fppbj.items.filter((i) => i.kind === 'jasa').reduce((n, i) => n + i.qty * (lines[i.id]?.price || 0), 0);
  const scheduleNet = hasBarang ? (quoteGross > 0 ? (quoteGross - discRp) * jasaGross / quoteGross : 0) : quoteNet;
  const base = scheduleBase(scheduleNet, buildTerm(f, spec));
  // Pratinjau jadwal tagihan: persen termin dari nilai penawaran, lalu tiap faktur termin
  // dipotong DP (sebanding) dan retensi. Yang dibaca pengguna adalah kolom "Dibayar", supaya
  // jelas bahwa DP + seluruh termin + retensi tetap berjumlah nilai penawaran, bukan lebih.
  const dpOut = scheduleExcludesDp(buildTerm(f, spec));
  const dpPctNow = needs('dp') ? Number(f.dpPct) || 0 : 0;
  const retPctNow = needs('retention') ? Number(f.retentionPct) || 0 : 0;
  const dpRp = dpPctNow > 0 ? Math.round((scheduleNet * dpPctNow) / 100) : 0;
  // Termin terakhir menyerap sisa pembulatan (nilai dan potongan DP) bila bobotnya pas 100%.
  const exact = Math.abs(pctSum - 100) <= 0.05;
  const rawVals = pcts.map((p) => Math.round((base * (Number(p) || 0)) / 100));
  const rawDps = rawVals.map((v) => (dpOut ? 0 : Math.round((v * dpPctNow) / 100)));
  const sumBefore = (arr, k) => arr.slice(0, k).reduce((n, x) => n + x, 0);
  const slots = rawVals.map((raw, k) => {
    const last = exact && k === rawVals.length - 1;
    const value = last ? base - sumBefore(rawVals, k) : raw;
    const dpCut = last && !dpOut ? dpRp - sumBefore(rawDps, k) : rawDps[k];
    const ret = Math.round((value * retPctNow) / 100);
    return { value, dpCut, ret, paid: value - dpCut - ret };
  });
  const retRp = slots.reduce((n, s) => n + s.ret, 0);
  const billedRp = dpRp + retRp + slots.reduce((n, s) => n + s.paid, 0);
  const showDpCut = dpPctNow > 0 && !dpOut;
  const setPct =(k, v) => setF((x) => ({ ...x, termPcts: x.termPcts.map((p, i) => (i === k ? Number(v) || 0 : p)) }));

  const usedVendors = fppbj.quotes.filter((q) => q.id !== editing?.id).map((q) => q.vendorId);
  const vendorData = pb.vendors
    .filter((v) => !usedVendors.includes(v.id) || v.id === vendorId)
    .map((v) => ({ value: v.id, label: v.name }));
  const errors = {
    deliveryPlan: needsGoodsPlan && !validGoodsPlan(fppbj.items, deliveryPlan) && 'Total qty setiap barang harus sama dengan permintaan dan setiap termin harus berisi barang.',
    vendor: !vendorId && 'Vendor wajib dipilih',
    receipt: noReceipt && poBlocked && 'Barang yang dilacak stoknya harus lewat FPB. Pilih "Setelah barang diterima (FPB)".',
    no: !f.no.trim() && 'No. penawaran wajib diisi',
    file: !f.file && 'Berkas penawaran wajib diunggah',
    validUntil: !f.validUntil && 'Masa berlaku wajib diisi',
    lead: (f.lead === '' || f.lead == null) && `Estimasi ${isJasa ? 'pengerjaan' : 'pengiriman'} wajib diisi`,
    dp: ((!isJasa && f.termType === 'dp') || needs('dp')) && !(f.dpPct > 0 && f.dpPct < 100) && 'DP harus 1-99%',
    terms: needs('terms') && !(f.terms >= 2) && 'Termin progres minimal 2',
    pcts: needs('terms') && f.terms >= 2 && Math.abs(pctSum - 100) > 0.05 && `Total bobot termin harus 100% (sekarang ${pctSum}%)`,
    retention: needs('retention') && !(f.retentionPct > 0 && f.retentionMonths > 0) && 'Retensi dan masa pemeliharaan wajib diisi',
    termType: (termCatalog.length === 0 && 'Belum ada syarat pembayaran yang bisa dipilih')
      || (selectedSpec && blockReason(selectedSpec) === 'qty' && `Termin ini butuh minimal 2 qty barang; permintaan ini hanya ${goodsStageMax}`)
      || (selectedSpec && blockReason(selectedSpec) === 'bapp' && `Termin ini butuh ${docRcv}. Ubah dasar tagihan atau ganti termin.`),
    periods: needs('period') && !(f.periods >= 1) && 'Jumlah periode minimal 1',
    taxes: offer.payable < 0 && 'Potongan pajak melebihi jumlah tagihan',
    prices: fppbj.items.some((i) => !(lines[i.id].price > 0)) && 'Isi harga untuk semua item',
    disc:
      f.discMode === 'rp' &&
      Number(f.discValue) > 0 &&
      quoteGross > 0 &&
      Number(f.discValue) > quoteGross &&
      'Diskon tidak boleh melebihi subtotal penawaran',
  };
  const invalid = Object.values(errors).some(Boolean);
  const submit = () => {
    setSub(true);
    if (invalid) return;
    const quote = {
      id: editing?.id ?? uid('q'),
      vendorId,
      no: f.no,
      validUntil: f.validUntil,
      desc: f.desc,
      file: f.file,
      term: buildTerm(f, spec),
      deliveryPlan: hasBarang ? (needsGoodsPlan ? deliveryPlan : initialGoodsPlan(fppbj.items, 1)) : [],
      lead: Number(f.lead),
      warranty: f.warrantyValue > 0 ? `${f.warrantyValue} ${f.warrantyUnit}` : '',
      withReceipt: !canSkipReceipt || f.withReceipt,
      // Keduanya opsional: 0 / null berarti vendor tidak menagih ongkir dan tidak memberi diskon.
      shipping: shipInput,
      shippingMode: shipModeNow,
      shippingStops: shipStops,
      discount: Number(f.discValue) > 0 ? { mode: f.discMode, value: Number(f.discValue) } : null,
      lines: fppbj.items.map((i) => ({
        itemId: i.id,
        ...lines[i.id],
        ppnIncluded: ppnIncl,
      })),
    };
    pb.update('fppbj', fppbj.id, (d) =>
      editing
        ? {
            ...d,
            quotes: d.quotes.map((q) => (q.id === editing.id ? quote : q)),
            // Harga final diisi ulang dari penawaran yang baru. Harga hasil negosiasi untuk
            // vendor ini juga dilepas — kalau tidak, offerPrice() tetap memakai angka lama
            // dan perubahan harga penawaran tidak terlihat sama sekali.
            procurement: {
              ...d.procurement,
              winners: {},
              finals: {},
              offerFinals: Object.fromEntries(
                Object.entries(d.procurement?.offerFinals ?? {}).filter(([v]) => v !== quote.vendorId),
              ),
              status: d.procurement?.status === 'diajukan' ? 'draf' : d.procurement?.status,
            },
          }
        : { ...d, quotes: [...d.quotes, quote] },
    );
    toast(editing ? 'Penawaran vendor diperbarui.' : 'Penawaran vendor ditambahkan.');
    onClose();
  };

  return (
    <>
      <FormModal
        opened={opened}
        onClose={onClose}
        size={860}
        icon={FileText}
        title={editing ? 'Ubah penawaran vendor' : 'Tambah penawaran vendor'}
        subtitle={fppbj.number}
        footer={
          <>
            <Cancel onClick={onClose} />
            <Button radius="md" disabled={invalid} onClick={submit}>
              {editing ? 'Simpan perubahan' : 'Simpan penawaran'}
            </Button>
          </>
        }
      >
        <Text fz={11} fw={700} c="slate.6" tt="uppercase" style={{ letterSpacing: 0.5 }}>Informasi penawaran</Text>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Select
              label="Vendor"
              withAsterisk
              size="sm"
              radius="md"
              searchable
              data={vendorData}
              value={vendorId}
              error={sub && errors.vendor}
              onChange={setVendorId}
              placeholder="Pilih vendor"
            />
          <TextInput label="No. penawaran" placeholder="Contoh: QT/2026/11/045" withAsterisk size="sm" radius="md" value={f.no} error={sub && errors.no} onChange={(e) => set({ no: e.currentTarget.value })} />
          <DateField label="Berlaku s/d" withAsterisk size="sm" radius="md" min={TODAY} value={f.validUntil} error={sub && errors.validUntil} onChange={(e) => set({ validUntil: e.currentTarget.value })} />
          <NumberField label={`Estimasi ${isJasa ? 'pengerjaan' : 'pengiriman'} (hari)`} withAsterisk size="sm" radius="md" min={0} placeholder="Contoh: 14" value={f.lead} error={sub && errors.lead} onChange={(v) => set({ lead: v === '' ? '' : Number(v) })} />
        </SimpleGrid>

        <Box>
          <FileField label="Berkas penawaran" withAsterisk value={f.file} error={sub && errors.file} onChange={(file) => set({ file })} />
        </Box>

        <Group justify="space-between" mt="xs">
          <Text fz={11} fw={700} c="slate.6" tt="uppercase" style={{ letterSpacing: 0.5 }}>Harga per item</Text>
          <Switch size="sm" label="Harga sudah termasuk pajak" checked={ppnIncl} onChange={(e) => setPpnIncl(e.currentTarget.checked)} />
        </Group>
        {/* Item lebar di kiri; harga dan pajak ringkas di kanan; spesifikasi satu baris penuh di bawahnya. */}
        <Box style={tableFrame}>
          {(() => {
            const cols = 'minmax(0, 1fr) 140px minmax(170px, 1fr) 120px';
            const headCell = { fontSize: 'var(--mantine-font-size-xs)', fontWeight: 600, color: 'var(--mantine-color-slate-7)', whiteSpace: 'nowrap' };
            return (
              <Box miw={single ? 600 : 740}>
                <Box px="sm" py={8} bg="slate.0" style={{ display: 'grid', gridTemplateColumns: cols, columnGap: 'var(--mantine-spacing-sm)', borderBottom: '1px solid var(--mantine-color-gray-3)' }}>
                  <Text style={headCell}>Item</Text>
                  <Text style={headCell}>Harga satuan <span style={{ color: 'var(--mantine-color-red-6)' }}>*</span></Text>
                  <Text style={headCell}>Pajak</Text>
                  <Text style={{ ...headCell, textAlign: 'right' }}>Jumlah</Text>
                </Box>
                {fppbj.items.map((i, idx) => (
                  <Box key={i.id} px="sm" py="sm" style={{ borderTop: idx ? '1px solid var(--mantine-color-gray-2)' : undefined }}>
                    <Box style={{ display: 'grid', gridTemplateColumns: cols, columnGap: 'var(--mantine-spacing-sm)', alignItems: 'center' }}>
                      <Box style={{ minWidth: 0 }}>
                        <Text fz="sm" fw={600}>{i.desc}</Text>
                        <Text fz={11} c="slate.6">{i.qty} {i.unit}{i.spec ? ` · ${i.spec}` : ''}</Text>
                      </Box>
                      <NumberField size="xs" radius="md" money prefix="Rp " aria-label={`Harga satuan ${i.desc}`} value={lines[i.id].price} onChange={(v) => setLine(i.id, { price: Number(v) || 0 })} />
                      <ItemTaxSelect aria-label={`Pajak ${i.desc}`} value={lines[i.id].taxDetails}
                        onChange={taxDetails => setLine(i.id, { taxDetails })} />
                      {/* Harga satuan x qty yang diminta, sebelum pajak, ongkir, dan diskon. */}
                      <Box ta="right">
                        <Text fz="sm" fw={600} c="slate.9" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{rupiah((lines[i.id].price || 0) * i.qty)}</Text>
                        <Text fz={11} c="slate.6" style={{ whiteSpace: 'nowrap' }}>{i.qty} {i.unit}</Text>
                      </Box>
                    </Box>
                    <Text mt={8} mb={4} fz={11} fw={600} c="slate.7">Spesifikasi ditawarkan <Text span fz={11} fw={400} c="slate.6">(opsional)</Text></Text>
                    <TextInput size="xs" radius="md" aria-label={`Spesifikasi ${i.desc}`} placeholder="Contoh: Putih, 500 lembar per rim" value={lines[i.id].spec} onChange={(e) => setLine(i.id, { spec: e.currentTarget.value })} />
                  </Box>
                ))}
                <Box px="sm" py={8} bg="slate.0" style={{ display: 'grid', gridTemplateColumns: cols, columnGap: 'var(--mantine-spacing-sm)', borderTop: '1px solid var(--mantine-color-gray-3)' }}>
                  <Text fz="xs" fw={600} c="slate.7" style={{ gridColumn: '1 / 4' }}>Subtotal barang/jasa</Text>
                  <Text fz="sm" fw={700} c="slate.9" ta="right" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{rupiah(quoteGross)}</Text>
                </Box>
              </Box>
            );
          })()}
        </Box>
        {sub && errors.prices && <Text fz="xs" c="red.7">{errors.prices}</Text>}

        {/* Ongkir dan diskon sering ada di surat penawaran, tapi tidak selalu — keduanya
            opsional. Dibiarkan 0 berarti harga barangnya sudah final. */}
        <Text fz={11} fw={700} c="slate.6" tt="uppercase" style={{ letterSpacing: 0.5 }} mt="xs">Ongkir &amp; diskon (opsional)</Text>
        <Box style={tableFrame} p="sm">
          <Stack gap="sm">
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
              <NumberField
                label={shipModeNow === 'perTerm' ? 'Ongkos kirim per termin' : 'Ongkos kirim'}
                size="sm"
                radius="md"
                money
                prefix="Rp "
                placeholder="0"
                description="Biaya kirim yang ditagih vendor. Ikut jadi harga perolehan barang."
                value={f.shipping}
                onChange={(v) => set({ shipping: Number(v) || 0 })}
              />
              <Box>
                <Input.Wrapper
                  label="Diskon"
                  size="sm"
                  description="Potongan dari vendor, dalam rupiah atau persen dari subtotal."
                  error={sub && errors.disc}
                >
                  <Group gap="xs" wrap="nowrap" mt={4}>
                    <SegmentedControl
                      size="xs"
                      radius="md"
                      data={[{ value: 'rp', label: 'Rp' }, { value: 'pct', label: '%' }]}
                      value={f.discMode}
                      onChange={(v) => set({ discMode: v })}
                      aria-label="Satuan diskon"
                    />
                    <Box style={{ flex: 1, minWidth: 0 }}>
                      {f.discMode === 'pct' ? (
                        <NumberField
                          size="sm"
                          radius="md"
                          min={0}
                          max={100}
                          clampBehavior="strict"
                          decimalScale={2}
                          unit="%"
                          placeholder="0"
                          aria-label="Diskon persen"
                          value={f.discValue}
                          onChange={(v) => set({ discValue: Number(v) || 0 })}
                        />
                      ) : (
                        <NumberField
                          size="sm"
                          radius="md"
                          money
                          prefix="Rp "
                          placeholder="0"
                          aria-label="Diskon rupiah"
                          error={!!(sub && errors.disc)}
                          value={f.discValue}
                          onChange={(v) => set({ discValue: Number(v) || 0 })}
                        />
                      )}
                    </Box>
                  </Group>
                </Input.Wrapper>
              </Box>
            </SimpleGrid>
            {/* Ringkasan nilai penawaran, supaya pengaruh diskon dan ongkir langsung terlihat. */}
            <Stack gap={4} style={{ borderTop: '1px solid var(--mantine-color-gray-2)', paddingTop: 8, fontVariantNumeric: 'tabular-nums' }}>
              {[
                discRp > 0 && ['Subtotal item', rupiah(quoteGross)],
                discRp > 0 && [`Diskon${f.discMode === 'pct' ? ` ${Number(f.discValue)}%`.replace('.', ',') : ''}`, `−${rupiah(discRp)}`, 'red.7'],
                ['Nilai sebelum pajak', rupiah(offer.dpp)],
                ...[...offer.taxRows]
                  .sort((a, b) => (a.effect === 'add' ? 0 : 1) - (b.effect === 'add' ? 0 : 1))
                  .map((t) => [taxLabel(t), `${t.effect === 'deduct' ? '−' : '+'}${rupiah(t.amount)}`, t.effect === 'deduct' ? 'red.7' : undefined]),
                shipRp > 0 && [shippingRowLabel({ shipping: shipInput, shippingMode: shipModeNow, shippingStops: shipStops }), `+${rupiah(shipRp)}`],
              ].filter(Boolean).map(([label, value, color]) => (
                <Group key={label} justify="space-between" gap="xs" wrap="nowrap">
                  <Text fz="xs" c="slate.6">{label}</Text>
                  <Text fz="xs" fw={600} c={color ?? 'slate.8'}>{value}</Text>
                </Group>
              ))}
              <Group justify="space-between" gap="xs" pt={6} style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                <Text fz="xs" fw={700} c="slate.9">{offer.pph > 0 ? 'Dibayar ke vendor' : 'Nilai penawaran'}</Text>
                <Text fz="sm" fw={700} c="slate.9">{rupiah(offer.pph > 0 ? offer.payable : offer.total)}</Text>
              </Group>
            </Stack>
          </Stack>
        </Box>

        <Text fz={11} fw={700} c="slate.6" tt="uppercase" style={{ letterSpacing: 0.5 }} mt="xs">Ketentuan</Text>
        <>
            {/* Pilihan termin berasal dari Pengaturan → Syarat Pembayaran, disaring per jenis permintaan. */}
            {termCatalog.length === 0 && (
              <Callout tone="warn" title="Belum ada syarat pembayaran">
                Penawaran tidak bisa disimpan tanpa termin bayar. Buat dulu di <strong>Pengaturan → Transaksi &amp;
                Dokumen → Syarat Pembayaran</strong>, minimal satu yang berlaku untuk {isJasa ? 'jasa' : 'barang'}.
              </Callout>
            )}
            {/* Dasar tagihan ditanya sebelum termin: menentukan termin mana yang masuk akal. */}
            {canSkipReceipt ? (
              <Radio.Group label="Dasar tagihan" withAsterisk size="sm" value={f.withReceipt ? 'bapp' : 'spk'} onChange={(v) => pickDasar(v === 'bapp')}>
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm" mt={6}>
                  {(isJasa ? [
                    { value: 'bapp', label: 'Setelah pekerjaan diperiksa (BAPP)', desc: 'Faktur dibuat dari BAPP. Contoh: renovasi, instalasi, perbaikan.' },
                    { value: 'spk', label: 'Langsung dari SPK', desc: 'Tanpa pemeriksaan; vendor menagih sesuai jadwal. Contoh: cleaning service, security, sewa, langganan.' },
                  ] : [
                    { value: 'bapp', label: 'Setelah barang diterima (FPB)', desc: 'Barang dicek dan dicatat gudang dulu; faktur dibuat dari FPB. Untuk barang persediaan.' },
                    { value: 'spk', label: 'Langsung dari PO', desc: 'Tanpa penerimaan gudang; faktur dibuat dari PO. Contoh: ATK habis pakai, tinta, lisensi software.' },
                  ]).map((o) => (
                    <Box key={o.value} p="sm" style={{ ...tableFrame, cursor: o.value === 'spk' && poBlocked ? 'not-allowed' : 'pointer', opacity: o.value === 'spk' && poBlocked ? 0.6 : 1, border: `1px solid var(--mantine-color-${(f.withReceipt ? 'bapp' : 'spk') === o.value ? 'primary-6' : 'gray-3'})` }} onClick={() => pickDasar(o.value === 'bapp')}>
                      <Radio value={o.value} label={o.label} description={o.desc} disabled={o.value === 'spk' && poBlocked} styles={{ label: { fontWeight: 600 } }} />
                    </Box>
                  ))}
                </SimpleGrid>
                {sub && errors.receipt && <Text fz="xs" c="red.7" mt={6}>{errors.receipt}</Text>}
                {poBlocked && (
                  <Text fz="xs" c="slate.6" mt={6}>Langsung dari PO tidak bisa dipilih: {stockItems.map((i) => i.desc).join(', ')} dilacak stoknya, jadi harus diterima gudang lewat FPB.</Text>
                )}
                {noReceipt && !isJasa && (
                  <Text fz="xs" c="orange.8" mt={6}>Stok tidak bertambah dan ongkir tidak masuk harga perolehan. Pakai untuk barang habis pakai atau non-stok.</Text>
                )}
              </Radio.Group>
            ) : (
              <Box>
                <Text fz="sm" fw={500}>Dasar tagihan</Text>
                <Text fz="xs" c="slate.6">Permintaan campuran: barang ditagih dari penerimaan barang (FPB), jasa dari BAPP.</Text>
              </Box>
            )}
            <Select
              label="Termin bayar"
              withAsterisk
              size="sm"
              radius="md"
              allowDeselect={false}
              data={termCatalog.map((t) => ({ value: t.id, label: t.label, disabled: termBlocked(t) && t.id !== f.termType }))}
              disabled={termCatalog.length === 0}
              placeholder={termCatalog.length === 0 ? 'Belum ada pilihan' : undefined}
              error={sub && errors.termType}
              description={[
                // Hint katalog ditulis untuk jalur BAPP; tanpa BAPP acuannya faktur vendor.
                spec && `${[noReceipt ? spec.hint?.replace(/BAPP( periode)?|barang diterima/g, 'faktur') : spec.hint, spec.example && `contoh: ${spec.example}`].filter(Boolean).join(' · ')}.`,
                termCatalog.some((t) => blockReason(t) === 'qty') && `Termin bertahap tidak bisa dipilih: total qty barang hanya ${goodsStageMax}, tidak bisa dikirim lebih dari sekali.`,
                termCatalog.some((t) => blockReason(t) === 'bapp') && (isJasa
                  ? 'Termin progres dan retensi tidak bisa dipilih tanpa BAPP, karena tiap tagihannya butuh bukti pekerjaan.'
                  : 'Termin kirim bertahap tidak bisa dipilih tanpa FPB, karena tiap tahapnya ditagih dari penerimaan barang.'),
              ].filter(Boolean).join(' ') || undefined}
              value={f.termType}
              onChange={pickTerm}
            />
            {needsGoodsPlan && <Stack gap="sm">
              <Text fz="sm" fw={600}>Rencana termin barang</Text>
              <Text fz="sm" c="slate.6">Tentukan qty yang diterima per termin sejak pengadaan. Rencana ini otomatis dibawa ke PO dan masih bisa diedit sebelum dikirim ke vendor. Tagihan mengikuti penerimaan aktual.{hasJasa ? ' Bobot persentase di bagian jasa dihitung terpisah.' : ''}</Text>
              <GoodsPlanFields items={fppbj.items} value={deliveryPlan} onChange={setDeliveryPlan} renderValue={(stage) => {
                const dpp = fppbj.items.filter((i) => i.kind !== 'jasa').reduce((n, i) => {
                  const gross = (Number(stage.quantities?.[i.id]) || 0) * (lines[i.id]?.price || 0);
                  return n + gross * (quoteGross > 0 ? 1 - discRp / quoteGross : 1);
                }, 0);
                return <Text fz="xs" c="slate.6" mt={4}>Nilai barang sebelum pajak: {rupiah(dpp)} · setelah diskon, sebelum potongan DP dan retensi</Text>;
              }} />
              {errors.deliveryPlan && <Text c="red.7" fz="xs">{errors.deliveryPlan}</Text>}
            </Stack>}
            {termFields(spec).length > 0 && (
              <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
                {needs('dp') && (
                  <NumberField label="Uang muka (%)" withAsterisk size="sm" radius="md" min={1} max={99} clampBehavior="strict" error={sub && errors.dp} value={f.dpPct} onChange={(v) => set({ dpPct: Number(v) || 0 })} />
                )}
                {needs('terms') && (
                  <NumberField
                    label="Jumlah termin"
                    withAsterisk
                    size="sm"
                    radius="md"
                    min={2}
                    max={24}
                    clampBehavior="strict"
                    error={sub && errors.terms}
                    value={f.terms}
                    onChange={(v) => {
                      const n = Math.min(Math.max(Number(v) || 0, 1), 24);
                      set({ terms: n, termPcts: evenPcts(n) });
                    }}
                  />
                )}
                {needs('due') && (
                  <NumberField label="Jatuh tempo faktur (hari)" description={spec?.dueFrom === 'invoice' ? 'Dihitung sejak tanggal faktur vendor' : `Dihitung sejak ${isJasa ? 'BAPP' : 'barang diterima'}`} inputWrapperOrder={['label', 'input', 'description', 'error']} size="sm" radius="md" min={0} max={180} clampBehavior="strict" value={f.dueDays} onChange={(v) => set({ dueDays: Number(v) || 0 })} />
                )}
                {needs('retention') && (
                  <Box style={{ gridColumn: 'span 2' }}>
                    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
                      <NumberField label="Retensi (%)" withAsterisk size="sm" radius="md" min={1} max={20} clampBehavior="strict" error={sub && errors.retention} value={f.retentionPct} onChange={(v) => set({ retentionPct: Number(v) || 0 })} />
                      <NumberField label="Masa pemeliharaan (bulan)" withAsterisk size="sm" radius="md" min={1} max={36} clampBehavior="strict" value={f.retentionMonths} onChange={(v) => set({ retentionMonths: Number(v) || 0 })} />
                    </SimpleGrid>
                  </Box>
                )}
                {needs('period') && (
                  <Box style={{ gridColumn: 'span 2' }}>
                    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
                      <Select label="Periode" size="sm" radius="md" allowDeselect={false} data={periodOptions} value={f.period} onChange={(v) => set({ period: v })} />
                      <NumberField label="Jumlah periode" withAsterisk size="sm" radius="md" min={1} max={60} clampBehavior="strict" error={sub && errors.periods} value={f.periods} onChange={(v) => set({ periods: Number(v) || 0 })} />
                    </SimpleGrid>
                  </Box>
                )}
              </SimpleGrid>
            )}

            {needs('terms') && f.terms >= 2 && (
              <Box style={tableFrame}>
                <Group justify="space-between" px="md" py={8} bg="slate.0" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                  <Text fz={11} fw={700} c="slate.6" tt="uppercase" style={{ letterSpacing: 0.4 }}>Bobot tiap termin</Text>
                  <Button size="compact-xs" radius="md" variant="subtle" onClick={() => set({ termPcts: evenPcts(f.terms) })}>Bagi rata</Button>
                </Group>
                <Table verticalSpacing={6} horizontalSpacing="sm" styles={th}>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Tagihan</Table.Th>
                      <Table.Th w={110} ta="right">Bobot (%)</Table.Th>
                      <Table.Th ta="right">Nilai termin</Table.Th>
                      {showDpCut && <Table.Th ta="right">Potong DP</Table.Th>}
                      {retPctNow > 0 && <Table.Th ta="right">Retensi</Table.Th>}
                      <Table.Th ta="right">Dibayar</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {dpRp > 0 && (
                      <Table.Tr>
                        <Table.Td fz="sm" fw={600}>Uang muka</Table.Td>
                        <Table.Td ta="right" fz="sm" c="slate.7">{dpPctNow}%</Table.Td>
                        <Table.Td ta="right" fz="sm" c="slate.5">–</Table.Td>
                        {showDpCut && <Table.Td ta="right" fz="sm" c="slate.5">–</Table.Td>}
                        {retPctNow > 0 && <Table.Td ta="right" fz="sm" c="slate.5">–</Table.Td>}
                        <Table.Td ta="right" fz="sm" fw={600} style={{ whiteSpace: 'nowrap' }}>{rupiah(dpRp)}</Table.Td>
                      </Table.Tr>
                    )}
                    {pcts.map((p, k) => (
                      <Table.Tr key={k}>
                        <Table.Td fz="sm" fw={600}>Termin {k + 1}</Table.Td>
                        <Table.Td>
                          <NumberField size="xs" radius="md" min={0} max={100} clampBehavior="strict" decimalScale={1} value={p} onChange={(v) => setPct(k, v)} />
                        </Table.Td>
                        <Table.Td ta="right" fz="sm" c="slate.7" style={{ whiteSpace: 'nowrap' }}>{base > 0 ? rupiah(slots[k].value) : '–'}</Table.Td>
                        {showDpCut && <Table.Td ta="right" fz="sm" c="slate.7" style={{ whiteSpace: 'nowrap' }}>{base > 0 ? `− ${rupiah(slots[k].dpCut)}` : '–'}</Table.Td>}
                        {retPctNow > 0 && <Table.Td ta="right" fz="sm" c="slate.7" style={{ whiteSpace: 'nowrap' }}>{base > 0 ? `− ${rupiah(slots[k].ret)}` : '–'}</Table.Td>}
                        <Table.Td ta="right" fz="sm" fw={600} style={{ whiteSpace: 'nowrap' }}>{base > 0 ? rupiah(slots[k].paid) : '–'}</Table.Td>
                      </Table.Tr>
                    ))}
                    {retRp > 0 && (
                      <Table.Tr>
                        <Table.Td fz="sm" fw={600}>Pelepasan retensi</Table.Td>
                        <Table.Td ta="right" fz="sm" c="slate.7">{retPctNow}%</Table.Td>
                        <Table.Td ta="right" fz="sm" c="slate.5" colSpan={1 + (showDpCut ? 1 : 0) + 1}>
                          setelah pemeliharaan {f.retentionMonths} bulan
                        </Table.Td>
                        <Table.Td ta="right" fz="sm" fw={600} style={{ whiteSpace: 'nowrap' }}>{rupiah(retRp)}</Table.Td>
                      </Table.Tr>
                    )}
                  </Table.Tbody>
                </Table>
                <Group justify="space-between" align="flex-start" px="md" py={8} gap="md" wrap="nowrap" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                  <Text fz="xs" c="slate.6">
                    {dpOut
                      ? `Bobot termin dihitung dari sisa setelah uang muka ${dpPctNow}% (${rupiah(base)}).`
                      : `Bobot termin dihitung dari nilai jasa ${rupiah(scheduleNet)}.`}
                    {showDpCut ? ` Tiap termin dipotong DP ${dpPctNow}% sampai uang muka habis.` : ''}
                    {retPctNow > 0 ? ` Retensi ${retPctNow}% ditahan dari tiap termin.` : ''}
                  </Text>
                  <Box ta="right" style={{ flexShrink: 0 }}>
                    <Text fz="xs" fw={700} c={Math.abs(pctSum - 100) > 0.05 ? 'red.7' : 'slate.9'}>
                      Bobot termin {pctSum}%{Math.abs(pctSum - 100) > 0.05 ? ` (harus 100%)` : ''}
                    </Text>
                    {base > 0 && (
                      <Text fz="xs" c={Math.abs(billedRp - scheduleNet) > 1 ? 'red.7' : 'slate.6'} style={{ whiteSpace: 'nowrap' }}>
                        Total jasa {rupiah(billedRp)} dari {rupiah(scheduleNet)}
                      </Text>
                    )}
                  </Box>
                </Group>
              </Box>
            )}

            {/* Ditanyakan sesudah termin: jumlah tagihan setelah penerimaan baru diketahui di sini. */}
            {shipInput > 0 && shipStops > 1 && (
              <Box style={tableFrame} p="sm">
                <Radio.Group
                  label={`Cara tagih ongkir ${rupiah(shipInput)}`}
                  size="sm"
                  value={f.shippingMode}
                  onChange={(v) => set({ shippingMode: v })}
                >
                  <Stack gap={6} mt={6}>
                    {SHIPPING_MODES.map((m) => <Radio key={m.value} value={m.value} label={shipWords(m.label)} />)}
                  </Stack>
                </Radio.Group>
                <Text fz="xs" c="slate.6" mt={6}>{shipWords(shippingBillingText(shipModeNow, shipStops, shipInput))}</Text>
              </Box>
            )}

            <Input.Wrapper label="Garansi / masa layanan" size="sm">
              <Group gap="xs" wrap="nowrap">
                <NumberField size="sm" radius="md" min={0} placeholder="Contoh: 12" flex={1} value={f.warrantyValue} onChange={(v) => set({ warrantyValue: Number(v) || 0 })} />
                <Select size="sm" radius="md" w={120} allowDeselect={false} aria-label="Satuan garansi" data={[{ value: 'hari', label: 'Hari' }, { value: 'bulan', label: 'Bulan' }, { value: 'tahun', label: 'Tahun' }]} value={f.warrantyUnit} onChange={(v) => set({ warrantyUnit: v })} />
              </Group>
            </Input.Wrapper>
        </>
        {sub && (errors.dp || errors.terms || errors.pcts || errors.retention || errors.periods) && (
          <Text fz="xs" c="red.7">{errors.dp || errors.terms || errors.pcts || errors.retention || errors.periods}</Text>
        )}
        <Textarea label="Deskripsi penawaran" placeholder={isJasa ? 'Contoh: Sudah termasuk material dan tenaga kerja' : 'Contoh: Penawaran sudah termasuk pengiriman ke kantor'} size="sm" radius="md" minRows={2} autosize value={f.desc} onChange={(e) => set({ desc: e.currentTarget.value })} />
      </FormModal>
    </>
  );
}

// --- Penerimaan (FPB barang / BAPP jasa) ---------------------------------------------------------
/**
 * Mutasi stok dari penerimaan barang. Harga masuk = harga perolehan per satuan
 * dasar (DPP setelah diskon, tanpa PPN Masukan) sesuai M5.
 */
// Baris PO lama belum menyimpan productId, jadi dicocokkan juga lewat namanya —
// cara yang sama dipakai form permintaan saat mengenali produk katalog.
const productOfItem = (products, item) => {
  const nama = (item?.desc ?? '').trim().toLowerCase();
  return (
    products.find((p) => p.id === item?.productId) ??
    products.find((p) => p.name.toLowerCase() === nama)
  );
};

// Satu tanda tangan approval FPB/BAPP. Saat approval genap, dokumen jadi terkonfirmasi dan
// barang yang dilacak stoknya masuk ke gudang tujuan PO (jasa tidak punya persediaan).
export function useApproveReceipt(pb) {
  const { postStock, products, companySettings } = useData();
  return (r, role) => {
    const kind = receiptKind(r);
    const { doc, complete } = signApproval(r, kind, role);
    pb.update('receipts', r.id, () => (complete ? { ...doc, status: 'dikonfirmasi', approvedBy: personLabel(role) } : doc));
    const po = pb.posById[r.poId];
    if (complete && po) {
      postReceiptStock({ receiptId: r.id, number: r.number, date: r.date, po, lines: r.lines, postStock, products, by: personLabel(role), settings: companySettings });
    }
    return complete;
  };
}

function postReceiptStock({ receiptId, number, date, po, lines, postStock, products, by, settings, doc }) {
  if (!po.warehouseId) return;
  const moves = lines
    .map((l) => {
      const item = po.items.find((i) => i.id === l.itemId);
      if (!item) return null;
      const product = productOfItem(products, item);
      if (!product?.tracked || !(l.qty > 0)) return null;
      // Harga masuk = harga perolehan per unit (DPP + ongkir + PPN bila tidak bisa
      // dikreditkan). Rinciannya ikut disimpan supaya jurnal dan tooltip membaca
      // angka yang sama, bukan menghitung ulang dari dokumen.
      const c = landedUnitCost(po, item.id, settings, doc);
      return buildMove({
        date,
        type: 'receipt',
        productId: product.id,
        warehouseId: po.warehouseId,
        qty: l.qty,
        unitCost: c.total,
        sourceType: 'goods_receipt',
        sourceId: receiptId,
        sourceNo: number,
        createdBy: by,
        costBreakdown: {
          dpp: c.dpp,
          freight: freightCapitalized(settings) ? c.freight : freightShare(po, item.id) / (item.qty || 1),
          vat: c.vat,
          vatRate: item.ppnRate ?? 0,
          freightCapitalized: freightCapitalized(settings),
        },
      });
    })
    .filter(Boolean);
  if (moves.length) postStock({ moves });
}

/**
 * Mutasi keluar dari retur pembelian. Dinilai dengan harga perolehan mutasi
 * penerimaan aslinya (H11), bukan harga rata-rata, supaya nilai persediaan yang
 * dikurangi sama dengan tagihan yang dikurangi.
 */
/**
 * Mutasi penerimaan yang diretur. Yang dicari adalah penerimaan pada FPB yang
 * difakturkan di baris itu (`receiptId`), bukan penerimaan terakhir atas barang
 * yang sama: produk yang sama bisa diterima lagi dari PO lain dengan harga
 * berbeda, dan retur harus memakai harga perolehan FPB-nya sendiri.
 *
 * Tanpa receiptId tidak ada tebakan yang aman, jadi hasilnya null dan
 * pemanggilnya yang menahan dokumen.
 */
function sourceReceiptMove(moves, product, warehouseId, receiptId, asOf) {
  if (!product || !warehouseId) return null;
  const milik = (moves ?? []).filter(
    (m) => m.type === 'receipt' && m.productId === product.id && m.warehouseId === warehouseId,
  );
  const tepat = receiptId ? milik.find((m) => m.sourceId === receiptId) : null;
  if (tepat) return tepat;
  // Dokumen lama bisa saja tidak menyimpan kaitan ke mutasinya. Pilihan paling
  // aman adalah penerimaan terakhir SEBELUM tanggal FPB itu — bukan penerimaan
  // terbaru, yang bisa berasal dari PO lain dengan harga berbeda.
  if (!asOf) return null;
  return (
    milik
      .filter((m) => m.date <= asOf)
      .sort((a, b) => (a.date < b.date ? 1 : -1))[0] ?? null
  );
}

function postReturnStock({ returnId, number, date, po, lines, postStock, products, moves, receipts, by, billed, freightRefunded }) {
  if (!po?.warehouseId) return;
  const out = lines
    .map((l) => {
      const item = po.items.find((i) => i.id === l.itemId);
      const product = productOfItem(products, item);
      if (!product?.tracked || !(l.qty > 0)) return null;
      const rc = (receipts ?? []).find((x) => x.id === l.receiptId);
      const asal = sourceReceiptMove(moves, product, po.warehouseId, l.receiptId, rc?.date ?? date);
      // Baris tanpa penerimaan asal sudah ditahan di form; kalau toh lolos,
      // lebih baik tidak membuat mutasi berharga tebakan.
      if (!asal) return null;
      return buildMove({
        date,
        type: 'purchase_return',
        productId: product.id,
        warehouseId: po.warehouseId,
        qty: l.qty,
        unitCost: asal.unitCost,
        sourceType: 'purchase_return',
        sourceId: returnId,
        sourceNo: number,
        createdBy: by,
        costBreakdown: asal.costBreakdown,
        sourceReceiptMoveId: asal.id,
        billed,
        freightRefunded,
      });
    })
    .filter(Boolean);
  if (out.length) postStock({ moves: out });
}

export function ReceiptModal({ opened, onClose, po, pb, editing = null }) {
  // `editing`: FPB/BAPP yang ditolak dan diajukan ulang. Isiannya dibawa dari dokumen lama
  // (qty, tanggal, nomor, berkas) dan qty-nya tidak dihitung sebagai "sudah diterima" di
  // sisa pesanan, supaya bisa dikoreksi tanpa terbentur batasnya sendiri.
  const others = editing ? pb.receipts.filter((x) => x.id !== editing.id) : pb.receipts;
  const prevQty = (id) => editing?.lines.find((l) => l.itemId === id);
  const prevIds = editing ? editing.lines.map((l) => l.itemId) : [];
  const { stockOpnames, warehouses } = useData();
  // O4: gudang yang sedang diopname tidak boleh menerima barang — saldo bukunya
  // sudah dibekukan, jadi penerimaan di tengah hitungan membuat angkanya meleset.
  const beku = frozenMessage(
    stockOpnames,
    po?.warehouseId,
    warehouses.find((w) => w.id === po?.warehouseId)?.name ?? 'Gudang tujuan',
  );
  const [date, setDate] = useState(editing?.date ?? TODAY);
  const [doNo, setDoNo] = useState(editing?.doNumber ?? '');
  const [note, setNote] = useState(editing?.note ?? '');
  const scheduled = scheduleCount(po.term) > 1 || po.items.some((i) => i.unit === 'retensi');
  // Semua qty mulai dari 0 — yang dicatat harus apa yang betul-betul diterima, bukan angka
  // pesanan yang tinggal disetujui. Mengisi penuh otomatis memancing pencatatan asal setuju.
  const [rows, setRows] = useState(() =>
    Object.fromEntries(po.items.map((i) => [i.id, { qty: prevQty(i.id)?.qty ?? 0, rejected: prevQty(i.id)?.rejected ?? 0 }])),
  );
  const [sub, setSub] = useState(false);
  const [file, setFile] = useState(editing?.file ?? '');
  // Error dibuka begitu form disentuh — tombol simpan nonaktif selama belum sah, jadi
  // submit() tidak pernah menyalakan `sub` sendiri.
  const touch = (fn) => (v) => { setSub(true); fn(v); };
  const isJasa = poAllJasa(po);
  const mixed = !isJasa && !poAllBarang(po);
  // SPK bertermin dicatat per termin dengan centang, bukan isian qty: tiap baris jadwal
  // adalah satu pekerjaan yang selesai atau belum, tidak ada "separuh termin".
  const bappMode = isJasa && scheduled;
  // SPK jasa tanpa jadwal termin: pekerjaannya juga tidak dihitung per qty — satu lingkup
  // kerja itu diterima atau ditolak. Mengetik "12 dari 20" di sini meniru FPB barang dan
  // memaksa angka pada sesuatu yang penilaiannya bukan angka.
  const bappPlain = isJasa && !scheduled;
  // Satu centang per lingkup kerja: dicentang berarti diterima. Yang tidak dicentang tidak
  // ikut BAPP ini dan tetap terbuka — sama seperti termin yang belum selesai pada SPK
  // bertermin. Tidak ada kolom "ditolak": menolak berarti belum menerima, dan sisa SPK-nya
  // memang tetap terbuka sampai pekerjaannya diterima.
  const [pickedWork, setPickedWork] = useState(prevIds);
  const accepted = po.items.filter((i) => pickedWork.includes(i.id));
  const acceptedValue = accepted.reduce((n, i) => n + i.qty * i.price, 0);
  const [picked, setPicked] = useState(prevIds);
  const sched = bappMode ? scheduleRows(po, others, TODAY, picked) : [];
  const pickedValue = po.items.filter((i) => picked.includes(i.id)).reduce((n, i) => n + i.qty * i.price, 0);
  const progress = bappMode ? bappProgress(po, others, picked) : null;
  const journalDate = bappMode ? bappJournalDate(po, picked, date) : date;
  const total = bappMode ? picked.length : bappPlain ? accepted.length : po.items.reduce((n, i) => n + (rows[i.id].qty || 0), 0);
  const totalRejected = bappMode || bappPlain ? 0 : po.items.reduce((n, i) => n + (rows[i.id].rejected || 0), 0);
  // Berapa baris yang betul-betul diisi, dan berapa yang belum — penerimaan sebagian itu wajar,
  // tapi harus terlihat supaya tidak ada baris yang terlewat tanpa sadar.
  const rowsFilled = bappMode || bappPlain ? 0 : po.items.filter((i) => (rows[i.id].qty || 0) + (rows[i.id].rejected || 0) > 0).length;
  const sisaSetelah = bappMode || bappPlain
    ? 0
    : po.items.reduce((n, i) => n + Math.max(remainingQty(po, i.id, others) - (rows[i.id].qty || 0) - (rows[i.id].rejected || 0), 0), 0);
  const err = {
    doNo: !doNo.trim() && (isJasa ? 'No. BAPP wajib diisi' : mixed ? 'No. surat jalan / BAPP wajib diisi' : 'No. surat jalan wajib diisi'),
    date: (!date && `Tanggal ${isJasa ? 'BAPP' : 'terima'} wajib diisi`)
      || (date > TODAY && 'Tidak boleh setelah hari ini'),
    qty: total <= 0
      && (bappMode
        ? 'Centang minimal satu termin yang sudah selesai'
        : bappPlain
          ? 'Centang minimal satu pekerjaan yang sudah diterima'
          : 'Isi minimal satu qty diterima'),
    file: isJasa && !file && 'BAPP bertanda tangan wajib diunggah',
    // Jasa tidak membentuk persediaan, jadi BAPP tidak ikut terhalang pembekuan.
    beku: !isJasa && beku,
  };
  const invalid = Object.values(err).some(Boolean);
  const submit = () => {
    setSub(true);
    if (invalid) return;
    const lines = bappMode
      ? po.items.filter((i) => picked.includes(i.id)).map((i) => ({ itemId: i.id, qty: i.qty, rejected: 0 }))
      : bappPlain
      // Dicentang = seluruh lingkupnya diterima.
      ? accepted.map((i) => ({ itemId: i.id, qty: i.qty, rejected: 0 }))
      : po.items
          .map((i) => ({ itemId: i.id, qty: rows[i.id].qty || 0, rejected: rows[i.id].rejected || 0 }))
          .filter((l) => l.qty > 0 || l.rejected > 0);
    const prefix = lines.every((l) => itemKind(po, l.itemId) === 'jasa') ? 'BAPP' : 'FPB';
    if (editing) {
      // Dokumen yang sama diajukan ulang: nomornya tetap, tanda tangan lama dihapus dan
      // approval mulai lagi dari Chief Finance. Riwayatnya tetap utuh di log.
      pb.update('receipts', editing.id, (x) => {
        const rest = { ...x };
        delete rest.rejectNote;
        delete rest.rejectedAt;
        return {
          ...rest,
          date,
          doNumber: doNo,
          journalDate: prefix === 'BAPP' ? journalDate : date,
          file,
          lines,
          note,
          status: 'draf',
          approvals: {},
          log: [...legacyLog(x), logEntry(pb.role, 'ajukan', { note: 'Diajukan ulang' })],
        };
      });
      toast(`${editing.number} diajukan ulang. Approval mulai lagi dari Chief Finance.`);
      onClose();
      return;
    }
    const receiptId = uid('fpb');
    const number = nextNumber(prefix, pb.receipts);
    pb.add('receipts', {
      id: receiptId,
      number,
      poId: po.id,
      vendorId: po.vendorId,
      date,
      doNumber: doNo,
      kind: prefix === 'BAPP' ? 'jasa' : 'barang',
      // FPB dan BAPP sama-sama perlu approval Chief Finance lalu Building Manager sebelum
      // bisa difaktur dan membentuk jurnal.
      status: 'draf',
      createdBy: personLabel(pb.role),
      // Tanggal pengakuan beban. Berbeda dari tanggal dokumen pada termin berkala: bebannya
      // milik periode yang di-BAPP, bukan hari dokumennya diketik.
      journalDate: prefix === 'BAPP' ? journalDate : date,
      warehouseId: po.warehouseId ?? null,
      file,
      lines,
      note,
      log: [logEntry(pb.role, 'ajukan', { note: 'Dicatat' })],
    });
    // Stok belum bergerak di sini: FPB masih menunggu approval. Mutasi masuknya dicatat
    // saat approval terakhir dibubuhkan (useApproveReceipt), bersamaan dengan jurnalnya,
    // supaya kartu stok dan buku besar tidak pernah berbeda.
    toast(
      `${prefix} dicatat. Menunggu approval Chief Finance lalu Building Manager sebelum bisa difaktur.`,
    );
    onClose();
  };
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={760}
      icon={Truck}
      title={editing ? `Ajukan ulang ${editing.number}` : isJasa ? 'Catat BAPP' : mixed ? 'Catat penerimaan (FPB / BAPP)' : 'Catat penerimaan barang (FPB)'}
      subtitle={`${po.number} · ${pb.vendorsById[po.vendorId]?.name}`}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button radius="md" disabled={invalid} onClick={submit}>
            {editing ? 'Ajukan ulang' : `Simpan ${isJasa ? 'BAPP' : mixed ? 'penerimaan' : 'FPB'}`}
          </Button>
        </>
      }
    >
      {editing?.rejectNote && (
        <Callout tone="stop" title="Alasan ditolak">
          {editing.rejectNote.replace(/[.\s]*$/, '')}. Isian di bawah dibawa dari pengajuan sebelumnya; perbaiki yang perlu lalu ajukan ulang.
        </Callout>
      )}
      {dpBlocks(dpState(po, pb.calc)) && (
        <Callout tone="warn" title={DP_STATE[dpState(po, pb.calc).state].label}>
          {dpBlockReason(dpState(po, pb.calc))}. Penerimaan tetap bisa disimpan — barang yang sudah
          datang tetap dicatat — tapi faktur pelunasannya baru bisa dibuat setelah uang muka beres.
        </Callout>
      )}
      {err.beku && (
        <Callout tone="warn" title="Gudang sedang diopname">
          {err.beku}. Penerimaan ke gudang ini ditahan sampai opname-nya diposting atau
          dibatalkan, supaya saldo buku yang dibekukan tidak bergeser di tengah hitungan.
        </Callout>
      )}
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput label={isJasa ? 'No. BAPP' : mixed ? 'No. surat jalan / BAPP' : 'No. surat jalan'} placeholder={isJasa ? 'Contoh: BAPP/2026/11/0007' : 'Contoh: SJ-20261104-01'} withAsterisk size="sm" radius="md" value={doNo} error={sub && err.doNo} onChange={(e) => { setSub(true); setDoNo(e.currentTarget.value); }} />
        <DateField
          label={isJasa ? 'Tanggal BAPP' : 'Tanggal terima'}
          withAsterisk
          size="sm"
          radius="md"
          max={TODAY}
          value={date}
          error={sub && err.date}
          onChange={(e) => { setSub(true); setDate(e.currentTarget.value); }}
        />
      </SimpleGrid>
      {bappMode ? (
        <>
          {/* Satu termin = satu pekerjaan: selesai atau belum, jadi dicentang, bukan diisi qty. */}
          <Box style={tableFrame}>
            {sched.map(({ item: i, received, lockedUntil, blockedByOrder }, idx) => {
              const checked = picked.includes(i.id);
              const disabled = received || !!lockedUntil || (blockedByOrder && !checked);
              const sub2 = i.periodFrom
                ? rangeLabel({ from: i.periodFrom, to: i.periodTo })
                : i.unit === 'retensi'
                  ? 'ditagih setelah masa pemeliharaan'
                  : `${i.pct ?? 0}% dari nilai`;
              return (
                <Group
                  key={i.id}
                  justify="space-between"
                  wrap="nowrap"
                  px="md"
                  py="sm"
                  style={{ borderTop: idx ? '1px solid var(--mantine-color-gray-2)' : undefined, background: checked ? 'var(--mantine-color-primary-0)' : undefined }}
                >
                  <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
                    <Checkbox
                      size="sm"
                      checked={checked}
                      disabled={disabled}
                      aria-label={i.desc}
                      onChange={(e) => {
                        const on = e.currentTarget.checked;
                        setPicked((l) => {
                          if (on) return [...l, i.id];
                          // Lepas centang ini beserta termin sesudahnya: tanpa itu bisa
                          // tersisa termin 4 tercentang sementara termin 3 tidak.
                          const after = po.items.slice(po.items.findIndex((x) => x.id === i.id)).map((x) => x.id);
                          return l.filter((x) => !after.includes(x));
                        });
                      }}
                    />
                    <Box style={{ minWidth: 0 }}>
                      <Text fz="sm" fw={600} c={disabled && !received ? 'slate.5' : 'slate.9'}>{i.desc}</Text>
                      <Group gap={6} wrap="nowrap">
                        <Text fz={11} c="slate.6">{sub2}</Text>
                        {lockedUntil && (
                          <Text fz={11} c="slate.5">· bisa dicatat mulai {formatDate(lockedUntil)}</Text>
                        )}
                      </Group>
                    </Box>
                  </Group>
                  {received ? (
                    <Badge size="sm" radius="sm" variant="light" color="green" fw={700} tt="none">Diterima</Badge>
                  ) : (
                    <Text fz="sm" fw={700} c={disabled ? 'slate.5' : 'slate.9'} style={{ whiteSpace: 'nowrap' }}>{rupiah(i.qty * i.price)}</Text>
                  )}
                </Group>
              );
            })}
          </Box>
          <Text fz="xs" c="slate.6">
            {sched.some((r) => r.lockedUntil)
              ? 'Termin berkala baru bisa dicatat setelah periodenya berakhir.'
              : 'Tidak terkunci tanggal. Boleh pilih lebih dari satu, asal berurutan.'}
          </Text>
          <FileField label="Unggah BAPP bertanda tangan" withAsterisk value={file} error={sub && err.file} onChange={touch(setFile)} />
          {picked.length > 0 && (
            <Box style={tableFrame} p="md">
              <Text fz={11} fw={700} c="slate.6" tt="uppercase" style={{ letterSpacing: 0.5 }} mb={6}>Hasil</Text>
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing={6}>
                <Field label="Nilai dicatat">{rupiah(pickedValue)}</Field>
                <Field label="Progres pesanan">
                  {progress.periodic ? `${progress.done} dari ${progress.total} periode` : `${progress.pct}%`}
                </Field>
                <Field label="Sisa pesanan">{progress.remaining > 0 ? rupiah(progress.remaining) : `${rupiah(0)} · selesai`}</Field>
                <Field label="Tanggal jurnal">
                  {formatDate(journalDate)}
                  <Text fz={11} c="slate.6" component="span"> · {journalDate === date ? 'tanggal BAPP' : 'akhir periode'}</Text>
                </Field>
              </SimpleGrid>
            </Box>
          )}
        </>
      ) : bappPlain ? (
        <>
          {/* Satu lingkup kerja = satu centang: diterima atau belum. Bentuknya sengaja sama
              dengan BAPP bertermin, karena pertanyaannya memang sama. */}
          <Box style={tableFrame}>
            {po.items.map((i, idx) => {
              const selesai = remainingQty(po, i.id, others) === 0;
              const checked = pickedWork.includes(i.id);
              return (
                <Group
                  key={i.id}
                  justify="space-between"
                  wrap="nowrap"
                  gap="md"
                  px="md"
                  py="sm"
                  style={{
                    borderTop: idx ? '1px solid var(--mantine-color-gray-2)' : undefined,
                    background: checked ? 'var(--mantine-color-primary-0)' : undefined,
                  }}
                >
                  <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
                    <Checkbox
                      size="sm"
                      checked={checked}
                      disabled={selesai}
                      aria-label={i.desc}
                      onChange={(e) => {
                        setSub(true);
                        const on = e.currentTarget.checked;
                        setPickedWork((l) => (on ? [...l, i.id] : l.filter((x) => x !== i.id)));
                      }}
                    />
                    <Box style={{ minWidth: 0 }}>
                      <Text fz="sm" fw={600} c={selesai ? 'slate.5' : 'slate.9'}>{i.desc}</Text>
                      <Text fz={11} c="slate.6">
                        {i.qty} {i.unit}
                        {i.spec ? ` · ${i.spec}` : ''}
                      </Text>
                    </Box>
                  </Group>
                  {selesai ? (
                    <Badge size="sm" radius="sm" variant="light" color="green" fw={700} tt="none" style={{ flexShrink: 0 }}>Sudah di-BAPP</Badge>
                  ) : (
                    <Text fz="sm" fw={700} c="slate.9" style={{ whiteSpace: 'nowrap' }}>{rupiah(i.qty * i.price)}</Text>
                  )}
                </Group>
              );
            })}
          </Box>
          <Text fz="xs" c="slate.6">
            Pekerjaan yang belum dipilih tidak ikut BAPP ini dan tetap terbuka untuk BAPP berikutnya.
          </Text>
          <FileField label="Unggah BAPP bertanda tangan" withAsterisk value={file} error={sub && err.file} onChange={touch(setFile)} />
          {accepted.length > 0 && (
            <Box style={tableFrame} p="md">
              <Text fz={11} fw={700} c="slate.6" tt="uppercase" style={{ letterSpacing: 0.5 }} mb={6}>Hasil</Text>
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing={6}>
                <Field label="Diterima">{accepted.length} dari {po.items.length} pekerjaan</Field>
                <Field label="Nilai dicatat">{rupiah(acceptedValue)}</Field>
              </SimpleGrid>
            </Box>
          )}
        </>
      ) : (
      <Box style={tableFrame}>
        <Table verticalSpacing="xs" horizontalSpacing="sm" miw={620} styles={th}>
          <Table.Thead bg="slate.0">
            <Table.Tr>
              <Table.Th>Item</Table.Th>
              <Table.Th ta="right">Dipesan</Table.Th>
              <Table.Th ta="right">Sisa setelah ini</Table.Th>
              <Table.Th w={130}>{isJasa ? 'Progres diterima' : 'Qty diterima'}</Table.Th>
              <Table.Th w={110}>Ditolak</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {po.items.map((i) => {
              const rem = remainingQty(po, i.id, others);
              // Diterima + ditolak tidak boleh melebihi sisa pesanan: tiap kolom dibatasi sisa dikurangi kolom satunya.
              // Kolom Sisa ikut berkurang saat diketik, dan kolom yang jatahnya habis dimatikan sampai kolom lain dikurangi.
              const row = rows[i.id];
              const maxQty = Math.max(rem - (row.rejected || 0), 0);
              const maxRejected = Math.max(rem - (row.qty || 0), 0);
              const sisa = Math.max(rem - (row.qty || 0) - (row.rejected || 0), 0);
              const setCell = (key, v, cap) => {
                setSub(true);
                setRows((r) => ({ ...r, [i.id]: { ...r[i.id], [key]: Math.min(Math.max(Number(v) || 0, 0), cap) } }));
              };
              return (
                <Table.Tr key={i.id}>
                  <Table.Td fz="sm" fw={600}>
                    {i.desc}
                    {mixed && <Badge size="xs" radius="sm" variant="light" color={i.kind === 'jasa' ? 'grape' : 'slate'} ml={6} tt="none">{i.kind === 'jasa' ? 'Jasa' : 'Barang'}</Badge>}
                  </Table.Td>
                  <Table.Td ta="right" fz="sm">{i.qty} {i.unit}</Table.Td>
                  <Table.Td ta="right" fz="sm" fw={sisa === 0 ? 700 : 400} c={sisa === 0 ? 'green.8' : undefined}>{sisa} {i.unit}</Table.Td>
                  <Table.Td>
                    <NumberField size="xs" radius="md" min={0} max={maxQty} clampBehavior="strict" disabled={rem === 0 || maxQty === 0} value={row.qty} onChange={(v) => setCell('qty', v, maxQty)} />
                  </Table.Td>
                  <Table.Td>
                    <NumberField size="xs" radius="md" min={0} max={maxRejected} clampBehavior="strict" disabled={rem === 0 || maxRejected === 0} value={row.rejected} onChange={(v) => setCell('rejected', v, maxRejected)} />
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Box>
      )}
      {sub && err.qty && <Text fz="xs" c="red.7">{err.qty}</Text>}
      {!bappMode && !bappPlain && total + totalRejected > 0 && (
        <Box style={tableFrame} p="md">
          <Text fz={11} fw={700} c="slate.6" tt="uppercase" style={{ letterSpacing: 0.5 }} mb={6}>Ringkasan</Text>
          <SimpleGrid cols={{ base: 2, xs: 4 }} spacing={6}>
            <Field label="Total diterima">{total}</Field>
            <Field label="Total ditolak">
              <Text fz="sm" fw={600} c={totalRejected ? 'red.7' : undefined} component="span">{totalRejected}</Text>
            </Field>
            <Field label="Baris diisi">{rowsFilled} dari {po.items.length}</Field>
            <Field label="Sisa pesanan">
              <Text fz="sm" fw={600} c={sisaSetelah === 0 ? 'green.8' : undefined} component="span">
                {sisaSetelah === 0 ? 'Tidak ada · selesai' : sisaSetelah}
              </Text>
            </Field>
          </SimpleGrid>
        </Box>
      )}
      {!bappMode && !bappPlain && (
        <FileField
          label={isJasa ? 'Unggah BAPP bertanda tangan' : mixed ? 'Unggah surat jalan / BAPP (opsional)' : 'Unggah surat jalan (opsional)'}
          withAsterisk={isJasa}
          value={file}
          error={sub && err.file}
          onChange={touch(setFile)}
        />
      )}
      <Textarea label={isJasa ? 'Catatan pemeriksaan' : 'Catatan kondisi'} placeholder={isJasa ? 'Contoh: Pekerjaan sesuai lingkup, tidak ada temuan' : 'Contoh: Dus penyok, isi dalam kondisi baik'} size="sm" radius="md" autosize minRows={2} value={note} onChange={(e) => setNote(e.currentTarget.value)} />
      {!bappMode && !bappPlain && (
        <Callout>
          Diterima dan ditolak dijumlah tidak boleh melebihi sisa pesanan. Qty ditolak tidak dihitung sebagai diterima,
          jadi sisa PO tetap terbuka. Tidak perlu dokumen retur bila faktur belum dibuat.
        </Callout>
      )}
    </FormModal>
  );
}

// --- Pembayaran ke vendor ----------------------------------------------------------------------

// Strip "Dibayarkan ke": dipakai PV maupun modal pembayaran.
// "Atas nama" menempel di bawah nomor rekening — itu satu kesatuan saat mengetik transfer,
// bukan keterangan terpisah. Subtotal jadi kaki kotaknya, bukan baris lepas di bawahnya.
function PayeeStrip({ vendor, subtotalLabel, subtotal }) {
  const b = bankOf(vendor);
  const cells = [
    ['Penerima', vendor?.name, null],
    ['Bank', b?.bank, b?.branch],
    ['Nomor rekening', b?.number, b?.holder && b.holder !== vendor?.name ? `a.n. ${b.holder}` : null],
  ];
  return (
    <Box style={tableFrame}>
      <Box px="md" py={8} bg="slate.0" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
        <Text fz={11} fw={700} c="slate.6" tt="uppercase" style={{ letterSpacing: 0.4 }}>Dibayarkan ke</Text>
      </Box>
      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing={0}>
        {cells.map(([k, v, sub], i) => (
          <Box key={k} px="md" py={9} style={{ minWidth: 0, borderLeft: i ? '1px solid var(--mantine-color-gray-2)' : undefined }}>
            <Text fz={11} c="slate.6">{k}</Text>
            <Text fz="sm" fw={700} c="slate.9" truncate>{v || '\u2014'}</Text>
            {sub && <Text fz={11} c="slate.6" truncate>{sub}</Text>}
          </Box>
        ))}
      </SimpleGrid>
      {subtotal != null && (
        <Group
          justify="space-between"
          px="md"
          py={9}
          bg="slate.0"
          style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}
        >
          <Text fz="xs" c="slate.6">{subtotalLabel}</Text>
          <Text fz="sm" fw={700} c="slate.9">{rupiah(subtotal)}</Text>
        </Group>
      )}
    </Box>
  );
}

// --- Buat dan ajukan PV dari PR yang sudah disetujui --------------------------------------------
// Finance membuat perintah bayar, Chief Finance dan Building Manager menyetujui, lalu Finance
// menerbitkannya. Kas baru keluar setelah pembayaran PV terbit dicatat.
export function VoucherModal({ opened, onClose, pr, pb, onSaved }) {
  // Satu PR boleh mencakup faktur dari beberapa vendor, tapi satu transfer hanya bisa ke satu
  // rekening — jadi PV diterbitkan per vendor, masing-masing sebesar bagian vendor itu.
  const vendorIds = pr.vendorIds?.length ? pr.vendorIds : [pr.vendorId];
  const activeVendorIds = new Set(pb.vouchers.filter((v) => v.prIds?.includes(pr.id) && pvStatus(v) !== 'ditolak').map((v) => v.vendorId));
  const vendors = vendorIds.filter((id) => !activeVendorIds.has(id)).map((id) => pb.vendorsById[id]).filter(Boolean);
  const bagian = (vid) => (vendorIds.length === 1
    ? pr.amount
    : (pr.invoiceIds ?? [])
      .map((id) => pb.invoicesById[id])
      .filter((i) => i?.vendorId === vid)
      .reduce((n, i) => n + (pr.alloc?.[i.id] ?? 0), 0));
  const prSource = SOURCE_ACCOUNTS.find((x) => x.account === pr.sourceAccount || x.label === pr.source);
  const [date, setDate] = useState(TODAY);
  const [legacySource, setLegacySource] = useState(null);
  const source = prSource?.label ?? legacySource;
  const [note, setNote] = useState('');
  const [sub, setSub] = useState(false);
  const err = {
    date: (!date && 'Tanggal pengajuan wajib diisi') || (date > TODAY && 'Tidak boleh setelah hari ini'),
    vendors: !vendors.length && 'Semua penerima sudah memiliki PV aktif',
    source: !source && 'Pilih rekening sumber untuk Payment Request lama ini',
    bank: vendors.some((v) => !bankOf(v)?.number) && `Rekening ${vendors.filter((v) => !bankOf(v)?.number).map((v) => v.name).join(', ')} belum diisi di data kontak`,
  };
  const invalid = Object.values(err).some(Boolean);
  const submit = () => {
    setSub(true);
    if (invalid || !['disetujui', 'diproses'].includes(pr.status)) return;
    let list = pb.vouchers;
    const dibuat = [];
    vendors.forEach((v) => {
      const doc = {
        id: uid('pv'),
        number: nextNumber('PV', list),
        prIds: [pr.id],
        ...(pr.kind === 'refund' ? { refundReturnId: pr.refundReturnId } : {}),
        vendorId: v.id,
        date,
        scheduledPayDate: pr.scheduledPayDate || null,
        amount: bagian(v.id),
        source,
        sourceAccount: prSource?.account ?? SOURCE_ACCOUNTS.find((x) => x.label === source)?.account,
        note,
        status: 'diajukan',
        createdBy: personLabel(pb.role),
        submittedAt: date,
        log: [logEntry(pb.role, 'ajukan')],
        // Diisi saat pembayaran dicatat, bukan sekarang.
        payRef: '',
        proofs: [],
      };
      list = [doc, ...list];
      pb.add('vouchers', doc);
      dibuat.push(doc);
    });
    pb.update('prs', pr.id, (d) => ({ ...d, status: 'diproses', voucherId: dibuat[0].id, voucherIds: [...new Set([...(d.voucherIds ?? []), ...dibuat.map((x) => x.id)])] }));
    toast(dibuat.length > 1
      ? `${dibuat.length} Payment Voucher diajukan untuk approval, satu per penerima. Menampilkan ${dibuat[0].number}.`
      : 'Payment Voucher diajukan. Menunggu Chief Finance, lalu Building Manager.');
    onClose();
    // Langsung ke detail PV yang baru diajukan; bila beberapa vendor, ke PV pertama
    // (PV lainnya tertaut dari detail PR dan daftar PV).
    onSaved?.(dibuat[0].id);
  };
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={620}
      icon={CurrencyCircleDollar}
      title={vendors.length > 1 ? `Buat ${vendors.length} Payment Voucher` : 'Buat Payment Voucher'}
      subtitle={vendors.length > 1 ? `${pr.number} · ${vendors.length} penerima` : `${pr.number} · ${vendors[0]?.name ?? 'Penerima belum ditemukan'}`}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button radius="md" disabled={invalid} onClick={submit}>Buat & ajukan {vendors.length > 1 ? `${vendors.length} PV` : 'PV'}</Button>
        </>
      }
    >
      <Box style={tableFrame}>
        <Group justify="space-between" align="center" gap="sm" wrap="wrap" px="md" py="md">
          <Box>
            <Text fz="xs" c="slate.6">Total perintah bayar</Text>
            <Text fz="xs" c="slate.7">{pr.kind === 'refund' ? 'Refund kredit pelanggan' : pr.kind === 'dp' ? 'Uang muka / CBD' : 'Pelunasan faktur'}</Text>
          </Box>
          <Text fz={22} fw={700} c="slate.9" style={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>{rupiah(pr.amount)}</Text>
        </Group>
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={1} bg="gray.2" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
          <Box px="md" py="sm" bg="slate.0">
            <Text fz="xs" c="slate.6">Dibayarkan dari</Text>
            <Text fz="sm" fw={700} c="slate.9" style={{ overflowWrap: 'anywhere' }}>{source ?? 'Belum ditentukan'}</Text>
            <Text fz="xs" c="slate.6">
              {prSource ? `Mengikuti ${pr.number}.` : 'PR lama belum mencatat rekening sumber.'}
            </Text>
          </Box>
          <Box px="md" py="sm" bg="slate.0">
            <Text fz="xs" c="slate.6">Jadwal pembayaran</Text>
            <Text fz="sm" fw={700} c="slate.9">
              {pr.scheduledPayDate ? formatDate(pr.scheduledPayDate) : 'Belum dicatat'}
            </Text>
          </Box>
        </SimpleGrid>
      </Box>

      {vendors.map((v) => (
        <PayeeStrip key={v.id} vendor={v} subtotalLabel="PV untuk penerima ini" subtotal={vendors.length > 1 ? bagian(v.id) : null} />
      ))}
      {vendors.length > 1 && (
        <Text fz="xs" c="slate.6">
          Setiap rekening tujuan mendapat PV sendiri. Biaya admin diisi saat pembayaran masing-masing PV dicatat.
        </Text>
      )}

      <Box maw={280}>
        <DateField label="Tanggal pengajuan PV" withAsterisk size="sm" radius="md" max={TODAY} value={date} error={sub && err.date} onChange={(e) => { setSub(true); setDate(e.currentTarget.value); }} />
      </Box>
      {!prSource && (
        <Select
          label="Rekening sumber PR lama"
          description="Pilih rekening agar PV lama dapat diajukan dan dijurnal ke akun yang benar."
          withAsterisk
          size="sm"
          radius="md"
          placeholder="Pilih rekening sumber"
          data={SOURCE_ACCOUNTS.map((x) => x.label)}
          value={legacySource}
          error={sub && err.source}
          onChange={setLegacySource}
        />
      )}

      <Textarea label="Catatan" placeholder="Opsional. Contoh: dibayar setelah konfirmasi vendor." size="sm" radius="md" autosize minRows={2} value={note} onChange={(e) => setNote(e.currentTarget.value)} />

      {err.bank && <Callout tone="stop">{err.bank}</Callout>}
      <Callout>
        PV menunggu approval Chief Finance dan Building Manager sebelum dapat diterbitkan. Saldo kas baru berkurang setelah pembayaran dicatat.
      </Callout>
    </FormModal>
  );
}

// --- Faktur uang muka (DP / CBD) ---------------------------------------------------------------
// Uang muka tidak lagi langsung diajukan lewat Payment Request: vendor menagihnya dulu
// dengan invoice uang muka, dicatat di sini sebagai faktur, baru PR dan PV menyusul —
// rantainya sama dengan pelunasan. Jurnalnya: Dr Uang Muka Pembelian / Cr Hutang Usaha.
export function DpInvoiceModal({ opened, onClose, po, pb, onSaved }) {
  const vendor = pb.vendorsById[po?.vendorId];
  // Faktur uang muka memisah DPP dan PPN-nya (faktur pajak uang muka), seperti invoice vendor.
  const base = po ? poDpDpp(po) : 0;
  const rate = po ? poPpnRate(po) : 0;
  const [vendorNo, setVendorNo] = useState('');
  const [taxNo, setTaxNo] = useState('');
  const [date, setDate] = useState(TODAY);
  const [dueDate, setDueDate] = useState(TODAY);
  const [amount, setAmount] = useState(base);
  const [invFile, setInvFile] = useState('');
  const [taxFile, setTaxFile] = useState('');
  const [note, setNote] = useState('');
  // PPh manual hanya untuk pesanan lama yang belum memakai pajak per item.
  const [pphPct, setPphPct] = useState(po ? poPphPct(po) : 0);
  const [sub, setSub] = useState(false);
  if (!po) return null;
  const sudah = dpInvoiceOf(po.id, pb.invoices);
  const pct = advancePct(po.term);
  const label = pct >= 100 ? 'Bayar penuh di muka' : `Uang muka ${pct}%`;
  const dpTemplate = { kind: 'dp', desc: `${label} atas ${poDocLabel(po)} ${po.number}`, unit: 'ls', qty: 1, price: amount, ppnRate: rate };
  const hasItemTaxes = po.items.some(i => i.taxDetails);
  const dpLines = hasItemTaxes ? allocateTaxLines(po.items, amount, dpTemplate) : [dpTemplate];
  const taxes = hasItemTaxes ? amountTaxes(dpLines) : null;
  const ppn = taxes?.added ?? Math.round(amount * rate);
  const pph = taxes?.deducted ?? Math.round(amount * (pphPct || 0) / 100);
  const err = {
    vendorNo: !vendorNo.trim() && 'No. invoice vendor wajib diisi',
    date: (!date && 'Tanggal faktur wajib diisi') || (date > TODAY && 'Tidak boleh setelah hari ini'),
    dueDate: (!dueDate && 'Jatuh tempo wajib diisi') || (dueDate < date && 'Tidak boleh sebelum tanggal faktur'),
    amount: !(amount > 0) && 'Nilai uang muka wajib diisi',
    invFile: !invFile && 'Unggah invoice uang muka dari vendor',
    sudah: sudah && `Pesanan ini sudah punya faktur uang muka ${sudah.number}`,
  };
  const invalid = Object.values(err).some(Boolean);
  const submit = () => {
    setSub(true);
    if (invalid) return;
    const doc = {
      id: uid('fkt'),
      number: nextNumber('FKT', pb.invoices),
      type: 'dp',
      vendorNo: vendorNo.trim(),
      taxNo: taxNo.trim(),
      poId: po.id,
      vendorId: po.vendorId,
      date,
      dueDate,
      // DPP uang muka + tarif PPN pesanan: PPN-nya diakui di sini, dan faktur termin nanti
      // hanya menghitung PPN atas (nilai termin - potongan DP).
      lines: dpLines,
      pphPct: pphPct || 0,
      files: [invFile, taxFile].filter(Boolean),
      note,
      createdBy: personLabel(pb.role),
    };
    pb.add('invoices', doc);
    toast('Faktur uang muka dicatat. Hutang ke vendor tercatat, tinggal diajukan Payment Request.');
    onClose();
    onSaved?.(doc.id);
  };
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={620}
      icon={FileText}
      title="Catat faktur uang muka"
      subtitle={`${po.number} · ${vendor?.name ?? ''}`}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button radius="md" onClick={submit}>Simpan faktur</Button>
        </>
      }
    >
      <Group
        justify="space-between"
        px="md"
        py="sm"
        bg="primary.0"
        style={{ border: '1px solid var(--mantine-color-primary-1)', borderRadius: 'var(--mantine-radius-md)' }}
      >
        <Box>
          <Text fz={11} fw={600} c="primary.9">{label} menurut termin</Text>
          <Text fz={11} c="slate.6">{termText(po.term)} · DPP {poDocLabel(po)} {rupiah(poSubtotal(po))}</Text>
          {taxes ? taxes.rows.map(t => <Text key={taxLabel(t)} fz={11} c="slate.6">{taxLabel(t)} · {rupiah(t.amount)}</Text>) : <Text fz={11} c="slate.6">DPP {rupiah(amount)} + PPN {rupiah(ppn)}{pph ? ` − PPh ${rupiah(pph)}` : ''}</Text>}
        </Box>
        <Box ta="right">
          <Text fz={11} c="slate.6">Dibayar ke vendor</Text>
          <Text fz={22} fw={700} c="primary.9">{rupiah(amount + ppn - pph)}</Text>
        </Box>
      </Group>

      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput label="No. invoice vendor" withAsterisk size="sm" radius="md" placeholder="Contoh: INV-DP-0012" value={vendorNo} error={sub && err.vendorNo} onChange={(e) => setVendorNo(e.currentTarget.value)} />
        <NumberField
          label="Nilai uang muka (DPP)"
          withAsterisk
          money
          size="sm"
          radius="md"
          prefix="Rp "
          value={amount}
          error={sub && err.amount}
          description={amount !== base ? `Berbeda dari termin (${rupiah(base)})` : undefined}
          onChange={(v) => setAmount(Number(v) || 0)}
        />
        {!hasItemTaxes && <NumberField label="Potongan PPh" suffix=" %" size="sm" radius="md" min={0} max={100} decimalScale={2} value={pphPct} onChange={(v) => setPphPct(Number(v) || 0)} />}
        <DateField label="Tanggal faktur" withAsterisk size="sm" radius="md" max={TODAY} value={date} error={sub && err.date} onChange={(e) => setDate(e.currentTarget.value)} />
        <DateField label="Jatuh tempo" withAsterisk size="sm" radius="md" min={date} value={dueDate} error={sub && err.dueDate} onChange={(e) => setDueDate(e.currentTarget.value)} />
        <TextInput label="No. faktur pajak (opsional)" placeholder="Contoh: 04002600123456789" size="sm" radius="md" value={taxNo} onChange={(e) => setTaxNo(e.currentTarget.value)} />
      </SimpleGrid>

      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <FileField label="Invoice uang muka" withAsterisk value={invFile} error={sub && err.invFile} onChange={setInvFile} />
        <FileField label="Faktur pajak uang muka (opsional)" value={taxFile} onChange={setTaxFile} />
      </SimpleGrid>

      <Textarea label="Catatan" placeholder="Opsional" size="sm" radius="md" autosize minRows={2} value={note} onChange={(e) => setNote(e.currentTarget.value)} />

      {sub && err.sudah && <Text fz="xs" c="red.7">{err.sudah}</Text>}
      <Callout>
        Jurnalnya: Uang Muka Pembelian dan PPN Masukan (debit), Hutang PPh dan Hutang Lainnya (kredit).
        Kas baru berkurang saat PV-nya dibayar. DPP uang muka ini dipotong proporsional di setiap faktur
        berikutnya, dan PPN faktur itu hanya atas nilai setelah potongan.
      </Callout>
    </FormModal>
  );
}

// --- Pelepasan retensi ------------------------------------------------------------------------
// Setelah masa pemeliharaan selesai (BAST akhir), saldo Hutang Retensi satu SPK dicairkan ke Hutang
// Usaha. Bukan faktur baru: PPN-nya sudah ikut di faktur termin. Yang dipotong di sini hanya
// PPh atas porsi retensi, karena PPh dipotong saat uangnya dibayar.
export function RetentionReleaseModal({ opened, onClose, po, pb, onSaved }) {
  const vendor = pb.vendorsById[po?.vendorId];
  const r = po ? poRetention(po, pb.invoices) : null;
  // Tarif PPh mengikuti faktur termin pesanan ini (PPh 4(2) jasa konstruksi, PPh 23, dst).
  const termPph = r?.bills.map((i) => i.pphPct).filter((x) => x > 0).at(-1) ?? 0;
  const [date, setDate] = useState(TODAY);
  const [bastNo, setBastNo] = useState('');
  const [file, setFile] = useState('');
  const [pphPct, setPphPct] = useState(termPph);
  const [note, setNote] = useState('');
  const [sub, setSub] = useState(false);
  if (!po || !r) return null;
  const amount = r.balance;
  const hasItemTaxes = r.bills.some(b => b.lines.some(l => l.taxDetails));
  // Yang dilepas sekarang hanya sisa retensi (r.balance). Sisa itu dibagi ke faktur termin
  // sesuai porsi retensinya, supaya PPh pelepasan kedua tidak dihitung lagi atas retensi
  // yang sudah dilepas sebelumnya.
  const releaseLines = hasItemTaxes ? (() => {
    const held = r.bills.map(b => invTotals(b, pb.calc).retensi);
    const total = held.reduce((n, x) => n + x, 0);
    let cumulative = 0;
    let allocated = 0;
    return r.bills.flatMap((b, index) => {
      cumulative += held[index];
      const upTo = index === r.bills.length - 1 ? amount : total ? Math.round((amount * cumulative) / total) : 0;
      const portion = upTo - allocated;
      allocated = upTo;
      if (!(portion > 0)) return [];
      const lines = b.lines.filter(l => (l.poId ?? b.poId) === po.id);
      return allocateTaxLines(lines, portion, { kind: 'retensi' }, 'deduct');
    });
  })() : [];
  const releaseTaxRows = hasItemTaxes ? amountTaxes(releaseLines).rows : null;
  const pph = releaseTaxRows?.reduce((n, t) => n + t.amount, 0) ?? Math.round((amount * (pphPct || 0)) / 100);
  const belumSelesai = KUNCI_PERIODE && r.maintenanceEnd && date < r.maintenanceEnd;
  const err = {
    amount: !(amount > 0) && 'Tidak ada retensi yang tertahan',
    billed: !r.billedAll && 'Semua termin harus sudah difaktur dulu',
    bastNo: !bastNo.trim() && `No. ${retentionDocName(po)} wajib diisi`,
    date: (!date && 'Tanggal wajib diisi') || (date > TODAY && 'Tidak boleh setelah hari ini')
      || (belumSelesai && `Masa pemeliharaan baru selesai ${formatDate(r.maintenanceEnd)}`),
    file: !file && `Unggah ${retentionDocName(po)} bertanda tangan`,
  };
  const invalid = Object.values(err).some(Boolean);
  const submit = () => {
    setSub(true);
    if (invalid) return;
    const doc = {
      id: uid('ret'),
      number: nextNumber('RET', pb.invoices),
      type: 'retensi',
      poId: po.id,
      vendorId: po.vendorId,
      date,
      dueDate: addDays(date, dueDaysOf(po.term)),
      bastNo: bastNo.trim(),
      maintenanceEnd: r.maintenanceEnd,
      taxRows: releaseTaxRows,
      amount,
      pphPct: pphPct || 0,
      // Faktur termin asal retensinya, untuk ditelusuri dari dokumen pelepasan.
      sources: r.bills.map((i) => ({ invoiceId: i.id, amount: invTotals(i, pb.calc).retensi })).filter((x) => x.amount > 0),
      lines: [],
      files: [file],
      note,
      createdBy: personLabel(pb.role),
    };
    pb.add('invoices', doc);
    toast(`Retensi ${rupiah(amount)} dilepas. Tinggal diajukan Payment Request.`);
    onClose();
    onSaved?.(doc.id);
  };
  const row = (label, value, c) => (
    <Group justify="space-between" wrap="nowrap">
      <Text fz="xs" c="slate.7">{label}</Text>
      <Text fz="xs" fw={700} c={c}>{value}</Text>
    </Group>
  );
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={620}
      icon={FileText}
      title="Lepas retensi"
      subtitle={`${po.number} · ${vendor?.name ?? ''}`}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button radius="md" disabled={sub && invalid} onClick={submit}>Lepas retensi</Button>
        </>
      }
    >
      <Box p="md" style={{ border: '1px solid var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)' }}>
        <Stack gap={6}>
          {row(`Retensi ${r.pct}% ditahan dari ${r.bills.length} faktur termin`, rupiah(r.held))}
          {r.released > 0 && row('Sudah dilepas sebelumnya', `-${rupiah(r.released)}`, 'red.7')}
          {row('PPN', 'Sudah ikut di faktur termin', 'slate.6')}
          {releaseTaxRows ? releaseTaxRows.map(t => row(taxLabel(t), '−' + rupiah(t.amount), 'red.7')) : row(`PPh ${pphPct || 0}% atas retensi`, `-${rupiah(pph)}`, 'red.7')}
          <Divider />
          {row('Dibayar ke vendor', rupiah(amount - pph), 'primary.9')}
        </Stack>
      </Box>
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput label={`No. ${retentionDocName(po)}`} description={poAllJasa(po) ? 'Serah terima akhir (BAST II / FHO)' : 'Bukti garansi selesai tanpa cacat'} withAsterisk size="sm" radius="md" placeholder={poAllJasa(po) ? 'Contoh: BAST2-0012' : 'Contoh: BA-GARANSI-0012'} value={bastNo} error={sub && err.bastNo} onChange={(e) => setBastNo(e.currentTarget.value)} />
        <DateField
          label="Tanggal pelepasan"
          withAsterisk
          size="sm"
          radius="md"
          max={TODAY}
          value={date}
          error={sub && err.date}
          description={r.maintenanceEnd ? `Masa pemeliharaan ${r.months} bulan selesai ${formatDate(r.maintenanceEnd)}` : undefined}
          onChange={(e) => setDate(e.currentTarget.value)}
        />
        {!hasItemTaxes && <NumberField label="Potongan PPh" suffix=" %" size="sm" radius="md" min={0} max={100} decimalScale={2} value={pphPct} onChange={(v) => setPphPct(Number(v) || 0)} />}
      </SimpleGrid>
      <FileField label={`${retentionDocName(po)} bertanda tangan`} withAsterisk value={file} error={sub && err.file} onChange={setFile} />
      <Textarea label="Catatan" placeholder="Opsional, mis. tidak ada cacat tersisa" size="sm" radius="md" autosize minRows={2} value={note} onChange={(e) => setNote(e.currentTarget.value)} />
      {sub && (err.amount || err.billed) && <Text fz="xs" c="red.7">{err.amount || err.billed}</Text>}
      <Callout>
        Jurnalnya: Hutang Retensi (debit), lalu Hutang PPh dan Hutang Usaha (kredit). Kas baru berkurang saat PV-nya dibayar.
      </Callout>
    </FormModal>
  );
}

// --- Catat pembayaran atas Payment Voucher -----------------------------------------------------
export function PayModal({ opened, onClose, voucher: v, pb }) {
  const pr = pb.prsById[(v.prIds ?? [])[0]];
  const vendor = pb.vendorsById[v.vendorId];
  const bank = bankOf(vendor);
  const [proofs, setProofs] = useState(() => proofFiles(v));
  const earliestPayDate = v.issuedAt?.slice(0, 10) ?? v.date;
  const [date, setDate] = useState(earliestPayDate || TODAY);
  const [ref, setRef] = useState(v.payRef ?? '');
  const [adminFee, setAdminFee] = useState(Math.max(0, Math.round(Number(v.adminFee) || 0)));
  const [note, setNote] = useState('');
  const [sub, setSub] = useState(false);
  const err = {
    date: (!date && 'Tanggal bayar wajib diisi')
      || (date > TODAY && 'Tidak boleh setelah hari ini')
      || (date < earliestPayDate && `Tidak boleh sebelum tanggal PV terbit ${formatDate(earliestPayDate)}`),
    ref: !ref.trim() && 'No. referensi transfer wajib diisi',
    proofs: !proofs.length && 'Bukti transfer wajib diunggah',
  };
  const invalid = Object.values(err).some(Boolean);
  const pay = () => {
    setSub(true);
    if (invalid || !pvCanPay(v)) return;
    pb.update('vouchers', v.id, (d) => pvCanPay(d) ? ({
      ...d,
      status: 'dibayar',
      paidAt: date,
      payRef: ref,
      proofs,
      paidBy: personLabel(pb.role),
      adminFee,
      note: note || d.note,
      // Jurnal kas keluar terposting bersamaan: uang keluar dan pencatatannya satu peristiwa,
      // memisahkannya hanya menyisakan pekerjaan yang gampang terlupa.
      journalPostedAt: date,
      journalBy: personLabel(pb.role),
    }) : d);
    // PR multi-vendor baru lunas setelah SEMUA PV-nya dibayar; selama masih ada PV lain yang
    // belum ditransfer, PR-nya tetap "diproses".
    const sisaPv = pr ? pb.vouchers.filter((x) => x.prIds?.includes(pr.id) && x.id !== v.id && pvStatus(x) !== 'ditolak' && !pvPaid(x)) : [];
    const missingVendorIds = pr ? (pr.vendorIds?.length ? pr.vendorIds : [pr.vendorId]).filter((id) => id && id !== v.vendorId && !pb.vouchers.some((x) => x.prIds?.includes(pr.id) && x.vendorId === id && pvStatus(x) !== 'ditolak')) : [];
    if (pr && sisaPv.length === 0 && missingVendorIds.length === 0) pb.update('prs', pr.id, (d) => ({ ...d, status: 'dibayar', paidAt: date }));
    toast(missingVendorIds.length
      ? `Pembayaran dicatat. ${pr.number} masih menunggu PV untuk ${missingVendorIds.length} penerima.`
      : sisaPv.length
      ? `Pembayaran dicatat. ${pr.number} masih menunggu ${sisaPv.map((x) => x.number).join(', ')}.`
      : 'Pembayaran dicatat dan jurnal kas keluar diposting.');
    onClose();
  };
  const rowStyle = (i) => ({ borderTop: i ? '1px solid var(--mantine-color-gray-2)' : undefined });
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={620}
      icon={CurrencyCircleDollar}
      title="Catat pembayaran"
      subtitle={`${v.number} · ${vendor?.name}`}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button radius="md" disabled={invalid} onClick={pay}>Simpan pembayaran</Button>
        </>
      }
    >
      {/* Nominal ditonjolkan, lalu rekening tujuan lengkap supaya tidak salah transfer. */}
      <Group
        justify="space-between"
        px="md"
        py="sm"
        bg="primary.0"
        style={{ border: '1px solid var(--mantine-color-primary-1)', borderRadius: 'var(--mantine-radius-md)' }}
      >
        <Box>
          <Text fz={11} fw={600} c="primary.9">Dibayar ke penerima</Text>
          <Text fz={11} c="slate.6">{pr?.kind === 'refund' ? 'Refund kredit pelanggan' : pr?.kind === 'dp' ? 'Uang muka / CBD' : 'Pelunasan faktur'}</Text>
        </Box>
        <Text fz={22} fw={700} c="primary.9">{rupiah(v.amount)}</Text>
      </Group>

      <Box style={tableFrame}>
        <Box px="md" py={8} bg="slate.0" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
          <Text fz={11} fw={700} c="slate.6" tt="uppercase" style={{ letterSpacing: 0.4 }}>Rekening tujuan</Text>
        </Box>
        {bank ? (
          [
            ['Nama bank', bank.branch ? `${bank.bank} · ${bank.branch}` : bank.bank],
            ['Nomor rekening', bank.number],
            ['Atas nama', bank.holder],
          ].map(([k, val], i) => (
            <Group key={k} justify="space-between" wrap="nowrap" px="md" py={9} gap="md" style={rowStyle(i)}>
              <Text fz="xs" c="slate.6">{k}</Text>
              <Group gap={6} wrap="nowrap">
                <Text fz="sm" fw={700} c="slate.9">{val || '—'}</Text>
                {k === 'Nomor rekening' && val && <CopyIcon value={val} size={14} />}
              </Group>
            </Group>
          ))
        ) : (
          <Text fz="xs" c="slate.6" px="md" py="sm">Rekening vendor belum diisi di data kontak.</Text>
        )}
        <Box p="md" bg="slate.0" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
          <NumberField
            label="Biaya admin transfer ini (opsional)"
            description={bank?.number ? `Khusus transfer ke ${bank.bank} · ${bank.number}. PV lain diisi terpisah.` : 'Khusus transfer PV ini. PV lain diisi terpisah.'}
            size="sm"
            radius="md"
            money
            hideControls
            min={0}
            leftSection={<Text fz="xs" c="slate.6">Rp</Text>}
            value={adminFee || ''}
            onChange={(value) => setAdminFee(Math.max(0, Math.round(Number(value) || 0)))}
          />
          <Group justify="space-between" align="center" gap="md" wrap="wrap" mt="md" pt="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
            <Text fz="sm" fw={700} c="slate.9">Total keluar dari rekening</Text>
            <Text fz="md" fw={700} c="slate.9" ta="right" style={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>{rupiah(v.amount + adminFee)}</Text>
          </Group>
        </Box>
      </Box>

      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <DateField label="Tanggal bayar" withAsterisk size="sm" radius="md" max={TODAY} min={earliestPayDate} value={date} error={sub && err.date} onChange={(e) => { setSub(true); setDate(e.currentTarget.value); }} />
        <TextInput label="No. referensi transfer" withAsterisk placeholder="Contoh: TRF-20261104-0098" size="sm" radius="md" value={ref} error={sub && err.ref} onChange={(e) => { setSub(true); setRef(e.currentTarget.value); }} />
      </SimpleGrid>

      <DropField
        label="Bukti transfer"
        withAsterisk
        multiple
        value={proofs}
        onChange={(v2) => { setSub(true); setProofs(v2); }}
        error={sub && err.proofs}
      />

      <Textarea label="Catatan pembayaran" placeholder="Opsional. Contoh: transfer dipecah dua kali karena limit harian." size="sm" radius="md" autosize minRows={2} value={note} onChange={(e) => setNote(e.currentTarget.value)} />
    </FormModal>
  );
}

// Refund retur diterima: uang dari vendor masuk ke rekening perusahaan, menutup tagihan ke vendor
// (Piutang Lainnya) yang dibentuk jurnal returnya. Jurnal kas masuknya ikut terposting.
export function RefundModal({ opened, onClose, ret, pb }) {
  const vendor = pb.vendorsById[ret?.vendorId];
  const [date, setDate] = useState(TODAY);
  const [source, setSource] = useState(SOURCE_ACCOUNTS[0].label);
  const [ref, setRef] = useState('');
  const [sub, setSub] = useState(false);
  if (!ret) return null;
  const nilai = returnGross(ret, pb.invoices);
  const err = {
    date: (!date && 'Tanggal terima wajib diisi')
      || (date > TODAY && 'Tidak boleh setelah hari ini')
      || (date < ret.date && `Tidak boleh sebelum tanggal retur ${formatDate(ret.date)}`),
    ref: !ref.trim() && 'No. referensi transfer wajib diisi',
  };
  const invalid = Object.values(err).some(Boolean);
  const save = () => {
    setSub(true);
    if (invalid) return;
    pb.update('returns', ret.id, (d) => ({
      ...d,
      refund: {
        date,
        source,
        account: SOURCE_ACCOUNTS.find((x) => x.label === source)?.account,
        ref: ref.trim(),
        by: personLabel(pb.role),
      },
    }));
    toast('Refund dicatat dan jurnal kas masuk diposting.');
    onClose();
  };
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={560}
      icon={CurrencyCircleDollar}
      title="Catat refund diterima"
      subtitle={`${ret.number} · ${vendor?.name ?? ''}`}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button radius="md" disabled={sub && invalid} onClick={save}>Simpan refund</Button>
        </>
      }
    >
      <Group justify="space-between" px="md" py="sm" bg="primary.0" style={{ border: '1px solid var(--mantine-color-primary-1)', borderRadius: 'var(--mantine-radius-md)' }}>
        <Text fz={11} fw={600} c="primary.9">Nilai refund</Text>
        <Text fz={22} fw={700} c="primary.9">{rupiah(nilai)}</Text>
      </Group>
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <DateField label="Tanggal diterima" withAsterisk size="sm" radius="md" max={TODAY} min={ret.date} value={date} error={sub && err.date} onChange={(e) => setDate(e.currentTarget.value)} />
        <Select
          label="Masuk ke rekening"
          description={`Dijurnal ke ${accountLabel(SOURCE_ACCOUNTS.find((x) => x.label === source)?.account)}`}
          size="sm"
          radius="md"
          allowDeselect={false}
          data={SOURCE_ACCOUNTS.map((x) => x.label)}
          value={source}
          onChange={(v) => setSource(v ?? SOURCE_ACCOUNTS[0].label)}
        />
      </SimpleGrid>
      <TextInput label="No. referensi transfer" withAsterisk placeholder="Contoh: TRF-20261104-0098" size="sm" radius="md" value={ref} error={sub && err.ref} onChange={(e) => setRef(e.currentTarget.value)} />
    </FormModal>
  );
}

export function ReturnModal({ opened, onClose, invoice, pb }) {
  const { postStock, products, stockMoves, stockOpnames, warehouses, aset, setAset } = useData();
  const po = pb.posById[invoice.poId];
  // O4: retur mengeluarkan barang dari gudang, jadi ia ikut ditahan selama
  // gudang itu diopname — sama seperti penerimaan dan pindah barang.
  const beku = frozenMessage(
    stockOpnames,
    po?.warehouseId,
    warehouses.find((w) => w.id === po?.warehouseId)?.name ?? 'Gudang',
  );
  const [date, setDate] = useState(TODAY);
  const [reason, setReason] = useState('');
  // Faktur yang sudah lunas tidak bisa dipotong lagi: pilihan awalnya langsung kredit vendor.
  const [settlement, setSettlement] = useState(() => (invTotals(invoice, pb.calc).balance > 0 ? 'potong' : 'kredit'));
  // Vendor biasanya hanya mengurangi tagihan sebesar barangnya; ongkirnya sudah
  // terlanjur dibayar. Dicentang bila vendor ikut mengembalikan ongkir.
  const [freightRefunded, setFreightRefunded] = useState(false);
  const [qtys, setQtys] = useState({});
  const [sub, setSub] = useState(false);

  const rows = invoice.lines.map((l, idx) => ({ l, idx })).filter(({ l }) => itemKind(po, l.itemId) === 'barang').map(({ l, idx }) => {
    const item = po.items.find((i) => i.id === l.itemId);
    const product = productOfItem(products, item);
    // Penerimaan asalnya dicari lewat FPB yang difakturkan di baris ini, supaya
    // harga perolehannya milik FPB itu — bukan penerimaan terakhir produk yang sama.
    const rcDate = pb.receipts.find((x) => x.id === l.receiptId)?.date ?? invoice.date;
    const asal = sourceReceiptMove(stockMoves, product, po?.warehouseId, l.receiptId, rcDate);
    const dilacak = !!product?.tracked;
    // Batas qty: sisa yang belum diretur dari faktur, DAN stok yang benar-benar
    // masih ada di gudang (M3/H16) — barang yang sudah dipakai tidak bisa diretur.
    const sisaFaktur = Math.max(l.qty - returnedQty(invoice.id, l.itemId, pb.returns), 0);
    const stok = dilacak && po?.warehouseId ? getBalance(stockMoves, product.id, po.warehouseId, date) : Infinity;
    return {
      key: `${l.itemId}:${idx}`,
      itemId: l.itemId,
      receiptId: l.receiptId ?? null,
      productId: product?.id ?? null,
      tracked: dilacak,
      desc: item.desc,
      unit: item.unit,
      price: l.price,
      rate: lineRate(l),
      // Harga perolehan asli — dipakai menilai barang keluar, tidak bisa diubah.
      cost: asal ? asal.unitCost : l.price,
      costFrom: asal?.sourceNo ?? null,
      // Ongkir ikut harga barang hanya bila penerimaannya dulu memang begitu;
      // kebijakan yang berlaku sekarang tidak mengubah dokumen yang sudah lewat.
      ongkirDiHarga: !!asal?.costBreakdown?.freightCapitalized && (asal.costBreakdown.freight || 0) > 0,
      // Ongkir per unit di harga perolehannya: ikut mengurangi tagihan bila vendor mengembalikannya.
      freight: asal?.costBreakdown?.freightCapitalized ? asal.costBreakdown.freight || 0 : 0,
      noSource: dilacak && !asal,
      sisaFaktur,
      stok,
      max: Math.max(0, Math.min(sisaFaktur, stok === Infinity ? sisaFaktur : stok)),
    };
  });

  const picked = rows.filter((r) => (qtys[r.key] || 0) > 0);
  const activeAssetReturn = picked.some((r) => aset.assets.some((a) =>
    a.purchaseInvoiceId === invoice.id && a.purchaseLineKey === `${po?.id}:${r.itemId}` && a.activatedAt,
  ));
  const adaOngkir = rows.some((r) => r.ongkirDiHarga);
  // Nilai retur yang mengurangi tagihan (harga + PPN faktur, + ongkir bila dikembalikan vendor).
  const nilaiRetur = picked.reduce(
    (n, r) => n + Math.round(qtys[r.key] * r.price) + Math.round(qtys[r.key] * r.price * r.rate)
      + (adaOngkir && freightRefunded ? Math.round(qtys[r.key] * r.freight) : 0),
    0,
  );
  // "Potong hutang" hanya sampai sisa hutang faktur. Faktur yang sudah (sebagian) dibayar tidak
  // bisa dipotong melebihi sisanya: kelebihannya hak tagih ke vendor, jadi kredit vendor / refund.
  const sisaHutang = invTotals(invoice, pb.calc).balance;
  // Stok hari ini cukup belum tentu cukup pada hari-hari sesudahnya bila ada
  // dokumen bertanggal mundur, jadi dicek dengan canIssue, bukan sekadar saldo.
  const stokKurang = (r) => {
    const q = qtys[r.key] || 0;
    if (!r.tracked || q <= 0) return null;
    const cek = canIssue(stockMoves, r.productId, po.warehouseId, date, q);
    return cek.ok ? null : Math.max(0, cek.available);
  };
  const errors = {
    reason: !reason.trim() && 'Alasan retur wajib diisi',
    qty: !picked.length && 'Isi qty retur minimal satu item',
    beku,
    source:
      picked.some((r) => r.noSource) &&
      'Penerimaan asal tidak ditemukan untuk salah satu barang — harga perolehannya tidak bisa dipastikan',
    stock: picked.some((r) => stokKurang(r) !== null) && 'Qty retur melebihi stok yang masih ada di gudang',
    asset: activeAssetReturn && 'Aset dari item ini sudah aktif. Retur langsung ditahan agar nilai aset tidak terhapus dua kali; Accounting perlu menangani koreksi aset dan retur bersama.',
    settlement:
      settlement === 'potong' && nilaiRetur > sisaHutang &&
      `Nilai retur ${rupiah(nilaiRetur)} melebihi sisa hutang faktur ${rupiah(sisaHutang)}. Kurangi qty, atau pilih kredit vendor / refund.`,
  };
  const blocked = errors.beku || errors.reason || errors.qty || errors.source || errors.stock || errors.asset || errors.settlement;
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={720}
      icon={ArrowCounterClockwise}
      title="Retur pembelian"
      subtitle={`${invoice.number} · ${pb.vendorsById[invoice.vendorId]?.name}`}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button
            radius="md"
            {...blockedProps(blocked, () => setSub(true))}
            onClick={() => {
              setSub(true);
              if (blocked) return;
              const returnId = uid('rtr');
              const number = nextNumber('RTR', pb.returns);
              // receiptId ikut disimpan: dialah yang menentukan harga perolehan
              // mana yang dipakai, sekarang maupun saat dokumen dibaca lagi.
              const lines = picked.map((r) => ({
                itemId: r.itemId,
                receiptId: r.receiptId,
                qty: qtys[r.key],
                price: r.price,
                ...(r.freight ? { freight: r.freight } : {}),
              }));
              pb.add('returns', {
                id: returnId,
                number,
                invoiceId: invoice.id,
                vendorId: invoice.vendorId,
                date,
                reason,
                settlement,
                freightRefunded: adaOngkir ? freightRefunded : false,
                status: 'selesai',
                lines,
              });
              if (aset.assets.some((a) => a.purchaseInvoiceId === invoice.id)) {
                setAset((state) => ({
                  ...state,
                  assets: state.assets.flatMap((asset) => {
                    if (asset.purchaseInvoiceId !== invoice.id || asset.activatedAt) return [asset];
                    const returned = picked.filter((r) => asset.purchaseLineKey === `${po?.id}:${r.itemId}`);
                    if (!returned.length) return [asset];
                    const billedQty = invoice.lines.filter((line) => `${line.poId ?? invoice.poId}:${line.itemId}` === asset.purchaseLineKey)
                      .reduce((n, line) => n + (Number(line.qty) || 0), 0);
                    const previousReturns = pb.returns.filter((ret) => ret.invoiceId === invoice.id && ret.status === 'selesai')
                      .flatMap((ret) => ret.lines).filter((line) => `${invoice.poId}:${line.itemId}` === asset.purchaseLineKey)
                      .reduce((n, line) => n + (Number(line.qty) || 0), 0);
                    const qty = (asset.purchaseQty ?? billedQty - previousReturns) - returned.reduce((n, r) => n + (Number(qtys[r.key]) || 0), 0);
                    const cost = Math.round(asset.cost - returned.reduce((n, r) => n + (Number(qtys[r.key]) || 0) * r.price, 0));
                    if (qty <= 0 || cost <= 0) return [];
                    const baseName = asset.purchaseBaseName ?? asset.name;
                    return [{ ...asset, cost, purchaseQty: qty, name: qty > 1 ? `${baseName} (${qty} ${asset.purchaseUnit ?? 'unit'})` : baseName }];
                  }),
                }));
              }
              // Barang keluar dari gudang dengan harga perolehan aslinya.
              postReturnStock({
                returnId,
                number,
                date,
                po,
                lines,
                postStock,
                products,
                moves: stockMoves,
                receipts: pb.receipts,
                by: personLabel(pb.role),
                billed: true,
                freightRefunded: adaOngkir ? freightRefunded : false,
              });
              toast('Retur dicatat dan hutang disesuaikan.');
              onClose();
            }}
          >
            Simpan retur
          </Button>
        </>
      }
    >
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <DateField label="Tanggal retur" size="sm" radius="md" value={date} onChange={(e) => setDate(e.currentTarget.value)} />
        <Select
          label="Penyelesaian"
          size="sm"
          radius="md"
          allowDeselect={false}
          value={settlement}
          onChange={setSettlement}
          description={sisaHutang > 0 ? `Sisa hutang faktur ${rupiah(sisaHutang)}` : 'Faktur sudah lunas — tidak ada hutang untuk dipotong'}
          data={[
            { value: 'potong', label: 'Potong hutang faktur', disabled: sisaHutang <= 0 },
            { value: 'kredit', label: 'Kredit vendor (dipakai di pembelian berikutnya)' },
            { value: 'refund', label: 'Refund dari vendor' },
          ]}
        />
      </SimpleGrid>
      {picked.length > 0 && errors.settlement && (
        <Callout tone="warn" title="Melebihi sisa hutang">{errors.settlement}</Callout>
      )}
      {errors.beku && (
        <Callout tone="warn" title="Gudang sedang diopname">
          {errors.beku}. Retur ditahan sampai opname-nya diposting atau dibatalkan, supaya saldo
          buku yang dibekukan tidak bergeser di tengah hitungan.
        </Callout>
      )}
      {errors.asset && <Callout tone="warn" title="Aset sudah aktif">{errors.asset}</Callout>}
      <TextInput label="Alasan retur" placeholder="Contoh: Barang rusak saat diterima" withAsterisk size="sm" radius="md" value={reason} error={sub && errors.reason} onChange={(e) => setReason(e.currentTarget.value)} />
      {adaOngkir && (
        <Checkbox
          size="sm"
          label="Ongkir ikut dikembalikan vendor"
          description="Ongkir barang ini dulu masuk harga perolehan. Bila tidak dicentang, porsi ongkir yang diretur dibebankan ke Pengiriman & Pengangkutan."
          checked={freightRefunded}
          onChange={(e) => setFreightRefunded(e.currentTarget.checked)}
        />
      )}
      <Box style={tableFrame}>
        <Table verticalSpacing="xs" horizontalSpacing="sm" styles={th}>
          <Table.Thead bg="slate.0">
            <Table.Tr>
              <Table.Th>Item</Table.Th>
              <Table.Th ta="right">Stok di gudang</Table.Th>
              <Table.Th ta="right">Bisa diretur</Table.Th>
              <Table.Th w={120}>Qty retur</Table.Th>
              <Table.Th ta="right">Nilai</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((r) => (
              <Table.Tr key={r.key}>
                <Table.Td fz="sm" fw={600}>
                  {r.desc}
                  {r.noSource ? (
                    <Text fz={11} fw={600} c="red.7">
                      Penerimaan asal tidak ditemukan — harga perolehannya tidak bisa dipastikan
                    </Text>
                  ) : (
                    <Text fz={11} fw={500} c="slate.6">
                      Harga perolehan {rupiah(Math.round(r.cost))}/{r.unit}
                      {r.costFrom ? ` (dari ${r.costFrom})` : ''}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td ta="right" fz="sm" c={r.tracked ? undefined : 'slate.5'}>
                  {r.tracked ? `${r.stok} ${r.unit}` : '—'}
                </Table.Td>
                <Table.Td ta="right" fz="sm">
                  {r.max} {r.unit}
                  {r.tracked && r.stok < r.sisaFaktur && (
                    <Text fz={11} c="orange.7">
                      Dibatasi stok (faktur {r.sisaFaktur})
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>
                  <NumberField
                    size="xs"
                    radius="md"
                    min={0}
                    max={r.max}
                    disabled={r.max === 0 || r.noSource}
                    value={qtys[r.key] ?? 0}
                    error={sub && stokKurang(r) !== null}
                    onChange={(v) => setQtys((q) => ({ ...q, [r.key]: Math.min(Number(v) || 0, r.max) }))}
                  />
                  {sub && stokKurang(r) !== null && (
                    <Text fz={11} c="red.7">
                      Tersedia {stokKurang(r)} {r.unit}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td ta="right" fz="sm">{rupiah((qtys[r.key] || 0) * r.price)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Box>
      {sub && blocked && blocked !== errors.reason && <Text fz="xs" c="red.7">{blocked}</Text>}
      <Group justify="space-between">
        <Text fz="sm" fw={700}>Nilai retur (termasuk PPN)</Text>
        <Text fz="md" fw={700}>{rupiah(nilaiRetur)}</Text>
      </Group>
      <Callout>Retur hanya untuk barang. Untuk jasa, koreksi lewat revisi BAPP atau potongan di faktur.</Callout>
    </FormModal>
  );
}

// --- Konfirmasi kirim PO/SPK ke vendor -------------------------------------------------------------
// Dikirim = titik tidak bisa ditarik lagi: vendor sudah pegang dokumennya, jadi perlu konfirmasi.
export function SendPoModal({ opened, onClose, po, pb, onConfirm }) {
  const vendor = pb.vendorsById[po?.vendorId];
  const [cc, setCc] = useState('');
  const [note, setNote] = useState('');
  if (!po) return null;
  const label = poDocLabel(po);
  const email = vendorEmail(vendor);
  const file = `${po.number.replace(/\//g, '-')}.pdf`;
  const send = () => {
    onConfirm({ cc: cc.trim(), note: note.trim() });
    setCc('');
    setNote('');
  };

  const row = (k, v) => (
    <Group justify="space-between" wrap="nowrap" gap="md" align="flex-start">
      <Text fz="xs" c="slate.7" style={{ flexShrink: 0 }}>{k}</Text>
      <Text fz="xs" fw={600} c="slate.9" ta="right" style={{ overflowWrap: 'anywhere' }}>{v}</Text>
    </Group>
  );

  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={520}
      icon={PaperPlaneTilt}
      title={po.sent ? `Kirim ulang ${label} ke email vendor?` : `Kirim ${label} ke email vendor?`}
      subtitle={`${po.number} · ${vendor?.name ?? '—'}`}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button radius="md" leftSection={<PaperPlaneTilt size={16} />} disabled={!email} onClick={send}>
            {po.sent ? 'Kirim ulang' : 'Kirim ke vendor'}
          </Button>
        </>
      }
    >
      <Box p="sm" bg="slate.0" style={{ borderRadius: 'var(--mantine-radius-md)' }}>
        <Stack gap={6}>
          {row('Kepada', email ? <>{email}<Text fz={11} fw={400} c="slate.6" component="span" display="block">{vendor?.pic ? `u.p. ${vendor.pic}` : ''}</Text></> : 'Email vendor belum diisi')}
          {row('Lampiran', file)}
          {row('Nilai', rupiah(poTotal(po)))}
        </Stack>
      </Box>

      {!email && (
        <Callout tone="stop" title="Email vendor kosong">
          Lengkapi email vendor {vendor?.name} di Kontak dulu sebelum dokumen ini dikirim.
        </Callout>
      )}

      <TextInput
        label="CC (opsional)"
        placeholder="atasan@perusahaan.co.id"
        size="sm"
        radius="md"
        value={cc}
        onChange={(e) => setCc(e.currentTarget.value)}
      />
      <Textarea
        label="Pesan untuk vendor (opsional)"
        placeholder="Mohon konfirmasi penerimaan dan jadwal pengiriman."
        size="sm"
        radius="md"
        autosize
        minRows={2}
        value={note}
        onChange={(e) => setNote(e.currentTarget.value)}
      />

      {po.sent ? (
        <Callout title="Dokumen ini sudah pernah dikirim">
          Isinya sama persis dengan yang dulu dikirim; yang berubah hanya tujuan, CC, dan pesannya. Tanggal
          kirim pertama tetap dipakai sebagai acuan, pengiriman ulang dicatat terpisah di jejak dokumen.
        </Callout>
      ) : (
        <Callout tone="warn" title="Setelah dikirim">
          {label} tercatat sudah lepas ke vendor dan isinya tidak bisa diubah lagi. Penerimaan
          tidak menunggu langkah ini — FPB / BAPP boleh dicatat lebih dulu kalau barang atau pekerjaannya
          memang sudah datang.
        </Callout>
      )}
    </FormModal>
  );
}

// --- Alasan (tolak / kembalikan) -------------------------------------------------------------------
// --- Detail penawaran vendor ----------------------------------------------------------------------
// Menggantikan accordion di tabel penawaran: rincian per item plus keterangan yang tidak muat
// di tabel (masa berlaku, deskripsi, berkas) dikumpulkan di satu tempat.
// Satu kelompok keterangan sebagai kartu: judul di kepala berlatar abu, isinya di badan.
// Bentuknya sama dengan tabel di modal ini, jadi keduanya terbaca sebagai satu bahasa.
function InfoCard({ title, children }) {
  return (
    <Box style={tableFrame}>
      <Box px="md" py={8} bg="slate.0" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
        <Text fz={11} fw={700} c="slate.6" tt="uppercase" style={{ letterSpacing: 0.5 }}>{title}</Text>
      </Box>
      <Box px="md" py="sm">{children}</Box>
    </Box>
  );
}

// Satu keterangan dengan baris kedua opsional — mis. nama termin lalu jatuh temponya.
// Tidak memakai Field karena nilainya perlu dua baris terpisah, bukan satu paragraf.
function Pair({ label, value, sub }) {
  return (
    <Box style={{ minWidth: 0 }}>
      <Text fz={11} c="slate.6">{label}</Text>
      <Text fz="sm" fw={600} c="slate.9" lh={1.35} style={{ overflowWrap: 'anywhere' }}>{value}</Text>
      {sub && <Text fz={11} c="slate.6" lh={1.35}>{sub}</Text>}
    </Box>
  );
}

export function QuoteDetailModal({ opened, onClose, quote: q, fppbj, pb }) {
  if (!q || !fppbj) return null;
  const name = pb.vendorsById[q.vendorId]?.name ?? q.vendorId;
  const t = quoteTotals(q, fppbj.items);
  // Rincian pajak per item, dijumlah per pajak: sama dengan ringkasan di form bidding.
  const offer = offerAmounts(
    fppbj.items.flatMap((it) => {
      const l = q.lines.find((x) => x.itemId === it.id);
      return l ? [{ qty: it.qty, price: l.price, taxDetails: quoteTaxes(q, l), ppnIncluded: l.ppnIncluded ?? lineTaxes(q, l).includes('ppn_incl') }] : [];
    }),
    t.disc,
    t.ship,
  );
  const isJasa = poAllJasa(fppbj);
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={760}
      icon={Storefront}
      title="Detail penawaran"
      subtitle={`${name} · ${q.no}`}
      footer={<Button radius="md" variant="default" onClick={onClose}>Tutup</Button>}
    >
      <Stack gap="md">
        {/* Dua kelompok terpisah: siapa & kapan penawarannya, lalu syarat yang disanggupi.
            Total penawaran tidak diulang di sini — angkanya ada di kaki tabel harga. */}
        <InfoCard title="Penawaran">
          <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="md" verticalSpacing="sm">
            <Pair label="Vendor" value={name} />
            <Pair label="No. penawaran" value={q.no} />
            <Pair label="Berlaku sampai" value={q.validUntil ? formatDate(q.validUntil) : '—'} />
          </SimpleGrid>
        </InfoCard>

        <InfoCard title="Ketentuan">
          <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="md" verticalSpacing="sm">
            <Pair label={isJasa ? 'Waktu pengerjaan' : 'Waktu kirim'} value={`${q.lead} hari`} />
            <Pair label="Garansi" value={q.warranty || '—'} />
          </SimpleGrid>
          {/* Termin dirinci per tahap: berapa dan kapan jatuh tempo tiap pembayaran. */}
          <Box mt="sm">
            <Text fz={11} c="slate.6" mb={4}>Termin bayar</Text>
            <TermBreakdown quote={q} term={q.term} total={offer.total - offer.ship} jasa={isJasa} mixed={!isJasa && fppbj.items.some((i) => i.kind === 'jasa')} />
          </Box>
        </InfoCard>

        {q.desc?.trim() && (
          <Box>
            <Text fz={11} fw={700} c="slate.6" tt="uppercase" style={{ letterSpacing: 0.5 }} mb={6}>Keterangan vendor</Text>
            <Text fz="sm" c="slate.8" style={{ whiteSpace: 'pre-wrap' }}>{q.desc}</Text>
          </Box>
        )}

        <Box>
          <Text fz={11} fw={700} c="slate.6" tt="uppercase" style={{ letterSpacing: 0.5 }} mb={8}>Harga per item</Text>
          <Box style={{ border: '1px solid var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)', overflow: 'auto' }}>
            <Table verticalSpacing="xs" horizontalSpacing="sm" miw={560} styles={{ th: { fontSize: 'var(--mantine-font-size-xs)', fontWeight: 600, color: 'var(--mantine-color-slate-7)', whiteSpace: 'nowrap' } }}>
              <Table.Thead bg="slate.0">
                <Table.Tr>
                  <Table.Th>Barang atau jasa</Table.Th>
                  <Table.Th ta="right" w={90}>Jumlah</Table.Th>
                  <Table.Th ta="right" w={150}>Harga satuan</Table.Th>
                  <Table.Th ta="right" w={150}>Jumlah harga</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {fppbj.items.map((it) => {
                  const l = q.lines.find((x) => x.itemId === it.id);
                  return (
                    <Table.Tr key={it.id}>
                      <Table.Td>
                        <Text fz="sm" fw={600} c="slate.9">{it.desc}</Text>
                        {/* Spesifikasi hanya ditampilkan kalau memang diisi; tanda hubung bukan isi. */}
                        {l?.spec?.trim() && l.spec.trim() !== '-' && <Text fz={11} c="slate.6">{l.spec.trim()}</Text>}
                      </Table.Td>
                      <Table.Td ta="right" fz="sm" style={{ whiteSpace: 'nowrap' }}>{it.qty} {it.unit}</Table.Td>
                      <Table.Td ta="right">
                        {l ? (
                          <>
                            <Text fz="sm" fw={600}>{rupiah(l.price)}</Text>
                            <Text fz={10} c="slate.6" fw={500}>{priceBasis(q, l)}</Text>
                          </>
                        ) : (
                          <Badge size="sm" radius="sm" variant="light" color="gray" fw={700} tt="none">Tidak ditawar</Badge>
                        )}
                      </Table.Td>
                      <Table.Td ta="right" fz="sm" fw={700}>{l ? rupiah(l.price * it.qty) : '—'}</Table.Td>
                    </Table.Tr>
                  );
                })}
                {/* Ringkasan: semua pajak dihitung dari nilai sebelum pajak yang sama, jadi letaknya berurutan di bawahnya. */}
                {[
                  offer.disc > 0 && ['Subtotal item', rupiah(offer.base)],
                  offer.disc > 0 && [`Diskon ${quoteDiscountLabel(q)}`, `−${rupiah(offer.disc)}`, 'red.7'],
                  ['Nilai sebelum pajak', rupiah(offer.dpp)],
                  ...[...offer.taxRows]
                    .sort((a, b) => (a.effect === 'add' ? 0 : 1) - (b.effect === 'add' ? 0 : 1))
                    .map((tax) => [taxLabel(tax), `${tax.effect === 'deduct' ? '−' : '+'}${rupiah(tax.amount)}`, tax.effect === 'deduct' ? 'red.7' : undefined]),
                  offer.ship > 0 && [shippingRowLabel(q), `+${rupiah(offer.ship)}`],
                ].filter(Boolean).map(([label, value, color]) => (
                  <Table.Tr key={label}>
                    <Table.Td colSpan={3} ta="right" fz="xs" c="slate.6">{label}</Table.Td>
                    <Table.Td ta="right" fz="sm" fw={600} c={color}>{value}</Table.Td>
                  </Table.Tr>
                ))}
                <Table.Tr bg="slate.0">
                  <Table.Td colSpan={3} ta="right" fz="sm" fw={700} c="slate.9">{offer.pph > 0 ? 'Dibayar ke vendor' : 'Total penawaran'}</Table.Td>
                  <Table.Td ta="right" fz="sm" fw={700} c="slate.9">{rupiah(offer.pph > 0 ? offer.payable : offer.total)}</Table.Td>
                </Table.Tr>
              </Table.Tbody>
            </Table>
          </Box>
        </Box>

        <Box>
          <Text fz={11} fw={700} c="slate.6" tt="uppercase" style={{ letterSpacing: 0.5 }} mb={8}>Berkas penawaran</Text>
          {q.file ? <AttachmentList names={[q.file]} label={`Penawaran ${name}`} /> : <Text fz="xs" c="slate.6">Tidak ada berkas dilampirkan.</Text>}
        </Box>
      </Stack>
    </FormModal>
  );
}

// --- Konfirmasi hapus penawaran vendor ------------------------------------------------------------
export function ConfirmDeleteQuoteModal({ opened, onClose, quote, fppbj, pb, onConfirm }) {
  if (!quote || !fppbj) return null;
  const name = pb.vendorsById[quote.vendorId]?.name ?? quote.vendorId;
  const nilai = quoteTotals(quote, fppbj.items).total;
  const isWinner = Object.values(fppbj.procurement?.winners ?? {}).includes(quote.vendorId);
  const sisa = fppbj.quotes.length - 1;
  const perluLagi = Math.max(0, minQuotesFor(fppbj) - sisa);
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={520}
      icon={Warning}
      title="Hapus penawaran ini?"
      subtitle={`${name} · ${quote.no}`}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button radius="md" color="red" onClick={onConfirm}>Hapus penawaran</Button>
        </>
      }
    >
      <Stack gap="sm">
        <SimpleGrid cols={2}>
          <Field label="Vendor">{name}</Field>
          <Field label="Nilai penawaran">{rupiah(nilai)}</Field>
        </SimpleGrid>
        <Text fz="sm" c="slate.7">
          Seluruh harga per item, pajak, spesifikasi, dan ketentuan pada penawaran ini ikut terhapus.
          {isWinner && ' Vendor ini sedang ditetapkan sebagai pemenang, jadi pemenangnya ikut dilepas.'}
          {fppbj.procurement?.status === 'diajukan' && ' Pengajuan ke approver juga ditarik kembali ke draf.'}
        </Text>
        {!fppbj.single?.on && perluLagi > 0 && (
          <Callout tone="warn">
            Sisa {sisa} penawaran. Bidding butuh minimal {minQuotesFor(fppbj)}, jadi masih kurang {perluLagi} lagi
            sebelum pengadaan bisa diajukan.
          </Callout>
        )}
        <Callout tone="stop">Penghapusan ini tidak bisa dibatalkan — penawarannya harus diunggah ulang.</Callout>
      </Stack>
    </FormModal>
  );
}

// --- Konfirmasi ganti jalur pengadaan -------------------------------------------------------------
// Hanya muncul kalau pergantiannya benar-benar berakibat (lihat routeSwitchEffects). Isinya
// menyebut akibatnya satu per satu, bukan peringatan umum "data akan hilang" — karena memang
// tidak ada penawaran yang dihapus.
export function SwitchRouteModal({ opened, onClose, mode, fppbj, pb, onConfirm }) {
  if (!mode || !fppbj) return null;
  const toSingle = mode === 'single';
  const label = toSingle ? 'vendor tunggal' : 'bidding';
  const effects = routeSwitchEffects(fppbj, mode, (id) => pb.vendorsById[id]?.name ?? id);
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={520}
      icon={Warning}
      title={`Ganti jalur ke ${label}?`}
      subtitle={`${fppbj.number} · ${fppbj.purpose}`}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button radius="md" onClick={onConfirm}>Ganti ke {label}</Button>
        </>
      }
    >
      <Stack gap="sm">
        <Text fz="sm" c="slate.7">Yang berubah kalau jalur diganti:</Text>
        <Stack gap={8}>
          {effects.map((e) => (
            <Group key={e} gap={8} wrap="nowrap" align="flex-start">
              <Box mt={6} style={{ width: 5, height: 5, borderRadius: 999, background: 'var(--mantine-color-slate-5)', flexShrink: 0 }} />
              <Text fz="sm" c="slate.8" lh={1.45}>{e}</Text>
            </Group>
          ))}
        </Stack>
        <Callout>
          Tidak ada penawaran yang dihapus. Semua data penawaran tetap tersimpan, dan kembali ke jalur semula akan
          memunculkannya lagi utuh.
        </Callout>
      </Stack>
    </FormModal>
  );
}

export function ReasonModal({ opened, onClose, title, label, confirmLabel, onConfirm }) {
  const [text, setText] = useState('');
  const [sub, setSub] = useState(false);
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={480}
      icon={Warning}
      title={title}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button
            radius="md"
            color="red"
            onClick={() => {
              setSub(true);
              if (!text.trim()) return;
              onConfirm(text.trim());
              setText('');
              setSub(false);
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <Textarea label={label} withAsterisk size="sm" radius="md" autosize minRows={3} value={text} error={sub && !text.trim() && 'Alasan wajib diisi'} onChange={(e) => setText(e.currentTarget.value)} />
    </FormModal>
  );
}

// --- Tolak pengadaan ----------------------------------------------------------------------------
// Approver memilih jenis penolakan: minta revisi (vendor boleh sama) atau tolak vendor (vendor dikunci).
// Jenisnya menentukan apa yang harus dilakukan pengaju sebelum bisa mengajukan ulang.
export function RejectProcurementModal({ opened, onClose, vendorNames, onConfirm }) {
  const [kind, setKind] = useState('revisi');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const close = () => { setKind('revisi'); setNote(''); setTried(false); onClose(); };
  const submit = () => {
    setTried(true);
    if (!note.trim()) return;
    onConfirm({ kind, note: note.trim() });
    close();
  };
  return (
    <FormModal
      opened={opened}
      onClose={close}
      size={520}
      icon={Warning}
      title="Tolak pengadaan"
      subtitle={vendorNames ? `Vendor diajukan: ${vendorNames}` : undefined}
      footer={
        <>
          <Cancel onClick={close} />
          <Button radius="md" color="red" onClick={submit}>{kind === 'vendor' ? 'Tolak vendor' : 'Minta revisi'}</Button>
        </>
      }
    >
      <Stack gap="md">
        <Radio.Group label="Apa yang perlu diubah?" withAsterisk value={kind} onChange={setKind}>
          <Stack gap="sm" mt="xs">
            {Object.entries(REJECT_KINDS).map(([value, k]) => (
              <Radio key={value} value={value} label={k.label} description={k.text} />
            ))}
          </Stack>
        </Radio.Group>
        <Textarea
          label="Alasan penolakan"
          withAsterisk
          size="sm"
          radius="md"
          autosize
          minRows={3}
          placeholder={kind === 'vendor' ? 'mis. Vendor ini pernah terlambat kirim 3 kali, cari pembanding lain' : 'mis. Harga masih di atas pasar, nego ulang minimal 10%'}
          value={note}
          error={tried && !note.trim() && 'Alasan wajib diisi'}
          onChange={(e) => setNote(e.currentTarget.value)}
        />
      </Stack>
    </FormModal>
  );
}

// --- Alokasi kredit vendor ke faktur --------------------------------------------------------------
export function CreditModal({ opened, onClose, invoice: inv, pb }) {
  const vendor = pb.vendorsById[inv?.vendorId];
  const t = invTotals(inv ?? { lines: [] }, pb.calc);
  // Saldo yang masih bisa dipakai = saldo vendor + yang sudah dialokasikan ke faktur ini (boleh dikoreksi turun).
  const pool = vendorCredit(inv?.vendorId, pb) + (inv?.credit ?? 0);
  const max = Math.min(pool, t.balance + (inv?.credit ?? 0));
  const [amount, setAmount] = useState(() => Math.min(pool, t.balance));
  if (!inv) return null;
  const save = () => {
    pb.update('invoices', inv.id, (d) => ({ ...d, credit: Math.min(Math.max(amount, 0), max) }));
    toast(amount > 0 ? 'Kredit vendor dialokasikan ke faktur.' : 'Alokasi kredit dihapus dari faktur.');
    onClose();
  };
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={520}
      icon={CurrencyCircleDollar}
      title="Alokasikan kredit"
      subtitle={`${inv.number} · ${vendor?.name}`}
      footer={
        <>
          <Cancel onClick={onClose} />
          <Button radius="md" disabled={pool <= 0} onClick={save}>Alokasikan</Button>
        </>
      }
    >
      <SimpleGrid cols={2}>
        <Field label={`Saldo kredit ${vendor?.name ?? 'vendor'}`}>{rupiah(pool)}</Field>
        <Field label="Sisa hutang faktur ini">{rupiah(t.balance + (inv.credit ?? 0))}</Field>
      </SimpleGrid>
      {pool <= 0 ? (
        <Callout tone="warn" title="Belum ada saldo kredit">
          Kredit vendor muncul dari retur pembelian yang diselesaikan sebagai “Kredit vendor”. Retur yang memotong
          hutang langsung tidak menambah saldo ini.
        </Callout>
      ) : (
        <>
          <NumberField
            label="Dipakai untuk faktur ini"
            description={`Maksimal ${rupiah(max)} — mengikuti saldo kredit atau sisa hutang, mana yang lebih kecil.`}
            money
            size="sm"
            radius="md"
            max={max}
            clampBehavior="strict"
            prefix="Rp "
            value={amount}
            onChange={(v) => setAmount(Math.min(Math.max(Number(v) || 0, 0), max))}
          />
          <Box p="sm" bg="slate.0" style={{ border: '1px solid var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)' }}>
            <Group justify="space-between">
              <Text fz="sm" fw={600} c="slate.7">Sisa hutang setelah alokasi</Text>
              <Text fz="lg" fw={700} c="slate.9">{rupiah(Math.max(t.balance + (inv.credit ?? 0) - amount, 0))}</Text>
            </Group>
            <Text fz={11} c="slate.6" mt={4}>Sisa saldo kredit vendor: {rupiah(Math.max(pool - amount, 0))}</Text>
          </Box>
        </>
      )}
    </FormModal>
  );
}

// --- Detail ringkas dokumen ---------------------------------------------------------------------------
export function DetailModal({ opened, onClose, kind, doc, pb, onRefund }) {
  if (!doc) return null;
  const retur = kind === 'returns';
  const retState = retur ? returnState(doc, pb) : null;
  // Retur tidak menyimpan poId — PO-nya dicari lewat faktur sumbernya, supaya nama item tampil.
  const po = pb.posById[doc.poId ?? pb.invoicesById?.[doc.invoiceId]?.poId];
  const vendor = pb.vendorsById[doc.vendorId];
  const itemOf = (id) => po?.items.find((i) => i.id === id);
  const titles = { receipts: doc.kind === 'jasa' ? 'Detail BAPP' : 'Detail penerimaan barang (FPB)', invoices: 'Detail faktur pembelian', prs: 'Detail Payment Request', returns: 'Detail retur pembelian' };
  const showLines = kind !== 'prs';
  const t = kind === 'invoices' ? invTotals(doc, pb.calc) : null;
  return (
    <FormModal
      opened={opened}
      onClose={onClose}
      size={680}
      icon={ClipboardText}
      title={titles[kind]}
      subtitle={doc.number}
      footer={
        <>
          <Button radius="md" variant="default" onClick={onClose}>Tutup</Button>
          {retState === 'menunggu_refund' && onRefund && <Button radius="md" onClick={onRefund}>Catat refund diterima</Button>}
        </>
      }
    >
      {retState === 'menunggu_refund' && (
        <Callout tone="warn" title="Menunggu refund dari vendor">
          Nilai retur dicatat sebagai tagihan ke vendor (Piutang Lainnya). Catat refund setelah uangnya masuk ke rekening.
        </Callout>
      )}
      <SimpleGrid cols={{ base: 2, sm: 3 }}>
        {retur && <Field label="Status"><StatusPill map={RETURN_STATUS} status={retState} /></Field>}
        <Field label="Vendor">{vendor?.name}</Field>
        <Field label="Tanggal">{formatDate(doc.date)}</Field>
        {po && <Field label={poDocLabel(po)}>{po.number}</Field>}
        {doc.doNumber && <Field label="Surat jalan / BAPP">{doc.doNumber}</Field>}
        {doc.vendorNo && <Field label="No. invoice vendor" placeholder="Contoh: INV-2026-0123">{doc.vendorNo}</Field>}
        {doc.taxNo && <Field label="No. faktur pajak">{doc.taxNo}</Field>}
        {doc.dueDate && <Field label="Jatuh tempo">{formatDate(doc.dueDate)}</Field>}
        {doc.reason && <Field label="Alasan">{doc.reason}</Field>}
        {doc.settlement && <Field label="Penyelesaian">{SETTLEMENT_LABEL[doc.settlement]}</Field>}
        {retur && <Field label="Nilai retur">{rupiah(returnGross(doc, pb.invoices))}</Field>}
        {retur && doc.settlement === 'kredit' && <Field label="Sisa kredit vendor">{rupiah(returnCreditLeft(doc, pb))}</Field>}
        {retur && doc.refund && <Field label="Refund diterima">{`${formatDate(doc.refund.date)} · ${doc.refund.source ?? ''}`}</Field>}
        {kind === 'prs' && <Field label="Nominal">{rupiah(doc.amount)}</Field>}
        {kind === 'prs' && <Field label="Jenis">{doc.kind === 'refund' ? 'Refund kredit pelanggan' : doc.kind === 'dp' ? 'DP / CBD' : 'Pelunasan'}</Field>}
      </SimpleGrid>
      {showLines && (
        <Box style={tableFrame}>
          <Table verticalSpacing="xs" horizontalSpacing="sm" styles={th}>
            <Table.Thead bg="slate.0">
              <Table.Tr>
                <Table.Th>Item</Table.Th>
                <Table.Th ta="right">Qty</Table.Th>
                {kind !== 'receipts' && <Table.Th ta="right">Harga</Table.Th>}
                {kind === 'receipts' && <Table.Th ta="right">Ditolak</Table.Th>}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {doc.lines.map((l, i) => (
                <Table.Tr key={i}>
                  <Table.Td fz="sm">{itemOf(l.itemId)?.desc}</Table.Td>
                  <Table.Td ta="right" fz="sm">{l.qty} {itemOf(l.itemId)?.unit}</Table.Td>
                  {kind !== 'receipts' && <Table.Td ta="right" fz="sm">{rupiah(l.price)}</Table.Td>}
                  {kind === 'receipts' && <Table.Td ta="right" fz="sm">{l.rejected || 0}</Table.Td>}
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Box>
      )}
      {t && (
        <Box p="sm" bg="slate.0" style={{ border: '1px solid var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)' }}>
          <SimpleGrid cols={{ base: 2, sm: 5 }}>
            <Field label="DPP">{rupiah(t.dpp)}</Field>
            <Field label="PPN">{rupiah(t.ppn)}</Field>
            <Field label="Potongan DP / PPh / retur">-{rupiah(t.dp + t.pph + t.ret)}</Field>
            <Field label="Dibayar">{rupiah(t.paid)}</Field>
            <Field label="Sisa hutang" valueProps={{ c: t.balance ? 'red.8' : 'green.8' }}>{rupiah(t.balance)}</Field>
          </SimpleGrid>
        </Box>
      )}
      {doc.note && <Text fz="xs" c="slate.7">Catatan: {doc.note}</Text>}
    </FormModal>
  );
}

