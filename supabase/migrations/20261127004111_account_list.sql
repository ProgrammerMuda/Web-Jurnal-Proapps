create function public.jurnal_accounts(p_company uuid)
returns table(id text,name text,category text,normal text,parent_id text)
language plpgsql stable security definer set search_path='' as $$
begin
  perform jurnal.require_role(p_company,array['accounting','finance','cfo','bm']);
  return query select a.id,a.name,a.category,a.normal,a.parent_id from jurnal.accounts a
    where a.company_id=p_company order by a.id;
end $$;
revoke all on function public.jurnal_accounts(uuid) from public,anon,authenticated;
grant execute on function public.jurnal_accounts(uuid) to authenticated;
