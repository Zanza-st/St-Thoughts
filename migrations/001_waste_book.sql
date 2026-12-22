-- ============================================================
-- ST THOUGHTS — MIGRATION 001: THE WASTE BOOK
-- ============================================================
-- Newton's working method, as a feature:
--   questions         -> the 45 blank headings of the Quaestiones
--   question_entries  -> the Waste Book itself: rough notes under a heading
--   question_sessions -> "I keep the subject constantly before me"
--
-- Safe to re-run. Apply to an existing database; schema.sql carries the
-- same DDL so a fresh setup gets it too.
-- ============================================================

-- ------------------------------------------------------------
-- TABLES
-- ------------------------------------------------------------

-- A standing question. Newton headed blank pages with questions and filled
-- them in over years, so a question is long-lived and is never "due".
create table if not exists questions (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references profiles(id) on delete cascade not null,
  title text not null,
  note text,                       -- why this question is worth keeping open
  status text check (status in ('open','resolved','shelved')) default 'open',
  entry_count int default 0,
  session_seconds int default 0,
  last_entry_at timestamptz,       -- drives dormancy; null until first entry
  resolution text,                 -- what the truth turned out to be
  resolved_at timestamptz,
  idea_id uuid references ideas(id) on delete set null, -- promoted to the feed
  is_public boolean default false, -- resolved questions may be shown on profile
  created_at timestamptz default now()
);

-- One observation under a question. Deliberately rough — the Waste Book was
-- scratch paper, not a fair copy.
create table if not exists question_entries (
  id uuid default uuid_generate_v4() primary key,
  question_id uuid references questions(id) on delete cascade not null,
  user_id uuid references profiles(id) on delete cascade not null,
  body text not null,
  source text check (source in ('reading','experiment','conversation','thought','rederivation'))
    default 'thought',
  pass_number int,                 -- for 'rederivation': which pass over the text
  created_at timestamptz default now()
);

-- A stretch of sustained attention on one question.
create table if not exists question_sessions (
  id uuid default uuid_generate_v4() primary key,
  question_id uuid references questions(id) on delete cascade not null,
  user_id uuid references profiles(id) on delete cascade not null,
  duration_seconds int not null check (duration_seconds > 0),
  note text,
  created_at timestamptz default now()
);

-- ------------------------------------------------------------
-- INDEXES
-- ------------------------------------------------------------

create index if not exists questions_user_status_idx on questions(user_id, status);
create index if not exists questions_dormancy_idx on questions(user_id, last_entry_at desc nulls last);
create index if not exists questions_idea_idx on questions(idea_id);
create index if not exists question_entries_question_idx on question_entries(question_id, created_at desc);
create index if not exists question_entries_user_idx on question_entries(user_id, created_at desc);
create index if not exists question_sessions_question_idx on question_sessions(question_id, created_at desc);
create index if not exists question_sessions_user_idx on question_sessions(user_id, created_at desc);

-- ------------------------------------------------------------
-- TRIGGERS — keep denormalised counters honest
-- ------------------------------------------------------------

create or replace function handle_question_entry_insert()
returns trigger language plpgsql as $$
begin
  update questions
     set entry_count = entry_count + 1,
         last_entry_at = greatest(coalesce(last_entry_at, new.created_at), new.created_at)
   where id = new.question_id;
  return new;
end;$$;

create or replace function handle_question_entry_delete()
returns trigger language plpgsql as $$
begin
  update questions
     set entry_count = greatest(0, entry_count - 1),
         last_entry_at = (
           select max(created_at) from question_entries
            where question_id = old.question_id and id <> old.id
         )
   where id = old.question_id;
  return old;
end;$$;

drop trigger if exists on_question_entry_insert on question_entries;
create trigger on_question_entry_insert after insert on question_entries
  for each row execute function handle_question_entry_insert();

drop trigger if exists on_question_entry_delete on question_entries;
create trigger on_question_entry_delete after delete on question_entries
  for each row execute function handle_question_entry_delete();

-- Time spent counts as keeping the subject before you, so it also defers dormancy.
create or replace function handle_question_session_insert()
returns trigger language plpgsql as $$
begin
  update questions
     set session_seconds = session_seconds + new.duration_seconds,
         last_entry_at = greatest(coalesce(last_entry_at, new.created_at), new.created_at)
   where id = new.question_id;
  return new;
end;$$;

create or replace function handle_question_session_delete()
returns trigger language plpgsql as $$
begin
  update questions
     set session_seconds = greatest(0, session_seconds - old.duration_seconds)
   where id = old.question_id;
  return old;
end;$$;

drop trigger if exists on_question_session_insert on question_sessions;
create trigger on_question_session_insert after insert on question_sessions
  for each row execute function handle_question_session_insert();

drop trigger if exists on_question_session_delete on question_sessions;
create trigger on_question_session_delete after delete on question_sessions
  for each row execute function handle_question_session_delete();

-- resolved_at follows status, so the client never has to set it.
create or replace function handle_question_status_change()
returns trigger language plpgsql as $$
begin
  if new.status = 'resolved' and old.status is distinct from 'resolved' then
    new.resolved_at = now();
  elsif new.status <> 'resolved' then
    new.resolved_at = null;
  end if;
  return new;
end;$$;

drop trigger if exists on_question_status_change on questions;
create trigger on_question_status_change before update on questions
  for each row execute function handle_question_status_change();

-- ------------------------------------------------------------
-- ROW LEVEL SECURITY — the Waste Book is private by default
-- ------------------------------------------------------------

alter table questions enable row level security;
alter table question_entries enable row level security;
alter table question_sessions enable row level security;

drop policy if exists "questions_own" on questions;
create policy "questions_own" on questions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- A resolved question the author chose to show is readable by anyone.
drop policy if exists "questions_read_public" on questions;
create policy "questions_read_public" on questions for select
  using (is_public = true and status = 'resolved');

drop policy if exists "question_entries_own" on question_entries;
create policy "question_entries_own" on question_entries for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "question_sessions_own" on question_sessions;
create policy "question_sessions_own" on question_sessions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ------------------------------------------------------------
-- REALTIME
-- ------------------------------------------------------------

do $$
begin
  begin
    alter publication supabase_realtime add table questions;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table question_entries;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table question_sessions;
  exception when duplicate_object then null;
  end;
end$$;
