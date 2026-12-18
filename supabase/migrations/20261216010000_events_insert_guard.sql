-- The events INSERT policy only checks auth.uid() = creator_id, so a user
-- could POST is_approved/is_feature = true straight to PostgREST: the event
-- goes live, skips review, and notify-town pushes its name to the whole town
-- (index.ts treats an approved INSERT as typed in by an admin). created_at
-- was client-settable too, which let a far-future row bury the Admin queue.
--
-- Same rule as protect_is_admin: only requests from the app run as
-- anon/authenticated. The SQL editor, Table Editor and service role don't,
-- so admins can still insert pre-approved events from the dashboard.
--
-- Safe to re-run.

create or replace function public.guard_event_insert()
returns trigger
language plpgsql
as $$
begin
    if current_user in ('anon', 'authenticated') then
        new.is_approved := false;
        new.is_feature := false;
        new.created_at := now();
    end if;
    return new;
end;
$$;

drop trigger if exists guard_event_insert on public.events;
create trigger guard_event_insert
    before insert on public.events
    for each row execute function public.guard_event_insert();

-- A client-chosen id could pre-claim future sequence values and make later
-- inserts fail with a duplicate key. ALWAYS rejects an explicit id; a restore
-- that must keep old ids needs `insert ... overriding system value`.
alter table public.events alter column id set generated always;
