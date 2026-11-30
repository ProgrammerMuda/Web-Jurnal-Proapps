# Pembelian › Biaya

Menu **Biaya** mencatat pengeluaran operasional **tanpa PO**: listrik, air, internet, jasa rutin, sewa peralatan, langganan software, ATK, transport, retribusi. Pengaju cukup mengisi sesuai tagihan dan melampirkan buktinya. Accounting yang menentukan akun beban dan pajaknya. Setelah disetujui, biaya dibukukan dan dibayar lewat **Payment Request + Payment Voucher yang sama** dengan faktur pembelian.

Acuan perilaku (prototype): `src/pages/Pembelian/expenses.js`, `ExpenseForm.jsx`, `ExpenseDetail.jsx`, `ExpenseList.jsx`, `expenseTasks.js`, jurnal di `journal.js` (`invoiceJournal`, `invoiceReversal`).

## 1. Penyimpanan

* Dokumen Biaya disimpan di koleksi faktur pembelian (`invoices`) dengan `type: 'biaya'`, bukan koleksi baru. Tujuannya supaya Hutang Usaha, umur hutang, Payment Request, dan PV membacanya tanpa jalur kedua.
* Nomor: `EXP/YYYY/MM/NNNN`, urut per bulan.
* Field utama:
  * `vendorId` (penerima), `vendorNo` (no. tagihan dari penerima), `date` (tanggal tagihan, ≤ hari ini), `dept` (departemen, wajib), `note`
  * `paidDirect` (opsional): `{ date, source, account }` kalau perusahaan **sudah membayar** (mis. kas kecil); kosong kalau **ditagih, dibayar nanti**
  * `dueDate`: wajib kalau tidak `paidDirect`, default tanggal tagihan + 14 hari, tidak boleh sebelum tanggal tagihan
  * `lines[]`: `{ category, desc, gross }` dari pengaju; setelah verifikasi ditambah `account`, `price` (DPP), `ppnRate`
  * `pphType` (`none` / `pph23` / `pph21`), `pphPct`, `pphAccount`, `taxNo` (no. faktur pajak)
  * `files[]`: bukti tagihan/bayar, **wajib minimal 1**
  * `stage`: `verifikasi` → `dikembalikan` / `persetujuan` → `ditolak` / `dibukukan`
  * `approvals[]`, `bookedAt`, `bookedBy`, `cancelled`, `cancelledAt`, `cancelNote`, `cancelledBy`, `log[]`

## 2. Alur dan peran

| Tahap | Siapa | Aksi |
|---|---|---|
| Ajukan | Siapa saja yang boleh membuat biaya (peminta, accounting, BM, gudang, CFO, finance) | Isi form + unggah bukti → `stage = verifikasi` |
| Verifikasi | Accounting | Tetapkan akun beban per baris, PPN ya/tidak per baris, PPh, no. faktur pajak → `stage = persetujuan`. Atau **Kembalikan ke pengaju** (alasan wajib) → `dikembalikan` |
| Perbaiki | Pembuat dokumen | Ubah & ajukan ulang → kembali ke `verifikasi` |
| Persetujuan | Chief Finance (1/2) lalu Building Manager (2/2) | Setujui atau **Tolak** (alasan wajib) → `ditolak` (final). Approver tidak boleh menyetujui dokumen yang ia ajukan sendiri (kecuali superadmin) |
| Dibukukan | Otomatis setelah approval terakhir | Jurnal diposting, `bookedAt` diisi |
| Bayar | Accounting buat PR, approval PR, Finance terbitkan & bayar PV | Sama persis dengan pelunasan faktur. Biaya `paidDirect` sudah lunas saat dibukukan, tidak lewat PR |

**Batalkan biaya** (alasan wajib):
* Sebelum dibukukan: oleh pembuat atau Accounting.
* Setelah dibukukan: oleh peran yang boleh membuat faktur, **hanya kalau belum ada PR aktif** (PR yang tidak ditolak) dan bukan `paidDirect`. Jurnalnya dibalik di tanggal pembatalan.
* Dokumen `ditolak` tidak bisa dibatalkan (sudah final).

## 3. Kategori (dipilih pengaju)

Kategori membawa akun beban bawaan, yang bisa diganti Accounting saat verifikasi.

| Kategori | Akun bawaan |
|---|---|
| Listrik | 5-10001 |
| Air PAM | 5-10002 |
| Internet & telepon | 6-20003 |
| Kebersihan & chemical | 6-40001 |
| Keamanan | 6-40002 |
| Pest control | 6-40004 |
| Pembuangan sampah | 6-40005 |
| Perbaikan fasilitas gedung | 6-30012 |
| Konsultan, notaris, perizinan | 6-40006 |
| Sewa peralatan | 6-60000 |
| Langganan software | 6-60001 |
| ATK & perlengkapan kantor | 6-60003 |
| Transport (BBM, parkir, tol) | 6-20005 |
| Konsumsi & rumah tangga kantor | 6-20006 |
| Retribusi & pajak lainnya | 6-60005 |

**Akun yang boleh dipilih Accounting**: akun daun kelompok 5 dan 6, **kecuali** akun penyusutan/amortisasi (dibuat modul Aset) dan Diskon/Retur Pembelian.

## 4. Aturan hitung

* Pengaju mengisi **nilai sesuai tagihan** (`gross`, termasuk PPN bila ada).
* Saat verifikasi, per baris yang ber-PPN: `DPP = round(gross / 1,11)`, `PPN = round(DPP × 11%)`. Baris tanpa PPN: `DPP = gross`.
* PPh dihitung dari total DPP: PPh 23 = 2% (jasa badan, akun 2-50003), PPh 21 = 2,5% (orang pribadi, akun 2-50001).
* **Dibayar ke penerima** = DPP + PPN − PPh.
* Status setelah dibukukan dihitung dari sisa: `lunas` (sisa ≤ 0), `tempo` (lewat jatuh tempo), `sebagian` (sudah ada bayar), `belum`.

## 5. Jurnal (saat dibukukan)

| Akun | Debit | Kredit |
|---|---|---|
| Akun beban per baris (hasil verifikasi) | DPP baris | |
| 1-10407 PPN Masukan | total PPN | |
| Hutang PPh (2-50003 / 2-50001) | | PPh |
| 2-10200 Hutang Usaha — *ditagih, dibayar nanti* | | DPP + PPN − PPh |
| Rekening sumber (kas/bank) — *sudah dibayar* | | DPP + PPN − PPh |

* Biaya belum dibukukan **tidak punya jurnal**.
* Pembayaran lewat PV memakai jurnal pelunasan yang sama dengan faktur: Dr Hutang Usaha / Cr rekening bank.
* Pembatalan setelah dibukukan: jurnal pembalik (debit-kredit ditukar) bertanggal hari pembatalan.

## 6. Daftar Biaya (halaman menu)

**Kartu ringkas** (bisa diklik untuk menyaring):
* Menunggu Verifikasi: jumlah + total nilai
* Menunggu Persetujuan: jumlah + total nilai
* Belum Dibayar: total sisa (status belum / sebagian / tempo) + jumlah biaya
* Biaya Bulan Ini: total DPP biaya yang dibukukan bulan berjalan (tidak dibatalkan)

**Tabel**: Biaya & tanggal, Penerima (+ "Sudah dibayar" / "Ditagih, dibayar nanti"), Kategori (pertama + "+N"), Nilai tagihan, Sisa dibayar, Jatuh tempo, Status (+ "Menunggu {peran} (n/total)" saat persetujuan), menu baris (Lihat, Ajukan pembayaran).

**Saringan**: status (semua, menunggu verifikasi, menunggu persetujuan, belum lunas, jatuh tempo, lunas, dikembalikan, ditolak, dibatalkan), kategori, kata kunci (no. biaya, no. tagihan, penerima, keterangan baris). Dengan paginasi.

## 7. Integrasi

* **Hutang Usaha & umur hutang**: biaya dibukukan yang belum lunas ikut dihitung seperti faktur.
* **Payment Request**: biaya dibukukan dengan sisa > 0 bisa dipilih di PR "Pelunasan faktur" bersama faktur lain dari penerima yang sama.
* **Tugas (inbox)**: verifikasi biaya (Accounting), persetujuan biaya (CFO/BM sesuai giliran), perbaiki biaya yang dikembalikan (pembuat), ajukan pembayaran biaya (Accounting), lalu tugas PR/PV yang terkait.

## 8. Definisi selesai

* Biaya baru tidak bisa diajukan tanpa bukti, departemen, kategori, keterangan, dan nilai > 0 di setiap baris.
* Setelah approval terakhir, jurnal seimbang dan sesuai tabel di bagian 5; biaya tampil di Hutang Usaha (kalau ditagih).
* Pelunasan lewat PR + PV membuat status jadi Lunas.
* Pembatalan setelah dibukukan membalik jurnal dan menghilangkan hutangnya; ditolak kalau sudah ada PR aktif.
