# sasha-up-miniapp-workout

Server-side workout API for SASHA UP Mini App.

## Deployment

- Function name: `sasha-up-miniapp-workout`
- **Verify JWT: enabled**.
- Uses existing project Supabase URL, publishable/anon key, and secret/service-role key from Edge Function environment.
- No new secrets or database migrations are required by this source.
- Do not deploy to production until tested against a staging project.

## Actions

All calls require a valid Supabase Auth user session and a Telegram account link for that same user.

- `start`: resumes the user's existing unfinished session or creates one.
- `save_set`: validates ownership and session state, then inserts or updates the caller-owned set using the database's partial unique key `(user_id, session_id, set_number)`. Repeated requests do not create duplicate sets; client UUIDs are used only for the initial insert.
- `finish`: marks the authenticated user's active session as complete.

The function derives `user_id` from the verified Supabase session. It never trusts a client-supplied owner ID. The service key is used only server-side; the function verifies session ownership before each write.

## Database assumptions verified read-only

- `workout_sessions` has an owner foreign key and a unique partial index allowing one unfinished session per user.
- `workout_logs` has a unique partial index on `(user_id, session_id, set_number)`, plus a primary key on `id`.
- Current client RLS allows users to create/read/update their own sessions and insert/read/delete their own logs, but no client UPDATE policy was found for workout logs. This API therefore performs the idempotent upsert server-side after ownership checks.

No live database policy or schema was changed.
