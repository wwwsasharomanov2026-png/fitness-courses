# SASHA UP Telegram bot — onboarding and first-week retention

Status: implementation specification for `@SashaUpFitnessBot`.

This document is intentionally separate from the deployed bot. It does not modify the active `sasha-up-telegram-bot` Edge Function, change its Telegram webhook, apply database migrations, or deploy anything.

## Product goal

Move a new person from first contact to one clear next action, then help them complete a first workout and return during the first week. The bot should be useful and calm, not a pressure-based sales sequence.

Primary path:

1. `/start` → three clear actions.
2. Goal/program exploration → relevant FAQ and optional Mini App return.
3. First workout → one-time encouragement and diary shortcut.
4. First week → no repeated sales nudges; future coaching can be added only with explicit product rules.

## 1. First-contact menu

Keep the first message short enough to scan quickly:

> Привет, {first_name}! Это SASHA UP ⚡
>
> Помогу выбрать направление, прикинуть питание и начать тренироваться без лишней путаницы.
>
> С чего начнём?

Inline keyboard, in this order:

- `🎯 Подобрать программу` → `program`
- `🥗 Рассчитать КБЖУ` → `nutrition`
- `⚡ Открыть FORM` → `app`

Do not send a long feature catalogue on `/start`. If a returning user already has an active workout, a paid program, or a saved profile, the start screen may show a contextual shortcut, but must retain the three core actions.

## 2. Bot commands

Use BotFather `/setcommands` with this exact list:

```text
start - Запустить ассистента и открыть меню
app - Открыть Mini App SASHA UP
program - Подобрать программу на 4 недели
help - Как устроен доступ и связь с тренером
```

The `/calc` command can be added later if the nutrition calculator has a stable dedicated bot flow. Until then, the КБЖУ button opens the calculator inside FORM or a supported calculator screen. Do not register commands that do not work.

## 3. Program selection and FAQ

The program path should ask only for the minimum needed to route a person: goal and experience level. Avoid collecting weight, medical details, or other sensitive information in Telegram chat unless there is a clear product need and a suitable privacy notice.

Suggested quick choices:

- `Похудение`
- `Набор мышц`
- `Общая форма`
- `Сила и выносливость`

Then show a concise recommendation and buttons:

- `Открыть программу в FORM`
- `Подойдёт ли новичку?`
- `Что входит в 4 недели?`
- `Как оплатить и получить доступ?`

### FAQ: «Подойдёт ли новичку?»

> Да. Программы FORM построены вокруг базовой техники и разумного объёма нагрузки. Упражнения и рабочий вес можно адаптировать под опыт и самочувствие. Начинать можно спокойно, без попытки сразу работать на максимум.

Buttons: `🎯 Подобрать программу`, `⚡ Открыть FORM`.

### FAQ: «Что входит в 4 недели?»

> В программу входят план занятий на 4 недели, структура тренировок и рекомендации по выполнению упражнений. Состав и наполнение конкретной программы лучше показать прямо в её карточке до оплаты — без обещаний того, чего в выбранном тарифе нет.

Button: `Посмотреть программу в FORM`.

Before implementation, verify the exact deliverables against the published program content. Do not claim that personal coaching, video reviews, meal plans, or unlimited support are included unless they are actually included.

### FAQ: «Как оплатить и получить доступ?»

> Выбери программу в FORM и отправь заявку. Я уточню детали и пришлю актуальные реквизиты. После подтверждения оплаты доступ к материалам откроется в аккаунте.

Buttons: `Открыть FORM`, `Написать тренеру`.

The payment text must match the real manual process. Do not invent a payment provider, currency, automatic checkout, or instant activation.

## 4. One-time 20–24 hour return reminder

### Eligibility

Schedule one reminder for 22 hours after the user's first meaningful bot interaction (not every `/start`). Send only if all conditions still hold:

- user has not started a workout;
- user has not placed an order that is pending or paid;
- user has not already received this reminder;
- user has not opted out of reminders;
- bot can still message the user.

A person who has only opened the Mini App but has not started a workout is eligible only if the event tracking can reliably confirm that state. If Mini App activity is unknown, do not infer inactivity from missing data.

### Message

> {first_name}, рад, что ты заглянул в SASHA UP 🙂
>
> Если пока неясно, с чего начать: на старте обычно достаточно 2–3 спокойных занятий в неделю, чтобы привыкнуть к ритму и освоить технику. Не нужно сразу гнаться за максимумом.
>
> Можно вернуться к подбору или просто открыть FORM и посмотреть, как всё устроено.

Buttons:

- `⚡ Открыть FORM`
- `🎯 Подобрать за 30 секунд`

This is a single helpful reminder, not a multi-message abandoned-cart campaign. Never send it after a purchase or workout has begun.

## 5. First workout encouragement

Trigger once, only after the backend confirms the user's first completed workout session. Do not trigger on an unsaved set, a draft session, a failed request, or a duplicate webhook.

> Отличное начало, {first_name} — первая тренировка отмечена ✅
>
> На первой неделе важнее стабильность и контроль движений, а не рекорды. Загляни в дневник, чтобы сохранить рабочие веса и отметить, как прошла тренировка.

Buttons:

- `📓 Открыть дневник`
- `📚 Техника упражнений`

If the product chooses to celebrate the first saved set rather than a completed session, label the event accurately (for example, «первый подход сохранён») and keep it separate from the completed-workout milestone.

## 6. Event and state model

The bot needs durable event state. Suggested logical fields (names are illustrative, not a migration):

- `telegram_user_id` — verified Telegram sender ID;
- `first_seen_at`;
- `last_activity_at`;
- `selected_goal`;
- `program_viewed_at`;
- `order_status` / `order_updated_at` (read from the existing trusted orders flow);
- `first_workout_completed_at`;
- `onboarding_reminder_due_at`;
- `onboarding_reminder_sent_at`;
- `first_workout_message_sent_at`;
- `reminders_opted_out_at`.

Use the existing server-side Telegram identity/linking model where available. Never accept a client-supplied `user_id` as proof of identity. Keep service-role credentials server-side only.

### Idempotency and race conditions

- Every outbound milestone message must have a unique event key, e.g. `first_workout:{telegram_user_id}`.
- Claim the event atomically before sending; retry safely if Telegram returns a transient error.
- Re-check workout and order status immediately before sending a scheduled reminder.
- A completed workout or pending/paid order cancels the queued reminder.
- Handle Telegram `429` responses using `retry_after`; do not tight-loop retries.
- Treat blocked/deactivated chats as terminal delivery failures and stop scheduling.

## 7. Scheduling

The 22-hour reminder requires a real scheduler. A Telegram webhook alone cannot reliably wake up 22 hours later.

Preferred options, in order:

1. Supabase Cron invoking a dedicated server-side reminder dispatcher.
2. An external scheduled worker with authenticated access to the dispatcher.

The dispatcher must query only due records, re-check eligibility, claim the send idempotently, and log the Telegram API result. Do not implement an in-memory timer inside an Edge Function; it will not survive cold starts or restarts.

No scheduler should be enabled until the event source, opt-out behavior, and suppression rules have been tested.

## 8. Mini App integration events

The existing Mini App API can be the trusted source for workout completion. The bot should receive a server-to-server event only after the database confirms a completed session. Do not send Telegram messages directly from browser JavaScript.

For program/order milestones, use trusted server-side order events and current order state. Do not treat a button click as an order or payment.

## 9. Consent, frequency, and user control

- Add `/stop` and `/start` handling for optional reminders, even if `/stop` is not shown in BotFather's short command list.
- `/stop` disables scheduled proactive messages; it must not block transactional order/access notifications the user reasonably expects.
- `/start` can re-enable onboarding reminders only after clearly telling the user that optional reminders are enabled.
- Maximum: one onboarding inactivity reminder and one first-workout celebration per user.
- Never send reminders overnight in the user's local timezone if reliable timezone data is unavailable; use a conservative daytime sending window based on a known timezone or defer.
- Keep a simple audit record of why a reminder was sent or suppressed.

## 10. Acceptance checklist

- [ ] First `/start` shows exactly three primary actions and no wall of text.
- [ ] Returning `/start` does not duplicate onboarding or reset user state.
- [ ] Program goal selection routes to the correct published program.
- [ ] Each FAQ answer is accurate against the live offer and has a working next-step button.
- [ ] `/app`, `/program`, and `/help` work as listed in BotFather.
- [ ] A single reminder is scheduled for an eligible user and suppressed for a user with a workout or order.
- [ ] `/stop` prevents optional proactive reminders.
- [ ] First-workout message fires only after a confirmed completed session and only once.
- [ ] Duplicate webhook deliveries do not duplicate messages.
- [ ] Telegram failures, rate limits, and blocked chats are handled.
- [ ] Tests cover the timing boundary, suppression, opt-out, idempotency, and retry behavior.
- [ ] End-to-end tests are performed in a private Telegram test chat before production rollout.

## 11. Safe rollout sequence

1. Confirm the exact live bot source and current webhook owner.
2. Implement and test the new flow in a separate branch/test bot.
3. Add durable event state and scheduler only after schema review and explicit migration approval.
4. Test with internal Telegram accounts, including pending order, paid order, archived order, workout started, and `/stop` cases.
5. Review the final diff and only then plan a controlled production update.

Do not replace the active `sasha-up-telegram-bot` function or change the bot webhook as part of this specification.
