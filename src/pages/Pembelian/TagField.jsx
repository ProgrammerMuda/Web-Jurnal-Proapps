// Tag bebas pada faktur dan biaya, untuk mengelompokkan dokumen (mis. proyek, lantai, unit
// usaha) lalu menyaringnya di daftar. Saran diambil dari Pengaturan → Tag Transaksi dan tag yang
// sudah pernah dipakai; warnanya juga dari sana.
import { Badge, Group, MultiSelect, TagsInput } from '@mantine/core';
import { Tag } from '@/components/Icon.jsx';
import { useData } from '@/lib/store.jsx';
import { DEFAULT_COLOR, sameName, savedTags } from '@/pages/Pengaturan/transactionMaster.js';

// Rapikan: pisahkan di koma, buang spasi, kosong, dan duplikat (tanpa beda huruf besar-kecil).
export function cleanTags(values) {
  const seen = new Set();
  return (values ?? []).flatMap((v) => String(v).split(',')).reduce((out, v) => {
    const t = v.trim();
    const key = t.toLocaleLowerCase('id-ID');
    if (t && !seen.has(key)) {
      seen.add(key);
      out.push(t);
    }
    return out;
  }, []);
}

// Semua tag yang pernah dipakai di dokumen-dokumen ini, urut abjad.
export const tagsOf = (docs) => cleanTags(docs.flatMap((d) => d.tags ?? [])).sort((a, b) => a.localeCompare(b, 'id-ID'));

// Dokumen lolos saringan bila punya salah satu tag yang dipilih (tanpa saringan: semua lolos).
export const matchTags = (doc, picked) =>
  !picked.length || (doc.tags ?? []).some((t) => picked.some((p) => p.toLocaleLowerCase('id-ID') === t.toLocaleLowerCase('id-ID')));

export default function TagField({ value, onChange, suggestions = [], description, label = 'Tag', ...props }) {
  const { companySettings } = useData();
  return (
    <TagsInput
      size="sm"
      radius="md"
      label={label}
      description={description ?? 'Pilih tag yang sudah ada atau ketik tag baru, lalu Enter. Dipakai untuk menyaring daftar.'}
      placeholder={value.length ? 'Tambah tag' : 'Mis. Lantai 3, Renovasi lobby'}
      data={cleanTags([...savedTags(companySettings).map((t) => t.name), ...suggestions])}
      value={value}
      onChange={(v) => onChange(cleanTags(v))}
      acceptValueOnBlur
      splitChars={[',']}
      clearable
      leftSection={<Tag size={16} />}
      {...props}
    />
  );
}

// Saringan tag di atas daftar. Selalu tampil supaya fiturnya terlihat; selama belum ada
// dokumen bertag, kontrolnya nonaktif dan memberi tahu tag diisi dari form.
export function TagFilter({ options, value, onChange }) {
  const kosong = !options.length;
  return (
    <MultiSelect
      size="sm"
      radius="md"
      w={240}
      disabled={kosong}
      placeholder={value.length ? '' : kosong ? 'Belum ada tag' : 'Semua tag'}
      data={options}
      value={value}
      onChange={onChange}
      searchable
      clearable
      leftSection={<Tag size={16} />}
      aria-label="Saring berdasarkan tag"
    />
  );
}

// Warna teks digelapkan dari warna tagnya supaya tetap terbaca di atas latar mudanya.
export function TagBadge({ name, color, size = 'xs' }) {
  const { companySettings } = useData();
  const c = color ?? savedTags(companySettings).find((t) => sameName(t.name, name))?.color ?? DEFAULT_COLOR;
  return (
    <Badge
      size={size}
      radius="sm"
      variant="light"
      tt="none"
      fw={600}
      styles={{ root: { background: `color-mix(in srgb, ${c} 12%, white)`, color: `color-mix(in srgb, ${c} 60%, black)` } }}
    >
      {name}
    </Badge>
  );
}

// Tag sebagai lencana kecil di baris daftar.
export function TagBadges({ tags }) {
  if (!tags?.length) return null;
  return (
    <Group gap={4} mt={4} wrap="wrap">
      {tags.map((t) => (
        <TagBadge key={t} name={t} />
      ))}
    </Group>
  );
}
