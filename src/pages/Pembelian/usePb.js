import { useMemo } from 'react';
import { notifications } from '@mantine/notifications';
import { useData } from '@/lib/store.jsx';
import { pvStatus } from './utils.js';
import { settleFullAdvance } from './autoSettle.js';
import { nowStamp } from './permissions.js';

// Akses state Pembelian + aksi sederhana (tambah / ubah dokumen).
export function usePb() {
  const { pb, setPb, pbRole, setPbRole, resetPb, warehouses, contacts } = useData();
  return useMemo(() => {
    // Dokumen pembelian lama tetap memakai vendor; biaya boleh memakai kontak jenis apa pun.
    // Snapshot pada biaya menjaga nama dan rekening penerima saat kontak tidak lagi tersedia.
    const contactPayees = contacts.map((c) => ({
      id: `contact:${c.id}`,
      contactId: c.id,
      source: 'contact',
      name: c.displayName?.trim() || c.company?.trim() || c.number || c.id,
      company: c.company,
      types: c.types,
      bank: c.banks?.find((b) => b.number) ?? c.banks?.[0] ?? null,
      email: c.email,
      phone: c.phone || c.mobile,
      archived: !!c.archived,
    }));
    const savedPayees = [...pb.invoices].reverse().map((i) => i.recipientSnapshot).filter(Boolean);
    const vendorsById = Object.fromEntries([...pb.prs.map(p => p.recipientSnapshot).filter(Boolean), ...savedPayees, ...pb.vendors, ...contactPayees].map((v) => [v.id, v]));
    const expensePayees = [
      ...contactPayees.filter((c) => !c.archived).sort((a, b) => a.name.localeCompare(b.name, 'id')),
      ...pb.vendors.map((v) => ({ ...v, source: 'vendor' })),
    ];
    const byId = (kind) => Object.fromEntries(pb[kind].map((d) => [d.id, d]));
    return {
      ...pb,
      // Master gudang dipakai saat PO dibuat (gudang tujuan bawaan) dan saat dokumen
      // menampilkan nama gudangnya.
      warehouses,
      reset: resetPb,
      role: pbRole,
      setRole: setPbRole,
      vendorsById,
      expensePayees,
      fppbjById: byId('fppbj'),
      posById: byId('pos'),
      receiptsById: byId('receipts'),
      invoicesById: byId('invoices'),
      prsById: byId('prs'),
      vouchersById: byId('vouchers'),
      // Payment Voucher yang memuat satu Payment Request tertentu.
      voucherOfPr: (prId) => pb.vouchers.find((v) => v.prIds?.includes(prId) && pvStatus(v) !== 'ditolak')
        ?? pb.vouchers.find((v) => v.prIds?.includes(prId)),
      // PR multi-vendor menerbitkan satu PV per vendor.
      vouchersOfPr: (prId) => pb.vouchers.filter((v) => v.prIds?.includes(prId)),
      // Setiap perubahan dokumen ikut menutup otomatis pesanan yang dibayar penuh di muka
      // begitu barangnya diterima (lihat autoSettle.js).
      // Jam pencatatannya disimpan untuk stempel tanda tangan elektronik di PDF.
      add: (kind, doc) => {
        const saved = { ...doc, createdAt: nowStamp() };
        setPb((s) => settleFullAdvance({ ...s, [kind]: [saved, ...s[kind]] }));
      },
      update: (kind, id, fn) =>
        setPb((s) => settleFullAdvance({ ...s, [kind]: s[kind].map((d) => (d.id === id ? fn(d) : d)) })),
      settle: () => setPb(settleFullAdvance),
      // ctx ringkas untuk fungsi hitung di utils.js
      calc: {
        pos: pb.pos,
        receipts: pb.receipts,
        invoices: pb.invoices,
        prs: pb.prs,
        returns: pb.returns,
      },
    };
  }, [pb, pbRole, setPb, setPbRole, resetPb, warehouses, contacts]);
}

export const toast = (message, title = 'Berhasil') =>
  notifications.show({ title, message, color: 'green' });
