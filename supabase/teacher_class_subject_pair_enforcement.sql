
-- Enforce individual approved class-subject pairs end to end.
-- Legacy administrator assignments retain their existing form x subject behavior.

create or replace function public.teacher_me(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $function$
declare
  v_teacher public.crest_teacher_accounts%rowtype;
  v_forms text[];
  v_subjects text[];
begin
  select t.* into v_teacher
  from public.crest_teacher_sessions s
  join public.crest_teacher_accounts t on t.id=s.teacher_id
  where s.token=p_token and t.is_active=true;

  if not found then return null; end if;

  v_forms:=coalesce(v_teacher.forms,'{}'::text[]) || coalesce(v_teacher.assigned_forms,'{}'::text[]);
  v_subjects:=coalesce(v_teacher.subjects,'{}'::text[]) || coalesce(v_teacher.assigned_subjects,'{}'::text[]);

  return jsonb_build_object(
    'id',v_teacher.id,
    'name',v_teacher.full_name,
    'email',v_teacher.email,
    'subject',v_teacher.subject,
    'subjects',coalesce((
      select jsonb_agg(x.subject order by x.subject) from (
        select unnest(v_subjects) as subject
        union
        select r.subject from public.crest_teacher_class_requests r
          where r.teacher_id=v_teacher.id and r.status='approved'
      ) x
    ),'[]'::jsonb),
    'forms',coalesce((
      select jsonb_agg(x.form order by x.form) from (
        select unnest(v_forms) as form
        union
        select r.class_name from public.crest_teacher_class_requests r
          where r.teacher_id=v_teacher.id and r.status='approved'
      ) x
    ),'[]'::jsonb),
    'class_subjects',coalesce((
      select jsonb_agg(jsonb_build_object('form',x.class_name,'subject',x.subject)
        order by x.class_name,x.subject)
      from (
        select f.form as class_name,s.subject
        from unnest(v_forms) as f(form)
        cross join unnest(v_subjects) as s(subject)
        union
        select r.class_name,r.subject
        from public.crest_teacher_class_requests r
        where r.teacher_id=v_teacher.id and r.status='approved'
      ) x
    ),'[]'::jsonb)
  );
end
$function$;

create or replace function public.admin_teacher_class_request_decide(
  p_key text,p_request_id uuid,p_action text,p_note text default ''
) returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $function$
begin
  perform public.crest_need_admin(p_key);
  if p_action not in ('approve','reject') then
    raise exception 'Invalid approval action.';
  end if;

  update public.crest_teacher_class_requests
  set status=case when p_action='approve' then 'approved' else 'rejected' end,
      review_note=nullif(trim(coalesce(p_note,'')),''),
      updated_at=now()
  where id=p_request_id and status='pending_admin';

  if not found then raise exception 'This request is no longer pending.'; end if;
  -- Do not copy individually approved requests into legacy arrays; that would
  -- accidentally authorize the cross-product of unrelated forms and subjects.
  return true;
end
$function$;

create or replace function public.teacher_submit_material(
  p_token text,p_item_type text,p_payload jsonb
) returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $function$
declare
  v_teacher uuid;
  v_id uuid;
  v_title text;
  v_subject text;
  v_form text;
  v_url text;
  v_bucket text;
  v_path text;
begin
  select t.id into v_teacher
  from public.crest_teacher_sessions s
  join public.crest_teacher_accounts t on t.id=s.teacher_id
  where s.token=p_token and t.is_active=true;

  if v_teacher is null then raise exception 'Teacher session expired. Please sign in again.'; end if;
  if p_item_type not in ('lesson','assignment','voice_lesson','video_lesson') then
    raise exception 'Unsupported submission type.';
  end if;
  if length(coalesce(p_payload::text,''))>50000 then raise exception 'Submission is too large.'; end if;

  v_title:=trim(coalesce(p_payload->>'title',''));
  v_subject:=trim(coalesce(p_payload->>'subject',''));
  v_form:=trim(coalesce(p_payload->>'form',''));

  if v_title='' or v_subject='' then raise exception 'Enter a title and subject.'; end if;
  if v_form not in ('Form 1','Form 2','Form 3','Form 4') then raise exception 'Choose a valid assigned form.'; end if;

  if not exists (
    select 1 from public.crest_teacher_accounts t
    where t.id=v_teacher
      and v_form=any(coalesce(t.forms,'{}'::text[]) || coalesce(t.assigned_forms,'{}'::text[]))
      and v_subject=any(coalesce(t.subjects,'{}'::text[]) || coalesce(t.assigned_subjects,'{}'::text[]))
  ) and not exists (
    select 1 from public.crest_teacher_class_requests r
    where r.teacher_id=v_teacher and r.class_name=v_form
      and lower(trim(r.subject))=lower(v_subject) and r.status='approved'
  ) then
    raise exception 'This class and subject combination has not been approved for your account.';
  end if;

  if p_item_type='lesson' and coalesce(p_payload->>'level','') not in ('Junior','Senior') then
    raise exception 'Choose Junior or Senior level.';
  end if;

  v_url:=coalesce(p_payload->>'file_url','');
  v_bucket:=coalesce(p_payload->>'storage_bucket','');
  v_path:=coalesce(p_payload->>'storage_path','');

  if p_item_type in ('lesson','voice_lesson','video_lesson')
    and v_url !~ '^https://'
    and not (v_bucket='crest-lesson-media' and v_path like 'pending/teachers/'||v_teacher::text||'/%') then
    raise exception 'Upload a lesson file or provide a secure HTTPS link.';
  end if;

  if p_item_type in ('voice_lesson','video_lesson')
    and trim(coalesce(p_payload->>'topic',''))='' then
    raise exception 'Enter the lesson topic.';
  end if;

  insert into public.crest_approval_items(
    submitter_role,submitter_teacher_id,item_type,status,title,subject,payload
  ) values (
    'teacher',v_teacher,p_item_type,'pending_admin',v_title,v_subject,coalesce(p_payload,'{}'::jsonb)
  ) returning id into v_id;

  insert into public.crest_approval_events(item_id,actor_role,actor_label,action)
  select v_id,'teacher',t.full_name,'submitted'
  from public.crest_teacher_accounts t where t.id=v_teacher;

  return v_id;
end
$function$;

create or replace function public.crest_timetable_teacher_list(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $function$
declare
  v_teacher uuid;
  v_forms text[];
  v_subjects text[];
begin
  select t.id,
    coalesce(t.forms,'{}'::text[]) || coalesce(t.assigned_forms,'{}'::text[]),
    coalesce(t.subjects,'{}'::text[]) || coalesce(t.assigned_subjects,'{}'::text[])
  into v_teacher,v_forms,v_subjects
  from public.crest_teacher_sessions s
  join public.crest_teacher_accounts t on t.id=s.teacher_id
  where s.token=p_token and t.is_active=true;

  if v_teacher is null then raise exception 'Teacher session expired.'; end if;

  return coalesce((
    select jsonb_agg(to_jsonb(x) order by
      case x.day when 'Monday' then 1 when 'Tuesday' then 2 when 'Wednesday' then 3 when 'Thursday' then 4 else 5 end,
      x.period
    )
    from public.crest_timetable x
    where x.published=true and (
      x.form='All'
      or (x.form=any(v_forms) and x.subject=any(v_subjects))
      or exists (
        select 1 from public.crest_teacher_class_requests r
        where r.teacher_id=v_teacher and r.status='approved'
          and r.class_name=x.form and lower(r.subject)=lower(x.subject)
      )
    )
  ),'[]'::jsonb);
end
$function$;

revoke all on function public.teacher_me(text) from public;
grant execute on function public.teacher_me(text) to anon, authenticated;
revoke all on function public.admin_teacher_class_request_decide(text,uuid,text,text) from public;
grant execute on function public.admin_teacher_class_request_decide(text,uuid,text,text) to anon, authenticated;
revoke all on function public.teacher_submit_material(text,text,jsonb) from public;
grant execute on function public.teacher_submit_material(text,text,jsonb) to anon, authenticated;
revoke all on function public.crest_timetable_teacher_list(text) from public;
grant execute on function public.crest_timetable_teacher_list(text) to anon, authenticated;
