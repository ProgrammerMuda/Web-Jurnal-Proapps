// Kas & Bank: saldo setiap rekening dan transaksi kas terbaru dari semua modul (Penjualan,
// Pembelian, Aset, Transaksi Jurnal, dan Kas & Bank sendiri). Uang yang tidak lewat dokumen
// modul lain dicatat di sini: Terima uang, Kirim uang, Transfer dana.
// #kas-bank → semua rekening; #kas-bank/kecil → hanya Kas Kecil.
import { Badge, Box, Button, Card, Group, Stack, Table, Text, Title, UnstyledButton } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { ArrowsLeftRight, HandCoins, Notebook, PaperPlaneTilt } from '@/components/Icon.jsx';
import { useData } from '@/lib/store.jsx';
import { accountBalances, buildLedger, isCashAccount } from '@/pages/LaporanKeuangan/ledger.js';
import { MODULE_COLOR } from '@/pages/LaporanKeuangan/StatementParts.jsx';
import { TODAY } from '@/pages/Penjualan/data.js';
import { formatDate, rupiah } from '@/pages/Penjualan/utils.js';
import { CashTxModal, JournalFormModal } from './JournalForms.jsx';
import { cashAccounts, isPettyCash } from './journals.js';
import TransferForm from './TransferForm.jsx';

const RECENT = 8;
const go = (href) => { window.location.hash = href.replace(/^#/, ''); window.scrollTo({ top: 0 }); };

function useHash() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash;
}

export default function KasBank() {
  const data = useData();
  const hash = useHash();
  const petty = hash.startsWith('#kas-bank/kecil');
  const ledger = useMemo(() => buildLedger(data), [data.sales, data.salesReturns, data.pb, data.stockMoves, data.products, data.aset, data.journals, data.postedLedger]); // eslint-disable-line react-hooks/exhaustive-deps
  const balances = useMemo(() => accountBalances(ledger, TODAY), [ledger]);
  const [dialog, setDialog] = useState(null);

  const list = cashAccounts.filter((a) => (petty ? isPettyCash(a) : true));
  const codes = new Set(list.map((a) => a.code));
  const total = list.reduce((n, a) => n + (balances[a.code] ?? 0), 0);
  const recent = ledger
    .filter((e) => e.date <= TODAY && e.lines.some((l) => codes.has(l.code)))
    .map((e) => {
      const cash = e.lines.filter((l) => codes.has(l.code));
      const own = e.lines.every((l) => isCashAccount(l.code));
      return { e, inflow: own ? 0 : cash.reduce((n, l) => n + l.debit, 0), outflow: own ? 0 : cash.reduce((n, l) => n + l.credit, 0), transfer: own };
    })
    .reverse()
    .slice(0, RECENT);

  if (hash.startsWith('#kas-bank/transfer/new')) {
    return <TransferForm onBack={() => go('#kas-bank')} onSaved={() => go('#kas-bank')} />;
  }

  return (
    <Stack gap="lg" p="lg" maw={1200} mx="auto" w="100%">
      <Group justify="space-between" align="flex-end" gap="md">
        <Box>
          <Title order={3} fz={20} c="slate.9">{petty ? 'Kas Kecil' : 'Akun Kas & Bank'}</Title>
          <Text fz="sm" c="slate.6">Saldo per {formatDate(TODAY)} dari semua jurnal yang menyentuh rekening ini.</Text>
        </Box>
        <Group gap="xs">
          <Button variant="default" radius="md" leftSection={<Notebook size={16} />} onClick={() => setDialog('jurnal')}>Transaksi jurnal</Button>
          <Button variant="default" radius="md" leftSection={<ArrowsLeftRight size={16} />} onClick={() => go('#kas-bank/transfer/new')}>Transfer dana</Button>
          <Button variant="default" radius="md" leftSection={<PaperPlaneTilt size={16} />} onClick={() => setDialog('kirim')}>Kirim uang</Button>
          <Button radius="md" leftSection={<HandCoins size={16} />} onClick={() => setDialog('terima')}>Terima uang</Button>
        </Group>
      </Group>

      <Card withBorder radius="lg" padding={0} bg="white">
        <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={110}>Kode</Table.Th>
              <Table.Th>Rekening</Table.Th>
              <Table.Th ta="right">Saldo</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {list.map((a) => {
              const v = balances[a.code] ?? 0;
              return (
                <Table.Tr key={a.code} style={{ cursor: 'pointer' }} onClick={() => go(`#daftar-akun/${a.code}`)}>
                  <Table.Td><Text fz="sm" c="slate.6">{a.code}</Text></Table.Td>
                  <Table.Td><Text fz="sm" c="slate.9">{a.name}</Text></Table.Td>
                  <Table.Td ta="right"><Text fz="sm" c={v < 0 ? 'red.7' : 'slate.9'} style={{ fontVariantNumeric: 'tabular-nums' }}>{rupiah(v)}</Text></Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
          <Table.Tfoot>
            <Table.Tr>
              <Table.Td colSpan={2}><Text fz="sm" fw={600} c="slate.9">Total</Text></Table.Td>
              <Table.Td ta="right"><Text fz="sm" fw={600} c={total < 0 ? 'red.7' : 'slate.9'} style={{ fontVariantNumeric: 'tabular-nums' }}>{rupiah(total)}</Text></Table.Td>
            </Table.Tr>
          </Table.Tfoot>
        </Table>
      </Card>

      <Box>
        <Text fz={16} c="slate.9" mb={4}>Transaksi kas terbaru</Text>
        <Text fz="sm" c="slate.6" mb="sm">Penerimaan dan pembayaran dari semua modul. Klik baris untuk melihat jurnalnya.</Text>
        <Card withBorder radius="lg" padding={0} bg="white">
          {recent.length ? (
            <Table verticalSpacing="sm" horizontalSpacing="md" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th w={120}>Tanggal</Table.Th>
                  <Table.Th>Transaksi</Table.Th>
                  <Table.Th w={130}>Modul</Table.Th>
                  <Table.Th ta="right" w={160}>Masuk</Table.Th>
                  <Table.Th ta="right" w={160}>Keluar</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {recent.map(({ e, inflow, outflow, transfer }) => (
                  <Table.Tr key={e.id} style={{ cursor: 'pointer' }} onClick={() => go(e.journalHref)}>
                    <Table.Td><Text fz="sm" c="slate.7">{formatDate(e.date)}</Text></Table.Td>
                    <Table.Td>
                      <Text fz="sm" c="slate.9" lineClamp={1}>{e.title}</Text>
                      <Text fz={12} c="slate.6">#{e.no}{e.ref ? ` · ${e.ref}` : ''}</Text>
                    </Table.Td>
                    <Table.Td><Badge size="sm" radius="sm" variant="light" color={MODULE_COLOR[e.module] ?? 'gray'} tt="none">{e.module}</Badge></Table.Td>
                    <Table.Td ta="right"><Text fz="sm" c="slate.9" style={{ fontVariantNumeric: 'tabular-nums' }}>{transfer ? 'Pindah dana' : inflow ? rupiah(inflow) : '–'}</Text></Table.Td>
                    <Table.Td ta="right"><Text fz="sm" c="slate.9" style={{ fontVariantNumeric: 'tabular-nums' }}>{transfer ? '' : outflow ? rupiah(outflow) : '–'}</Text></Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          ) : (
            <Stack gap={2} align="center" py="xl">
              <Text fz="sm" c="slate.7">Belum ada transaksi kas.</Text>
              <Text fz="sm" c="slate.6">Catat penerimaan atau pengeluaran lewat tombol di atas.</Text>
            </Stack>
          )}
        </Card>
        <Group justify="flex-end" mt="xs">
          <UnstyledButton onClick={() => go('#laporan/arus-kas')}>
            <Text fz="sm" c="primary.7">Lihat Laporan Arus Kas</Text>
          </UnstyledButton>
        </Group>
      </Box>

      {dialog === 'jurnal' && <JournalFormModal opened onClose={() => setDialog(null)} />}
      {['terima', 'kirim'].includes(dialog) && (
        <CashTxModal mode={dialog} opened onClose={() => setDialog(null)} defaultAccount={list[0]?.code ?? null} />
      )}
    </Stack>
  );
}
