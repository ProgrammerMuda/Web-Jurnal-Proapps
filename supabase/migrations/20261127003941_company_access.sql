create table jurnal.member_invitations (
  company_id uuid not null references jurnal.companies,
  email text not null check (email=lower(trim(email))),
  role text not null check (role in ('peminta','accounting','gudang','cfo','bm','finance','superadmin')),
  primary key (company_id,email)
);
alter table jurnal.member_invitations enable row level security;
revoke all on jurnal.member_invitations from public,anon,authenticated;

-- Pendaftaran Auth sendiri tidak memberi akses. Undangan sekali pakai dicocokkan
-- dengan email terverifikasi dari auth.users, tanpa mempercayai metadata browser.
create function public.jurnal_accept_invitation() returns void
language plpgsql security definer set search_path='' as $$
declare verified_email text;
begin
  select lower(email) into verified_email from auth.users where id=auth.uid() and email_confirmed_at is not null;
  if verified_email is null then raise exception 'Verifikasi email diperlukan' using errcode='42501'; end if;
  with invitations as (
    delete from jurnal.member_invitations where email=verified_email returning company_id,role
  )
  insert into jurnal.company_memberships(company_id,user_id,role)
    select company_id,auth.uid(),role from invitations on conflict (company_id,user_id) do nothing;
end $$;
revoke all on function public.jurnal_accept_invitation() from public,anon,authenticated;
grant execute on function public.jurnal_accept_invitation() to authenticated;
