// Data master Metode Pembayaran dan Tag Transaksi. Disimpan di companySettings; isi awal di sini
// dipakai selama pengguna belum mengubahnya. Dokumen menyimpan namanya, jadi mengganti nama ikut
// memperbarui dokumen yang memakainya.
export const sameName = (a, b) => a.trim().toLocaleLowerCase('id-ID') === b.trim().toLocaleLowerCase('id-ID');

// Dipakai pembayaran yang diambil dari saldo kredit, bukan metode yang bisa dipilih.
export const CREDIT_METHOD = 'Kredit pelanggan';
export const MAX_FEE = 1_000_000_000;

const method = (id, name, extra) => ({ id, name, account: null, fee: 0, feeAccount: null, ...extra });
const initialMethods = [
  method('midtrans', 'Midtrans', { account: '1-10005', fee: 1940, feeAccount: '8-10002' }),
  method('bca-va', 'BCA Virtual Account (API)', { account: '1-10003' }),
  method('registered-va', 'Registered Virtual Account'),
  method('company-bank', 'Company Bank Account'),
  method('installment', 'Installment'),
];
export const paymentMethodsOf = (settings) => settings.paymentMethods ?? initialMethods;

export const TAG_COLORS = [
  { value: '#3b82f6', label: 'Biru' },
  { value: '#10b981', label: 'Hijau' },
  { value: '#f59e0b', label: 'Oranye' },
  { value: '#ef4444', label: 'Merah' },
  { value: '#8b5cf6', label: 'Ungu' },
  { value: '#ec4899', label: 'Merah muda' },
  { value: '#0ea5e9', label: 'Biru muda' },
  { value: '#64748b', label: 'Abu-abu' },
];
export const DEFAULT_COLOR = TAG_COLORS[0].value;
const initialTags = ['IPL', 'Sewa', 'Air', 'Listrik', 'Parkir', 'Deposit fit out', 'Home service', 'Denda']
  .map((name) => ({ id: `tag-${name.toLowerCase().replaceAll(' ', '-')}`, name, color: DEFAULT_COLOR }));
export const savedTags = (settings) => settings.tags ?? initialTags;

const taggedDocs = ({ sales, pb, journals }) => [...sales.flatMap((s) => s.payments ?? []), ...pb.invoices, ...journals].filter((d) => d.tags?.length);

/** Tag tersimpan ditambah tag yang diketik langsung di dokumen, beserta jumlah transaksi dan produk pemakainya. */
export function tagList(data) {
  const list = savedTags(data.companySettings).map((t) => ({ ...t, used: 0, products: 0 }));
  const index = new Map(list.map((t) => [t.name.toLocaleLowerCase('id-ID'), t]));
  const count = (docs, field) => docs.flatMap((d) => d.tags ?? []).forEach((name) => {
    const key = name.toLocaleLowerCase('id-ID');
    if (!index.has(key)) {
      const tag = { id: `doc-${key}`, name, color: DEFAULT_COLOR, used: 0, products: 0 };
      index.set(key, tag);
      list.push(tag);
    }
    index.get(key)[field] += 1;
  });
  count(taggedDocs(data), 'used');
  count(data.products, 'products');
  return list;
}

/** Ganti nama tag di semua dokumen dan produk, atau lepaskan bila `to` null. */
export function replaceTag({ setSales, setPb, setJournals, setProducts }, from, to) {
  const swap = (d) =>
    d.tags?.some((t) => sameName(t, from)) ? { ...d, tags: d.tags.flatMap((t) => (sameName(t, from) ? (to ? [to] : []) : [t])) } : d;
  setSales((list) => list.map((s) => (s.payments?.some((p) => p.tags?.length) ? { ...s, payments: s.payments.map(swap) } : s)));
  setPb((pb) => ({ ...pb, invoices: pb.invoices.map(swap) }));
  setJournals((list) => list.map(swap));
  setProducts((list) => list.map(swap));
}

export const methodUsage = (sales, name) =>
  sales.reduce((n, s) => n + (s.payments ?? []).filter((p) => !p.fromCredit && p.method === name).length, 0);
export const renameMethod = (setSales, from, to) =>
  setSales((list) =>
    list.map((s) =>
      s.payments?.some((p) => p.method === from && !p.fromCredit)
        ? { ...s, payments: s.payments.map((p) => (p.method === from && !p.fromCredit ? { ...p, method: to } : p)) }
        : s,
    ),
  );
