-- CREST Academy teacher dashboard analytics and class-selection workflow.
-- Additive migration: existing student, teacher, lesson and assessment records are preserved.

alter table public.crest_students
  add column if not exists class_name text not null default '';

-- Preserve legacy admin-assigned subjects/forms while adding teacher-requested combinations.
alter table public.crest_teacher_accounts
  add column if not exists subjects text[] not null default '{}',
  add column if not exists forms text[] not null default '{}';

create index if not exists crest_students_class_name_idx
  on public.crest_students(class_name);

create table if not exists public.crest_teacher_class_requests (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.crest_teacher_accounts(id) on delete cascade,
  class_name text not null check (class_name in ('Form 1','Form 2','Form 3','Form 4')),
  subject text not null check (char_length(trim(subject)) between 2 and 100),
  status text not null default 'pending_admin'
    check (status in ('pending_admin','approved','rejected')),
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (teacher_id,class_name,subject)
);

create index if not exists crest_teacher_class_requests_status_idx
  on public.crest_teacher_class_requests(status,created_at desc);
create index if not exists crest_teacher_class_requests_teacher_idx
  on public.crest_teacher_class_requests(teacher_id,status);

alter table public.crest_teacher_class_requests enable row level security;
revoke all on public.crest_teacher_class_requests from anon, authenticated;
drop policy if exists crest_teacher_class_requests_deny_api on public.crest_teacher_class_requests;
create policy crest_teacher_class_requests_deny_api
  on public.crest_teacher_class_requests for all to anon,authenticated
  using(false) with check(false);

create or replace function public.teacher_me(p_token text)
returns jsonb
language plpgsql stable security definer
set search_path = public, extensions
as $$
declare v_teacher public.crest_teacher_accounts%rowtype;
begin
  select t.* into v_teacher
  from public.crest_teacher_sessions s
  join public.crest_teacher_accounts t on t.id=s.teacher_id
  where s.token=p_token and t.is_active=true;
  if not found then return null; end if;
  return jsonb_build_object(
    'id',v_teacher.id,'name',v_teacher.full_name,'email',v_teacher.email,
    'subject',v_teacher.subject,
    'subjects',coalesce((
      select jsonb_agg(x.value order by x.value) from (
        select unnest(coalesce(v_teacher.subjects,'{}'::text[])) as value
        union select r.subject from public.crest_teacher_class_requests r
          where r.teacher_id=v_teacher.id and r.status='approved'
      ) x
    ),'[]'::jsonb),
    'forms',coalesce((
      select jsonb_agg(x.value order by x.value) from (
        select unnest(coalesce(v_teacher.forms,'{}'::text[])) as value
        union select r.class_name from public.crest_teacher_class_requests r
          where r.teacher_id=v_teacher.id and r.status='approved'
      ) x
    ),'[]'::jsonb)
  );
end
$$;

create or replace function public.teacher_submit_class_requests(p_token text,p_requests jsonb)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare v_teacher uuid; v_row jsonb; v_form text; v_subject text; v_count integer:=0;
begin
  select t.id into v_teacher
  from public.crest_teacher_sessions s
  join public.crest_teacher_accounts t on t.id=s.teacher_id
  where s.token=p_token and t.is_active=true;
  if v_teacher is null then raise exception 'Teacher session expired. Please sign in again.'; end if;
  if jsonb_typeof(p_requests)<>'array' or jsonb_array_length(p_requests)=0 then
    raise exception 'Select at least one class and subject combination.';
  end if;
  if jsonb_array_length(p_requests)>40 then raise exception 'Submit no more than 40 combinations at once.'; end if;
  for v_row in select value from jsonb_array_elements(p_requests) loop
    v_form:=trim(coalesce(v_row->>'form',''));
    v_subject:=trim(coalesce(v_row->>'subject',''));
    if v_form not in ('Form 1','Form 2','Form 3','Form 4') then raise exception 'Choose a valid form.'; end if;
    if char_length(v_subject)<2 or char_length(v_subject)>100 then raise exception 'Choose a valid subject.'; end if;
    insert into public.crest_teacher_class_requests as existing(teacher_id,class_name,subject)
    values(v_teacher,v_form,v_subject)
    on conflict(teacher_id,class_name,subject) do update
      set status='pending_admin',review_note=null,updated_at=now()
      where existing.status='rejected';
    v_count:=v_count+1;
  end loop;
  return jsonb_build_object('submitted',v_count);
end
$$;

create or replace function public.teacher_my_class_requests(p_token text)
returns jsonb
language plpgsql stable security definer
set search_path = public, extensions
as $$
declare v_teacher uuid;
begin
  select t.id into v_teacher
  from public.crest_teacher_sessions s
  join public.crest_teacher_accounts t on t.id=s.teacher_id
  where s.token=p_token and t.is_active=true;
  if v_teacher is null then raise exception 'Teacher session expired. Please sign in again.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',r.id,'form',r.class_name,'subject',r.subject,'status',r.status,
      'review_note',r.review_note,'created_at',r.created_at
    ) order by r.created_at desc)
    from public.crest_teacher_class_requests r where r.teacher_id=v_teacher
  ),'[]'::jsonb);
end
$$;

create or replace function public.admin_teacher_class_requests(p_key text)
returns jsonb
language plpgsql stable security definer
set search_path = public, extensions
as $$
begin
  perform public.crest_need_admin(p_key);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',r.id,'teacher_id',r.teacher_id,'teacher_name',t.full_name,
      'teacher_email',t.email,'form',r.class_name,'subject',r.subject,
      'status',r.status,'review_note',r.review_note,'created_at',r.created_at
    ) order by r.created_at desc)
    from public.crest_teacher_class_requests r
    join public.crest_teacher_accounts t on t.id=r.teacher_id
    where r.status='pending_admin'
  ),'[]'::jsonb);
end
$$;

create or replace function public.admin_teacher_class_request_decide(
  p_key text,p_request_id uuid,p_action text,p_note text default ''
)
returns boolean
language plpgsql security definer
set search_path = public, extensions
as $$
begin
  perform public.crest_need_admin(p_key);
  if p_action not in ('approve','reject') then raise exception 'Invalid approval action.'; end if;
  update public.crest_teacher_class_requests
  set status=case when p_action='approve' then 'approved' else 'rejected' end,
      review_note=nullif(trim(coalesce(p_note,'')),''),updated_at=now()
  where id=p_request_id and status='pending_admin';
  if not found then raise exception 'This request is no longer pending.'; end if;

  -- Keep legacy teacher assignment arrays in sync for existing lesson/timetable tools.
  if p_action='approve' then
    update public.crest_teacher_accounts t
    set subjects=(
      select array_agg(distinct x order by x)
      from unnest(coalesce(t.subjects,'{}'::text[]) || array[(
        select r.subject from public.crest_teacher_class_requests r where r.id=p_request_id
      )]) as u(x)
    ),
    forms=(
      select array_agg(distinct x order by x)
      from unnest(coalesce(t.forms,'{}'::text[]) || array[(
        select r.class_name from public.crest_teacher_class_requests r where r.id=p_request_id
      )]) as u(x)
    )
    where t.id=(select r.teacher_id from public.crest_teacher_class_requests r where r.id=p_request_id);
  end if;
  return true;
end
$$;

create or replace function public.admin_set_student_class(p_key text,p_phone text,p_class_name text)
returns boolean
language plpgsql security definer
set search_path = public, extensions
as $$
begin
  perform public.crest_need_admin(p_key);
  if coalesce(p_class_name,'') not in ('','Form 1','Form 2','Form 3','Form 4') then
    raise exception 'Choose a valid class.';
  end if;
  update public.crest_students set class_name=coalesce(p_class_name,'')
  where phone=p_phone;
  return found;
end
$$;

create or replace function public.admin_students(p_key text)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
begin
  perform public.crest_need_admin(p_key);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'name',name,'phone',phone,'class_name',coalesce(class_name,''),
      'created',(extract(epoch from created_at)*1000)::bigint
    ) order by name)
    from public.crest_students
  ),'[]'::jsonb);
end
$$;

create or replace function public.teacher_dashboard_summary(p_token text)
returns jsonb
language plpgsql stable security definer
set search_path = public, extensions
as $$
declare
  v_teacher uuid;
  v_teacher_name text;
  v_legacy_forms text[];
  v_legacy_subjects text[];
  v_forms text[];
  v_subjects text[];
  v_students integer:=0;
  v_approved integer:=0;
  v_pending integer:=0;
  v_month_earnings numeric:=0;
  v_total_earnings numeric:=0;
  v_monthly jsonb;
  v_performance jsonb;
  v_enrolments jsonb;
  v_inbox integer:=0;
  v_timetable integer:=0;
begin
  select t.id,t.full_name,t.forms,t.subjects into v_teacher,v_teacher_name,v_legacy_forms,v_legacy_subjects
  from public.crest_teacher_sessions s
  join public.crest_teacher_accounts t on t.id=s.teacher_id
  where s.token=p_token and t.is_active=true;
  if v_teacher is null then raise exception 'Teacher session expired. Please sign in again.'; end if;

  select coalesce(array_agg(value order by value),'{}'::text[]) into v_forms from (
    select unnest(coalesce(v_legacy_forms,'{}'::text[])) as value
    union select class_name from public.crest_teacher_class_requests
      where teacher_id=v_teacher and status='approved'
  ) assigned_forms;
  select coalesce(array_agg(value order by value),'{}'::text[]) into v_subjects from (
    select unnest(coalesce(v_legacy_subjects,'{}'::text[])) as value
    union select subject from public.crest_teacher_class_requests
      where teacher_id=v_teacher and status='approved'
  ) assigned_subjects;

  select count(*) into v_students from public.crest_students
  where class_name=any(v_forms);

  select count(*) into v_approved from public.crest_teacher_class_requests
  where teacher_id=v_teacher and status='approved';
  v_approved:=v_approved+(cardinality(coalesce(v_legacy_forms,'{}'::text[]))*cardinality(coalesce(v_legacy_subjects,'{}'::text[])));
  select count(*) into v_pending
  from public.crest_teacher_class_requests where teacher_id=v_teacher and status='pending_admin';

  -- Current CREST payroll benchmark: MK3 per MB of approved teacher uploads.
  -- This is an estimate; final payroll adjustments and payment confirmations remain admin-controlled.
  select coalesce(sum(
    case when coalesce(a.payload->>'file_size','') ~ '^[0-9]+$'
      then ((a.payload->>'file_size')::numeric/1048576.0)*3 else 0 end
  ),0)
  into v_total_earnings
  from public.crest_approval_items a
  where a.submitter_teacher_id=v_teacher
    and a.item_type in ('lesson','assignment','voice_lesson','video_lesson')
    and a.status in ('approved','published');

  select coalesce(sum(
    case when coalesce(a.payload->>'file_size','') ~ '^[0-9]+$'
      then ((a.payload->>'file_size')::numeric/1048576.0)*3 else 0 end
  ),0)
  into v_month_earnings
  from public.crest_approval_items a
  where a.submitter_teacher_id=v_teacher
    and a.item_type in ('lesson','assignment','voice_lesson','video_lesson')
    and a.status in ('approved','published')
    and a.created_at>=date_trunc('month',now());

  select count(*) into v_inbox from public.crest_approval_items
  where assigned_teacher_id=v_teacher and status='forwarded';

  select count(*) into v_timetable
  from public.crest_timetable
  where lower(teacher)=lower(v_teacher_name);

  select coalesce(jsonb_agg(jsonb_build_object(
    'month',to_char(m.month_start,'Mon'),
    'earnings',coalesce(x.earnings,0),
    'lessons',coalesce(x.lessons,0),
    'assignments',coalesce(x.assignments,0)
  ) order by m.month_start),'[]'::jsonb)
  into v_monthly
  from (
    select generate_series(date_trunc('month',now())-interval '5 months',
      date_trunc('month',now()),interval '1 month') as month_start
  ) m
  left join lateral (
    select
      sum(case when coalesce(a.payload->>'file_size','') ~ '^[0-9]+$'
        then ((a.payload->>'file_size')::numeric/1048576.0)*3 else 0 end) as earnings,
      count(*) filter(where a.item_type in ('lesson','voice_lesson','video_lesson')) as lessons,
      count(*) filter(where a.item_type='assignment') as assignments
    from public.crest_approval_items a
    where a.submitter_teacher_id=v_teacher
      and a.status in ('approved','published')
      and a.created_at>=m.month_start
      and a.created_at<m.month_start+interval '1 month'
  ) x on true;

  select coalesce(jsonb_agg(jsonb_build_object(
    'month',to_char(m.month_start,'Mon'),
    'average',coalesce(x.average,0)
  ) order by m.month_start),'[]'::jsonb)
  into v_performance
  from (
    select generate_series(date_trunc('month',now())-interval '5 months',
      date_trunc('month',now()),interval '1 month') as month_start
  ) m
  left join lateral (
    select avg((a.payload->>'score')::numeric/nullif((a.payload->>'out_of')::numeric,0)*100) as average
    from public.crest_approval_items a
    where a.submitter_teacher_id=v_teacher
      and a.item_type='assignment_mark'
      and a.status in ('approved','published')
      and coalesce(a.payload->>'score','') ~ '^[0-9]+([.][0-9]+)?$'
      and coalesce(a.payload->>'out_of','') ~ '^[0-9]+([.][0-9]+)?$'
      and a.created_at>=m.month_start
      and a.created_at<m.month_start+interval '1 month'
  ) x on true;

  select coalesce(jsonb_agg(jsonb_build_object(
    'month',to_char(m.month_start,'Mon'),
    'students',coalesce(x.students,0)
  ) order by m.month_start),'[]'::jsonb)
  into v_enrolments
  from (
    select generate_series(date_trunc('month',now())-interval '5 months',
      date_trunc('month',now()),interval '1 month') as month_start
  ) m
  left join lateral (
    select count(*) as students
    from public.crest_students s
    where s.class_name=any(v_forms)
      and s.created_at>=m.month_start
      and s.created_at<m.month_start+interval '1 month'
  ) x on true;

  return jsonb_build_object(
    'students',v_students,'classes',cardinality(v_forms),'subjects',cardinality(v_subjects),
    'approved_combinations',v_approved,'pending_requests',v_pending,
    'total_earnings_estimate',round(v_total_earnings,2),
    'month_earnings_estimate',round(v_month_earnings,2),
    'forwarded_work',v_inbox,'timetable_periods',v_timetable,
    'monthly',v_monthly,'performance',v_performance,'enrolments',v_enrolments
  );
end
$$;

revoke all on function public.teacher_submit_class_requests(text,jsonb) from public;
revoke all on function public.teacher_my_class_requests(text) from public;
revoke all on function public.teacher_dashboard_summary(text) from public;
revoke all on function public.admin_teacher_class_requests(text) from public;
revoke all on function public.admin_teacher_class_request_decide(text,uuid,text,text) from public;
revoke all on function public.admin_set_student_class(text,text,text) from public;
revoke all on function public.teacher_me(text) from public;
revoke all on function public.admin_students(text) from public;

grant execute on function public.teacher_submit_class_requests(text,jsonb) to anon,authenticated;
grant execute on function public.teacher_my_class_requests(text) to anon,authenticated;
grant execute on function public.teacher_dashboard_summary(text) to anon,authenticated;
grant execute on function public.admin_teacher_class_requests(text) to anon,authenticated;
grant execute on function public.admin_teacher_class_request_decide(text,uuid,text,text) to anon,authenticated;
grant execute on function public.admin_set_student_class(text,text,text) to anon,authenticated;
grant execute on function public.teacher_me(text) to anon,authenticated;
grant execute on function public.admin_students(text) to anon,authenticated;
