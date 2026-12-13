-- SASHA UP Mini App: private body measurement diary.
-- Apply only after review and explicit approval. This file is not executed by the app.
create table if not exists public.sasha_up_body_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  measured_on date not null default current_date,
  weight_kg numeric(5,2) check (weight_kg is null or (weight_kg >= 25 and weight_kg <= 350)),
  waist_cm numeric(5,2) check (waist_cm is null or (waist_cm >= 30 and waist_cm <= 250)),
  chest_cm numeric(5,2) check (chest_cm is null or (chest_cm >= 30 and chest_cm <= 250)),
  hips_cm numeric(5,2) check (hips_cm is null or (hips_cm >= 30 and hips_cm <= 250)),
  arm_cm numeric(5,2) check (arm_cm is null or (arm_cm >= 10 and arm_cm <= 100)),
  thigh_cm numeric(5,2) check (thigh_cm is null or (thigh_cm >= 20 and thigh_cm <= 150)),
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  constraint sasha_up_body_measurements_has_content
    check (weight_kg is not null or waist_cm is not null or chest_cm is not null
      or hips_cm is not null or arm_cm is not null or thigh_cm is not null
      or (notes is not null and char_length(trim(notes)) > 0))
);

create index if not exists sasha_up_body_measurements_user_date_idx
  on public.sasha_up_body_measurements (user_id, measured_on desc, created_at desc);

alter table public.sasha_up_body_measurements enable row level security;

drop policy if exists "Users can view own body measurements" on public.sasha_up_body_measurements;
create policy "Users can view own body measurements"
  on public.sasha_up_body_measurements for select
  to authenticated using (auth.uid() = user_id);

drop policy if exists "Users can insert own body measurements" on public.sasha_up_body_measurements;
create policy "Users can insert own body measurements"
  on public.sasha_up_body_measurements for insert
  to authenticated with check (auth.uid() = user_id);

drop policy if exists "Users can update own body measurements" on public.sasha_up_body_measurements;
create policy "Users can update own body measurements"
  on public.sasha_up_body_measurements for update
  to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users can delete own body measurements" on public.sasha_up_body_measurements;
create policy "Users can delete own body measurements"
  on public.sasha_up_body_measurements for delete
  to authenticated using (auth.uid() = user_id);

grant select, insert, update, delete on public.sasha_up_body_measurements to authenticated;
revoke all on public.sasha_up_body_measurements from anon;
