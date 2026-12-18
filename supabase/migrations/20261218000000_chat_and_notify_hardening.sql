-- Second hardening pass from the run-3 security audit. Safe to re-run.
-- Needs 20261216010000_events_insert_guard.sql applied first.
--
-- Not here on purpose: pg_net's net schema. anon/authenticated reach
-- net.http_request_queue (which holds the x-notify-secret header) through
-- grants supabase_admin made to PUBLIC, and postgres can't revoke those.
-- What keeps it closed is net NOT being in Dashboard > Data API > Exposed
-- schemas; keep it out of that list.

-- 1. chats ---------------------------------------------------------------
-- This policy let any signed-in user re-point or rename any town chat
-- (USING auth.role() = 'authenticated', no row check). It only existed for
-- ChatRoom's upsert, which now selects first and inserts only when missing.
drop policy if exists "Users can update chats" on public.chats;

-- 2. messages / reactions ----------------------------------------------
-- NOT VALID: checks new rows only, so old rows can't make this fail.
alter table public.messages drop constraint if exists messages_text_len;
alter table public.messages add constraint messages_text_len
    check (char_length(text) <= 2000 and btrim(text) <> '') not valid;

-- Same list as EMOJI_OPTIONS in ChatRoom.jsx; edit both together.
alter table public.message_reactions drop constraint if exists message_reactions_emoji_allowed;
alter table public.message_reactions add constraint message_reactions_emoji_allowed
    check (emoji in ('👍', '❤️', '😂', '😮', '😢', '🔥', '🎉', '👏')) not valid;

-- A client-chosen id could pre-claim future sequence values and make later
-- inserts fail with a duplicate key. The client never sends one.
alter table public.messages alter column id set generated always;
alter table public.message_reactions alter column id set generated always;

-- Until now nobody, admins included, could remove a chat message from the app.
drop policy if exists "admins delete messages" on public.messages;
create policy "admins delete messages" on public.messages
    for delete using (public.is_admin());

-- 3. notify-town webhook -------------------------------------------------
-- index.ts acts on an UPDATE only when is_approved or is_feature changes.
-- Firing on every UPDATE meant the daily roll_recurring_events cron sent
-- one HTTP call per recurring row, pending ones included, forever.
-- A WHEN that reads OLD can't sit on an INSERT trigger, hence two triggers.
drop trigger if exists notify_town_on_event on public.events;

drop trigger if exists notify_town_on_event_insert on public.events;
create trigger notify_town_on_event_insert
    after insert on public.events
    for each row
    execute function public.notify_town_on_event();

drop trigger if exists notify_town_on_event_update on public.events;
create trigger notify_town_on_event_update
    after update on public.events
    for each row
    when (old.is_approved is distinct from new.is_approved
          or old.is_feature is distinct from new.is_feature)
    execute function public.notify_town_on_event();

-- 4. Cap on pending submissions --------------------------------------------
-- Every pending INSERT emails and pushes every admin, so without a cap one
-- user could flood them and burn the Resend quota.
-- shortcut: parallel requests can slip a few rows past the cap; add an
-- advisory lock on creator_id if that is ever abused.
create or replace function public.guard_event_insert()
returns trigger
language plpgsql
as $$
begin
    if current_user in ('anon', 'authenticated') then
        new.is_approved := false;
        new.is_feature := false;
        new.created_at := now();

        -- Row triggers see rows inserted earlier in the same statement, so a
        -- bulk insert counts its own rows too.
        if not public.is_admin() and (
            select count(*) from public.events
            where creator_id = auth.uid() and not is_approved
        ) >= 5 then
            raise exception 'You already have 5 events waiting for review. Please wait until they are approved.';
        end if;
    end if;
    return new;
end;
$$;
