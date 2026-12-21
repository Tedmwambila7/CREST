-- Final CREST Teacher Dashboard V2 correctness fixes.
-- Applied to the live Supabase project on 2026-12-21.
-- Count unique class-subject pairs once and make repeat requests idempotent.

create or replace function public.teacher_submit_class_requests(p_token text, p_requests jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $function$
declare
  v_teacher uuid;
  v_row jsonb;
  v_form text;
  v_subject text;
  v_request_id uuid;
  v_submitted integer := 0;
  v_skipped integer := 0;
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

    v_request_id:=null;
    insert into public.crest_teacher_class_requests as existing(teacher_id,class_name,subject)
    values(v_teacher,v_form,v_subject)
    on conflict(teacher_id,class_name,subject) do update
      set status='pending_admin',review_note=null,updated_at=now()
      where existing.status='rejected'
    returning id into v_request_id;

    if v_request_id is null then v_skipped:=v_skipped+1;
    else v_submitted:=v_submitted+1;
    end if;
  end loop;
  return jsonb_build_object('submitted',v_submitted,'skipped',v_skipped);
end
$function$;

create or replace function public.teacher_dashboard_summary(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $function$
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
  v_total_earnings numeric:=0;
  v_month_earnings numeric:=0;
  v_monthly jsonb;
  v_performance jsonb;
  v_enrolments jsonb;
  v_inbox integer:=0;
  v_timetable integer:=0;
begin
  select t.id,t.full_name,
    coalesce(t.forms,'{}'::text[]) || coalesce(t.assigned_forms,'{}'::text[]),
    coalesce(t.subjects,'{}'::text[]) || coalesce(t.assigned_subjects,'{}'::text[])
  into v_teacher,v_teacher_name,v_legacy_forms,v_legacy_subjects
  from public.crest_teacher_sessions s
  join public.crest_teacher_accounts t on t.id=s.teacher_id
  where s.token=p_token and t.is_active=true;
  if v_teacher is null then raise exception 'Teacher session expired. Please sign in again.'; end if;

  select coalesce(array_agg(distinct value order by value),'{}'::text[]) into v_forms
  from (
    select unnest(coalesce(v_legacy_forms,'{}'::text[])) as value
    union select class_name from public.crest_teacher_class_requests
      where teacher_id=v_teacher and status='approved'
  ) assigned_forms;
  select coalesce(array_agg(distinct value order by value),'{}'::text[]) into v_subjects
  from (
    select unnest(coalesce(v_legacy_subjects,'{}'::text[])) as value
    union select subject from public.crest_teacher_class_requests
      where teacher_id=v_teacher and status='approved'
  ) assigned_subjects;

  select count(*) into v_students from public.crest_students
  where class_name=any(v_forms) or form=any(v_forms);

  -- Legacy arrays represent the assigned form x subject combinations.
  -- Union with explicitly approved requests to count each unique pair once.
  select count(*) into v_approved from (
    select f.form as class_name,s.subject
    from unnest(coalesce(v_legacy_forms,'{}'::text[])) as f(form)
    cross join unnest(coalesce(v_legacy_subjects,'{}'::text[])) as s(subject)
    union
    select r.class_name,r.subject from public.crest_teacher_class_requests r
    where r.teacher_id=v_teacher and r.status='approved'
  ) combinations;

  select count(*) into v_pending from public.crest_teacher_class_requests
  where teacher_id=v_teacher and status='pending_admin';

  select coalesce(sum(case
    when coalesce(a.payload->>'file_size',a.payload->>'fileSize','') ~ '^[0-9]+([.][0-9]+)?$'
    then ((coalesce(a.payload->>'file_size',a.payload->>'fileSize'))::numeric/1048576.0)*3
    else 0 end),0)
  into v_total_earnings
  from public.crest_approval_items a
  where a.submitter_teacher_id=v_teacher and a.submitter_role='teacher'
    and a.item_type in ('lesson','assignment','voice_lesson','video_lesson')
    and a.status in ('approved','published');

  select coalesce(sum(case
    when coalesce(a.payload->>'file_size',a.payload->>'fileSize','') ~ '^[0-9]+([.][0-9]+)?$'
    then ((coalesce(a.payload->>'file_size',a.payload->>'fileSize'))::numeric/1048576.0)*3
    else 0 end),0)
  into v_month_earnings
  from public.crest_approval_items a
  where a.submitter_teacher_id=v_teacher and a.submitter_role='teacher'
    and a.item_type in ('lesson','assignment','voice_lesson','video_lesson')
    and a.status in ('approved','published')
    and a.created_at>=date_trunc('month',now());

  select count(*) into v_inbox from public.crest_approval_items
  where assigned_teacher_id=v_teacher and status='forwarded';

  select count(*) into v_timetable from public.crest_timetable
  where lower(teacher)=lower(v_teacher_name) and published=true;

  select coalesce(jsonb_agg(jsonb_build_object(
    'month',to_char(m.month_start,'Mon'),'earnings',coalesce(x.earnings,0),
    'lessons',coalesce(x.lessons,0),'assignments',coalesce(x.assignments,0)
  ) order by m.month_start),'[]'::jsonb) into v_monthly
  from (
    select generate_series(date_trunc('month',now())-interval '5 months',
      date_trunc('month',now()),interval '1 month') as month_start
  ) m
  left join lateral (
    select
      sum(case when coalesce(a.payload->>'file_size',a.payload->>'fileSize','') ~ '^[0-9]+([.][0-9]+)?$'
        then ((coalesce(a.payload->>'file_size',a.payload->>'fileSize'))::numeric/1048576.0)*3 else 0 end) as earnings,
      count(*) filter(where a.item_type in ('lesson','voice_lesson','video_lesson')) as lessons,
      count(*) filter(where a.item_type='assignment') as assignments
    from public.crest_approval_items a
    where a.submitter_teacher_id=v_teacher and a.submitter_role='teacher'
      and a.status in ('approved','published')
      and a.created_at>=m.month_start and a.created_at<m.month_start+interval '1 month'
  ) x on true;

  select coalesce(jsonb_agg(jsonb_build_object(
    'month',to_char(m.month_start,'Mon'),'average',coalesce(x.average,0)
  ) order by m.month_start),'[]'::jsonb) into v_performance
  from (
    select generate_series(date_trunc('month',now())-interval '5 months',
      date_trunc('month',now()),interval '1 month') as month_start
  ) m
  left join lateral (
    select avg((a.payload->>'score')::numeric/nullif((a.payload->>'out_of')::numeric,0)*100) as average
    from public.crest_approval_items a
    where a.submitter_teacher_id=v_teacher and a.submitter_role='teacher'
      and a.item_type='assignment_mark' and a.status in ('approved','published')
      and coalesce(a.payload->>'score','') ~ '^[0-9]+([.][0-9]+)?$'
      and coalesce(a.payload->>'out_of','') ~ '^[0-9]+([.][0-9]+)?$'
      and a.created_at>=m.month_start and a.created_at<m.month_start+interval '1 month'
  ) x on true;

  select coalesce(jsonb_agg(jsonb_build_object(
    'month',to_char(m.month_start,'Mon'),'students',coalesce(x.students,0)
  ) order by m.month_start),'[]'::jsonb) into v_enrolments
  from (
    select generate_series(date_trunc('month',now())-interval '5 months',
      date_trunc('month',now()),interval '1 month') as month_start
  ) m
  left join lateral (
    select count(*) as students from public.crest_students s
    where (s.class_name=any(v_forms) or s.form=any(v_forms))
      and s.created_at>=m.month_start and s.created_at<m.month_start+interval '1 month'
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
$function$;

revoke all on function public.teacher_submit_class_requests(text,jsonb) from public;
grant execute on function public.teacher_submit_class_requests(text,jsonb) to anon, authenticated;
revoke all on function public.teacher_dashboard_summary(text) from public;
grant execute on function public.teacher_dashboard_summary(text) to anon, authenticated;
