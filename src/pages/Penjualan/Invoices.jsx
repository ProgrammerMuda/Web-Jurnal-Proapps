import { productTaxes } from './utils.js';
import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Group,
  Menu,
  Select,
  Stack,
  Table,
  Text,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import StatCards from '@/components/StatCards.jsx';
import {
  ArrowCounterClockwise,
  ArrowsClockwise,
  Check,
  ClipboardText,
  Clock,
  Copy,
  DotsThreeVertical,
  EnvelopeSimple,
  Eye,
  FileText,
  Invoice,
  Link,
  Notebook,
  PaperPlaneTilt,
  PencilSimple,
  Prohibit,
  Trash,
  Warning,
} from '@/components/Icon.jsx';
import { CopyIcon, PageIntro, StatusBadge } from './components.jsx';
import { BulkBillingModal, DeleteModal, JournalModal, ReasonModal, SendModal } from './Dialogs.jsx';
import PaymentModal from './PaymentModal.jsx';
import { toast, useSaleActions } from './saleActions.jsx';
import SaleDetail from './SaleDetail.jsx';
import { downloadInvoice } from './invoicePdf.js';
import ImportModal from '@/components/ImportModal.jsx';
import { AddMenu } from '@/pages/Produk/components.jsx';
import OpeningMatch from './OpeningMatch.jsx';
import { invoiceImport, openingMatch } from './invoiceImport.js';
import SalesExport, { SalesExportItems } from './SalesExport.jsx';
import { formatHash } from './routes.js';
import { openLastTab, periodEmpty, SalesPeriodSelect, useSalesPeriod } from './SalesPeriod.jsx';
import { initialSale, LATE_FEE_WAIVER_APPROVER, paymentTerms, products } from './data.js';
import { canReturnInvoice } from './returns.js';
import { PAYMENT_VOID_REASONS, releaseCredit, voidPayment } from './payments.js';
import { saleJournals } from './journal.js';
import {
  badgeOf,
  canDelete,
  canDuplicate,
  canEdit,
  canPay,
  canResend,
  canSend,
  canVoid,
  computeTotals,
  duplicateOf,
  formatDate,
  formatDateTime,
  lastSend,
  logActivity,
  nextInvoiceNumber,
  isOverdue,
  lateFeeInvoicesOf,
  lateFeePolicy,
  lateFeeQuote,
  nowIso,
  rupiah,
  rupiahShort,
  statusOf,
  useCustomer,
  waiverPending,
} from './utils.js';
import { personLabel } from '@/pages/Pembelian/data.js';
import { roleLabel } from '@/pages/Pembelian/permissions.js';
import { useData } from '@/lib/store.jsx';
import { ListShell, TabBar } from '@/pages/Pembelian/components.jsx';
import { canBeInvoiced, formatAddress, toCustomer } from '@/pages/Kontak/utils.js';

// Dua tab: belum terbit dan sudah terbit. Tab ini soal status dokumen — status
// kirim email ditampilkan terpisah sebagai penanda di kolom nomor (#6).
const tabs = [
  { value: 'draft', label: 'Draf', icon: FileText, match: (s) => statusOf(s) === 'draft' },
  {
    value: 'sent',
    label: 'Terbit',
    icon: Invoice,
    // B4: faktur yang dibatalkan tidak lagi menagih, jadi tidak ikut dihitung di sini.
    match: (s) => !['draft', 'cancelled'].includes(statusOf(s)),
  },
  {
    value: 'cancelled',
    label: 'Dibatalkan',
    icon: Prohibit,
    match: (s) => statusOf(s) === 'cancelled',
  },
];

const statusFilters = [
  { value: 'all', label: 'Semua status', match: () => true },
  { value: 'issued', label: 'Belum lunas', match: (s) => statusOf(s) === 'issued' },
  { value: 'partial', label: 'Dibayar sebagian', match: (s) => statusOf(s) === 'partial' },
  { value: 'paid', label: 'Lunas', match: (s) => statusOf(s) === 'paid' },
  { value: 'returned', label: 'Diretur', match: (s) => statusOf(s) === 'returned' },
  { value: 'overdue', label: 'Jatuh tempo', match: isOverdue },
];

// #8: alasan pembatalan dibuat tetap supaya bisa dihitung, bukan teks bebas.
// Alasan umum penghapusan denda keterlambatan.
const WAIVE_REASONS = [
  'Keterlambatan karena kendala dari pihak kami',
  'Kebijakan untuk pelanggan utama',
  'Hasil negosiasi dengan pelanggan',
  'Nilai denda terlalu kecil untuk ditagih',
  'Lainnya',
];

const VOID_REASONS = [
  'Salah terbit',
  'Salah pelanggan',
  'Salah nilai',
  'Transaksi batal',
  'Lainnya',
];

// Dokumen asal faktur, bila ada dan masih ketemu (S5).
const sourceOf = (sale, orders, quotes) => {
  const order = sale.fromOrder && orders.find((o) => o.id === sale.fromOrder);
  if (order) return { kind: 'order', doc: order };
  const quote = sale.fromQuote && quotes.find((q) => q.id === sale.fromQuote);
  return quote ? { kind: 'quote', doc: quote } : null;
};

// Semua perpindahan halaman modul ini lewat alamat, bukan state lokal: rincian dan
// form jadi bisa di-refresh dan dibagikan (#7).
const goForm = (v) => {
  window.location.hash = formatHash(v);
  window.scrollTo({ top: 0 });
};

function SaleRow({ sale, onOpen, onPay, onCreateLink, actions }) {
  const t = computeTotals(sale);
  const status = badgeOf(sale);
  const sent = lastSend(sale);
  const customer = useCustomer(sale.customerId);

  return (
    <Table.Tr>
      <Table.Td>
        <Group gap={4} wrap="nowrap">
          <UnstyledButton onClick={onOpen}>
            <Text fz="sm" fw={700} c="primary.9" style={{ whiteSpace: 'nowrap' }}>
              {sale.number}
            </Text>
          </UnstyledButton>
          <CopyIcon value={sale.number} />
          {sent && (
            <Tooltip withArrow fz="xs" label={`Terkirim ${formatDateTime(sent.at)} · ${sent.to}`}>
              <span style={{ display: 'inline-flex' }}>
                <PaperPlaneTilt size={13} color="var(--mantine-color-slate-5)" />
              </span>
            </Tooltip>
          )}
        </Group>
        {sale.opening && (
          <Text fz={11} c="slate.6">
            Faktur lama
          </Text>
        )}
        {sale.ref && (
          <Text fz={11} c="slate.6">
            Ref: {sale.ref}
          </Text>
        )}
      </Table.Td>
      <Table.Td>
        <Text fz="sm" fw={600} c="slate.9">
          {customer?.name}
        </Text>
        {customer?.email && (
          <Text fz={11} c="slate.6">
            {customer.email}
          </Text>
        )}
      </Table.Td>
      <Table.Td fz="sm" c="slate.8" style={{ whiteSpace: 'nowrap' }}>
        {formatDate(sale.date)}
      </Table.Td>
      <Table.Td
        fz="sm"
        c={isOverdue(sale) ? 'red.7' : 'slate.8'}
        fw={isOverdue(sale) ? 600 : 400}
        style={{ whiteSpace: 'nowrap' }}
      >
        {formatDate(sale.dueDate)}
      </Table.Td>
      <Table.Td ta="right">
        <Text fz="sm" fw={700} c="slate.9" style={{ whiteSpace: 'nowrap' }}>
          {rupiah(t.total)}
        </Text>
        {t.discount > 0 && (
          <Text fz={11} c="slate.6" style={{ whiteSpace: 'nowrap' }}>
            Diskon: -{rupiah(t.discount)}
          </Text>
        )}
      </Table.Td>
      <Table.Td ta="right">
        <Text
          fz="sm"
          fw={700}
          c={t.balance > 0 ? 'red.8' : 'green.8'}
          style={{ whiteSpace: 'nowrap' }}
        >
          {rupiah(t.balance)}
        </Text>
        {t.paid > 0 && (
          <Text fz={11} c="green.8" style={{ whiteSpace: 'nowrap' }}>
            Terbayar: {rupiah(t.paid)}
          </Text>
        )}
      </Table.Td>
      <Table.Td ta="center">
        <Group gap={4} justify="center" wrap="nowrap">
          <StatusBadge status={status} size="xs" />
          {isOverdue(sale) && (
            <Tooltip withArrow fz="xs" label={`Lewat jatuh tempo ${formatDate(sale.dueDate)}`}>
              <Badge size="xs" radius="sm" variant="light" color="red" fw={700}>
                JATUH TEMPO
              </Badge>
            </Tooltip>
          )}
        </Group>
      </Table.Td>
      <Table.Td ta="center">
        <Menu position="bottom-end" withinPortal shadow="md" width={240}>
          <Menu.Target>
            <ActionIcon variant="subtle" color="slate" aria-label={`Aksi ${sale.number}`}>
              <DotsThreeVertical size={18} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item fz="xs" leftSection={<Eye size={14} />} onClick={onOpen}>
              Lihat Rincian
            </Menu.Item>
            {canEdit(sale) && (
              <Menu.Item
                fz="xs"
                leftSection={<PencilSimple size={14} />}
                onClick={() => actions.edit(sale)}
              >
                Ubah Faktur
              </Menu.Item>
            )}
            {canSend(sale) && (
              <Menu.Item
                fz="xs"
                leftSection={<PaperPlaneTilt size={14} />}
                onClick={() => actions.send(sale)}
              >
                Kirim Faktur
              </Menu.Item>
            )}
            {canPay(sale) && (
              <Menu.Item fz="xs" leftSection={<Invoice size={14} />} onClick={onPay}>
                Catat Pembayaran
              </Menu.Item>
            )}
            <Menu.Item
              fz="xs"
              leftSection={<Notebook size={14} />}
              onClick={() => actions.journal(sale)}
            >
              Lihat Jurnal
            </Menu.Item>
            {statusOf(sale) !== 'cancelled' && (
              <Menu.Item fz="xs" leftSection={<Link size={14} />} onClick={onCreateLink}>
                Tautan Invoice
              </Menu.Item>
            )}
            <Menu.Divider />
            <Menu.Label>Ekspor faktur</Menu.Label>
            <SalesExportItems kind="invoice" record={sale} customer={customer} onPdf={() => downloadInvoice(sale, { customer })} />
            <Menu.Divider />
            {canResend(sale) && (
              <Menu.Item
                fz="xs"
                leftSection={<EnvelopeSimple size={14} />}
                onClick={() => actions.resend(sale)}
              >
                Kirim Ulang Email
              </Menu.Item>
            )}
            {canDuplicate(sale) && (
              <Menu.Item
                fz="xs"
                leftSection={<Copy size={14} />}
                onClick={() => actions.duplicate(sale)}
              >
                Duplikat Faktur
              </Menu.Item>
            )}
            {actions.lateFeeOf(sale).amount > 0 && (
              <Menu.Item
                fz="xs"
                leftSection={<Warning size={14} />}
                onClick={() => actions.lateFee(sale)}
              >
                Buat Faktur Denda
              </Menu.Item>
            )}
            {canReturnInvoice(sale) && (
              <Menu.Item
                fz="xs"
                leftSection={<ArrowCounterClockwise size={14} />}
                onClick={() => actions.makeReturn(sale)}
              >
                Buat Retur
              </Menu.Item>
            )}
            {(canVoid(sale) || canDelete(sale)) && <Menu.Divider />}
            {canVoid(sale) && (
              <Menu.Item
                fz="xs"
                color="red"
                leftSection={<Prohibit size={14} />}
                onClick={() => actions.void(sale)}
              >
                Batalkan Faktur
              </Menu.Item>
            )}
            {canDelete(sale) && (
              <>
                <Menu.Item
                  fz="xs"
                  color="red"
                  leftSection={<Trash size={14} />}
                  onClick={() => actions.remove(sale)}
                >
                  Hapus Faktur
                </Menu.Item>
              </>
            )}
          </Menu.Dropdown>
        </Menu>
      </Table.Td>
    </Table.Tr>
  );
}

// Tab "Faktur Penjualan". Dipasang oleh shell modul (Penjualan.jsx).
// params (dari halaman lain): { saleId } membuka rincian, { createFor } membuka form untuk kontak itu.
export default function Invoices({ params }) {
  const { sales, setSales, orders, quotes, contacts, contactsById, salesReturns, setSalesReturns, journals, pbRole, companySettings } =
    useData();
  // Faktur yang sedang dibuka ditentukan alamat halaman, bukan state lokal.
  const detailId = params?.saleId ?? null;
  const [payId, setPayId] = useState(null);
  const [importSpec, setImportSpec] = useState(null);
  // Satu dialog aktif pada satu waktu: { type: 'edit' | 'send' | 'resend' | 'delete', id }.
  const [dialog, setDialog] = useState(null);

  const [tab, setTab] = useState('sent');
  const [status, setStatus] = useState('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState('10');
  const period = useSalesPeriod('invoices', { withAll: true, onPick: () => setPage(1) });
  const { has: inPeriod, range, label } = period;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const periodSales = useMemo(() => sales.filter(inPeriod), [sales, range?.[0], range?.[1]]);
  // Faktur yang baru dibuat massal tidak boleh langsung tersembunyi oleh filter.
  const reveal = (list) => {
    if (!list.every(inPeriod)) period.showAll();
  };

  const { updateSale, recordPayment, recordSend, copyLink } = useSaleActions();

  const openDetail = (id) => goForm({ name: 'invoice', id });
  const closeDetail = () => openLastTab('invoices');

  const createLink = copyLink;

  const savePayment = (payment, returnId) => {
    if (!recordPayment(paying, payment, returnId)) return;
    setPayId(null);
  };

  // B3: pembayaran yang salah input dibatalkan, bukan dihapus — jurnalnya dibalik dan
  // sisa tagihannya kembali. Kredit pelanggan yang sempat terpakai ikut dikembalikan.
  const voidPaymentAt = (saleId, index, reason) => {
    const sale = sales.find((s) => s.id === saleId);
    const payment = sale?.payments?.[index];
    if (!payment || payment.cancelledAt) return setDialog(null);
    const at = nowIso();
    updateSale(saleId, (s) =>
      logActivity(
        {
          ...s,
          payments: s.payments.map((p, i) => (i === index ? voidPayment(p, reason, at) : p)),
        },
        'paymentVoided',
        `${rupiah(payment.amount)} · ${reason}`,
      ),
    );
    if (payment.fromCredit) {
      setSalesReturns((list) => releaseCredit(list, sale.customerId, payment.amount, at, payment.creditAllocations));
    }
    setDialog(null);
    toast(
      'Pembayaran dibatalkan',
      `${rupiah(payment.amount)} pada ${sale.number} tidak lagi menutup tagihan.`,
    );
  };

  // --- aksi faktur ---------------------------------------------------------------
  const closeDialog = () => setDialog(null);

  // Datang dari halaman Kontak lewat "Buat faktur": langsung buka form untuk kontak itu.
  const createFor = params?.createFor;
  useEffect(() => {
    if (createFor) goForm({ name: 'sale-new', customerId: createFor });
  }, [createFor]);

  // Mengirim draf menerbitkan fakturnya: status menjadi Terkirim dan ikut dihitung
  // sebagai piutang. Kirim ulang hanya menambah catatan pengiriman.
  const sendSale = (sale, data, resend) => {
    recordSend(sale, data, resend ? 'resend' : 'send');
    closeDialog();
  };

  // #8: pembatalan tidak menghapus apa pun — fakturnya tetap ada, jurnalnya dibalik.
  const voidSale = (sale, reason) => {
    updateSale(sale.id, (s) =>
      logActivity({ ...s, cancelledAt: nowIso(), cancelReason: reason }, 'cancelled', reason),
    );
    closeDialog();
    toast('Faktur dibatalkan', `${sale.number} dibatalkan — ${reason}.`, 'red');
  };

  // #29: denda ditagih lewat faktur tersendiri supaya nilainya terpisah dari pokok.
  const toLateFeeInvoice = (sale) => goForm({ name: 'sale-new', from: `late:${sale.id}` });
  // Denda yang belum ditagih atas satu faktur, menurut aturan kontrak pelanggannya.
  const lateFeeOf = (sale) => lateFeeQuote(sale, sales, lateFeePolicy(contactsById[sale.customerId]));
  const me = personLabel(pbRole);
  const requestWaiver = (sale, reason) => {
    updateSale(sale.id, (s) =>
      logActivity({ ...s, waiver: { status: 'diajukan', reason, by: me, role: pbRole, at: nowIso() } }, 'waiverRequested', reason, me),
    );
    closeDialog();
    toast('Penghapusan denda diajukan', `${sale.number} menunggu persetujuan ${roleLabel(LATE_FEE_WAIVER_APPROVER)}.`);
  };
  const decideWaiver = (sale, ok, note = '') => {
    updateSale(sale.id, (s) => {
      const waiver = { ...s.waiver, status: ok ? 'disetujui' : 'ditolak', decidedBy: me, decidedRole: pbRole, decidedAt: nowIso(), note };
      const next = ok
        ? { ...s, waiver, cancelledAt: nowIso(), cancelReason: `Denda dihapuskan — ${s.waiver.reason}` }
        : { ...s, waiver };
      return logActivity(next, ok ? 'waived' : 'waiverRejected', note, me);
    });
    closeDialog();
    toast(
      ok ? 'Denda dihapuskan' : 'Penghapusan denda ditolak',
      ok ? `${sale.number} tidak lagi ditagih; jurnalnya dibalik.` : `${sale.number} tetap ditagih.`,
      ok ? undefined : 'red',
    );
  };
  // Approver penghapusan denda: peran yang ditetapkan, atau Superadmin. Pengaju tidak
  // boleh memutuskan pengajuannya sendiri.
  const canDecideWaiver = (sale) =>
    waiverPending(sale)
    && (pbRole === LATE_FEE_WAIVER_APPROVER || pbRole === 'superadmin')
    && (pbRole === 'superadmin' || sale.waiver.by !== me);

  const deleteSale = (sale) => {
    setSales((list) => list.filter((s) => s.id !== sale.id));
    closeDialog();
    if (detailId === sale.id) closeDetail();
    toast('Faktur dihapus', `Draf ${sale.number} dihapus permanen.`, 'red');
  };

  const duplicateSale = (sale) => {
    const days = paymentTerms.find((t) => t.value === sale.term)?.days;
    const copy = duplicateOf(sale, days, sales);
    setSales((list) => [copy, ...list]);
    setTab('draft');
    setPage(1);
    toast('Faktur diduplikat', `Salinan ${sale.number} dibuat sebagai draf ${copy.number}.`);
    goForm({ name: 'invoice', id: copy.id });
  };

  const saveImport = (list) => {
    setSales((old) => [...list, ...old]);
    setImportSpec(null);
    reveal(list);
    setTab(list.every((s) => s.draft) ? 'draft' : 'sent');
    setStatus('all');
    setQuery('');
    setPage(1);
    const drafts = list.filter((s) => s.draft).length;
    toast('Faktur diimpor', drafts ? `${list.length - drafts} terbit, ${drafts} draf.` : `${list.length} faktur terbit.`);
  };

  // #28: satu draf faktur per unit untuk periode yang sama.
  const createBulk = ({ productId, period, date, due, price, customerIds }) => {
    const now = nowIso();
    const produk = products.find((p) => p.id === productId);
    const labelPeriode = formatDate(`${period}-01`).replace(/^\d+ /, '');
    const dibuat = customerIds.map((customerId, i) => {
      const kontak = contactsById[customerId];
      return logActivity(
        {
          ...initialSale(),
          id: `s${Date.now()}${i}`,
          number: nextInvoiceNumber([...sales], date),
          customerId,
          billingAddress: kontak ? formatAddress(kontak.billing) : '',
          date,
          dueDate: due,
          term: 'net30',
          items: [
            {
              productId,
              description: `${produk?.name} periode ${labelPeriode}`,
              qty: 1,
              price,
              tax: productTaxes(produk?.tax, companySettings),
            },
          ],
          memo: `Tagihan rutin ${labelPeriode}`,
          draft: true,
          createdAt: now,
          updatedAt: now,
        },
        'created',
        `Tagihan rutin ${labelPeriode}`,
      );
    });
    // Nomor diurutkan ulang supaya tidak kembar: dibuat berurutan dari satu daftar.
    let urut = sales;
    const hasil = dibuat.map((f) => {
      const bernomor = { ...f, number: nextInvoiceNumber(urut, date) };
      urut = [bernomor, ...urut];
      return bernomor;
    });
    setSales((list) => [...hasil, ...list]);
    reveal(hasil);
    setDialog(null);
    setTab('draft');
    toast('Tagihan rutin dibuat', `${hasil.length} draf faktur untuk periode ${labelPeriode}.`);
  };

  const actions = {
    edit: (sale) => goForm({ name: 'sale-edit', id: sale.id }),
    send: (sale) => setDialog({ type: 'send', id: sale.id }),
    resend: (sale) => setDialog({ type: 'resend', id: sale.id }),
    remove: (sale) => setDialog({ type: 'delete', id: sale.id }),
    duplicate: duplicateSale,
    journal: (sale) => setDialog({ type: 'journal', id: sale.id }),
    void: (sale) => setDialog({ type: 'void', id: sale.id }),
    lateFee: toLateFeeInvoice,
    lateFeeOf,
    lateFeeInvoices: (sale) => lateFeeInvoicesOf(sales, sale.id),
    lateFeePolicy: (sale) => lateFeePolicy(contactsById[sale.customerId]),
    open: (id) => goForm({ name: 'invoice', id }),
    requestWaiver: (sale) => setDialog({ type: 'waive', id: sale.id }),
    approveWaiver: (sale) => decideWaiver(sale, true),
    rejectWaiver: (sale) => setDialog({ type: 'waive-reject', id: sale.id }),
    canDecideWaiver,
    // Retur punya formnya sendiri; fakturnya dibawa lewat rute, bukan state lokal.
    makeReturn: (sale) => goForm({ name: 'return-new', from: `invoice:${sale.id}` }),
    // B3: index pembayaran dipakai sebagai kuncinya, karena pembayaran tidak punya id.
    voidPayment: (sale, index) => setDialog({ type: 'void-payment', id: sale.id, index }),
  };

  const stats = useMemo(() => {
    // Draf belum terbit dan faktur batal tidak lagi menagih: dua-duanya di luar hitungan.
    const issued = periodSales.filter((s) => statusOf(s) !== 'draft' && statusOf(s) !== 'cancelled');
    const sumOf = (list) => {
      const totals = list.map(computeTotals);
      return (k) => totals.reduce((n, t) => n + t[k], 0);
    };
    const sum = sumOf(issued);
    // Faktur lama menagih piutang dari Saldo Awal: bukan penjualan, dan cicilan lamanya bukan kas baru.
    const sold = issued.filter((s) => !s.opening);
    const sumSold = sumOf(sold);
    const paidBefore = issued.reduce((n, s) => n + (s.opening?.paid ?? 0), 0);
    const overdue = periodSales.filter(isOverdue).length;
    const di = range ? ` · ${label}` : '';
    return [
      {
        label: 'Total Penjualan',
        // B5: penjualan neto — seluruh retur mengurangi, baik yang memotong tagihan
        // maupun yang menjadi kredit pelanggan, karena dua-duanya ke Retur Penjualan.
        value: rupiahShort(sumSold('total') - sumSold('returnedTotal')),
        hint: sumSold('returnedTotal')
          ? `${sold.length} faktur terbit${di} · setelah retur ${rupiahShort(sumSold('returnedTotal'))}`
          : `${sold.length} faktur terbit${di}`,
        icon: Invoice,
        color: 'primary',
      },
      {
        label: 'Sisa Tagihan (Piutang)',
        value: rupiahShort(sum('balance')),
        hint: range ? `Dari faktur ${label}` : 'Menunggu pelunasan',
        icon: Clock,
        color: 'orange',
      },
      {
        // Pembayaran atas faktur di periode ini, kapan pun dibayarnya, termasuk cicilan faktur yang belum lunas.
        label: 'Sudah Diterima',
        value: rupiahShort(sum('paid') - paidBefore),
        hint: range ? `Dari faktur ${label}` : 'Termasuk cicilan faktur berjalan',
        icon: Check,
        color: 'green',
      },
      {
        label: 'Lewat Jatuh Tempo',
        value: `${overdue} Faktur`,
        hint: overdue ? `Perlu segera ditagih${di}` : range ? `Tidak ada di ${label}` : 'Tidak ada tunggakan',
        icon: Warning,
        color: overdue ? 'red' : 'gray',
      },
    ];
  }, [periodSales, range, label]);

  // Jumlah per tab dihitung dari seluruh data di periode ini, bukan dari hasil pencarian,
  // supaya angkanya tidak berubah-ubah saat mengetik.
  const tabCounts = useMemo(
    () => Object.fromEntries(tabs.map((t) => [t.value, periodSales.filter(t.match).length])),
    [periodSales],
  );

  const filtered = useMemo(() => {
    const match = tabs.find((t) => t.value === tab).match;
    // Saringan status hanya berlaku di tab "Sudah Dikirim"; draf belum punya status bayar.
    const byStatus =
      tab === 'sent' ? statusFilters.find((f) => f.value === status).match : () => true;
    const q = query.trim().toLowerCase();
    // Pencarian mencakup semua tanggal: mencari faktur lama tidak boleh terlihat seperti fakturnya hilang.
    return (q ? sales : periodSales).filter((s) => {
      if (!match(s) || !byStatus(s)) return false;
      if (!q) return true;
      const c = toCustomer(contactsById[s.customerId]);
      return [s.number, s.ref, c?.name, c?.email].some((v) => v?.toLowerCase().includes(q));
    });
  }, [sales, periodSales, contactsById, tab, status, query]);

  const detail = sales.find((s) => s.id === detailId);
  const paying = sales.find((s) => s.id === payId);
  // Dokumen dialog dibaca ulang dari daftar agar isinya ikut perubahan terbaru.
  const dialogSale = dialog && sales.find((s) => s.id === dialog.id);

  const modals = (
    <>
      {dialogSale && (dialog.type === 'send' || dialog.type === 'resend') && (
        <SendModal
          key={dialogSale.id}
          sale={dialogSale}
          resend={dialog.type === 'resend'}
          onClose={closeDialog}
          onSend={(data) => sendSale(dialogSale, data, dialog.type === 'resend')}
        />
      )}
      {dialog?.type === 'bulk' && (
        <BulkBillingModal
          contacts={contacts.filter(canBeInvoiced)}
          onClose={closeDialog}
          onCreate={createBulk}
        />
      )}
      {dialogSale && dialog.type === 'void' && (
        <ReasonModal
          title="Batalkan Faktur"
          subtitle={dialogSale.opening
            ? `${dialogSale.number} berhenti menagih. Saldo Awal tidak ikut berubah.`
            : `${dialogSale.number} dibatalkan dan jurnalnya dibalik. Fakturnya tetap tersimpan.`}
          label="Alasan pembatalan"
          options={VOID_REASONS}
          confirmLabel="Batalkan faktur"
          onClose={closeDialog}
          onConfirm={(reason) => voidSale(dialogSale, reason)}
        />
      )}
      {dialogSale && dialog.type === 'waive' && (
        <ReasonModal
          title="Ajukan penghapusan denda"
          subtitle={`${dialogSale.number} · ${rupiah(computeTotals(dialogSale).total)}. Disetujui ${roleLabel(LATE_FEE_WAIVER_APPROVER)}; setelah itu faktur denda berhenti menagih dan jurnalnya dibalik.`}
          label="Alasan penghapusan"
          options={WAIVE_REASONS}
          confirmLabel="Ajukan penghapusan"
          color="primary"
          onClose={closeDialog}
          onConfirm={(reason) => requestWaiver(dialogSale, reason)}
        />
      )}
      {dialogSale && dialog.type === 'waive-reject' && (
        <ReasonModal
          title="Tolak penghapusan denda"
          subtitle={`${dialogSale.number} tetap ditagih ke pelanggan.`}
          label="Alasan penolakan"
          options={['Tidak sesuai kebijakan', 'Pelanggan sering terlambat', 'Lainnya']}
          confirmLabel="Tolak penghapusan"
          onClose={closeDialog}
          onConfirm={(note) => decideWaiver(dialogSale, false, note)}
        />
      )}
      {dialogSale && dialog.type === 'void-payment' && (
        <ReasonModal
          title="Batalkan Pembayaran"
          subtitle={`${rupiah(dialogSale.payments[dialog.index].amount)} pada ${dialogSale.number} dibalik jurnalnya. Catatannya tetap tersimpan sebagai jejak.`}
          label="Alasan pembatalan"
          options={PAYMENT_VOID_REASONS}
          confirmLabel="Batalkan pembayaran"
          onClose={closeDialog}
          onConfirm={(reason) => voidPaymentAt(dialogSale.id, dialog.index, reason)}
        />
      )}
      {dialogSale && dialog.type === 'journal' && (
        <JournalModal
          sale={dialogSale}
          journals={saleJournals(dialogSale, salesReturns)}
          onClose={closeDialog}
        />
      )}
      {dialogSale && dialog.type === 'delete' && (
        <DeleteModal
          sale={dialogSale}
          onClose={closeDialog}
          onDelete={() => deleteSale(dialogSale)}
        />
      )}
      <PaymentModal
        sale={paying}
        onClose={() => setPayId(null)}
        onSave={savePayment}
      />
    </>
  );

  if (detail) {
    return (
      <>
        <SaleDetail
          sale={detail}
          source={sourceOf(detail, orders, quotes)}
          onBack={closeDetail}
          onPay={() => setPayId(detail.id)}
          onCreateLink={() => createLink(detail.id)}
          actions={actions}
        />
        {modals}
      </>
    );
  }

  return (
    <Stack gap="lg" p="lg" maw={1440} mx="auto">
      <PageIntro
        title="Faktur Penjualan"
        description="Kelola seluruh tagihan penjualan, invoice ke pelanggan/unit properti, catat penerimaan kas, dan pantau status jatuh tempo pembayaran secara akurat."
        actions={
          <>
            <ActionIcon
              variant="default"
              size="lg"
              radius="md"
              aria-label="Segarkan data penjualan"
            >
              <ArrowsClockwise size={16} />
            </ActionIcon>
            <Button
              variant="default"
              radius="md"
              leftSection={<ClipboardText size={16} />}
              onClick={() => setDialog({ type: 'bulk' })}
            >
              Tagihan Rutin
            </Button>
            <AddMenu
              addLabel="Buat Faktur"
              importLabel="Impor Faktur"
              onAdd={() => goForm({ name: 'sale-new' })}
              onImport={() => setImportSpec(invoiceImport({ sales, contacts, journals, companySettings }))}
            />
          </>
        }
      />

      <StatCards items={stats} />

      <Card withBorder radius="lg" padding={0} bg="white" style={{ overflow: 'hidden' }}>
        <TabBar
          tabs={tabs.map((t) => ({ ...t, label: `${t.label} (${tabCounts[t.value]})` }))}
          value={tab}
          onChange={(v) => {
            setTab(v);
            setPage(1);
          }}
        />
        <ListShell
          flexSearch
          query={query}
          onQuery={(v) => {
            setQuery(v);
            setPage(1);
          }}
          placeholder="Cari nomor transaksi, pelanggan, atau referensi..."
          exportMenu={<SalesExport kind="invoice" documents={filtered} contactsById={contactsById} />}
          filters={
            <>
              {tab === 'sent' && (
                <Select
                  size="sm"
                  radius="md"
                  w={150}
                  allowDeselect={false}
                  aria-label="Saring status pembayaran"
                  data={statusFilters.map((f) => ({ value: f.value, label: f.label }))}
                  value={status}
                  onChange={(v) => {
                    setStatus(v);
                    setPage(1);
                  }}
                />
              )}
              <SalesPeriodSelect period={period} />
            </>
          }
          head={[
            { label: 'No. Transaksi' },
            { label: 'Pelanggan' },
            { label: 'Tanggal' },
            { label: 'Jatuh Tempo' },
            { label: 'Total Faktur', align: 'right' },
            { label: 'Sisa Tagihan', align: 'right' },
            { label: 'Status', align: 'center' },
            { label: 'Aksi', align: 'center', w: 60 },
          ]}
          rows={filtered.map((s) => (
            <SaleRow
              key={s.id}
              sale={s}
              onOpen={() => openDetail(s.id)}
              onPay={() => setPayId(s.id)}
              onCreateLink={() => createLink(s.id)}
              actions={actions}
            />
          ))}
          note={range && query.trim() ? 'Hasil pencarian dari semua tanggal.' : null}
          noun="faktur"
          empty={periodEmpty(period, 'faktur', !query.trim() && status === 'all')}
          minWidth={1100}
          page={page}
          setPage={setPage}
          pageSize={pageSize}
          setPageSize={setPageSize}
        />
      </Card>

      {modals}
      {importSpec && (
        <ImportModal
          spec={importSpec}
          summary={(items) => <OpeningMatch rows={openingMatch({ sales, journals }, importSpec.build(items))} />}
          onClose={() => setImportSpec(null)}
          onSave={saveImport}
        />
      )}
    </Stack>
  );
}
