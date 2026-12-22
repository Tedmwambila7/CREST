-- CREST Academy: reliable student registration approval workflow.
-- Run once in Supabase SQL Editor. Additive migration; existing student accounts remain intact.

create table if not exists public.crest_student_registrations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  pass_hash text not null,
  email text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_form text
);
create index if not exists crest_student_registrations_status_created_idx
  on public.crest_student_registrations(status, created_at desc);
create unique index if not exists crest_student_registrations_pending_phone_uq
  on public.crest_student_registrations(phone) where status='pending';

alter table public.crest_students add column if not exists class_name text;
alter table public.crest_students add column if not exists email text;
alter table public.crest_student_registrations enable row level security;
revoke all on public.crest_student_registrations from anon, authenticated;

create or replace function public.student_register(p_name text,p_phone text,p_password text)
returns jsonb language plpgsql security definer set search_path=public,extensions
as $$
declare v_name text:=regexp_replace(trim(coalesce(p_name,'')),'\s+',' ','g');
        v_phone text:=regexp_replace(coalesce(p_phone,''),'[^0-9+]','','g');
        v_id uuid;
begin
  if length(v_name)<3 then raise exception 'Enter your full name (at least 3 characters).'; end if;
  if length(regexp_replace(v_phone,'[^0-9]','','g'))<7 then raise exception 'Enter a valid phone number.'; end if;
  if length(coalesce(p_password,''))<8 then raise exception 'Password must contain at least 8 characters.'; end if;
  if exists(select 1 from public.crest_students where phone=v_phone) then
    raise exception 'An approved student account already uses this phone number. Please sign in.';
  end if;
  if exists(select 1 from public.crest_student_registrations where phone=v_phone and status='pending') then
    raise exception 'A registration request for this phone number is already awaiting administrator approval.';
  end if;
  insert into public.crest_student_registrations(name,phone,pass_hash)
  values(v_name,v_phone,crypt(p_password,gen_salt('bf'))) returning id into v_id;
  return jsonb_build_object('ok',true,'registration_id',v_id,'message','Registration submitted. Wait for administrator approval.');
end $$;

create or replace function public.admin_pending_student_registrations(p_key text)
returns jsonb language plpgsql security definer set search_path=public,extensions
as $$
begin
  perform public.crest_need_admin(p_key);
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',id,'name',name,'phone',phone,'email',email,'created_at',created_at,'status',status
  ) order by created_at asc) from public.crest_student_registrations where status='pending'),'[]'::jsonb);
end $$;

create or replace function public.admin_review_student_registration(
  p_key text,p_registration_id uuid,p_action text,p_form text default null
) returns boolean language plpgsql security definer set search_path=public,extensions
as $$
declare r public.crest_student_registrations%rowtype;
begin
  perform public.crest_need_admin(p_key);
  if p_action not in ('approve','reject') then raise exception 'Invalid review action.'; end if;
  if p_action='approve' and p_form not in ('Form 1','Form 2','Form 3','Form 4') then
    raise exception 'Select a valid class before approving.';
  end if;
  select * into r from public.crest_student_registrations where id=p_registration_id and status='pending' for update;
  if not found then raise exception 'This request no longer exists or has already been reviewed.'; end if;
  if p_action='approve' then
    if exists(select 1 from public.crest_students where phone=r.phone) then
      raise exception 'A student account with this phone number already exists.';
    end if;
    insert into public.crest_students(phone,name,pass_hash,class_name)
      values(r.phone,r.name,r.pass_hash,p_form);
    update public.crest_student_registrations set status='approved',reviewed_at=now(),reviewed_form=p_form where id=r.id;
  else
    update public.crest_student_registrations set status='rejected',reviewed_at=now() where id=r.id;
  end if;
  return true;
end $$;

revoke all on function public.student_register(text,text,text) from public;
revoke all on function public.admin_pending_student_registrations(text) from public;
revoke all on function public.admin_review_student_registration(text,uuid,text,text) from public;
grant execute on function public.student_register(text,text,text) to anon,authenticated;
grant execute on function public.admin_pending_student_registrations(text) to anon,authenticated;
grant execute on function public.admin_review_student_registration(text,uuid,text,text) to anon,authenticated;
