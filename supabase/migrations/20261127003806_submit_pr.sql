-- Nilai yang dapat dilunasi sesudah PPN, PPh, DP, retensi dan kredit vendor.
alter table jurnal.vendor_bills add column payable_amount numeric(20,2) check (payable_amount >= 0);
create unique index payment_request_bill on jurnal.payment_request_allocations (company_id, request_id, bill_id) where bill_id is not null;
create sequence jurnal.pr_number;

-- Klien mengirim nominal per faktur. Vendor, saldo tersedia, dan peran dibaca di server.
create function public.jurnal_submit_pr(p_company uuid, p_id uuid, p_date date, p_allocation jsonb, p_note text default '')
returns text language plpgsql security definer set search_path = '' as $$
declare
  bill jurnal.vendor_bills;
  existing jurnal.payment_requests;
  item record;
  part numeric(20,2);
  reserved numeric(20,2);
  total numeric(20,2);
  kind text;
begin
  perform jurnal.require_role(p_company,array['accounting']);
  if p_id is null or p_date is null or p_date > current_date or jsonb_typeof(p_allocation) is distinct from 'object' or p_allocation='{}'::jsonb then
    raise exception 'Pilih faktur dan tanggal pengajuan yang valid';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_company::text || p_id::text,0));
  select * into existing from jurnal.payment_requests where company_id=p_company and id=p_id::text;
  if found then
    if existing.created_by is distinct from auth.uid() or existing.details->'allocation' is distinct from p_allocation or
       existing.document_date<>p_date or existing.details->>'note' is distinct from p_note then raise exception 'ID pengajuan sudah dipakai'; end if;
    return existing.id;
  end if;
  total:=0;
  -- Urutan penguncian tetap untuk PR yang mengambil sebagian saldo faktur yang sama.
  for item in select key,value from jsonb_each_text(p_allocation) order by key loop
    select * into strict bill from jurnal.vendor_bills where company_id=p_company and id=item.key for update;
    part:=item.value::numeric;
    if part is null or part<=0 or part::text in ('NaN','Infinity') or bill.payable_amount is null or
       p_date<bill.document_date or coalesce((bill.details->>'cancelled')::boolean,false) then raise exception 'Alokasi faktur tidak valid'; end if;
    select coalesce(sum(a.amount),0) into reserved from jurnal.payment_request_allocations a
      join jurnal.payment_requests r on (r.company_id,r.id)=(a.company_id,a.request_id)
      where a.company_id=p_company and a.bill_id=bill.id and r.status<>'ditolak';
    if part > bill.payable_amount-reserved then raise exception 'Melebihi saldo faktur %',bill.number; end if;
    if kind is null then kind:=bill.kind;
    elsif kind<>bill.kind then raise exception 'Jenis faktur berbeda'; end if;
    total:=total+part;
  end loop;
  insert into jurnal.payment_requests(company_id,id,number,document_date,status,kind,created_by,amount,details)
  values(p_company,p_id::text,'PR/'||to_char(p_date,'YYYY/MM')||'/'||nextval('jurnal.pr_number'),p_date,'diajukan',kind,auth.uid(),total,
         jsonb_build_object('allocation',p_allocation,'note',p_note));
  insert into jurnal.payment_request_allocations(company_id,id,request_id,vendor_id,bill_id,order_id,amount)
  select p_company,gen_random_uuid()::text,p_id::text,b.vendor_id,b.id,b.order_id,a.value::numeric(20,2)
  from jsonb_each_text(p_allocation) a join jurnal.vendor_bills b on b.company_id=p_company and b.id=a.key;
  return p_id::text;
end $$;

create function public.jurnal_my_companies() returns table(company_id uuid,name text,role text)
language sql stable security definer set search_path = '' as $$
  select c.id,c.name,m.role from jurnal.companies c join jurnal.company_memberships m on m.company_id=c.id
  where m.user_id=auth.uid() order by c.name;
$$;

-- Saldo awal dan perubahan sebelum periode laporan memerlukan riwayat sampai tanggal akhir.
create function public.jurnal_account_transactions(p_company uuid,p_account text,p_through date)
returns table(entry_id text,line_id text,posting_date date,source_kind text,source_id text,description text,debit numeric,credit numeric,memo text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform jurnal.require_role(p_company,array['accounting','finance','cfo','bm']);
  return query select e.id,l.id,e.posting_date,e.source_kind,e.source_id,e.description,l.debit,l.credit,l.memo
    from jurnal.journal_lines l join jurnal.journal_entries e on (e.company_id,e.id)=(l.company_id,l.entry_id)
    where l.company_id=p_company and l.account_id=p_account and e.posting_date<=p_through order by e.posting_date,e.id,l.id;
end $$;

revoke all on function public.jurnal_submit_pr(uuid,uuid,date,jsonb,text),public.jurnal_my_companies(),
  public.jurnal_account_transactions(uuid,text,date) from public,anon,authenticated;
grant execute on function public.jurnal_submit_pr(uuid,uuid,date,jsonb,text),public.jurnal_my_companies(),
  public.jurnal_account_transactions(uuid,text,date) to authenticated;
