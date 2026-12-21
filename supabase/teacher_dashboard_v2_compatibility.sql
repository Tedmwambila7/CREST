-- Keep CREST's legacy teacher assignment fields and Teacher Dashboard V2 fields synchronized.
-- This preserves compatibility with timetable, lessons, admin assignment and dashboard RPCs.

update public.crest_teacher_accounts
set assigned_subjects = subjects,
    assigned_forms = forms
where subjects is distinct from assigned_subjects
   or forms is distinct from assigned_forms;

create or replace function public.crest_sync_teacher_assignment_arrays()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if cardinality(coalesce(new.subjects,'{}'::text[])) > 0 then
      new.assigned_subjects := new.subjects;
    else
      new.subjects := coalesce(new.assigned_subjects,'{}'::text[]);
    end if;

    if cardinality(coalesce(new.forms,'{}'::text[])) > 0 then
      new.assigned_forms := new.forms;
    else
      new.forms := coalesce(new.assigned_forms,'{}'::text[]);
    end if;
  else
    if new.assigned_subjects is distinct from old.assigned_subjects then
      new.subjects := coalesce(new.assigned_subjects,'{}'::text[]);
    elsif new.subjects is distinct from old.subjects then
      new.assigned_subjects := coalesce(new.subjects,'{}'::text[]);
    end if;

    if new.assigned_forms is distinct from old.assigned_forms then
      new.forms := coalesce(new.assigned_forms,'{}'::text[]);
    elsif new.forms is distinct from old.forms then
      new.assigned_forms := coalesce(new.forms,'{}'::text[]);
    end if;
  end if;
  return new;
end
$$;

drop trigger if exists crest_teacher_accounts_sync_assignment_arrays on public.crest_teacher_accounts;
create trigger crest_teacher_accounts_sync_assignment_arrays
before insert or update of assigned_subjects, assigned_forms, subjects, forms
on public.crest_teacher_accounts
for each row execute function public.crest_sync_teacher_assignment_arrays();
