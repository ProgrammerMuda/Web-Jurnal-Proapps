// Aturan impor Excel untuk Kontak. Kolom dan syaratnya mengikuti form Tambah Kontak
// (ContactFormModal). Satu baris = satu kontak dengan paling banyak satu rekening bank.
import { checkCells, importTemplate, keyOf } from '@/lib/importSheet.js';
import { nowIso } from '@/pages/Penjualan/utils.js';
import { apAccounts, arAccounts, banks, contactTerms, contactTypes, emptyContact, idTypes, provinces, salutations } from './data.js';
import { fullName, generateContactNumber, isEmail } from './utils.js';

const UTAMA = 'INFORMASI UTAMA';
const PIC = 'KONTAK PERSON / PIC';
const TAGIH = 'ALAMAT PENAGIHAN';
const KIRIM = 'ALAMAT PENGIRIMAN';
const BANK = 'REKENING BANK';
const AKUN = 'PEMETAAN AKUN & TERMIN';

const cityProvince = new Map(Object.entries(provinces).flatMap(([p, list]) => list.map((c) => [c, p])));
const accountText = (o) => o.label.replace(' - ', ' · ');
const accountCode = (options, text) => options.find((o) => accountText(o) === text)?.value ?? null;

// Kolom angka di form hanya menerima digit; pemisah yang lazim ditulis di Excel dibuang.
const DIGITS = { idNumber: 16, npwp: 16, mobile: 15, phone: 15, billingZip: 5, shippingZip: 5, bankNumber: null };

const addressFields = (prefix, group, name) => {
  const by = prefix === 'billing' ? '' : ' Pengiriman';
  const empty = prefix === 'billing' ? '' : ' Kosongkan keempat kolom pengiriman bila sama dengan alamat penagihan.';
  return [
    { key: `${prefix}Address`, label: `Alamat ${name}`, group, width: 44, rule: `Jalan, nomor gedung atau rumah, kelurahan, kecamatan.${empty}`, example: 'Jl. TB Simatupang No. 21' },
    { key: `${prefix}Province`, label: `Provinsi${by}`, group, width: 22, options: Object.keys(provinces), rule: 'Pilih dari daftar. Boleh kosong bila kota sudah diisi; provinsinya terisi otomatis.', example: 'DKI Jakarta' },
    { key: `${prefix}City`, label: `Kota / Kabupaten${by}`, group, width: 26, options: [...cityProvince.keys()], ref: { sheet: 'Referensi Wilayah', label: 'Kota / Kabupaten', extra: { label: 'Provinsi', values: [...cityProvince.values()] } }, unknown: 'tidak ada di lembar Referensi Wilayah', rule: 'Pilih dari lembar Referensi Wilayah. Harus sesuai provinsinya.', example: 'Jakarta Selatan' },
    { key: `${prefix}Zip`, label: `Kode Pos${by}`, group, width: 16, rule: 'Maksimal 5 angka.', example: '12560' },
  ];
};

const contactFields = (groups) => [
  { key: 'displayName', label: 'Nama Tampilan', group: UTAMA, width: 34, required: true, rule: 'Nama yang tercetak pada faktur, kwitansi, dan laporan. Gabungan nama dan email harus unik.', example: 'CV Mitra Teknik' },
  { key: 'types', label: 'Tipe Kontak', group: UTAMA, width: 28, required: true, multi: true, options: contactTypes.map((t) => t.label), ref: { sheet: 'Referensi Tipe', label: 'Tipe Kontak', extra: { label: 'Keterangan', values: contactTypes.map((t) => t.long) } }, unknown: 'tidak ada di lembar Referensi Tipe', rule: `${contactTypes.map((t) => t.label).join(', ')}. Boleh lebih dari satu, pisahkan dengan koma.`, example: 'Pelanggan, Pemasok / Vendor' },
  { key: 'email', label: 'Email Utama', group: UTAMA, width: 30, required: true, rule: 'Alamat email yang valid.', example: 'admin@contoh.co.id' },
  { key: 'company', label: 'Nama Perusahaan', group: UTAMA, width: 34, rule: 'Nama perusahaan atau bisnis.', example: 'CV Mitra Teknik' },
  { key: 'groups', label: 'Grup Kontak', group: UTAMA, width: 24, multi: true, options: groups, ref: { sheet: 'Referensi Grup', label: 'Grup Kontak' }, unknown: 'belum ada di Kelola Grup', rule: 'Boleh lebih dari satu, pisahkan dengan koma. Tambahkan grup baru lebih dulu lewat Aksi lainnya, Kelola Grup.', example: groups[0] },
  { key: 'mobile', label: 'No. Handphone', group: UTAMA, width: 20, rule: 'Maksimal 15 angka. Spasi, tanda hubung, dan tanda tambah diabaikan.', example: '081234567890' },
  { key: 'phone', label: 'No. Telepon Kantor', group: UTAMA, width: 20, rule: 'Maksimal 15 angka.', example: '0215550192' },
  { key: 'idType', label: 'Jenis Identitas', group: UTAMA, width: 18, options: idTypes.map((t) => t.short), rule: 'KTP, SIM, atau Paspor. Kosong berarti KTP.', example: 'KTP' },
  { key: 'idNumber', label: 'Nomor Identitas', group: UTAMA, width: 22, rule: 'Maksimal 16 angka.', example: '3174000000000001' },
  { key: 'npwp', label: 'NPWP', group: UTAMA, width: 22, rule: 'Maksimal 16 angka. Titik dan tanda hubung diabaikan.', example: '0012345678012000' },
  { key: 'notes', label: 'Catatan', group: UTAMA, width: 36, rule: 'Keterangan pendukung.', example: 'Hubungi lewat email' },

  { key: 'salutation', label: 'Sapaan', group: PIC, width: 18, options: salutations, rule: `${salutations.join(', ')}.`, example: 'Bapak' },
  { key: 'firstName', label: 'Nama Depan', group: PIC, width: 20, rule: 'Nama depan orang yang mewakili.', example: 'Hendra' },
  { key: 'middleName', label: 'Nama Tengah', group: PIC, width: 20, rule: 'Nama tengah.' },
  { key: 'lastName', label: 'Nama Belakang', group: PIC, width: 20, rule: 'Nama belakang.', example: 'Wijaya' },

  ...addressFields('billing', TAGIH, 'Penagihan'),
  ...addressFields('shipping', KIRIM, 'Pengiriman'),

  { key: 'bank', label: 'Nama Bank', group: BANK, width: 28, options: banks, ref: { sheet: 'Referensi Bank', label: 'Nama Bank' }, unknown: 'tidak ada di lembar Referensi Bank', rule: 'Wajib bila kolom rekening lain diisi. Rekening kedua dan seterusnya ditambahkan lewat Ubah kontak.', example: 'BCA' },
  { key: 'bankNumber', label: 'Nomor Rekening', group: BANK, width: 24, rule: 'Hanya angka. Wajib bila Nama Bank diisi.', example: '1234567890' },
  { key: 'bankHolder', label: 'Atas Nama', group: BANK, width: 28, rule: 'Nama pemilik rekening.', example: 'CV Mitra Teknik' },
  { key: 'bankBranch', label: 'Kantor Cabang', group: BANK, width: 24, rule: 'Cabang pembukaan rekening.', example: 'KCU Cilandak' },

  { key: 'arAccount', label: 'Akun Piutang', group: AKUN, width: 38, byCode: true, options: arAccounts.map(accountText), ref: { sheet: 'Referensi Akun', label: 'Akun Piutang' }, unknown: 'tidak ada di pilihan akun piutang', rule: 'Untuk membukukan tagihan ke pelanggan ini. Boleh ditulis kodenya saja.', example: arAccounts[0] && accountText(arAccounts[0]) },
  { key: 'apAccount', label: 'Akun Hutang', group: AKUN, width: 38, byCode: true, options: apAccounts.map(accountText), ref: { sheet: 'Referensi Akun', label: 'Akun Hutang' }, unknown: 'tidak ada di pilihan akun hutang', rule: 'Untuk membukukan tagihan dari pemasok ini. Boleh ditulis kodenya saja.', example: apAccounts[0] && accountText(apAccounts[0]) },
  { key: 'termDays', label: 'Termin', hint: 'hari', group: AKUN, width: 16, rule: 'Jumlah hari jatuh tempo, 0 sampai 365. 0 berarti tunai langsung. Kosong berarti 30.', example: '30' },
];

const SHIPPING = ['shippingAddress', 'shippingProvince', 'shippingCity', 'shippingZip'];
const BANKING = ['bank', 'bankNumber', 'bankHolder', 'bankBranch'];
const addressOf = (v, p) => ({ address: v[`${p}Address`], province: v[`${p}Province`] || null, city: v[`${p}City`] || null, zip: v[`${p}Zip`] });

/** Spesifikasi ImportModal. build() mengembalikan kontak lengkap yang siap disimpan. */
export function contactImport({ contacts, groups }) {
  const fields = contactFields(groups);
  const labelOf = Object.fromEntries(fields.map((f) => [f.key, f.label]));

  return {
    noun: 'kontak',
    title: 'Impor Kontak',
    file: 'template-impor-kontak.xlsx',
    fields,
    template: () =>
      importTemplate({
        noun: 'KONTAK',
        title: 'Template impor kontak',
        sheet: 'Template Kontak',
        intro: 'Isi mulai baris 6. Kolom (*) wajib. Satu baris = satu kontak baru. Lihat lembar petunjuk dan lembar referensi untuk pilihannya.',
        fields,
        notes: [
          ['Nomor kontak', 'Dibuat otomatis saat disimpan.'],
          ['Denda keterlambatan', 'Kontak baru memakai aturan bawaan. Ubah per kontak lewat Ubah kontak, Pemetaan Akun.'],
        ],
        examples: [
          ['CV Mitra Teknik | Pemasok / Vendor', 'admin@contoh.co.id | BCA 1234567890 | Termin 15', 'Pemasok dengan rekening'],
          ['AAG1201 | Unit', 'penghuni@contoh.co.id | Jl. Pemuda No. 88 | Kota Semarang', 'Unit penghuni'],
        ],
      }),
    check(rows) {
      const pair = (name, email) => `${keyOf(name)}|${keyOf(email)}`;
      const stored = new Set(contacts.map((c) => pair(c.displayName, c.email)));
      const seen = new Map();
      return rows.map(({ n, cells }) => {
        const { values: v, errors } = checkCells(cells, fields);
        if (v.email && !isEmail(v.email)) errors.push(`Format email "${v.email}" tidak valid`);
        for (const [key, max] of Object.entries(DIGITS)) {
          const digits = v[key].replace(/[\s.()+-]/g, '');
          if (/\D/.test(digits)) errors.push(`${labelOf[key]} "${v[key]}" hanya boleh angka`);
          else if (max && digits.length > max) errors.push(`${labelOf[key]} maksimal ${max} angka`);
          else v[key] = digits;
        }
        for (const p of ['billing', 'shipping']) {
          const city = v[`${p}City`];
          const home = cityProvince.get(city);
          if (city && !v[`${p}Province`] && cells[`${p}Province`] === '') v[`${p}Province`] = home;
          else if (city && v[`${p}Province`] && v[`${p}Province`] !== home) errors.push(`${labelOf[`${p}City`]} "${city}" bukan di ${v[`${p}Province`]}`);
        }
        if (BANKING.some((k) => cells[k] !== ''))
          for (const k of ['bank', 'bankNumber']) if (cells[k] === '') errors.push(`${labelOf[k]} wajib diisi bila rekening diisi`);
        if (v.termDays && !(/^\d+$/.test(v.termDays) && Number(v.termDays) <= 365)) errors.push(`Termin "${v.termDays}" harus angka bulat 0 sampai 365`);

        if (v.displayName && v.email) {
          const key = pair(v.displayName, v.email);
          if (stored.has(key)) errors.push(`Kontak "${v.displayName}" dengan email ini sudah ada di daftar kontak`);
          else if (seen.has(key)) errors.push(`Nama dan email sama dengan baris ${seen.get(key)}`);
          else seen.set(key, n);
        }
        return { n, values: v, errors };
      });
    },
    build(items) {
      const now = nowIso();
      const stamp = Date.now();
      const taken = new Set(contacts.map((c) => c.number));
      return items.map(({ values: v }, i) => {
        let number = generateContactNumber();
        while (taken.has(number)) number = generateContactNumber();
        taken.add(number);
        const termDays = v.termDays === '' ? 30 : Number(v.termDays);
        const shippingSame = SHIPPING.every((k) => !v[k]);
        const base = emptyContact();
        return {
          ...base,
          id: `c${stamp}-${i + 1}`,
          number,
          displayName: v.displayName,
          types: v.types.map((t) => contactTypes.find((x) => x.label === t).value),
          company: v.company,
          groups: v.groups,
          salutation: v.salutation || null,
          firstName: v.firstName,
          middleName: v.middleName,
          lastName: v.lastName,
          idType: idTypes.find((t) => t.short === v.idType)?.value ?? base.idType,
          idNumber: v.idNumber,
          npwp: v.npwp,
          email: v.email,
          mobile: v.mobile,
          phone: v.phone,
          notes: v.notes,
          billing: addressOf(v, 'billing'),
          shippingSame,
          shipping: shippingSame ? base.shipping : addressOf(v, 'shipping'),
          banks: v.bank ? [{ bank: v.bank, number: v.bankNumber, holder: v.bankHolder, branch: v.bankBranch }] : [],
          arAccount: accountCode(arAccounts, v.arAccount),
          apAccount: accountCode(apAccounts, v.apAccount),
          termDays,
          term: contactTerms.find((t) => t.days === termDays)?.value ?? null,
          createdAt: now,
          updatedAt: now,
        };
      });
    },
    columns: [
      { label: 'Kontak', render: (v) => v.displayName, sub: (v) => v.types.join(', '), strong: true },
      { label: 'Perusahaan / PIC', render: (v) => v.company || fullName(v), sub: (v) => v.company && fullName(v) },
      { label: 'Email & telepon', render: (v) => v.email, sub: (v) => v.mobile || v.phone },
      { label: 'Kota', render: (v) => v.billingCity },
      { label: 'Termin', render: (v) => `${v.termDays || 30} hari`, nowrap: true },
    ],
  };
}
