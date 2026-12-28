// Impor Excel untuk Penawaran. Kolom dan aturan yang sama dengan faktur ada di saleImport.js.
import { exampleDate } from '@/lib/today.js';
import { keyOf } from '@/lib/importSheet.js';
import { lockedMessage, periodLocked } from './data.js';
import { initialQuote, QUOTE_VALID_DAYS } from './quotes.js';
import { refField, saleImport, termField, termOf, termsField } from './saleImport.js';
import { addDays } from './utils.js';

export const quoteImport = ({ quotes, contacts, companySettings }) =>
  saleImport({
    word: 'penawaran',
    code: 'PNW',
    title: 'Impor Penawaran',
    file: 'template-impor-penawaran-penjualan.xlsx',
    noun: 'Penawaran Penjualan',
    sheet: 'Template Penawaran',
    idPrefix: 'q',
    taken: new Set(quotes.map((q) => keyOf(q.number))),
    contacts,
    companySettings,
    dateLabel: 'Tanggal Penawaran',
    dateRule: 'Tanggal di periode yang sudah ditutup ditolak.',
    general: (once) => [
      { key: 'due', label: 'Berlaku Sampai', hint: 'DD/MM/YYYY', width: 24, date: true, rule: `Batas berlakunya harga. Kosong berarti ${QUOTE_VALID_DAYS} hari setelah Tanggal Penawaran. ${once}`, example: exampleDate(14) },
      termField('Kosong berarti memakai termin pelanggan.', once),
      refField(once),
    ],
    extras: (once) => [termsField(once)],
    status: ['Menunggu Jawaban', 'Draf'],
    statusRule: 'Kosong berarti Menunggu Jawaban. Draf masih bisa diubah.',
    verify({ s, errors }) {
      if (periodLocked(s.date)) errors.push(lockedMessage(s.date));
      if (s.date && s.due && s.due < s.date) errors.push('Berlaku Sampai tidak boleh sebelum Tanggal Penawaran');
    },
    detail: (s, customer, common) => ({
      ...initialQuote(),
      ...common,
      dueDate: s.due || addDays(s.date, QUOTE_VALID_DAYS),
      term: termOf(s, customer),
      terms: s.terms,
    }),
  });
