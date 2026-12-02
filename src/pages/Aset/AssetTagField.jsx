import { useState } from 'react';
import { TagsInput } from '@mantine/core';
import { Tag } from '@/components/Icon.jsx';

function tagsFrom(value) {
  const values = Array.isArray(value) ? value : String(value ?? '').split(',');
  const seen = new Set();
  return values.reduce((tags, item) => {
    const tag = String(item).trim();
    const key = tag.toLocaleLowerCase('id-ID');
    if (tag && !seen.has(key)) {
      seen.add(key);
      tags.push(tag);
    }
    return tags;
  }, []);
}

export default function AssetTagField({ assets, value, onChange }) {
  const [suggestions, setSuggestions] = useState(() =>
    tagsFrom(assets.flatMap((asset) => tagsFrom(asset.tag))).sort((a, b) => a.localeCompare(b, 'id-ID')),
  );
  const tags = tagsFrom(value);
  const handleChange = (next) => {
    const selected = tagsFrom(next);
    setSuggestions((current) =>
      tagsFrom([...current, ...selected]).sort((a, b) => a.localeCompare(b, 'id-ID')),
    );
    onChange(selected.join(', '));
  };

  return (
    <TagsInput
      size="sm"
      radius="md"
      label="Tag"
      description="Pilih beberapa tag atau ketik tag baru, lalu Enter."
      placeholder={tags.length ? 'Tambah tag' : 'Pilih atau ketik tag baru'}
      data={suggestions}
      value={tags}
      onChange={handleChange}
      acceptValueOnBlur
      splitChars={[',']}
      clearable
      leftSection={<Tag size={16} />}
    />
  );
}
