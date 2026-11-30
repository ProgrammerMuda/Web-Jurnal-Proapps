-- Jurnal Proapps: simpan ID teks agar tautan dokumen prototipe tetap berlaku.
create schema jurnal;
revoke all on schema jurnal from public;
create table jurnal.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  settings jsonb not null default '{}'
);
create table jurnal.company_memberships (
  company_id uuid not null references jurnal.companies,
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('peminta','accounting','gudang','cfo','bm','finance','superadmin')),
  primary key (company_id,user_id)
);

create table jurnal.accounts (
  company_id uuid not null references jurnal.companies,
  id text not null,
  name text not null,
  category text not null,
  normal text not null check (normal in ('debit','credit')),
  parent_id text,
  cash_bank boolean not null default false,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, parent_id) references jurnal.accounts(company_id, id)
);

create table jurnal.contacts (
  company_id uuid not null references jurnal.companies,
  id text not null,
  name text not null,
  is_vendor boolean not null,
  is_customer boolean not null,
  details jsonb not null default '{}',
  primary key (company_id, id)
);

create table jurnal.product_units (
  company_id uuid not null references jurnal.companies,
  id text not null,
  name text not null,
  details jsonb not null default '{}',
  primary key (company_id, id)
);

create table jurnal.product_categories (
  company_id uuid not null references jurnal.companies,
  id text not null,
  name text not null,
  details jsonb not null default '{}',
  primary key (company_id, id)
);

create table jurnal.warehouses (
  company_id uuid not null references jurnal.companies,
  id text not null,
  name text not null,
  details jsonb not null default '{}',
  primary key (company_id, id)
);

create table jurnal.products (
  company_id uuid not null references jurnal.companies,
  id text not null,
  name text not null,
  kind text not null check (kind in ('barang','jasa')),
  track_stock boolean not null,
  category_id text,
  unit_id text,
  sale_account text,
  purchase_account text,
  receivable_account text,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, category_id) references jurnal.product_categories(company_id, id),
  foreign key (company_id, unit_id) references jurnal.product_units(company_id, id),
  foreign key (company_id, sale_account) references jurnal.accounts(company_id, id),
  foreign key (company_id, purchase_account) references jurnal.accounts(company_id, id),
  foreign key (company_id, receivable_account) references jurnal.accounts(company_id, id)
);

create table jurnal.payment_terms (
  company_id uuid not null references jurnal.companies,
  id text not null,
  name text not null,
  scope text not null check (scope in ('pembelian','penjualan','keduanya')),
  rules jsonb not null,
  primary key (company_id, id)
);

create table jurnal.purchase_requests (
  company_id uuid not null references jurnal.companies,
  id text not null,
  number text not null,
  document_date date not null,
  status text not null,
  details jsonb not null default '{}',
  primary key (company_id, id),
  unique (company_id, number)
);

create table jurnal.vendor_quotes (
  company_id uuid not null references jurnal.companies,
  id text not null,
  number text not null,
  document_date date not null,
  request_id text not null,
  vendor_id text not null,
  term_id text,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, request_id) references jurnal.purchase_requests(company_id, id),
  foreign key (company_id, vendor_id) references jurnal.contacts(company_id, id),
  foreign key (company_id, term_id) references jurnal.payment_terms(company_id, id),
  unique (company_id, number)
);

create table jurnal.purchase_orders (
  company_id uuid not null references jurnal.companies,
  id text not null,
  number text not null,
  document_date date not null,
  vendor_id text not null,
  request_id text,
  quote_id text,
  status text not null,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, vendor_id) references jurnal.contacts(company_id, id),
  foreign key (company_id, request_id) references jurnal.purchase_requests(company_id, id),
  foreign key (company_id, quote_id) references jurnal.vendor_quotes(company_id, id),
  unique (company_id, number)
);

create table jurnal.purchase_receipts (
  company_id uuid not null references jurnal.companies,
  id text not null,
  number text not null,
  document_date date not null,
  order_id text not null,
  warehouse_id text,
  status text not null,
  kind text not null check (kind in ('barang','jasa')),
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, order_id) references jurnal.purchase_orders(company_id, id),
  foreign key (company_id, warehouse_id) references jurnal.warehouses(company_id, id),
  unique (company_id, number)
);

create table jurnal.vendor_bills (
  company_id uuid not null references jurnal.companies,
  id text not null,
  number text not null,
  document_date date not null,
  vendor_id text not null,
  order_id text,
  kind text not null,
  due_date date,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, vendor_id) references jurnal.contacts(company_id, id),
  foreign key (company_id, order_id) references jurnal.purchase_orders(company_id, id),
  unique (company_id, number)
);

create table jurnal.purchase_returns (
  company_id uuid not null references jurnal.companies,
  id text not null,
  number text not null,
  document_date date not null,
  bill_id text not null,
  settlement text not null,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, bill_id) references jurnal.vendor_bills(company_id, id),
  unique (company_id, number)
);

create table jurnal.sales_quotes (
  company_id uuid not null references jurnal.companies,
  id text not null,
  number text not null,
  document_date date not null,
  customer_id text not null,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, customer_id) references jurnal.contacts(company_id, id),
  unique (company_id, number)
);

create table jurnal.sales_orders (
  company_id uuid not null references jurnal.companies,
  id text not null,
  number text not null,
  document_date date not null,
  customer_id text not null,
  quote_id text,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, customer_id) references jurnal.contacts(company_id, id),
  foreign key (company_id, quote_id) references jurnal.sales_quotes(company_id, id),
  unique (company_id, number)
);

create table jurnal.sales_invoices (
  company_id uuid not null references jurnal.companies,
  id text not null,
  number text not null,
  document_date date not null,
  customer_id text not null,
  order_id text,
  quote_id text,
  due_date date,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, customer_id) references jurnal.contacts(company_id, id),
  foreign key (company_id, order_id) references jurnal.sales_orders(company_id, id),
  foreign key (company_id, quote_id) references jurnal.sales_quotes(company_id, id),
  unique (company_id, number)
);

create table jurnal.sales_returns (
  company_id uuid not null references jurnal.companies,
  id text not null,
  number text not null,
  document_date date not null,
  invoice_id text not null,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, invoice_id) references jurnal.sales_invoices(company_id, id),
  unique (company_id, number)
);

create table jurnal.purchase_request_lines (
  company_id uuid not null references jurnal.companies,
  id text not null,
  request_id text not null,
  product_id text,
  description text,
  quantity numeric not null check (quantity > 0),
  unit_price numeric,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, request_id) references jurnal.purchase_requests(company_id, id),
  foreign key (company_id, product_id) references jurnal.products(company_id, id)
);

create table jurnal.vendor_quote_lines (
  company_id uuid not null references jurnal.companies,
  id text not null,
  quote_id text not null,
  product_id text,
  description text,
  quantity numeric not null check (quantity > 0),
  unit_price numeric,
  request_line_id text,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, quote_id) references jurnal.vendor_quotes(company_id, id),
  foreign key (company_id, product_id) references jurnal.products(company_id, id),
  foreign key (company_id, request_line_id) references jurnal.purchase_request_lines(company_id, id)
);

create table jurnal.purchase_order_lines (
  company_id uuid not null references jurnal.companies,
  id text not null,
  order_id text not null,
  product_id text,
  description text,
  quantity numeric not null check (quantity > 0),
  unit_price numeric,
  quote_line_id text,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, order_id) references jurnal.purchase_orders(company_id, id),
  foreign key (company_id, product_id) references jurnal.products(company_id, id),
  foreign key (company_id, quote_line_id) references jurnal.vendor_quote_lines(company_id, id)
);

create table jurnal.purchase_receipt_lines (
  company_id uuid not null references jurnal.companies,
  id text not null,
  receipt_id text not null,
  product_id text,
  description text,
  quantity numeric not null check (quantity > 0),
  unit_price numeric,
  order_line_id text,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, receipt_id) references jurnal.purchase_receipts(company_id, id),
  foreign key (company_id, product_id) references jurnal.products(company_id, id),
  foreign key (company_id, order_line_id) references jurnal.purchase_order_lines(company_id, id)
);

create table jurnal.vendor_bill_lines (
  company_id uuid not null references jurnal.companies,
  id text not null,
  bill_id text not null,
  product_id text,
  description text,
  quantity numeric not null check (quantity > 0),
  unit_price numeric,
  order_line_id text,
  receipt_line_id text,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, bill_id) references jurnal.vendor_bills(company_id, id),
  foreign key (company_id, product_id) references jurnal.products(company_id, id),
  foreign key (company_id, order_line_id) references jurnal.purchase_order_lines(company_id, id),
  foreign key (company_id, receipt_line_id) references jurnal.purchase_receipt_lines(company_id, id)
);

create table jurnal.purchase_return_lines (
  company_id uuid not null references jurnal.companies,
  id text not null,
  return_id text not null,
  product_id text,
  description text,
  quantity numeric not null check (quantity > 0),
  unit_price numeric,
  bill_line_id text,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, return_id) references jurnal.purchase_returns(company_id, id),
  foreign key (company_id, product_id) references jurnal.products(company_id, id),
  foreign key (company_id, bill_line_id) references jurnal.vendor_bill_lines(company_id, id)
);

create table jurnal.sales_quote_lines (
  company_id uuid not null references jurnal.companies,
  id text not null,
  quote_id text not null,
  product_id text,
  description text,
  quantity numeric not null check (quantity > 0),
  unit_price numeric,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, quote_id) references jurnal.sales_quotes(company_id, id),
  foreign key (company_id, product_id) references jurnal.products(company_id, id)
);

create table jurnal.sales_order_lines (
  company_id uuid not null references jurnal.companies,
  id text not null,
  order_id text not null,
  product_id text,
  description text,
  quantity numeric not null check (quantity > 0),
  unit_price numeric,
  quote_line_id text,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, order_id) references jurnal.sales_orders(company_id, id),
  foreign key (company_id, product_id) references jurnal.products(company_id, id),
  foreign key (company_id, quote_line_id) references jurnal.sales_quote_lines(company_id, id)
);

create table jurnal.sales_invoice_lines (
  company_id uuid not null references jurnal.companies,
  id text not null,
  invoice_id text not null,
  product_id text,
  description text,
  quantity numeric not null check (quantity > 0),
  unit_price numeric,
  order_line_id text,
  quote_line_id text,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, invoice_id) references jurnal.sales_invoices(company_id, id),
  foreign key (company_id, product_id) references jurnal.products(company_id, id),
  foreign key (company_id, order_line_id) references jurnal.sales_order_lines(company_id, id),
  foreign key (company_id, quote_line_id) references jurnal.sales_quote_lines(company_id, id)
);

create table jurnal.sales_return_lines (
  company_id uuid not null references jurnal.companies,
  id text not null,
  return_id text not null,
  product_id text,
  description text,
  quantity numeric not null check (quantity > 0),
  unit_price numeric,
  invoice_line_id text,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, return_id) references jurnal.sales_returns(company_id, id),
  foreign key (company_id, product_id) references jurnal.products(company_id, id),
  foreign key (company_id, invoice_line_id) references jurnal.sales_invoice_lines(company_id, id)
);

create table jurnal.payment_agreements (
  company_id uuid not null references jurnal.companies,
  id text not null,
  term_id text,
  purchase_order_id text,
  sales_order_id text,
  sales_invoice_id text,
  version integer not null check (version > 0),
  effective boolean not null,
  rules jsonb not null,
  primary key (company_id, id),
  foreign key (company_id, term_id) references jurnal.payment_terms(company_id, id),
  foreign key (company_id, purchase_order_id) references jurnal.purchase_orders(company_id, id),
  foreign key (company_id, sales_order_id) references jurnal.sales_orders(company_id, id),
  foreign key (company_id, sales_invoice_id) references jurnal.sales_invoices(company_id, id),
  check (num_nonnulls(purchase_order_id, sales_order_id, sales_invoice_id) = 1)
);

create unique index on jurnal.payment_agreements (company_id,purchase_order_id) where effective and purchase_order_id is not null;
create unique index on jurnal.payment_agreements (company_id,purchase_order_id,version) where purchase_order_id is not null;

create unique index on jurnal.payment_agreements (company_id,sales_order_id) where effective and sales_order_id is not null;
create unique index on jurnal.payment_agreements (company_id,sales_order_id,version) where sales_order_id is not null;

create unique index on jurnal.payment_agreements (company_id,sales_invoice_id) where effective and sales_invoice_id is not null;
create unique index on jurnal.payment_agreements (company_id,sales_invoice_id,version) where sales_invoice_id is not null;

create table jurnal.payment_schedule_lines (
  company_id uuid not null references jurnal.companies,
  id text not null,
  agreement_id text not null,
  stage text not null,
  amount numeric(20,2) not null check (amount >= 0),
  due_basis text not null,
  due_date date,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, agreement_id) references jurnal.payment_agreements(company_id, id)
);

create table jurnal.schedule_bill_allocations (
  company_id uuid not null references jurnal.companies,
  id text not null,
  schedule_id text not null,
  vendor_bill_line_id text,
  sales_invoice_line_id text,
  amount numeric(20,2) not null check (amount > 0),
  primary key (company_id, id),
  foreign key (company_id, schedule_id) references jurnal.payment_schedule_lines(company_id, id),
  foreign key (company_id, vendor_bill_line_id) references jurnal.vendor_bill_lines(company_id, id),
  foreign key (company_id, sales_invoice_line_id) references jurnal.sales_invoice_lines(company_id, id),
  check (num_nonnulls(vendor_bill_line_id, sales_invoice_line_id) = 1)
);

create table jurnal.payment_requests (
  company_id uuid not null references jurnal.companies,
  id text not null,
  number text not null,
  document_date date not null,
  status text not null check (status in ('diajukan','disetujui','ditolak','dibayar','diproses')),
  kind text not null,
  created_by uuid references auth.users(id),
  amount numeric(20,2) not null check (amount > 0),
  details jsonb not null default '{}',
  primary key (company_id, id),
  unique (company_id, number)
);

create table jurnal.payment_request_allocations (
  company_id uuid not null references jurnal.companies,
  id text not null,
  request_id text not null,
  vendor_id text not null,
  bill_id text,
  order_id text,
  amount numeric(20,2) not null check (amount > 0),
  primary key (company_id, id),
  foreign key (company_id, request_id) references jurnal.payment_requests(company_id, id),
  foreign key (company_id, vendor_id) references jurnal.contacts(company_id, id),
  foreign key (company_id, bill_id) references jurnal.vendor_bills(company_id, id),
  foreign key (company_id, order_id) references jurnal.purchase_orders(company_id, id),
  check (num_nonnulls(bill_id,order_id) >= 1)
);

create table jurnal.payment_vouchers (
  company_id uuid not null references jurnal.companies,
  id text not null,
  number text not null,
  document_date date not null,
  vendor_id text not null,
  issued_by uuid references auth.users(id),
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, vendor_id) references jurnal.contacts(company_id, id),
  unique (company_id, number)
);

create table jurnal.voucher_allocations (
  company_id uuid not null references jurnal.companies,
  id text not null,
  voucher_id text not null,
  allocation_id text not null,
  primary key (company_id, id),
  foreign key (company_id, voucher_id) references jurnal.payment_vouchers(company_id, id),
  foreign key (company_id, allocation_id) references jurnal.payment_request_allocations(company_id, id),
  unique (company_id,allocation_id)
);

create table jurnal.customer_receipts (
  company_id uuid not null references jurnal.companies,
  id text not null,
  number text not null,
  document_date date not null,
  customer_id text not null,
  amount numeric(20,2) not null check (amount > 0),
  bank_account text not null,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, customer_id) references jurnal.contacts(company_id, id),
  foreign key (company_id, bank_account) references jurnal.accounts(company_id, id),
  unique (company_id, number)
);

create table jurnal.receipt_allocations (
  company_id uuid not null references jurnal.companies,
  id text not null,
  receipt_id text not null,
  invoice_id text not null,
  amount numeric(20,2) not null check (amount > 0),
  primary key (company_id, id),
  foreign key (company_id, receipt_id) references jurnal.customer_receipts(company_id, id),
  foreign key (company_id, invoice_id) references jurnal.sales_invoices(company_id, id)
);

create table jurnal.stock_transfers (
  company_id uuid not null references jurnal.companies,
  id text not null,
  number text not null,
  document_date date not null,
  source_warehouse text not null,
  target_warehouse text not null,
  status text not null,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, source_warehouse) references jurnal.warehouses(company_id, id),
  foreign key (company_id, target_warehouse) references jurnal.warehouses(company_id, id),
  unique (company_id, number)
);

alter table jurnal.stock_transfers add check (source_warehouse <> target_warehouse);

create table jurnal.stock_transfer_lines (
  company_id uuid not null references jurnal.companies,
  id text not null,
  transfer_id text not null,
  product_id text not null,
  quantity numeric not null check (quantity > 0),
  primary key (company_id, id),
  foreign key (company_id, transfer_id) references jurnal.stock_transfers(company_id, id),
  foreign key (company_id, product_id) references jurnal.products(company_id, id)
);

create table jurnal.stock_counts (
  company_id uuid not null references jurnal.companies,
  id text not null,
  number text not null,
  document_date date not null,
  warehouse_id text not null,
  status text not null,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, warehouse_id) references jurnal.warehouses(company_id, id),
  unique (company_id, number)
);

create table jurnal.stock_count_lines (
  company_id uuid not null references jurnal.companies,
  id text not null,
  count_id text not null,
  product_id text not null,
  book_qty numeric not null,
  physical_qty numeric,
  frozen_cost numeric not null,
  reason text,
  adjustment_account text,
  primary key (company_id, id),
  foreign key (company_id, count_id) references jurnal.stock_counts(company_id, id),
  foreign key (company_id, product_id) references jurnal.products(company_id, id),
  foreign key (company_id, adjustment_account) references jurnal.accounts(company_id, id)
);

create table jurnal.stock_movements (
  company_id uuid not null references jurnal.companies,
  id text not null,
  product_id text not null,
  warehouse_id text not null,
  movement_date date not null,
  quantity_delta numeric not null check (quantity_delta <> 0),
  unit_cost numeric not null,
  source_kind text not null,
  source_line_id text not null,
  details jsonb not null default '{}',
  primary key (company_id, id),
  foreign key (company_id, product_id) references jurnal.products(company_id, id),
  foreign key (company_id, warehouse_id) references jurnal.warehouses(company_id, id),
  unique (company_id,source_kind,source_line_id,warehouse_id)
);

create table jurnal.approval_decisions (
  company_id uuid not null references jurnal.companies,
  id text not null,
  document_kind text not null,
  document_id text not null,
  step text not null,
  decision text not null,
  actor uuid not null references auth.users(id),
  decided_at timestamptz not null default now(),
  reason text,
  primary key (company_id, id)
);

create table jurnal.journal_entries (
  company_id uuid not null references jurnal.companies,
  id text not null,
  posting_date date not null,
  source_kind text not null,
  source_id text not null,
  event_key text not null,
  reversal_of text,
  description text not null,
  primary key (company_id, id),
  foreign key (company_id, reversal_of) references jurnal.journal_entries(company_id, id),
  unique (company_id,source_kind,source_id,event_key)
);

create table jurnal.journal_lines (
  company_id uuid not null references jurnal.companies,
  id text not null,
  entry_id text not null,
  account_id text not null,
  debit numeric(20,2) not null default 0,
  credit numeric(20,2) not null default 0,
  invest_amount numeric(20,2) not null default 0,
  memo text,
  primary key (company_id, id),
  foreign key (company_id, entry_id) references jurnal.journal_entries(company_id, id),
  foreign key (company_id, account_id) references jurnal.accounts(company_id, id),
  check ((debit > 0 and credit = 0) or (credit > 0 and debit = 0))
);

create table jurnal.voucher_payments (
  company_id uuid not null references jurnal.companies,
  id text not null,
  voucher_id text not null,
  paid_on date not null,
  bank_account text not null,
  entry_id text not null,
  paid_by uuid not null references auth.users(id),
  amount numeric(20,2) not null check (amount > 0),
  reference text not null,
  primary key (company_id, id),
  foreign key (company_id, voucher_id) references jurnal.payment_vouchers(company_id, id),
  foreign key (company_id, bank_account) references jurnal.accounts(company_id, id),
  foreign key (company_id, entry_id) references jurnal.journal_entries(company_id, id),
  unique (company_id,voucher_id),
  unique (company_id,entry_id)
);

create index on jurnal.journal_lines(company_id, account_id, entry_id);
create index on jurnal.journal_entries(company_id, posting_date);
create index on jurnal.stock_movements(company_id, product_id, warehouse_id, movement_date);

-- RPC menentukan akses per tindakan. Tabel keuangan tidak terbuka lewat Data API.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'jurnal' loop
    execute format('alter table jurnal.%I enable row level security',t.tablename);
  end loop;
end $$;
revoke all on all tables in schema jurnal from public, anon, authenticated;
