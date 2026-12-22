// Modal impor transaksi jurnal; dipakai di halaman Tambah Transaksi Jurnal dan Daftar Akun.
import { useState } from 'react';
import { notifications } from '@mantine/notifications';
import { CheckCircle } from '@/components/Icon.jsx';
import ImportModal from '@/components/ImportModal.jsx';
import { useData } from '@/lib/store.jsx';
import { journalImport } from './journalImport.js';

export default function JournalImportModal({ onClose }) {
  const { journals, addJournals } = useData();
  const [spec] = useState(() => journalImport(journals));
  const save = (records) => {
    addJournals(records);
    onClose();
    const numbers = records.map((j) => j.number);
    // Nomor berurutan per bulan, jadi rentang hanya benar bila semua jurnal di bulan yang sama.
    const oneMonth = new Set(records.map((j) => j.date.slice(0, 7))).size === 1;
    notifications.show({
      color: 'green',
      icon: <CheckCircle size={18} />,
      title: `${records.length.toLocaleString('id-ID')} jurnal tersimpan`,
      message: numbers.length <= 4 ? `Nomor ${numbers.join(', ')}.` : oneMonth ? `Nomor ${numbers[0]} sampai ${numbers.at(-1)}.` : 'Tersebar di beberapa bulan. Atur periode laporan untuk melihat semuanya.',
      radius: 'md',
      withBorder: true,
    });
    window.location.hash = 'laporan/jurnal-umum';
    window.scrollTo({ top: 0 });
  };
  return <ImportModal spec={spec} onClose={onClose} onSave={save} />;
}
