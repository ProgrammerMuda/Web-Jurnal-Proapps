# Piutang Usaha in Indonesian Accounting Software (Jurnal/Mekari, Accurate Online, Kledo, Paper.id)

Method note: Jurnal's help center (help-center.jurnal.id) returned HTTP 403 to direct fetches, so Jurnal help details below come from search-result snippets of those official articles (marked "snippet"). Accurate (help.accurate.id) and Kledo (kledo.com) pages were fetched directly. Article ages vary (some Jurnal articles are several years old), so UI labels may have drifted in 2025–2026 versions.

## Where does piutang live in the navigation, and what is it called?

### Takeaway
None of the three major products has a single standalone "Piutang Usaha" page. Piutang is spread across (a) the sales transaction list (Penjualan, with invoice status and a "Terima Pembayaran" action), (b) the customer/contact page (per-customer receivable totals), and (c) reports under Laporan > Penjualan (Jurnal, Kledo) or Daftar Laporan > Piutang (Accurate). A dedicated "Piutang Usaha" page that brings these together would be a differentiator, not a copy.

### Cited Findings
- Jurnal: Laporan > tab Penjualan > "Piutang pelanggan" (report of unpaid bills per customer) — [Jurnal Help: Laporan Piutang Pelanggan (snippet)](https://help-center.jurnal.id/hc/id/articles/4478054098457-Bagaimana-Cara-Membuat-Laporan-Piutang-Pelanggan)
- Jurnal: Laporan > tab Penjualan > "Usia Piutang" (aging report); note that Jurnal's help calls it "Usia Piutang" while marketing pages say "Umur Piutang" — [Jurnal Help: Laporan Usia Piutang (snippet)](https://help-center.jurnal.id/hc/id/articles/4473596580889-Bagaimana-Cara-Membuat-Laporan-Usia-Piutang); [Jurnal solusi hutang piutang](https://www.jurnal.id/id/solusi/software-hutang-piutang/)
- Jurnal: payment is recorded from the Penjualan menu, by clicking the invoice number on the "Penagihan" tab, then "Tindakan" > "Terima pembayaran" — [Jurnal Help: Terima Pembayaran Tagihan Penjualan (snippet)](https://help-center.jurnal.id/hc/id/articles/11681641022361-Bagaimana-Cara-Terima-Pembayaran-Tagihan-Penjualan)
- Jurnal customer list (Kontak > Pelanggan) has a summary box "Piutang Jatuh Tempo" showing the total that customers owe past due date; the box is clickable and filters the customer list — [Jurnal Help: Sekilas Daftar Kontak Pelanggan (snippet)](https://help-center.jurnal.id/hc/id/articles/13885003425305-Sekilas-Daftar-Kontak-Pelanggan)
- Accurate Online: reports are under Daftar Laporan > sub-menu "Piutang", which contains "Pernyataan Piutang" and "Faktur Belum Lunas" (plus Umur Piutang reports) — [Accurate: Cek Piutang Pelanggan](https://help.accurate.id/product/accurate-online/fitur-aol/laporan/daftar-laporan/rincian-piutang/); [Accurate: Piutang Jatuh Tempo](https://help.accurate.id/product/accurate-online/fitur-aol/laporan/daftar-laporan/umur-piutang/)
- Accurate also has a "Tagihan Pelanggan per Departemen" report — [Accurate: Piutang per Departemen](https://help.accurate.id/product/accurate-online/fitur-aol/laporan/daftar-laporan/piutang-departemen/)
- Kledo: Beranda > Laporan > under "Penjualan" > "Umur Piutang" — [Kledo: Laporan Umur Piutang](https://kledo.com/laporan-umur-piutang/); [Kledo FAQ](https://kledo.com/detail-faq/bagaimana-cara-melihat-daftar-piutang-yang-sudah-jatuh-tempo/)
- Kledo also has a "Laporan Tagihan Pelanggan" report and (per search snippet) a "Hutang Piutang per Kontak" report, plus a section "Piutang Menunggu Pembayaran" on the contact detail page. The fetched FAQ did not confirm these two labels — [Kledo: Laporan Tagihan Pelanggan](https://kledo.com/laporan-tagihan-pelanggan/); [Kledo FAQ (snippet)](https://kledo.com/detail-faq/bagaimana-cara-melihat-daftar-piutang-yang-sudah-jatuh-tempo/)
- Kledo's sales invoice menu is called "Tagihan" (Penjualan > Tagihan); the aging drilldown links to it — [Kledo: Laporan Umur Piutang](https://kledo.com/laporan-umur-piutang/)

### Inferences
- Navigation pattern: transactions live in Penjualan, balances live in Kontak, and analysis lives in Laporan. A prototype "Piutang Usaha" page fits best under Penjualan, or as its own top-level Keuangan item, and should deep-link to the Faktur/Tagihan and Pelanggan pages.
- Useful terms: "Tagihan" (Kledo, Jurnal's "Penagihan" tab), "Faktur Penjualan" (Accurate), "Piutang Pelanggan", "Umur/Usia Piutang", "Faktur Belum Lunas", "Pernyataan Piutang", "Piutang Jatuh Tempo".

### Gaps
- No live screenshots or column lists were obtained for Jurnal's current (2025–2026) Penjualan list or the Piutang pelanggan report, because the help center blocked fetches.
- Paper.id is mainly invoicing and payments (payment link, reminders). No official page describing a receivables ledger or aging view was found.

## What views exist (per pelanggan, per faktur, aging, kartu piutang)?

### Takeaway
All products provide four views: (1) per faktur (unpaid invoices), (2) per pelanggan (balance per customer), (3) umur piutang (aging buckets, usually 0–30/31–60/61–90/>90, configurable in Accurate), and (4) a customer statement or running ledger ("Pernyataan Piutang" in Accurate, which plays the role of a kartu piutang / buku besar pembantu piutang). Each view drills down from customer to invoice.

### Cited Findings
- Jurnal "Piutang pelanggan" report: shows unpaid bills per customer, including invoice number, due date, amount and remaining balance. Filters: period, customer ("Semua" shows all), grouping by Tag (per project, branch or division). Sort by "Nama Pelanggan" or "Total Sisa Saldo". Click "Filter" to run — [Jurnal Help (snippet)](https://help-center.jurnal.id/hc/id/articles/4478054098457-Bagaimana-Cara-Membuat-Laporan-Piutang-Pelanggan)
- Jurnal "Usia Piutang": period filter and an "Ekspor" button with a choice of file format — [Jurnal Help (snippet)](https://help-center.jurnal.id/hc/id/articles/4473596580889-Bagaimana-Cara-Membuat-Laporan-Usia-Piutang)
- Jurnal blog formula: Umur Piutang = Tanggal Laporan − Tanggal Faktur — [Jurnal blog: AR aging](https://www.jurnal.id/id/blog/account-receivable-aging/)
- Jurnal blog uses buckets 0–30, 31–60, 61–90, >90 hari — [Jurnal blog: sistem akuntansi piutang (snippet)](https://www.jurnal.id/id/blog/sistem-akuntansi-piutang/)
- Accurate: bucket ranges ("Rentang umur") are configurable in Pengaturan > Preferensi > tab "Lain-lain" > "Mengatur umur utang & piutang". The "Metode perhitungan umur" setting chooses "Tanggal Faktur" or "Jatuh Tempo" as the starting point. Example buckets: 0-30 hari, 31-60 hari — [Accurate: Pengaturan Lain-lain](https://help.accurate.id/product/accurate-online/fitur-aol/pengaturan/preferensi/pengaturan-lain-lain/)
- Accurate report "Laporan Umur Piutang Pelanggan"; the help example shows a customer with piutang older than 120 days, which implies buckets beyond 90 — [Accurate search snippet](https://help.accurate.id/product/accurate-online/fitur-aol/laporan/daftar-laporan/umur-piutang-utang/)
- Accurate sales invoice list has an "Umur (hr)" column. Once an invoice is paid, its age stops increasing — [Accurate: Umur Faktur Penjualan (snippet)](https://help.accurate.id/product/accurate-online/fitur-aol/penjualan/faktur-penjualan/umur-faktur-penjualan/)
- Accurate "Faktur Belum Lunas" (Daftar Laporan > Piutang): "Parameter Laporan" (date range, cabang) > "Tampilkan". "Modifikasi" > "Kolom Data" lets users add columns such as "Jatuh Tempo (Tukar Faktur)" and custom script columns, for example aging by tukar-faktur due date — [Accurate: Piutang Jatuh Tempo](https://help.accurate.id/product/accurate-online/fitur-aol/laporan/daftar-laporan/umur-piutang/)
- Accurate "Pernyataan Piutang": parameters are period and customer. Per customer it shows opening balance, increases from sales, decreases from payments, running balance and closing balance; the page says this supports reconciliation — [Accurate: Cek Piutang Pelanggan](https://help.accurate.id/product/accurate-online/fitur-aol/laporan/daftar-laporan/rincian-piutang/)
- Kledo Umur Piutang: a "Tanggal" (as-of date) filter. Click a Pelanggan to see that customer's transactions, then click an invoice to open the Tagihan. Export as Print, XLS or CSV. Kledo says buckets depend on company policy (e.g. 7- or 15-day intervals) and does not specify defaults — [Kledo: Laporan Umur Piutang](https://kledo.com/laporan-umur-piutang/)
- Kledo "Tagihan Pelanggan" report: a "Dibayar" column summarizes payments received. There is also a "Pelunasan Pembayaran Tagihan" report — [Kledo FAQ (snippet)](https://kledo.com/detail-faq/bagaimana-cara-melihat-daftar-piutang-yang-sudah-jatuh-tempo/)

### Inferences
- Recommended tabs for the prototype: "Per Pelanggan", "Per Faktur" (Faktur Belum Lunas), "Umur Piutang", and "Kartu Piutang" (a running ledger per customer, equivalent to Accurate's Pernyataan Piutang).
- Make the aging basis (Tanggal Faktur vs Jatuh Tempo) and the buckets configurable, as Accurate does. Default to Belum Jatuh Tempo / 1–30 / 31–60 / 61–90 / >90 hari (overdue-based).
- Core filters across products: as-of date or period, pelanggan, Tag/cabang/departemen, sort by name or sisa saldo, and export (Print/XLS/CSV/PDF).

### Gaps
- Exact column headers of Jurnal's and Kledo's aging tables could not be retrieved; their screenshots are not described in text.
- No source confirms whether Jurnal's aging is computed from invoice date or due date in the product itself. The blog formula uses invoice date.

## What columns, filters, summary figures and actions are shown?

### Takeaway
List-level elements: status chips (Jurnal: Belum Dibayar, Jatuh Tempo, Lunas, Terbayar Sebagian), clickable summary boxes (Jurnal "Piutang Jatuh Tempo"), and per-invoice actions under "Tindakan" (Terima pembayaran). Collection tools include automatic reminders (Jurnal "Pengingat Otomatis", Kledo reminders, Paper.id reminders via email/WA) and online payment (Mekari Pay, PaperPay payment link). Write-off has a dedicated Jurnal help article.

### Cited Findings
- Jurnal transaction statuses: "Belum Dibayar", "Jatuh Tempo", "Lunas", "Terbayar Sebagian". In the Penjualan menu, "Jatuh Tempo" shows sales past the payment deadline, including partly paid and unpaid ones — [Jurnal Help: Sekilas Menu Penjualan (snippet)](https://help-center.jurnal.id/hc/id/articles/10199817700121-Sekilas-Mengenai-Menu-Penjualan)
- Jurnal Terima Pembayaran form fields: "Setor Ke" (account receiving the funds), "Tgl Pembayaran", and "Tgl Jatuh Tempo" (used for the giro/cek cair date) — [Jurnal Help: Terima Pembayaran (snippet)](https://help-center.jurnal.id/hc/id/articles/11681641022361-Bagaimana-Cara-Terima-Pembayaran-Tagihan-Penjualan); [Jurnal Help: Cek/Giro (snippet)](https://help-center.jurnal.id/hc/id/articles/4473246415513-Bagaimana-Cara-Mencatat-Pembayaran-dengan-Cek-Giro)
- Jurnal marketing lists: "Pengingat Otomatis" (payment reminders on the due schedule), "Pantau Jatuh Tempo" (bills coming due and overdue), "Penerimaan pembayaran otomatis" via Mekari Pay with automatic reconciliation, "Umur Piutang & Utang" (automatic aging), and "join invoice" — [Jurnal solusi hutang piutang](https://www.jurnal.id/id/solusi/software-hutang-piutang/)
- Jurnal has help articles titled "Penghapusan Piutang Tak Tertagih" (write-off) and "Overpayment". Their content was not retrievable (403) — [Penghapusan Piutang Tak Tertagih](https://help-center.jurnal.id/hc/id/articles/4417376364569-Penghapusan-Piutang-Tak-Tertagih); [Overpayment](https://help-center.jurnal.id/hc/id/articles/4417377959065-Overpayment)
- Jurnal has a blog post on invoice reminders as a way to avoid piutang tak tertagih — [Jurnal blog: invoice reminder](https://www.jurnal.id/id/blog/hindari-piutang-tak-tertagih-dengan-invoice-reminder-dari-jurnal/)
- Kledo markets its per-contact receivables report as letting users see umur piutang per pelanggan and nominal, and quickly "menagih pembayaran atau mengirim pengingat" — [Kledo (search snippet)](https://kledo.com/laporan-tagihan-pelanggan/)
- Accurate customer credit control: Penjualan > Pelanggan > tab "Lain-Lain" > "Pembatasan Piutang Pelanggan", with two rules: "Jika ada Faktur dengan umur lebih dari [n] hari" and "Jika total piutang & pesanan melebihi [Rp]". When a rule is breached, an Administrator can choose "Lanjutkan" or "Edit", while an Operator gets only "Batal" or "Edit". An Akses Grup permission allows selling over the limit — [Accurate: Membatasi Piutang Pelanggan](https://help.accurate.id/product/accurate-online/accurate-insight/membatasi-piutang-pelanggan/)
- Paper.id: payment links created from the dashboard (nominal, product name, payment method), PaperPay In with 30+ payment methods, customizable reminders including before the due date, and e-Meterai on invoices — [Paper.id digital payment](https://www.paper.id/en/digital-payment.php); [Paper.id sales invoice](https://paper.id/en/sales-invoice.php)

### Inferences
- Summary cards for the prototype: Total Piutang, Belum Jatuh Tempo, Jatuh Tempo / Lewat Jatuh Tempo (clickable filter, like Jurnal's), Jatuh tempo ≤7 hari, Pelanggan melewati batas kredit, and DSO (DSO is not seen in sources and is a suggestion).
- Row actions: Terima Pembayaran, Kirim Pengingat (email/WA), Bagikan Link Pembayaran, Lihat Kartu Piutang, Hapus Piutang (write-off).
- Show the credit limit (Batas Kredit/Pembatasan Piutang) and used/remaining credit per customer, following Accurate.
- Use "Jatuh Tempo" as the overdue status label to match Jurnal. "Lewat Jatuh Tempo" is clearer, but no source confirmed that label.

### Gaps
- No source confirmed a bulk "Kirim Pengingat" action from a piutang list in any product, nor the exact reminder schedule options.
- The UI flow of Jurnal's write-off and cadangan features was not retrievable.

## How are uang muka, kredit pelanggan, retur/nota kredit and PPh 23 handled against piutang?

### Takeaway
Accurate uses a separate "Uang Muka Penjualan" document that is later applied to the invoice ("Gunakan Uang Muka"). PPh 23 withheld by the customer is recognized when the payment (Penerimaan Penjualan) is recorded, with a Bukti Potong entered. The withheld PPh 23 therefore settles piutang, recorded as a prepaid tax asset rather than cash. Jurnal handles overpayment as customer credit.

### Cited Findings
- Accurate: Penjualan > "Uang Muka Penjualan". PPN and PPh 23 can be chosen on the down-payment form. The PPh 23 journal only arises when the Penerimaan Penjualan for that DP is recorded, and Bukti Potong PPh 23 details are entered at that point — [Accurate Help: Uang Muka PPh 23](https://help.accurate.id/product/accurate-online/fitur-aol/penjualan/mencatat-uang-muka-pph23/)
- Accurate: when creating a Faktur Penjualan, "Gunakan Uang Muka" applies the DP and reduces the invoice — [ACIS: Uang Muka Penjualan di Accurate Online](https://www.acisindonesia.com/uang-muka-penjualan-di-accurate-online/); [Accurate Help (snippet)](https://help.accurate.id/product/accurate-online/fitur-aol/penjualan/mencatat-uang-muka-pph23/)
- Accurate: opening receivables that include PPh 23 should be entered as Faktur Penjualan rather than as an opening balance on the customer master — [Solusi Akuntansi Indonesia](https://solusiakuntansiindonesia.com/saldo-awal-piutang-dengan-pph-23-dan-pembayarannya-pada-accurate/)
- Accurate has a guide on recording PPh 23 on service sales — [penjualanonline.id](https://penjualanonline.id/cara-mencatat-pph-23-penjualan-jasa-di-accurate-online/)
- Jurnal has an "Overpayment" help article; its details were not retrievable — [Jurnal Help: Overpayment](https://help-center.jurnal.id/hc/id/articles/4417377959065-Overpayment)

### Inferences
- In the prototype's Terima Pembayaran modal, include "Potongan PPh 23" (with a No. Bukti Potong field) and "Gunakan Uang Muka / Kredit Pelanggan" lines. Sisa piutang = Total Faktur − Pembayaran − PPh 23 dipotong − Uang Muka − Retur/Nota Kredit.
- Show unapplied uang muka and kredit pelanggan (from overpayments or retur) as a negative or credit column per customer, so users can see net piutang.

### Gaps
- No primary source was retrieved describing Jurnal's or Kledo's retur penjualan / nota kredit application UI against invoices.
- The exact PPh 23 option in Jurnal's payment form was not confirmed.

## How do they reconcile the subledger to the GL Piutang Usaha account?

### Takeaway
The only reconciliation-oriented tool found is Accurate's "Pernyataan Piutang", described as supporting analysis and reconciliation (opening, additions, payments, closing per customer). No product page was found that describes an explicit "subledger vs GL" check screen.

### Cited Findings
- Accurate Pernyataan Piutang covers opening balance, receivable additions, payments and closing balance, which "helps with analysis and reconciliation" — [Accurate: Cek Piutang Pelanggan](https://help.accurate.id/product/accurate-online/fitur-aol/laporan/daftar-laporan/rincian-piutang/)
- Jurnal blog on the buku besar piutang dagang (the subsidiary ledger concept) — [Jurnal blog: Buku Besar Piutang Dagang](https://www.jurnal.id/id/blog/contoh-cara-membuat-buku-besar-piutang-dagang/)
- Jurnal marketing says Mekari Pay payments are reconciled automatically. This is bank or payment reconciliation, not subledger-to-GL — [Jurnal solusi hutang piutang](https://www.jurnal.id/id/solusi/software-hutang-piutang/)

### Inferences
- A prototype differentiator: a small "Rekonsiliasi" card showing Saldo Buku Besar (akun 1-1xxx Piutang Usaha) vs Total Kartu Piutang, the difference ("Selisih"), and a link to the transactions causing it (e.g. manual journal entries posted directly to the Piutang Usaha account without a pelanggan).

### Gaps
- No vendor documentation was found on a built-in subledger-to-GL reconciliation check.

## Indonesian accounting rules and terms (PSAK 71, cadangan, terminology)

### Takeaway
Under PSAK 71 (adopted from IFRS 9), receivables are impaired using expected credit loss (kerugian kredit ekspektasian). In practice this is a provision matrix by umur piutang, posted to a contra-asset "Cadangan Kerugian Piutang". Write-offs ("Penghapusan Piutang Tak Tertagih") are a separate step.

### Cited Findings
- Cadangan kerugian piutang is a contra-asset that reduces piutang on the neraca. Two methods: a fixed persentase of total piutang, and the aging (penuaan piutang) method. Example: Rp100 juta of piutang, with 0–30 hari Rp80 juta at 3% = Rp2,4 juta, 31–60 Rp15 juta at 9% = Rp1,35 juta, 61–90 Rp5 juta at 25% = Rp1,25 juta, total about Rp5 juta — [Jurnal blog: Cadangan Kerugian Piutang](https://www.jurnal.id/id/blog/cadangan-kerugian-piutang/)
- PSAK 71 / IFRS 9 require estimating expected credit loss over the receivable's life, without waiting for default, and considering current and forward-looking economic conditions — [Jurnal blog: Cadangan Kerugian Piutang](https://www.jurnal.id/id/blog/cadangan-kerugian-piutang/)
- Terms seen in products: "Umur Piutang" / "Usia Piutang", "Piutang Pelanggan", "Faktur Belum Lunas", "Pernyataan Piutang", "Tagihan Pelanggan", "Piutang Jatuh Tempo", "Penghapusan Piutang Tak Tertagih", "Pembatasan Piutang Pelanggan", "Uang Muka Penjualan", "Penerimaan Penjualan", "Terima Pembayaran", "Bukti Potong PPh 23" — sources above.
- Kledo defines Umur Piutang as the time from when the sale is recorded to when the receivables list is made — [Kledo blog (snippet)](https://kledo.com/blog/laporan-umur-piutang/)

### Inferences
- The prototype could show a "Cadangan Kerugian Piutang (PSAK 71)" panel: aging buckets × configurable loss-rate % = required allowance, compared with the current balance of the Cadangan account, with a "Buat Jurnal Penyesuaian" action (Dr Beban Kerugian Piutang / Cr Cadangan Kerugian Piutang). The account names follow standard practice; the Jurnal article did not give journal account names.
- "Kartu Piutang" and "Rincian Piutang" are standard textbook terms. In software, the equivalents are Accurate's "Pernyataan Piutang" and Jurnal's "Piutang pelanggan".

### Gaps
- The IAI's official PSAK 71 text was not consulted directly (only a vendor summary). Note that PSAK numbering was renamed in 2024 (PSAK 71 is now often cited as "PSAK 109"); this was not verified in this session and should be checked.
- No product was confirmed to have a built-in automatic PSAK 71 provision-matrix feature.
