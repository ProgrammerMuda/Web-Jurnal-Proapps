// Tag bebas pada faktur dan biaya, untuk mengelompokkan dokumen (mis. proyek, lantai, unit
// usaha) lalu menyaringnya di daftar. Saran diambil dari tag yang sudah pernah dipakai.
import { Badge, Group, MultiSelect, TagsInput } from '@mantine/core';
import { Tag } from '@/components/Icon.jsx';

// Rapikan: buang spasi, kosong, dan duplikat (tanpa beda huruf besar-kecil).
export function cleanTags(values) {
  const seen = new Set();
  return (values ?? []).reduce((out, v) => {
    const t = String(v).trim();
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

export default function TagField({ value, onChange, suggestions = [], description, label = 'Tag' }) {
  return (
    <TagsInput
      size="sm"
      radius="md"
      label={label}
      description={description ?? 'Pilih tag yang sudah ada atau ketik tag baru, lalu Enter. Dipakai untuk menyaring daftar.'}
      placeholder={value.length ? 'Tambah tag' : 'Mis. Lantai 3, Renovasi lobby'}
      data={suggestions}
      value={value}
      onChange={(v) => onChange(cleanTags(v))}
      acceptValueOnBlur
      splitChars={[',']}
      clearable
      leftSection={<Tag size={16} />}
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

// Tag sebagai lencana kecil di baris daftar.
export function TagBadges({ tags }) {
  if (!tags?.length) return null;
  return (
    <Group gap={4} mt={4} wrap="wrap">
      {tags.map((t) => (
        <Badge key={t} size="xs" radius="sm" variant="light" color="slate" tt="none" fw={600}>{t}</Badge>
      ))}
    </Group>
  );
}
