// Ringkasan di modal impor aset: apa yang masuk pembukuan dan apa yang perlu dicek dulu.
import { useMemo } from 'react';
import { Stack } from '@mantine/core';
import { Callout } from '@/pages/Pembelian/components.jsx';
import { importEffect } from './assetImport.js';
import { rp } from './ui.jsx';

export default function ImportEffect({ items, spec, assets, openingLines }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const e = useMemo(() => importEffect(spec.build(items), assets, openingLines), [items]);
  return (
    <Stack gap="sm" mb="sm">
      <Callout title="Yang akan dibukukan">
        Nilai perolehan {rp(e.cost)}, akumulasi {rp(e.prior)}, nilai buku {rp(e.cost - e.prior)}.
        {e.paid > 0 && ` Kas, bank, atau hutang ikut tercatat ${rp(e.paid)}.`}
        {e.late.count > 0 && ` Penyusutan yang bulannya sudah lewat langsung dibukukan ${rp(e.late.amount)} untuk ${e.late.count} aset.`}
        {e.waiting > 0 && ` ${e.waiting} aset menunggu aktivasi dan belum masuk pembukuan.`}
      </Callout>
      {e.clash.length > 0 && (
        <Callout tone="warn" title="Bisa tercatat dua kali">
          Menu Saldo Awal sudah berisi {e.clash.join(', ')}. Kosongkan nilainya di sana bila asetnya sama.
        </Callout>
      )}
      {e.twins > 0 && (
        <Callout tone="warn" title={`${e.twins} aset mirip dengan yang sudah tercatat`}>
          Nama, tanggal, nilai, dan lokasinya sama persis. Pastikan file ini belum pernah diimpor.
        </Callout>
      )}
    </Stack>
  );
}
