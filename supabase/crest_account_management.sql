-- CREST account management additions (safe, additive migration).
-- Run this file once in Supabase SQL Editor.

alter table public.crest_students add column if not exists email text;
create unique index if not exists crest_students_email_lower_uq
  on public.crest_students (lower(email))
  where email is not null and trim(email) <> '';

create or replace function public.admin_students(p_key text)
returns jsonb
language plpgsql security definer set search_path = public, extensions
as $$
begin
  perform public.crest_need_admin(p_key);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'name', name,
      'phone', phone,
      'email', email,
      'created', (extract(epoch from created_at) * 1000)::bigint
    ) order by name)
    from public.crest_students
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_update_student(
  p_key text, p_phone text, p_name text, p_email text default null
)
returns boolean
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_email text := nullif(lower(trim(coalesce(p_email,''))), '');
begin
  perform public.crest_need_admin(p_key);
  if length(trim(coalesce(p_name,''))) < 3 then
    raise exception 'Student name must contain at least 3 characters.';
  end if;
  if v_email is not null and v_email !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' then
    raise exception 'Enter a valid email address.';
  end if;
  if v_email is not null and exists (
    select 1 from public.crest_students
    where lower(email)=v_email and phone<>p_phone
  ) then
    raise exception 'That email address is already used by another student.';
  end if;
  update public.crest_students
    set name=regexp_replace(trim(p_name), '\s+', ' ', 'g'), email=v_email
    where phone=p_phone;
  if not found then raise exception 'Student account not found.'; end if;
  return true;
end;
$$;

create or replace function public.admin_update_teacher(
  p_key text, p_teacher_id uuid, p_full_name text, p_email text, p_subject text default ''
)
returns boolean
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_email text := lower(trim(coalesce(p_email,'')));
begin
  perform public.crest_need_admin(p_key);
  if length(trim(coalesce(p_full_name,''))) < 3 then
    raise exception 'Teacher name must contain at least 3 characters.';
  end if;
  if v_email !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' then
    raise exception 'Enter a valid teacher email address.';
  end if;
  if exists (
    select 1 from public.crest_teacher_accounts
    where lower(email)=v_email and id<>p_teacher_id
  ) then
    raise exception 'That email address is already used by another teacher.';
  end if;
  update public.crest_teacher_accounts
    set full_name=regexp_replace(trim(p_full_name), '\s+', ' ', 'g'),
        email=v_email, subject=trim(coalesce(p_subject,'')), updated_at=now()
    where id=p_teacher_id;
  if not found then raise exception 'Teacher account not found.'; end if;
  return true;
end;
$$;

revoke all on function public.admin_update_student(text,text,text,text) from public;
revoke all on function public.admin_update_teacher(text,uuid,text,text,text) from public;
grant execute on function public.admin_update_student(text,text,text,text) to anon, authenticated;
grant execute on function public.admin_update_teacher(text,uuid,text,text,text) to anon, authenticated;
