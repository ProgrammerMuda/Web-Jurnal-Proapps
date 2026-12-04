/* global __APP_VERSION__ */
// Memperbarui halaman yang sedang terbuka saat ada deploy baru di Vercel.
// Setiap build menulis /version.json; halaman mengeceknya tiap menit dan saat tab kembali
// dibuka. Kalau versinya beda, halaman dimuat ulang sendiri, kecuali pengguna sedang mengisi
// form atau membuka modal: di situ tampil tombol "Muat ulang" supaya isian tidak hilang,
// dan pemuatan ulang otomatis menunggu sampai form/modal ditutup.
// Di lokal (npm run dev) komponen ini diam: Vite HMR sudah memperbarui tanpa reload.
import { useEffect, useState } from 'react';
import { Box, Button, Group, Text } from '@mantine/core';

const CHECK_EVERY = 60_000;
const RETRY_WHEN_BUSY = 5_000;

// Sedang mengisi sesuatu: modal terbuka atau kursor ada di kolom isian.
function busy() {
  if (document.querySelector('[role="dialog"]')) return true;
  const el = document.activeElement;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

async function latestVersion() {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()).version ?? null;
  } catch {
    return null;
  }
}

export default function UpdateWatcher() {
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD) return undefined;
    let found = false;
    let retry = null;
    const reloadWhenFree = () => {
      if (!busy()) return window.location.reload();
      setWaiting(true);
      retry ??= setInterval(() => { if (!busy()) window.location.reload(); }, RETRY_WHEN_BUSY);
    };
    const check = async () => {
      if (found) return reloadWhenFree();
      const v = await latestVersion();
      if (v && v !== __APP_VERSION__) {
        found = true;
        reloadWhenFree();
      }
    };
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    const timer = setInterval(check, CHECK_EVERY);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(timer);
      if (retry) clearInterval(retry);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', check);
    };
  }, []);

  if (!waiting) return null;
  return (
    <Box
      role="status"
      pos="fixed"
      bottom={64}
      left="50%"
      px="md"
      py={8}
      bg="white"
      style={{ transform: 'translateX(-50%)', zIndex: 400, borderRadius: 999, boxShadow: '0 0 0 1px rgb(0 0 0 / .08), 0 1px 2px rgb(0 0 0 / .12), 0 4px 8px -4px rgb(0 0 0 / .16)' }}
    >
      <Group gap="sm" wrap="nowrap">
        <Text fz="sm" c="slate.8" style={{ whiteSpace: 'nowrap' }}>Versi baru tersedia</Text>
        <Button size="compact-sm" radius="xl" onClick={() => window.location.reload()}>Muat ulang</Button>
      </Group>
    </Box>
  );
}
