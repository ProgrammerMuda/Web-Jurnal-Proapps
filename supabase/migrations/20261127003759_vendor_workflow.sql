-- Data API memeriksa peran dari keanggotaan Supabase Auth, bukan pilihan peran di browser.
create function jurnal.require_role(p_company uuid, allowed text[]) returns text
language plpgsql stable set search_path = '' as $$
declare actor_role text;
begin
  select role into actor_role from jurnal.company_memberships
  where company_id = p_company and user_id = auth.uid();
  if actor_role is null or (actor_role <> 'superadmin' and not actor_role = any(allowed)) then
    raise exception 'Peran tidak berwenang' using errcode = '42501';
  end if;
  return actor_role;
end $$;

create function public.jurnal_decide_pr(p_company uuid, p_request text, p_step text, p_approve boolean, p_reason text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare req jurnal.payment_requests; actor_role text; expected text; result text;
begin
  if p_step is null or p_step not in ('cfo','bm') or p_approve is null then raise exception 'Keputusan tidak valid'; end if;
  actor_role := jurnal.require_role(p_company,array[p_step]);
  select * into strict req from jurnal.payment_requests where company_id=p_company and id=p_request for update;
  if req.status <> 'diajukan' then raise exception 'PR tidak menunggu persetujuan'; end if;
  if req.created_by = auth.uid() and actor_role <> 'superadmin' then raise exception 'Pembuat PR tidak boleh menyetujui PR sendiri'; end if;
  select case when exists (select 1 from jurnal.approval_decisions where company_id=p_company and document_kind='pr'
    and document_id=p_request and step='cfo' and decision='setuju') then 'bm' else 'cfo' end into expected;
  if p_step <> expected then raise exception 'Approval menunggu %',expected; end if;
  if not p_approve and nullif(trim(p_reason),'') is null then raise exception 'Alasan penolakan wajib diisi'; end if;
  result := case when not p_approve then 'ditolak' when p_step='bm' then 'disetujui' else 'diajukan' end;
  insert into jurnal.approval_decisions(company_id,id,document_kind,document_id,step,decision,actor,reason)
  values(p_company,gen_random_uuid()::text,'pr',p_request,p_step,case when p_approve then 'setuju' else 'tolak' end,auth.uid(),p_reason);
  update jurnal.payment_requests set status=result where company_id=p_company and id=p_request;
  return result;
end $$;

-- Satu penerbitan membuat seluruh PV untuk satu PR secara atomik, satu PV per vendor.
create function public.jurnal_issue_vouchers(p_company uuid,p_request text,p_date date)
returns setof text language plpgsql security definer set search_path = '' as $$
declare req jurnal.payment_requests; vendor text; voucher text;
begin
  perform jurnal.require_role(p_company,array['finance']);
  select * into strict req from jurnal.payment_requests where company_id=p_company and id=p_request for update;
  if req.status in ('dibayar','diproses') then
    return query select distinct va.voucher_id from jurnal.voucher_allocations va
      join jurnal.payment_request_allocations a on (a.company_id,a.id)=(va.company_id,va.allocation_id)
      where a.company_id=p_company and a.request_id=p_request;
    return;
  end if;
  if req.status <> 'disetujui' then raise exception 'PR belum disetujui'; end if;
  if p_date is null or p_date < req.document_date or p_date > current_date then raise exception 'Tanggal PV tidak valid'; end if;
  if req.amount <> coalesce((select sum(amount) from jurnal.payment_request_allocations where company_id=p_company and request_id=p_request),0)
    then raise exception 'Alokasi PR tidak sesuai nominal'; end if;
  for vendor in select distinct vendor_id from jurnal.payment_request_allocations where company_id=p_company and request_id=p_request order by vendor_id loop
    voucher := gen_random_uuid()::text;
    insert into jurnal.payment_vouchers(company_id,id,number,document_date,vendor_id,issued_by)
    values(p_company,voucher,'PV/'||to_char(p_date,'YYYY/MM')||'/'||nextval('jurnal.pv_number'),p_date,vendor,auth.uid());
    insert into jurnal.voucher_allocations(company_id,id,voucher_id,allocation_id)
    select p_company,gen_random_uuid()::text,voucher,id from jurnal.payment_request_allocations where company_id=p_company and request_id=p_request and vendor_id=vendor;
    return next voucher;
  end loop;
  update jurnal.payment_requests set status='diproses' where company_id=p_company and id=p_request;
end $$;
create sequence jurnal.pv_number;

alter table jurnal.voucher_payments add column proofs text[] not null check (cardinality(proofs)>0);
create function public.jurnal_pay_voucher(p_company uuid,p_voucher text,p_date date,p_bank text,p_reference text,p_proofs text[])
returns text language plpgsql security definer set search_path = '' as $$
declare pv jurnal.payment_vouchers; paid jurnal.voucher_payments; req jurnal.payment_requests; entry text; total numeric;
begin
  perform jurnal.require_role(p_company,array['finance']);
  select * into strict pv from jurnal.payment_vouchers where company_id=p_company and id=p_voucher;
  -- Kunci PR induk supaya dua PV vendor yang dibayar bersamaan menutup PR tepat satu kali.
  select r.* into strict req from jurnal.payment_requests r where r.company_id=p_company and r.id in
    (select a.request_id from jurnal.voucher_allocations va join jurnal.payment_request_allocations a
      on (a.company_id,a.id)=(va.company_id,va.allocation_id) where va.company_id=p_company and va.voucher_id=p_voucher) for update;
  select * into paid from jurnal.voucher_payments where company_id=p_company and voucher_id=p_voucher;
  if found then
    if (paid.paid_on,paid.bank_account,paid.reference,paid.proofs) is distinct from (p_date,p_bank,trim(p_reference),p_proofs)
      then raise exception 'PV sudah dibayar dengan rincian berbeda'; end if;
    return paid.entry_id;
  end if;
  if req.status <> 'diproses' or p_date is null or p_date < pv.document_date or p_date > current_date then raise exception 'Status atau tanggal bayar tidak valid'; end if;
  if nullif(trim(p_reference),'') is null or coalesce(cardinality(p_proofs),0)=0 or exists
    (select from unnest(p_proofs) f where nullif(trim(f),'') is null) then raise exception 'Referensi dan bukti pembayaran wajib diisi'; end if;
  if not exists(select from jurnal.accounts where company_id=p_company and id=p_bank and cash_bank) then raise exception 'Akun kas/bank tidak valid'; end if;
  entry := gen_random_uuid()::text;
  insert into jurnal.journal_entries(company_id,id,posting_date,source_kind,source_id,event_key,description)
    values(p_company,entry,p_date,'payment_voucher',p_voucher,'payment','Pembayaran '||pv.number);
  insert into jurnal.journal_lines(company_id,id,entry_id,account_id,debit,memo)
    select p_company,gen_random_uuid()::text,entry,case when req.kind='dp' and a.bill_id is null then '1-10403' else '2-10200' end,
      a.amount, coalesce(a.bill_id,a.order_id) from jurnal.voucher_allocations va join jurnal.payment_request_allocations a
      on (a.company_id,a.id)=(va.company_id,va.allocation_id) where va.company_id=p_company and va.voucher_id=p_voucher;
  select sum(debit) into total from jurnal.journal_lines where company_id=p_company and entry_id=entry;
  insert into jurnal.journal_lines(company_id,id,entry_id,account_id,credit) values(p_company,gen_random_uuid()::text,entry,p_bank,total);
  insert into jurnal.voucher_payments(company_id,id,voucher_id,paid_on,bank_account,entry_id,paid_by,amount,reference,proofs)
    values(p_company,gen_random_uuid()::text,p_voucher,p_date,p_bank,entry,auth.uid(),total,trim(p_reference),p_proofs);
  if not exists (select from jurnal.payment_request_allocations a
    left join jurnal.voucher_allocations va on (va.company_id,va.allocation_id)=(a.company_id,a.id)
    left join jurnal.voucher_payments vp on (vp.company_id,vp.voucher_id)=(va.company_id,va.voucher_id)
    where a.company_id=p_company and a.request_id=req.id and vp.id is null)
  then update jurnal.payment_requests set status='dibayar' where company_id=p_company and id=req.id; end if;
  return entry;
end $$;
revoke all on function public.jurnal_decide_pr(uuid,text,text,boolean,text), public.jurnal_issue_vouchers(uuid,text,date),
  public.jurnal_pay_voucher(uuid,text,date,text,text,text[]) from public,anon,authenticated;
grant execute on function public.jurnal_decide_pr(uuid,text,text,boolean,text), public.jurnal_issue_vouchers(uuid,text,date),
  public.jurnal_pay_voucher(uuid,text,date,text,text,text[]) to authenticated;
