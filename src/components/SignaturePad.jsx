// Kotak tanda tangan: digambar dengan mouse, jari, atau stylus. Nilainya garis vektor
// { ratio, strokes } dengan titik 0–1, jadi bisa dicetak tajam di PDF berapa pun ukurannya.
import { useEffect, useRef, useState } from 'react';
import { Box, Button, Group, Input, Text } from '@mantine/core';
import { ArrowCounterClockwise, PencilSimple, UploadSimple } from '@/components/Icon.jsx';

const HEIGHT = 160;
const NONE = [];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

// Ubah piksel gelap menjadi garis tipis. Format yang sama dipakai pad gambar tangan,
// pratinjau, dan PDF, sehingga hasil unggah tidak hilang saat dokumen dicetak.
function traceSignature(image) {
  const work = document.createElement('canvas');
  work.width = 240;
  work.height = 80;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, work.width, work.height);
  const scale = Math.min(work.width / image.width, work.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  ctx.drawImage(image, (work.width - width) / 2, (work.height - height) / 2, width, height);
  const pixels = ctx.getImageData(0, 0, work.width, work.height).data;
  const dark = (x, y) => {
    const i = (y * work.width + x) * 4;
    return (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3 < 170;
  };
  let left = work.width;
  let right = -1;
  let top = work.height;
  let bottom = -1;
  for (let y = 0; y < work.height; y++) for (let x = 0; x < work.width; x++) {
    if (!dark(x, y)) continue;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (right < left) return null;
  left = Math.max(0, left - 2);
  right = Math.min(work.width - 1, right + 2);
  top = Math.max(0, top - 2);
  bottom = Math.min(work.height - 1, bottom + 2);
  const boxWidth = right - left + 1;
  const boxHeight = bottom - top + 1;
  const strokes = [];
  for (let y = top; y <= bottom; y++) {
    let start = -1;
    for (let x = left; x <= right + 1; x++) {
      const ink = x <= right && dark(x, y);
      if (ink && start < 0) start = x;
      if (!ink && start >= 0) {
        strokes.push([[(start - left) / boxWidth, (y - top) / boxHeight], [(x - left) / boxWidth, (y - top) / boxHeight]]);
        start = -1;
      }
    }
  }
  return { ratio: boxWidth / boxHeight, strokes, source: 'upload' };
}

export default function SignaturePad({ label, description, value, onChange, error, withAsterisk }) {
  const canvas = useRef(null);
  const drawing = useRef(null);
  const fileInput = useRef(null);
  const [uploadError, setUploadError] = useState('');
  const strokes = value?.strokes ?? NONE;

  const upload = (ev) => {
    const file = ev.currentTarget.files?.[0];
    ev.currentTarget.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setUploadError('Gunakan gambar PNG, JPG, atau WebP.');
      return;
    }
    if (file.size > MAX_IMAGE_SIZE) {
      setUploadError('Ukuran gambar maksimal 5 MB.');
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      const traced = traceSignature(image);
      if (!traced) {
        setUploadError('Tanda tangan tidak terlihat. Gunakan gambar dengan tinta gelap.');
        return;
      }
      setUploadError('');
      onChange(traced);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      setUploadError('Gambar tidak dapat dibaca. Coba berkas lain.');
    };
    image.src = url;
  };

  // Gambar ulang dari nilai setiap kali nilainya atau ukuran kotaknya berubah.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return undefined;
    const paint = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = el.clientWidth;
      el.width = w * dpr;
      el.height = HEIGHT * dpr;
      const ctx = el.getContext('2d');
      ctx.scale(dpr, dpr);
      ctx.lineWidth = value?.source === 'upload' ? 3 : 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0f172a';
      const ratio = value?.ratio || w / HEIGHT;
      const drawWidth = Math.min(w, HEIGHT * ratio);
      const drawHeight = drawWidth / ratio;
      const topOffset = HEIGHT - drawHeight;
      for (const st of strokes) {
        if (!st.length) continue;
        ctx.beginPath();
        ctx.moveTo(st[0][0] * drawWidth, topOffset + st[0][1] * drawHeight);
        (st.length > 1 ? st.slice(1) : [[st[0][0] + 0.002, st[0][1]]]).forEach((p) => ctx.lineTo(p[0] * drawWidth, topOffset + p[1] * drawHeight));
        ctx.stroke();
      }
    };
    paint();
    const ro = new ResizeObserver(paint);
    ro.observe(el);
    return () => ro.disconnect();
  }, [strokes, value?.ratio, value?.source]);

  const point = (ev) => {
    const r = canvas.current.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))];
  };
  const down = (ev) => {
    ev.preventDefault();
    canvas.current.setPointerCapture(ev.pointerId);
    drawing.current = [point(ev)];
  };
  const move = (ev) => {
    if (!drawing.current) return;
    const p = point(ev);
    const last = drawing.current[drawing.current.length - 1];
    drawing.current.push(p);
    // Garis sementara digambar langsung; nilainya baru disimpan saat jari diangkat.
    const ctx = canvas.current.getContext('2d');
    const w = canvas.current.clientWidth;
    ctx.beginPath();
    ctx.moveTo(last[0] * w, last[1] * HEIGHT);
    ctx.lineTo(p[0] * w, p[1] * HEIGHT);
    ctx.stroke();
  };
  const up = () => {
    if (!drawing.current) return;
    const st = drawing.current.map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
    drawing.current = null;
    onChange({ ratio: canvas.current.clientWidth / HEIGHT, strokes: [...strokes, st] });
  };

  return (
    <Input.Wrapper label={label} error={error} withAsterisk={withAsterisk}>
      {description && <Text fz="xs" c="slate.6" mt={4} mb="sm">{description}</Text>}
      <Box
        style={{
          position: 'relative',
          border: `1px ${error ? 'solid var(--mantine-color-red-6)' : 'dashed var(--mantine-color-gray-4)'}`,
          borderRadius: 'var(--mantine-radius-md)',
          background: 'var(--mantine-color-slate-0)',
        }}
      >
        <canvas
          ref={canvas}
          aria-label={label}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          style={{ display: 'block', width: '100%', height: HEIGHT, touchAction: 'none', cursor: 'crosshair' }}
        />
        {!strokes.length && (
          <Group gap={6} justify="center" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
            <PencilSimple size={16} color="var(--mantine-color-slate-5)" />
            <Text fz="sm" c="slate.5">Gambar tanda tangan di sini</Text>
          </Group>
        )}
        <Box style={{ position: 'absolute', left: 16, right: 16, bottom: 36, borderTop: '1px solid var(--mantine-color-gray-3)', pointerEvents: 'none' }} />
      </Box>
      <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} style={{ display: 'none' }} aria-label="Pilih gambar tanda tangan" />
      <Group justify="space-between" align="center" gap="sm" wrap="wrap" mt="sm" pt="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
        <Box>
          <Text fz="sm" fw={600} c="slate.9">Atau gunakan gambar tanda tangan</Text>
          <Text fz="xs" c="slate.6">PNG, JPG, WebP · maks. 5 MB · tinta gelap di latar terang</Text>
        </Box>
        <Button size="sm" radius="md" variant="default" leftSection={<UploadSimple size={16} />} onClick={() => fileInput.current?.click()}>
          {value?.source === 'upload' ? 'Ganti gambar' : 'Pilih gambar'}
        </Button>
      </Group>
      {uploadError && <Text fz="xs" c="red.7" mt={5}>{uploadError}</Text>}
      {!!strokes.length && <Group justify="flex-end" mt={6}>
        <Button size="compact-xs" variant="subtle" color="slate" leftSection={<ArrowCounterClockwise size={13} />} onClick={() => onChange(null)}>
          Hapus tanda tangan
        </Button>
      </Group>}
    </Input.Wrapper>
  );
}
