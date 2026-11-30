# Perbandingan Pengadaan (Bidding): Prod vs Jurnal

Lingkup: **catat penawaran vendor → nilai vendor → pilih pemenang → ajukan ke approver**.

- **Prod:** jurnal.proapps.id (dicek 23 Nov 2026 pada FPPBJ/2026/11/0020 dan 0019)
- **Jurnal:** prototype localhost:5173 (acuan yang benar; dicek pada FPPBJ/2026/11/0002 dan kode `src/pages/Pembelian`)

---

## 1. Urutan alur

| | Prod | Jurnal (acuan) |
|---|---|---|
| 1 | Pilih jalur Bidding | Pilih jalur Bidding |
| 2 | Tambah penawaran, **sekaligus menilai vendor (1–5) dan mengisi harga final** di form yang sama | Tambah penawaran (hanya data penawaran) |
| 3 | Pilih pemenang lewat **radio di tabel ringkas** | Syarat minimal terpenuhi, lalu muncul **Form bidding** (No. BID, approver sesuai nilai) |
| 4 | Alasan muncul **hanya** kalau pemenang bukan termurah | **Langkah 1: Penilaian vendor**, semua vendor dinilai berdampingan |
| 5 | Ajukan Pengadaan | **Langkah 2: Pilih pemenang** lewat kartu perbandingan per item |
| 6 | — | Alasan pemilihan & catatan negosiasi + bukti negosiasi |
| 7 | — | Ajukan approval bidding, lalu Chief Finance (1/2) → Building Manager (2/2) |

**Inti salah alur di prod:** penilaian vendor dan negosiasi dilakukan di form penawaran, per vendor, sebelum ada pembanding. Di Jurnal keduanya baru dilakukan setelah semua penawaran terkumpul, di Form bidding.

---

## 2. Perbandingan per tahap

### A. Catat penawaran vendor (form Tambah penawaran)

| Bagian | Prod | Jurnal (acuan) | Kurangnya di prod |
|---|---|---|---|
| No. penawaran | Opsional; kosong jadi nomor acak (`QT-a1a9`) | Wajib | Jadikan wajib |
| Berlaku s/d | Opsional, kosong | Wajib, default +14 hari | Jadikan wajib + beri default |
| Berkas penawaran | Ditolak saat simpan, tapi label tanpa * | Wajib, bertanda * | Tambah tanda * |
| Spesifikasi ditawarkan per item | Opsional | Wajib | Jadikan wajib |
| Pajak per item | Default "Tanpa pajak" | Default PPN 11% | Ubah default |
| Harga final per item | **Ada** | **Tidak ada** (hanya di jalur vendor tunggal) | Hapus dari form bidding |
| Diskon | Rupiah saja | Rupiah **atau persen** | Tambah mode % |
| Ongkos kirim | Ada, tanpa keterangan | Ada + keterangan "masuk harga perolehan" | Tambah keterangan |
| Ringkasan nilai | Tidak ada | Subtotal item + Nilai penawaran dihitung langsung | Tambah ringkasan |
| Termin bayar | Semua termin tampil (CAD/CBD muncul untuk permintaan Jasa), kosong | Hanya termin aktif sesuai jenis Barang/Jasa, langsung terisi default | Filter per jenis + default |
| Isian termin (DP, termin, retensi, periode) | Ada | Ada | — sama |
| Garansi | Teks bebas | Angka + satuan | Samakan |
| Penilaian 1–5 | **Ada di form ini** | **Tidak ada di form ini** | Pindahkan ke tahap B |

### B. Nilai vendor

| Bagian | Prod | Jurnal (acuan) | Kurangnya di prod |
|---|---|---|---|
| Letak | Di form penawaran, satu vendor sekali isi | Di Form bidding, langkah 1, setelah penawaran cukup | Pindahkan |
| Tampilan | Tombol 1–5 per kriteria | Tabel semua vendor berdampingan + total penawaran tiap vendor | Buat tabel komparatif |
| Kriteria & bobot | Harga 45, Spesifikasi 30, Waktu 15, Termin 10 | Sama | — sama |
| Arti nilai | Tidak ada | Keterangan 1–5 (Buruk … Sangat baik) | Tambah keterangan |
| Skor | Kolom "Skor" di tabel (di uji semuanya "-") | Skor otomatis + label **TERTINGGI** | Tandai skor tertinggi |

### C. Pilih pemenang

| Bagian | Prod | Jurnal (acuan) | Kurangnya di prod |
|---|---|---|---|
| Cara pilih | Radio di tabel ringkas | Kartu per vendor + tombol "Pilih vendor ini" | Ganti ke kartu |
| Rincian per item | Tidak ada | Harga satuan, jumlah, spesifikasi ditawarkan | Tambah |
| Selisih dari termurah | Hanya badge "Termurah" | Per item dan total | Tambah |
| DPP / PPN | Tidak tampil | Tampil per vendor | Tambah |
| Skor di kartu | — | Tampil | Tambah |
| Setelah dipilih | Badge "PEMENANG" | Vendor lain diringkas ("Lihat 2 vendor lain") | Tambah |
| Syarat minimal 2/3 penawaran (>Rp10 juta) | Ada | Ada | — sama |

### D. Alasan & negosiasi

| Bagian | Prod | Jurnal (acuan) | Kurangnya di prod |
|---|---|---|---|
| Kolom alasan | Hanya muncul kalau bukan termurah | Selalu ada; opsional, wajib kalau bukan termurah | Tampilkan selalu |
| Judul | "Alasan memilih bukan yang termurah"; setelah diajukan malah "**Alasan vendor tunggal**" | "Alasan pemilihan & catatan negosiasi" | Perbaiki label |
| Bukti negosiasi | Tidak ada | Unggah berkas, bisa lebih dari satu | Tambah |
| Simpan | Tombol "Simpan catatan" terpisah | Tersimpan bersama form | Samakan |

### E. Ajukan & persetujuan

| Bagian | Prod | Jurnal (acuan) | Kurangnya di prod |
|---|---|---|---|
| Form bidding (No. BID, tanggal, jenis, approver sesuai nilai) | Tidak ada | Ada | Tambah |
| Aturan approval | Tertulis "berurutan CF → BM", tapi kartu persetujuan menulis "**Cukup satu role menyetujui**" | Dua tanda tangan berurutan: Setujui (1/2) CF → Setujui (2/2) BM | Pastikan berjenjang, hapus teks "cukup satu role" |
| Status | Menunggu persetujuan | Menunggu approval → Disetujui → PO/SPK terbit | Cek PO terbit setelah tanda tangan kedua |

### F. Tampilan pendukung

| Bagian | Prod | Jurnal (acuan) | Kurangnya di prod |
|---|---|---|---|
| Aksi penawaran | Ikon Ubah & Hapus langsung | Menu Lihat detail / Ubah / Hapus | Tambah "Lihat detail" |
| Detail penawaran | Tidak bisa dibuka setelah diajukan | Modal detail (item, masa berlaku, berkas), tetap bisa dibuka saat terkunci | Tambah modal detail |
| Konfirmasi hapus | "Akan dihapus" + catatan | Menyebut vendor, nilai, status pemenang, sisa kekurangan penawaran | Lengkapi isi konfirmasi |
| Panel Alur pembelian | Pengadaan "Belum dibuat" padahal sudah berjalan | "Bidding · Draf" mengikuti status | Perbaiki status |
| Tombol Kembalikan di FPPBJ Diverifikasi | Ada | Tidak ada (hanya Pilih jalur) | Perlu dicek |

---

## 3. Prioritas perbaikan prod

1. Pindahkan **penilaian vendor** dari form penawaran ke tahap pengadaan, dan buat **Form bidding** (A, B, E).
2. Ganti pemilihan pemenang jadi **kartu perbandingan per item** (C).
3. **Harga final** hanya untuk vendor tunggal; bidding pakai **alasan + bukti negosiasi** (A, D).
4. Pastikan **approval dua tingkat berurutan** dan hapus teks "cukup satu role" (E).
5. Rapikan validasi form penawaran: isian wajib, filter termin per jenis, default pajak, diskon % (A).
6. Perbaikan tampilan: label alasan, Lihat detail penawaran, panel Alur pembelian (D, F).
