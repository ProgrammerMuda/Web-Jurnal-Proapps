// Rute menu Migrasi Data (disimpan di hash):
// #migrasi             riwayat migrasi, atau urutan data selama belum ada migrasi
// #migrasi/urutan      urutan data yang disarankan
// #migrasi/baru/<jenis> form tambah migrasi, jenis datanya boleh kosong
// #migrasi/<id>        satu migrasi: cocokkan, ajukan, setujui
// #migrasi/<id>/file   ganti file migrasi itu
import { useEffect, useState } from 'react';

export function parseHash(h) {
  const [, first, second] = h.replace(/^#/, '').split('/');
  if (first === 'baru') return { name: 'baru', kind: second };
  if (first === 'urutan') return { name: 'urutan' };
  return /^\d+$/.test(first ?? '') ? { name: second === 'file' ? 'file' : 'detail', id: Number(first) } : { name: 'hub' };
}
export const formatHash = ({ name, id, kind }) => `#migrasi${{ hub: '', urutan: '/urutan', baru: `/baru${kind ? `/${kind}` : ''}`, detail: `/${id}`, file: `/${id}/file` }[name]}`;

export function go(view) {
  window.location.hash = formatHash(view);
  window.scrollTo({ top: 0 });
}
export function useView() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return parseHash(hash);
}
