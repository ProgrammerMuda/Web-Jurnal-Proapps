// Jurnal lama dari Migrasi Data yang nilainya sudah ada di Saldo Awal: bisa dilihat, tidak dihitung lagi.
import { Button, Table, Text } from '@mantine/core';
import { useState } from 'react';
import { Notebook } from '@/components/Icon.jsx';
import { FormModal } from '@/components/common.jsx';
import { Callout } from '@/pages/Pembelian/components.jsx';
import { formatDate, rupiah } from '@/pages/Penjualan/utils.js';
import { bookable } from '@/pages/SaldoAwal/migrated.js';
import { accountsByCode } from './ledger.js';

export default function OldJournals({ journals, range, match }) {
  const [open, setOpen] = useState(false);
  const kept = new Set(bookable(journals));
  const old = journals.filter((j) => !kept.has(j) && match(j) && j.date >= range[0] && j.date <= range[1]).sort((a, b) => a.date.localeCompare(b.date));
  if (!old.length) return null;
  return (
    <Callout tone="info" title={`${old.length.toLocaleString('id-ID')} jurnal lama sudah termasuk di Saldo Awal`}>
      Jurnal dari migrasi ini tidak dihitung lagi di laporan. <Button variant="subtle" size="compact-xs" onClick={() => setOpen(true)}>Lihat jurnalnya</Button>
      {open && (
        <FormModal opened onClose={() => setOpen(false)} size={820} title="Jurnal lama" subtitle="Nilainya sudah termasuk di Saldo Awal" icon={Notebook} footer={<Button variant="default" radius="md" size="sm" onClick={() => setOpen(false)}>Tutup</Button>}>
          <Table.ScrollContainer minWidth={640}>
            <Table fz="sm" verticalSpacing="xs">
              <Table.Thead><Table.Tr><Table.Th>Tanggal</Table.Th><Table.Th>Nomor</Table.Th><Table.Th>Akun</Table.Th><Table.Th ta="right">Debit</Table.Th><Table.Th ta="right">Kredit</Table.Th></Table.Tr></Table.Thead>
              <Table.Tbody>
                {old.flatMap((j) => j.lines.map((l, i) => (
                  <Table.Tr key={`${j.id}-${i}`}>
                    <Table.Td style={{ whiteSpace: 'nowrap' }}>{!i && formatDate(j.date)}</Table.Td>
                    <Table.Td>{!i && <><Text fz="sm" fw={600}>{j.reference}</Text><Text fz={11} c="slate.6">{j.number}</Text></>}</Table.Td>
                    <Table.Td>{l.code} · {accountsByCode[l.code]?.name}</Table.Td>
                    <Table.Td ta="right">{l.debit ? rupiah(l.debit) : '–'}</Table.Td>
                    <Table.Td ta="right">{l.credit ? rupiah(l.credit) : '–'}</Table.Td>
                  </Table.Tr>
                )))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </FormModal>
      )}
    </Callout>
  );
}
