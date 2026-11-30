# Jadikan Piutang Usaha meja kerja penagihan

**Rekomendasi:** bangun Piutang Usaha sebagai **satu halaman kerja**, bukan laporan pasif. Isinya empat lapis: kartu ringkasan, satu kartu umur piutang (5 kelompok berdasarkan **tanggal jatuh tempo**), tabel bertab **Per Pelanggan / Per Faktur** (pola `TabBar` + `ListShell`), dan kartu kecil **"Cocok dengan buku besar"**. Tidak ada software Indonesia yang punya halaman piutang terpadu seperti ini. Jurnal, Accurate, dan Kledo memecah piutang ke tiga tempat: daftar transaksi Penjualan, halaman kontak, dan menu Laporan ([Jurnal Help](https://help-center.jurnal.id/hc/id/articles/4478054098457-Bagaimana-Cara-Membuat-Laporan-Piutang-Pelanggan); [Accurate](https://help.accurate.id/product/accurate-online/fitur-aol/laporan/daftar-laporan/rincian-piutang/); [Kledo](https://kledo.com/laporan-umur-piutang/)). Karena itu halaman terpadu justru bisa jadi pembeda.

Hampir semua bahan sudah ada di kode, jadi fase 1 hampir tanpa logika bisnis baru:
- `computeTotals`, `PaymentModal`, `SendModal`, `customerCredit`, dan rute faktur denda `late:` bisa dipakai langsung.
- Ledger sudah tersedia lewat `buildLedger` dan `accountBalances`.

Ada tiga hal yang perlu diputuskan lebih dulu, karena dashboard yang ada sekarang saling tidak konsisten:
- jumlah kelompok umur (5 atau 4),
- aturan "faktur terbuka",
- cara menangani faktur bertanggal ke depan.

Fitur ini sebaiknya ditunda ke fase 2–3: penerimaan multi-faktur, pengingat otomatis, dan penghapusan/cadangan piutang (PSAK 71). Fitur-fitur itu butuh model data dan akun yang belum ada.

---

## Kode sudah menyediakan 80% bahan, tapi angkanya belum satu sumber

**Yang sudah ada**

| Kebutuhan | Yang sudah ada | Lokasi |
|---|---|---|
| Menu, tab, rute | `penjualan:receivables`, `#penjualan/tab/receivables`, masih `Placeholder` | `src/pages/Penjualan/routes.js`, `Penjualan.jsx:59, 474`, `Sidebar.jsx:104` |
| Sisa per faktur | `computeTotals(sale).balance` = total − bayar aktif − retur dipotong | `src/pages/Penjualan/utils.js` |
| Status & terlambat | `statusOf`, `isOverdue`, `canPay`, `days(dueDate)` | `utils.js`, `selectors.js` |
| Terima pembayaran | `PaymentModal({ sale, credit, onClose, onSave })`, sudah ada PPh 23 / 4(2) dan pemakaian kredit | `PaymentModal.jsx`, `journal.js` (`WITHHOLDING_TYPES`) |
| Kirim ulang / pengingat | `SendModal({ sale, resend })`, `sale.sends[]`, `logActivity` | `Dialogs.jsx:59`, `utils.js` |
| Denda keterlambatan | `lateFeeAmount`, rute `#penjualan/invoice/new?from=late:<id>` | `utils.js`, `Penjualan.jsx` |
| Kredit pelanggan | `customerCredit(returns, customerId)`, akun `2-30008` | `returns.js:6, 196` |
| Buku besar | `buildLedger`, `accountBalances(ledger, asOf)`, `accountFamily(code)` | `src/pages/LaporanKeuangan/ledger.js:516, 591` |
| UI | `PageIntro`, `StatCards`, `CompositionCard`, `Legend`, `ShareList`, `Quiet`, `TabBar`, `ListShell`, `DataTable`, `DocNumber`, `RowMenu`, `Callout` | `src/components/*`, `src/pages/Pembelian/components.jsx` |

**Halaman Hutang Usaha bukan template yang cukup.** `LaporanHutang.jsx` hanya sepanjang 127 baris dan isinya:
- filter vendor,
- 6 kartu Mantine polos,
- tiga `DataTable`.

Yang tidak dimilikinya:
- `TabBar` / `ListShell`,
- aksi baris,
- detail vendor,
- pembayaran,
- cek buku besar.

Tautan nomor fakturnya pun membuka PO, bukan faktur. Struktur Piutang lebih baik meniru `Invoices.jsx` (StatCards + TabBar + ListShell + RowMenu). Commit terakhir ("Kartu tabel seragam: tab bar + band filter") memakai pola yang sama.

**Ada tiga ketidakcocokan yang harus dibereskan sebelum membangun:**

| # | Masalah | Bukti | Dampak |
|---|---|---|---|
| 1 | Kelompok umur berbeda | Overview, LaporanHutang, dan rencana stub pakai 5 kelompok (> 90). Ringkasan beranda pakai 4 (> 60) di `src/pages/Ringkasan/summary.js:44-53` | Angka "lewat 60 hari" tidak bisa dibandingkan antarhalaman |
| 2 | Aturan "faktur terbuka" berbeda | Overview: `statusOf ∈ {issued, partial}`. `summary.js`: bukan draft/batal dan `balance > 0` | Faktur retur yang diselesaikan sebagai kredit berstatus `returned` tapi masih punya `balance > 0`, sehingga dua dashboard tidak cocok. Belum muncul di seed karena `seedReturns = []` |
| 3 | Faktur bertanggal ke depan | s3 bertanggal 2026-11-05, sedangkan TODAY = 2026-11-04 | Overview menghitung **Rp 13.528.378**. Neraca per 4 Nov menunjukkan **Rp 13.228.378** (sudah dicek di layar: 1-10101 Rp 350.000 + 1-10104 Rp 376.378 + 1-10106 Rp 182.000 + 1-10108 Rp 12.320.000). Selisih Rp 300.000 = faktur s3 di akun 1-10101 |

---

## Pasar sepakat soal tampilan, berbeda soal basis umur

**Empat tampilan ini ada di semua produk.**

| Tampilan | Indonesia | Global |
|---|---|---|
| Per faktur | "Faktur Belum Lunas" (Accurate) | AR Aging Detail (Zoho, QBO) |
| Per pelanggan | "Piutang pelanggan" (Jurnal), diurutkan per nama atau total sisa | Aging Summary pelanggan × kelompok umur (Zoho, Xero) |
| Umur piutang | Jurnal, Kledo, Accurate | Semua |
| Kartu piutang (saldo berjalan) | "Pernyataan Piutang" Accurate: saldo awal, penambahan, pembayaran, saldo akhir. Disebut membantu rekonsiliasi ([Accurate](https://help.accurate.id/product/accurate-online/fitur-aol/laporan/daftar-laporan/rincian-piutang/)) | Customer Balance Summary (Zoho) |

Pola navigasinya: klik pelanggan untuk melihat fakturnya, lalu klik faktur untuk membuka dokumennya ([Kledo](https://kledo.com/laporan-umur-piutang/); [Zoho](https://www.zoho.com/books/help/reports/receivables.html)).

**Basis umur bisa dipilih di produk yang matang.**
- Accurate menyediakan pengaturan "Metode perhitungan umur": Tanggal Faktur atau Jatuh Tempo, dan rentangnya bisa diatur ([Accurate](https://help.accurate.id/product/accurate-online/fitur-aol/pengaturan/preferensi/pengaturan-lain-lain/)).
- Zoho dan Xero juga bisa memilih jatuh tempo atau tanggal faktur. Kelompok bawaan Zoho adalah Current / 1-15 / 16-30 / 31-45 / >45 ([Zoho](https://www.zoho.com/books/help/reports/receivables.html); [panduan Xero pihak ketiga](https://poolwerx.freshdesk.com/support/solutions/articles/13000108203-xero-running-the-aged-receivables-report)).
- Blog Jurnal memakai 0–30 / 31–60 / 61–90 / > 90, tapi rumusnya dihitung dari tanggal faktur ([Jurnal blog](https://www.jurnal.id/id/blog/account-receivable-aging/)).

**Implikasi:** basis jatuh tempo cocok dengan kode (`days(s.dueDate)`) dan dengan cara orang menagih: "terlambat N hari". Basis tanggal faktur cukup jadi opsi nanti.

**Kartu ringkasan berfungsi sebagai filter.** Angka "Overdue" di Money Bar QBO dan kotak "Piutang Jatuh Tempo" di daftar pelanggan Jurnal bisa diklik dan langsung menyaring daftar ([QBO](https://quickbooks.intuit.com/learn-support/en-us/help-articles/view-sales-transactions/00/261800); [Jurnal Help](https://help-center.jurnal.id/hc/id/articles/13885003425305-Sekilas-Daftar-Kontak-Pelanggan)). Xero membedakan *outstanding* (semua yang belum dibayar) dari *overdue* (dihitung mulai sehari setelah jatuh tempo) ([Xero](https://www.xero.com/us/guides/chasing-outstanding-invoices/)).

**Kredit pelanggan yang tersembunyi jadi keluhan.** Ringkasan aging Xero tidak memasukkan prepayment, dan alokasi kredit massal butuh aplikasi pihak ketiga ([Poolwerx](https://poolwerx.freshdesk.com/support/solutions/articles/13000108203-xero-running-the-aged-receivables-report); [Allocat](https://apps.xero.com/app/allocat)). Kredit sebaiknya tampil di samping total piutang, tidak dikurangkan diam-diam.

---

## Penagihan: dari tombol manual ke jadwal otomatis

**Pola standar pengingat**
- **Aturan tingkat organisasi.** Zoho punya 3 pengingat bawaan: sebelum, pada, dan sesudah jatuh tempo, masing-masing dengan template dan sakelar ([Zoho](https://www.zoho.com/books/help/settings/reminders.html)). Xero bawaannya 7/14/21 hari lewat jatuh tempo, ada batas nominal minimum, dan hanya untuk faktur yang sudah terkirim (sumber pihak ketiga: [Insightful Accountant](https://insightfulaccountant.com/accounting-tech/general-ledger/xero-in-on-xero-automate-your-business-with-invoice-reminder)).
- **Kontrol per faktur.** Kirim sekarang, hentikan pengingat, dan **tanggal janji bayar** dengan opsi "jangan ingatkan sampai tanggal itu" ([Zoho](https://www.zoho.com/books/help/settings/reminders.html)).
- **Bertingkat untuk B2B.** NetSuite memakai prosedur dunning per pelanggan, bisa dijeda, dan punya dashboard tagihan lewat jatuh tempo per umur dan per pelanggan ([NetSuite](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_4026576646.html)).
- **Konteks Indonesia.** Jurnal menjual "Pengingat Otomatis" dan pembayaran Mekari Pay ([Jurnal](https://www.jurnal.id/id/solusi/software-hutang-piutang/)). Paper.id mengirim pengingat lewat email/WA dan tautan pembayaran ([Paper.id](https://paper.id/en/sales-invoice.php)).
- **Celah:** tidak ada sumber yang mengonfirmasi aksi "Kirim pengingat" massal dari daftar piutang di produk mana pun.

**Pola standar terima pembayaran**
- Formulir berpusat pada **pelanggan**: masukkan jumlah diterima, lalu tabel semua faktur terbuka diisi dari yang terlama (*oldest-first*). Totalnya ada tiga: Diterima, Dialokasikan, dan Lebih bayar, yang disimpan sebagai kredit ([Zoho](https://www.zoho.com/books/help/payments-received/basic-functions.html); [QBO](https://quickbooks.intuit.com/learn-support/en-us/customer-refunds-and-credits/apply-a-credit-from-an-overpayment/00/185759)).
- Kolom tambahan: biaya bank dan pajak dipotong. Di Indonesia ini PPh 23 dengan No. Bukti Potong ([Accurate](https://help.accurate.id/product/accurate-online/fitur-aol/penjualan/mencatat-uang-muka-pph23/)).
- **Kondisi prototipe:** `PaymentModal` saat ini hanya menangani **satu faktur**. Halaman ini sudah mendukung PPh dan pemakaian kredit, tapi belum mendukung No. Bukti Potong dan biaya bank.

---

## Penghapusan dan cadangan butuh akun yang belum ada

- **Hapus langsung:** QBO tidak punya tombol khusus. Caranya lewat credit memo dengan item "Bad debts" ([QBO](https://quickbooks.intuit.com/learn-support/en-us/help-articles/write-off-bad-debt/00/262030)). Zoho punya aksi "Write Off" per faktur yang mengosongkan saldo ke akun Bad Debts ([Zoho KB](https://www.zoho.com/us/books/kb/reports/written-off-invoices.md)). Jurnal punya artikel "Penghapusan Piutang Tak Tertagih", tapi isinya tidak bisa diakses ([Jurnal Help](https://help-center.jurnal.id/hc/id/articles/4417376364569-Penghapusan-Piutang-Tak-Tertagih)).
- **Cadangan (PSAK 71, kerugian kredit ekspektasian):** praktiknya memakai matriks umur × persentase. Contoh dari blog Jurnal: 0–30 hari 3%, 31–60 hari 9%, 61–90 hari 25%, diposting ke akun kontra-aset Cadangan Kerugian Piutang ([Jurnal blog](https://www.jurnal.id/id/blog/cadangan-kerugian-piutang/)). Tidak ada produk yang terkonfirmasi punya fitur matriks bawaan.
- **Kondisi prototipe:** `src/pages/DaftarAkun/accounts.js` **belum punya** akun Beban/Cadangan Kerugian Piutang. Yang ditemukan hanya "Dana Cadangan" (akun dana, tidak terkait). Ada juga keputusan PPN atas faktur yang dihapus yang dibiarkan terbuka oleh semua vendor. Kedua hal ini cukup alasan untuk menaruh fitur ini di fase 3.
- **Penomoran PSAK:** standar ini disebut berganti nomor pada 2024 (dikutip sebagai "PSAK 109"), tapi ini belum diverifikasi. Cek sebelum menulis label di UI.

---

## Cek ke buku besar: celah di semua produk

- Tidak ada vendor yang terdokumentasi punya layar "subledger vs buku besar". Pernyataan Piutang Accurate adalah yang paling dekat ([Accurate](https://help.accurate.id/product/accurate-online/fitur-aol/laporan/daftar-laporan/rincian-piutang/)).
- KPI seperti DSO tidak terdokumentasi di Xero, QBO, atau Zoho. NetSuite menyebut DSO sebagai KPI dashboard yang *bisa* dibuat ([NetSuite](https://netsuite.com/portal/resource/articles/accounting/accounts-receivable-ar-dashboard.shtml)).
- Di prototipe, jurnal piutang memakai akun **per produk**, bukan per kontak: 1-10101 IPL, 1-10104 Listrik, 1-10106 Parkir, 1-10108 Lainnya, dan seterusnya, dengan fallback `PIUTANG_UMUM = '1-10206'` yang berada di bawah `1-10200`, bukan `1-10100`. Cek buku besar harus menjumlahkan `accountFamily('1-10100')` + `1-10206`, bukan hanya akun yang bernama "Piutang Usaha".
- Rincian per faktur (semua faktur terbit): 1-10108 Rp 12.320.000 · 1-10101 Rp 650.000 · 1-10104 Rp 376.378 · 1-10106 Rp 182.000 = **Rp 13.528.378**.
- Rincian Neraca per 4 Nov 2026 (dicek di layar): 1-10108 Rp 12.320.000 · 1-10101 Rp 350.000 · 1-10104 Rp 376.378 · 1-10106 Rp 182.000 = **Rp 13.228.378**. Selisihnya hanya faktur s3 (Rp 300.000, bertanggal 5 Nov).

---

## Keterhubungan dengan fitur Penjualan lain dan jurnal

Dicek langsung ke kode, bukan hanya dari catatan riset.

| Fitur | Hubungannya dengan Piutang Usaha | Status |
|---|---|---|
| Faktur Penjualan | Piutang lahir dari faktur terbit. Sisa = `computeTotals(sale).balance`, rumus yang sama dengan kartu "Sisa tagihan (piutang)" di daftar Faktur (`Invoices.jsx:580`), Ringkasan Penjualan, dan Ringkasan beranda | Terhubung |
| Faktur denda | Dibuat sebagai faktur biasa lewat rute `late:<id>`, jadi otomatis ikut jadi piutang | Terhubung |
| Pembayaran Masuk | Pembayaran tidak disimpan terpisah. `allPayments(sales)` di `payments.js` membaca `sale.payments[]`, sehingga "Terima pembayaran" dari halaman Piutang langsung tampil di Pembayaran Masuk. Pembatalan pembayaran (`cancelledAt`) mengembalikan sisa piutang | Terhubung |
| Retur | Bagian retur yang **dipotong** mengurangi sisa faktur dan mengkredit akun piutang. Bagian yang **jadi kredit** masuk ke 2-30008 dan tidak mengurangi piutang (`returnJournal`) | Terhubung |
| Pemakaian kredit | Tercatat sebagai pembayaran `fromCredit`: Dr 2-30008 / Cr piutang, tanpa kas masuk. Sudah didukung `PaymentModal` | Terhubung |
| Kontak | `ContactHistory` memakai `computeTotals` dan faktur non-draf, jadi totalnya sama. Drawer pelanggan menautkan "Buka kontak" | Terhubung |
| Jurnal / buku besar | `invoiceJournal` mendebit piutang per akun produk. `paymentJournal` dan `returnJournal` mengkredit akun yang sama menurut `receivableAllocation`. Total Neraca per 4 Nov sudah dicek = Rp 13.228.378 | Terhubung, terbukti |
| Penawaran | Tidak menimbulkan piutang dan tidak berjurnal sampai jadi faktur (`quote.invoiceId`) | Benar tidak masuk total |
| Pesanan | Tidak menimbulkan piutang sampai difakturkan (`order.invoiceIds`, `invoicedQty`) | Benar tidak masuk total |

**Celah yang dimasukkan ke rancangan**

| # | Celah | Perbaikan | Fase |
|---|---|---|---|
| A | Penagih tidak melihat tagihan yang akan datang dari pesanan | Di drawer pelanggan: baris info "Pesanan belum difakturkan: N · Rp X" (dari `orderRemaining`), dengan tautan ke daftar Pesanan. **Tidak** masuk total piutang | 1 |
| B | Jurnal faktur dan pembayaran tidak bisa dibuka dari halaman Piutang | Aksi baris "Lihat jurnal" (jurnal faktur + pembayaran + retur, dari `saleJournals`). Kartu buku besar menautkan ke Buku Besar akun piutang | 1 |
| C | Pembayaran multi-faktur akan tampil sebagai beberapa baris di Pembayaran Masuk, karena satu baris = satu pembayaran pada satu faktur | Saat fase 2 dibangun, Pembayaran Masuk ikut mengelompokkan baris dengan `ref` penerimaan yang sama | 2 |
| D | Uang muka penjualan belum ada di prototipe (pesanan tidak punya DP) | Tambahkan uang muka pada pesanan/faktur, memakai akun liabilitas sendiri atau 2-30008, lalu dipotong saat pelunasan | 3 |

Refund tunai atas kredit pelanggan juga belum dibuka (catatan R1 di `returns.js`), jadi tidak masuk rancangan ini.

---

## Rancangan yang diusulkan

### 1. Struktur halaman (`#penjualan/tab/receivables`)

```
PageIntro  [ChartBar] Piutang Usaha
           "Sisa tagihan pelanggan per 4 Nov 2026, dari faktur yang belum lunas."
           aksi: [Ekspor] (downloadCsv)
StatCards  (4 kartu)
Kartu      Umur piutang (1 bar bersegmen + Legend 5 kelompok)
Kartu      Tabel: TabBar [Per Pelanggan | Per Faktur] + ListShell
Kartu      Cocok dengan buku besar
Drawer     Detail pelanggan (dibuka dari baris)
```

### 2. Kartu ringkasan (satu angka kuat per kartu)

| Kartu | Angka | Hint | Klik |
|---|---|---|---|
| Total piutang | `rupiahShort(sum balance)`, seed Rp 13,5 jt | "8 faktur · N pelanggan" | Tab Per Faktur, semua |
| Lewat jatuh tempo | Rp 350.000 | "1 faktur · terlama 5 hari" | Filter Umur = Lewat jatuh tempo |
| Jatuh tempo 7 hari | Rp 0 | "Tidak ada" (redup) | Filter Umur = ≤ 7 hari |
| Kredit pelanggan | `customerCredit` total | "Di akun 2-30008, tidak mengurangi piutang" | Tab Per Pelanggan, urut kredit |

- Warna hanya untuk status: angka tetap netral, dan merah hanya untuk badge/sel yang terlambat.
- DSO **tidak** dipakai di fase 1. Data penjualan seed terlalu sedikit untuk angka yang bermakna.

### 3. Kartu umur piutang

- Pakai ulang `CompositionCard` + `Legend` dari `src/components/overview.jsx` dengan 5 kelompok dan warna yang sama dengan Overview (`green.6 → red.8`).
- Klik segmen atau legend akan mengisi filter Umur pada tabel.

### 4. Tab "Per Pelanggan" (bawaan)

| Kolom | Catatan |
|---|---|
| Pelanggan | Klik untuk membuka drawer detail |
| Faktur | Jumlah faktur terbuka |
| Belum jatuh tempo · 1–30 · 31–60 · 61–90 · > 90 | Nol ditulis "—" (`slate.4`), sel terlambat bernilai > 0 pakai `red.8` |
| Total | Diurutkan menurun secara bawaan |
| Kredit | Hanya tampil bila ada, ditulis terpisah dan tidak dikurangkan |
| Aksi | `RowMenu`: Lihat rincian · Kirim pengingat (faktur terlambat) · Buka kontak |

### 5. Tab "Per Faktur"

| Kolom | Catatan |
|---|---|
| No. Faktur | `DocNumber` → `#penjualan/invoice/<id>` (bukan PO seperti di Hutang) |
| Pelanggan, Tanggal, Jatuh tempo | — |
| Umur | Badge "Terlambat N hari" (merah) / "N hari lagi" (netral) |
| Total faktur · Dibayar · Sisa | Dari `computeTotals` |
| Pengingat terakhir | Dari `lastSend(sale)`, atau "Belum pernah" |
| Aksi | `RowMenu`: Terima pembayaran (`canPay`) · Kirim pengingat · Salin tautan pembayaran (`invoiceLinkFor`) · Buat faktur denda (hanya bila terlambat) · Lihat faktur · Lihat jurnal (`saleJournals`: faktur, pembayaran, retur) |

**Filter (band `ListShell`, sama untuk kedua tab):** cari (no. faktur / pelanggan) · Pelanggan · Umur (Semua / Belum jatuh tempo / Lewat jatuh tempo / ≤ 7 hari / 1–30 / 31–60 / 61–90 / > 90). Urutan bawaan Per Faktur: paling terlambat di atas.

**Empty state yang tenang:** `Quiet` "Tidak ada piutang berjalan" + "Semua faktur terbit sudah lunas.", tanpa ilustrasi dan tanpa CTA.

### 6. Drawer detail pelanggan

- Header: nama, total piutang, kredit tersedia, tautan "Buka kontak".
- Satu bar umur khusus pelanggan ini.
- Tabel faktur terbuka dengan aksi yang sama seperti tab Per Faktur.
- "Pembayaran terakhir": 5 baris dari `allPayments(sales)` milik pelanggan, dengan tautan ke Pembayaran Masuk.
- Baris info "Pesanan belum difakturkan: N · Rp X" (dari `orderRemaining`), ditautkan ke daftar Pesanan. Hanya informasi, tidak masuk total piutang.
- Fase 2: bagian **Kartu piutang** (tanggal, dokumen, debit, kredit, saldo berjalan), seperti Pernyataan Piutang di Accurate.

### 7. Alur terima pembayaran

**Fase 1:**
1. Aksi baris "Terima pembayaran" membuka `PaymentModal` yang sudah ada, dengan `credit = customerCredit(...)`.
2. `onSave` memakai handler yang sama seperti di `Invoices.jsx`.
3. Tabel, kartu, dan cek buku besar langsung ikut berubah karena semuanya diturunkan dari store.

**Fase 2:** tombol "Terima pembayaran pelanggan" di drawer.
1. Masukkan jumlah diterima, akun, tanggal, PPh (+ No. Bukti Potong), dan biaya bank.
2. Tabel faktur terbuka terisi otomatis dari yang terlama, dengan input alokasi per baris.
3. Footer tetap terlihat: Diterima / Dialokasikan / Lebih bayar.
4. Lebih bayar menjadi kredit pelanggan (2-30008).

Secara data, satu penerimaan dipecah menjadi beberapa `sale.payments[]` dengan `ref` yang sama, sehingga `receivableAllocation` di `journal.js` tetap berlaku tanpa perubahan.

### 8. Alur pengingat

| Fase | Perilaku |
|---|---|
| 1 | "Kirim pengingat" membuka `SendModal` dengan `resend`, teks pengingat terisi otomatis (sisa, jatuh tempo, tautan pembayaran). Pengiriman dicatat di `sends[]` + `logActivity`, lalu tampil di kolom "Pengingat terakhir". Di tab Per Pelanggan: satu email berisi semua faktur terlambat milik pelanggan itu |
| 2 | **Janji bayar**: tanggal + catatan per faktur. Faktur dengan janji bayar diberi badge netral "Janji 12 Nov", dan pengingat dilewati sampai tanggal itu |
| 3 | Jadwal otomatis di Pengaturan: 3 aturan bawaan (−3, 0, +7 hari dari jatuh tempo), batas nominal minimum, hanya untuk faktur terkirim, bisa dimatikan per pelanggan |

### 9. Kartu "Cocok dengan buku besar"

```
Total piutang per faktur                      Rp 13.528.378
Faktur bertanggal setelah hari ini (1)       − Rp    300.000
Piutang per 4 Nov 2026                        Rp 13.228.378
Saldo buku besar akun piutang                 Rp 13.228.378
  (1-10100 dan turunannya + 1-10206)
Selisih                                       Rp 0   ✓ Cocok
```

- Kartu ini tenang saat cocok: teks abu-abu "Cocok". Bila ada selisih, angka selisih dan `Callout` merah tampil dengan tautan ke Buku Besar akun terkait.
- Saldo dihitung dengan `accountBalances(buildLedger(data), TODAY)`.
- Tautan "Buka buku besar" ke Buku Besar akun piutang (fase 1).
- Fase 2: rincian per akun (IPL, Listrik, Parkir, Lainnya), tiap baris ditautkan ke halaman Buku Besar akun.
- **Sudah diverifikasi:** angka 13.228.378 sama dengan total akun piutang di Neraca per 4 Nov 2026.

### 10. Fase 1 vs nanti

| Fase 1 (sekarang) | Fase 2 | Fase 3 |
|---|---|---|
| 4 StatCards, kartu umur, tab Per Pelanggan & Per Faktur, filter, ekspor CSV | Terima pembayaran multi-faktur (oldest-first, lebih bayar → kredit) | Pengingat otomatis terjadwal |
| Aksi baris: terima bayar (`PaymentModal`), kirim pengingat (`SendModal`), tautan bayar, faktur denda, lihat jurnal | Janji bayar + kartu piutang di drawer | Penghapusan piutang (aksi per faktur, alasan, jurnal) |
| Drawer detail pelanggan, termasuk info pesanan belum difakturkan | Rincian cek buku besar per akun | Cadangan kerugian piutang (matriks umur × %), butuh akun baru |
| Kartu cek buku besar (total) + tautan ke Buku Besar | Pilihan "per tanggal" + basis tanggal faktur | Batas piutang pelanggan (Accurate-style), DSO |
| Selector bersama + perbaikan tautan Overview | Badge sidebar Piutang (jumlah faktur terlambat) | Penyeragaman Hutang Usaha ke pola yang sama |
| | Pembayaran Masuk dikelompokkan per penerimaan (untuk multi-faktur) | Uang muka penjualan pada pesanan/faktur |

### 11. Keputusan yang perlu disetujui

| # | Keputusan | Usulan | Alasan |
|---|---|---|---|
| 1 | Kelompok umur: 5 atau 4? | **5** (Belum JT, 1–30, 31–60, 61–90, > 90), dan Ringkasan beranda ikut diubah ke 5 | Sudah dipakai Overview, Hutang, stub, dan blog Jurnal. Hanya `summary.js` yang berbeda |
| 2 | Basis umur | **Tanggal jatuh tempo**. Tanggal faktur jadi opsi di fase 2 | Cocok dengan `days(s.dueDate)` dan bahasa penagihan "terlambat N hari" |
| 3 | Aturan "faktur terbuka" | **Bukan draf/batal dan `balance > 0`**, dalam satu selector yang dipakai Overview, Ringkasan, dan Piutang | Menangkap kasus retur-sebagai-kredit. Satu sumber angka |
| 4 | Faktur bertanggal ke depan | Tetap dihitung di total (sama dengan Overview), lalu dijelaskan sebagai pos rekonsiliasi | Tidak mengubah angka yang sudah dilihat user |
| 5 | Kredit pelanggan | Ditampilkan **di samping**, tidak mengurangi total | Kredit adalah liabilitas 2-30008, bukan pengurang 1-101xx |
| 6 | Detail pelanggan: drawer atau rute sendiri? | **Drawer** di fase 1. Rute `#penjualan/receivable/<id>` nanti bila perlu dibagikan | Tanpa perubahan `parseHash` |
| 7 | Satukan dengan Hutang Usaha? | **Pisahkan halaman, satukan helper umur** (`bucketOf`, label, warna). Hutang ditingkatkan ke pola ini di fase 3 | Alur Piutang (pengingat, kredit) tidak punya padanan di Hutang. Yang sama hanya matematikanya |
| 8 | Label status terlambat | "Terlambat N hari" (badge) dan "Lewat jatuh tempo" (kartu/filter) | Lebih jelas daripada "Jatuh Tempo" ala Jurnal yang ambigu |

### 12. File yang diubah

| File | Perubahan |
|---|---|
| `src/pages/Penjualan/receivables.js` **(baru)** | `BUCKETS`, `bucketOf`, `openSales(sales)`, `receivableRows`, `byCustomer`, `glCheck(data, asOf)` |
| `src/pages/Penjualan/Piutang.jsx` **(baru)** | Halaman: PageIntro, StatCards, kartu umur, TabBar + ListShell, kartu buku besar, sambungan modal |
| `src/pages/Penjualan/CustomerReceivableDrawer.jsx` **(baru)** | Drawer detail pelanggan |
| `src/pages/Penjualan/Penjualan.jsx` | `if (tab === 'receivables') return <Piutang />`, hapus `stubs.receivables` dan import `Placeholder` |
| `src/pages/Penjualan/Placeholder.jsx` | Hapus (stub terakhir) |
| `src/pages/Penjualan/Overview.jsx` | Pakai `BUCKETS`/`openSales` dari `receivables.js`. Ubah `ShareList onClick` dan aksi `CompositionCard` agar menuju `#penjualan/tab/receivables` |
| `src/pages/Penjualan/Dialogs.jsx` | `SendModal`: teks bawaan mode pengingat (sisa + jatuh tempo + tautan) |
| `src/pages/Ringkasan/summary.js` | (Bila keputusan #1 dan #3 disetujui) 5 kelompok umur + `openSales` bersama |
| `src/pages/Pembelian/LaporanHutang.jsx` | (Opsional) impor `bucketOf`/label dari helper bersama, perilaku tidak berubah |
| `src/pages/Penjualan/selectors.js` | (Fase 2) hitungan `receivables` di `actionCountsByTab` untuk badge sidebar |
| `src/pages/Penjualan/Payments.jsx` + `payments.js` | (Fase 2) kelompokkan baris per `ref` penerimaan multi-faktur |
| `src/pages/Penjualan/orders.js` | (Fase 1, baca saja) `orderRemaining` dipakai drawer untuk info pesanan belum difakturkan |

---

## Kesimpulan

Risiko terbesar halaman ini ada di angkanya, bukan di tampilannya. Saat ini tiga layar menghitung piutang dengan tiga aturan berbeda, dan begitu ada cek buku besar, setiap selisih akan langsung terlihat. Karena itu langkah pertama yang paling berharga adalah satu selector bersama ditambah kartu "Cocok dengan buku besar". Bagi user akuntansi Indonesia, ini sekaligus jadi pembeda yang tidak dimiliki Jurnal, Accurate, Kledo, maupun Xero.

Penagihan sebaiknya tumbuh bertahap, dari aksi manual ke janji bayar lalu ke jadwal otomatis. Penghapusan dan cadangan piutang menunggu keputusan akun dan PPN, bukan menunggu kerja UI.
