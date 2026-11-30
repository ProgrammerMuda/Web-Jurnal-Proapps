create index if not exists pr_allocations_company_request on jurnal.payment_request_allocations(company_id, request_id);
create index if not exists pr_allocations_company_bill on jurnal.payment_request_allocations(company_id, bill_id);
create index if not exists voucher_allocations_company_voucher on jurnal.voucher_allocations(company_id, voucher_id);
create index if not exists decisions_company_document on jurnal.approval_decisions(company_id, document_kind, document_id, step);

create function jurnal.team_transactions(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare response jsonb;
begin
  perform jurnal.require_role(p_company,array['accounting','cfo','bm','finance']);
  with allocations as (
    select a.*,r.status,b.number bill_number,c.name vendor_name
    from jurnal.payment_request_allocations a
    join jurnal.payment_requests r on (r.company_id,r.id)=(a.company_id,a.request_id)
    join jurnal.contacts c on (c.company_id,c.id)=(a.company_id,a.vendor_id)
    left join jurnal.vendor_bills b on (b.company_id,b.id)=(a.company_id,a.bill_id)
    where a.company_id=p_company
  ), reserved as (
    select bill_id, sum(amount) amount from allocations where status<>'ditolak' group by bill_id
  ), open_bills as (
    select b.id,b.number,b.kind,b.document_date,b.due_date,c.name vendor,
           b.payable_amount-coalesce(r.amount,0) available
    from jurnal.vendor_bills b join jurnal.contacts c on (c.company_id,c.id)=(b.company_id,b.vendor_id)
    left join reserved r on r.bill_id=b.id
    where b.company_id=p_company and not coalesce((b.details->>'cancelled')::boolean,false)
      and b.payable_amount>coalesce(r.amount,0)
  ), requests as (
    select r.id,r.number,r.created_by,r.document_date,r.amount,r.status,r.kind,r.details->>'note' note,
      case when r.status='diajukan' then case when exists (
        select from jurnal.approval_decisions d where d.company_id=p_company and
        d.document_kind='pr' and d.document_id=r.id and d.step='cfo' and d.decision='setuju'
      ) then 'bm' else 'cfo' end end next_step,
      (select jsonb_agg(jsonb_build_object('bill',coalesce(a.bill_number,a.order_id),'vendor',a.vendor_name,'amount',a.amount)
        order by a.vendor_name,a.bill_number) from allocations a where a.request_id=r.id) allocations
    from jurnal.payment_requests r where company_id=p_company
  ), vouchers as (
    select v.id,v.number,v.document_date,c.name vendor,sum(a.amount) amount,a.request_id,paid.paid_on,paid.reference
    from jurnal.payment_vouchers v join jurnal.contacts c on (c.company_id,c.id)=(v.company_id,v.vendor_id)
    join jurnal.voucher_allocations va on (va.company_id,va.voucher_id)=(v.company_id,v.id)
    join allocations a on a.id=va.allocation_id
    left join jurnal.voucher_payments paid on (paid.company_id,paid.voucher_id)=(v.company_id,v.id)
    where v.company_id=p_company group by v.id,v.number,v.document_date,c.name,a.request_id,paid.paid_on,paid.reference
  )
  select jsonb_build_object(
    'bills',coalesce((select jsonb_agg(to_jsonb(b) order by b.document_date desc,b.number) from open_bills b),'[]'),
    'requests',coalesce((select jsonb_agg(to_jsonb(r) order by r.document_date desc,r.number desc) from requests r),'[]'),
    'vouchers',coalesce((select jsonb_agg(to_jsonb(v) order by v.document_date desc,v.number desc) from vouchers v),'[]'),
    'banks',coalesce((select jsonb_agg(jsonb_build_object('value',id,'label',id||' · '||name) order by id)
      from jurnal.accounts where company_id=p_company and cash_bank and parent_id is not null),'[]')
  ) into response;
  return response;
end $$;

create function jurnal.report_entries(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare response jsonb;
begin
  perform jurnal.require_role(p_company,array['accounting','cfo','bm','finance']);
  select coalesce(jsonb_agg(rows.entry order by rows.posting_date,rows.id),'[]') into response from (
    select e.id,e.posting_date,jsonb_build_object('id',e.id,'date',e.posting_date,'title',e.description,
      'module',case when e.source_kind in ('sales_invoice','sales_return','customer_receipt') then 'Penjualan'
        when e.source_kind in ('stock_movement','stock_count','stock_transfer') then 'Gudang' else 'Pembelian' end,
      'ref',coalesce(v.number,e.source_id),'sourceKind',e.source_kind,'sourceId',e.source_id,
      'lines',jsonb_agg(jsonb_build_object('code',a.id,'name',a.name,'debit',l.debit,'credit',l.credit,
       'memo',l.memo,'invest',l.invest_amount) order by l.id)) entry
    from jurnal.journal_entries e
    join jurnal.journal_lines l on (l.company_id,l.entry_id)=(e.company_id,e.id)
    join jurnal.accounts a on (a.company_id,a.id)=(l.company_id,l.account_id)
    left join jurnal.payment_vouchers v on e.source_kind='payment_voucher' and (v.company_id,v.id)=(e.company_id,e.source_id)
    where e.company_id=p_company group by e.company_id,e.id,v.number
  ) rows;
  return response;
end $$;

create function public.jurnal_team_transactions(p_company uuid) returns jsonb
language sql stable security invoker set search_path='' as $$ select jurnal.team_transactions(p_company) $$;
create function public.jurnal_report_entries(p_company uuid) returns jsonb
language sql stable security invoker set search_path='' as $$ select jurnal.report_entries(p_company) $$;

-- Keanggotaan diambil dalam fungsi privat. Klien tetap tidak punya hak baca/tulis tabel.
grant usage on schema jurnal to authenticated;
revoke all on all functions in schema jurnal from public,anon,authenticated;
grant execute on function jurnal.team_transactions(uuid),jurnal.report_entries(uuid) to authenticated;
revoke all on function public.jurnal_team_transactions(uuid),public.jurnal_report_entries(uuid) from public,anon,authenticated;
grant execute on function public.jurnal_team_transactions(uuid),public.jurnal_report_entries(uuid) to authenticated;

-- Bukti transfer disimpan privat dengan jalur perusahaan/voucher/berkas.
insert into storage.buckets(id,name,public) values('jurnal-voucher-proofs','jurnal-voucher-proofs',false);
create function jurnal.proof_access(object_name text,uploading boolean) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select from jurnal.payment_vouchers v join jurnal.company_memberships m on m.company_id=v.company_id and m.user_id=auth.uid()
    where v.company_id::text=split_part(object_name,'/',1) and v.id=split_part(object_name,'/',2)
      and array_length(string_to_array(object_name,'/'),1)=3 and length(split_part(object_name,'/',3))>0
      and (case when uploading then m.role in ('superadmin','finance') and not exists (
        select from jurnal.voucher_payments p where (p.company_id,p.voucher_id)=(v.company_id,v.id))
      else m.role in ('superadmin','finance','accounting','cfo','bm') end)
  )
$$;
revoke all on function jurnal.proof_access(text,boolean) from public,anon,authenticated;
grant execute on function jurnal.proof_access(text,boolean) to authenticated;
create policy jurnal_upload_voucher_proof on storage.objects for insert to authenticated
  with check (bucket_id='jurnal-voucher-proofs' and jurnal.proof_access(name,true));
create policy jurnal_read_voucher_proof on storage.objects for select to authenticated
  using (bucket_id='jurnal-voucher-proofs' and jurnal.proof_access(name,false));

create function jurnal.check_payment_proofs() returns trigger
language plpgsql set search_path='' as $$
begin
  if exists(select from unnest(new.proofs) p where split_part(p,'/',1)<>new.company_id::text
    or split_part(p,'/',2)<>new.voucher_id or not exists (
      select from storage.objects o where o.bucket_id='jurnal-voucher-proofs' and o.name=p))
  then raise exception 'Bukti transfer untuk voucher ini belum terunggah'; end if;
  return new;
end $$;
create trigger verify_uploaded_proofs before insert on jurnal.voucher_payments
for each row execute function jurnal.check_payment_proofs();
