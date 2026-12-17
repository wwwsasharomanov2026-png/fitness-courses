-- Index foreign-key columns on the Telegram workout idempotency journal.
-- Applied only to the isolated test project; production remains untouched.

create index if not exists sasha_up_telegram_workout_events_user_id_idx
  on public.sasha_up_telegram_workout_events (user_id)
  where user_id is not null;

create index if not exists sasha_up_telegram_workout_events_workout_session_id_idx
  on public.sasha_up_telegram_workout_events (workout_session_id)
  where workout_session_id is not null;
