// Filter tag bersama semua laporan keuangan dan detail akun. Yang disaring adalah jurnal utuh,
// bukan barisnya, jadi debit dan kredit tetap sama. Jurnal dengan beberapa tag terpilih dihitung sekali.
import { Box, MultiSelect, Text } from '@mantine/core';
import { useMemo, useState } from 'react';
import { Tag } from '@/components/Icon.jsx';
import { useData } from '@/lib/store.jsx';
import { cleanTags, matchTags, tagsOf } from '@/pages/Pembelian/TagField.jsx';
import { sameName, savedTags } from '@/pages/Pengaturan/transactionMaster.js';
import { hashTags, NO_TAG, saveHashTags } from './tagHash.js';

const NONE = [];

// Lolos bila punya salah satu tag terpilih; "Tanpa tag" meloloskan yang tidak bertag.
function matcher(picked) {
  const tags = picked.filter((t) => t !== NO_TAG);
  const untagged = picked.includes(NO_TAG);
  return (doc) => !picked.length || (doc.tags?.length ? tags.length > 0 && matchTags(doc, tags) : untagged);
}

/**
 * `ledger`: buku besar lengkap. Mengembalikan buku besar tersaring, pencocok dokumen (`match`),
 * teks untuk kepala laporan dan ekspor, serta kontrolnya: `control(props)` untuk
 * baris filter biasa, `field` untuk kartu periode. Keduanya null bila tidak ada yang bisa disaring.
 */
export function useTagFilter(ledger) {
  const { companySettings, postedLedger } = useData();
  const [raw, setRaw] = useState(hashTags);

  const used = useMemo(() => tagsOf(ledger), [ledger]);
  // Buku besar tim belum membawa tag sama sekali: filternya tidak ditampilkan.
  const hidden = !!postedLedger && !used.length;
  const names = cleanTags([...(companySettings ? savedTags(companySettings).map((t) => t.name) : []), ...used, ...raw.filter((t) => t !== NO_TAG)]);
  const picked = hidden ? [] : [...new Set(raw.map((t) => names.find((n) => sameName(n, t)) ?? t))];

  const chosen = hidden ? NONE : raw;
  const match = useMemo(() => matcher(chosen), [chosen]);
  const rows = useMemo(() => (chosen.length ? ledger.filter(match) : ledger), [ledger, chosen, match]);

  const text = picked.length ? `Tag: ${picked.map((t) => (t === NO_TAG ? 'Tanpa tag' : t)).join(', ')}` : '';
  const control = (props) => hidden ? null : (
    <MultiSelect
      size="sm"
      radius="md"
      aria-label="Tag"
      placeholder={picked.length ? '' : 'Semua tag'}
      nothingFoundMessage="Tag tidak ditemukan"
      data={[{ value: NO_TAG, label: 'Tanpa tag' }, ...names.map((n) => ({ value: n, label: n }))]}
      value={picked}
      onChange={(v) => { saveHashTags(v); setRaw(v); }}
      searchable
      clearable
      leftSection={<Tag size={16} />}
      // Tanpa ini kolom ketiknya turun ke baris kosong di kontrol yang sempit.
      styles={{ inputField: { minWidth: 32 } }}
      {...props}
    />
  );
  return {
    ledger: rows,
    match,
    active: picked.length > 0,
    text,
    // Ditempel ke baris periode, yang tampil di layar, cetakan, dan semua ekspor.
    suffix: text && ` · ${text}`,
    control,
    field: !hidden && (
      <Box>
        <Text fz="sm" fw={500} c="slate.9" mb={6}>Tag</Text>
        {control()}
      </Box>
    ),
  };
}
