# Telegram notifications for new orders

This integration sends a private Telegram message when a new `pending` row is inserted into `public.orders`.

## Security and cost

- The website never receives the Telegram bot token.
- The Edge Function checks a separate webhook secret before processing requests.
- The function only sends notifications; it cannot change orders or grant course access.
- It sends the program title, amount, currency, status, order ID, and creation time. It does not send customer email, phone number, or user ID.
- No paid third-party service is required. Supabase and Telegram free tiers are used; check the current Supabase plan limits before enabling production traffic.

## 1. Create a Telegram bot

1. In Telegram, open **@BotFather** and create a bot with `/newbot`.
2. Save the bot token privately. Do not paste it into the website code, GitHub, or this chat.
3. Open the new bot and press **Start** (or send `/start`).

## 2. Get your private chat ID

Use a local terminal on your own computer. Replace `YOUR_BOT_TOKEN` locally; do not share the command output if it contains private information.

```bash
curl "https://api.telegram.org/botYOUR_BOT_TOKEN/getUpdates"
```

Find `message.chat.id` for the message you sent to your bot. This is your private chat ID. If the result is empty, send another message to the bot and repeat.

## 3. Deploy the Edge Function

Install and sign in to the Supabase CLI on your computer, link the existing project, and run these commands from the repository root:

```bash
supabase login
supabase link --project-ref kkxfgdjzwtfcnkzdbawt
supabase secrets set TELEGRAM_BOT_TOKEN=YOUR_BOT_TOKEN TELEGRAM_CHAT_ID=YOUR_CHAT_ID ORDER_WEBHOOK_SECRET=YOUR_LONG_RANDOM_SECRET
supabase functions deploy order-telegram-notify
```

Choose a long random webhook secret and keep it private. Do not commit any secret values. The function uses Supabase's project URL and anon key environment variables; it does not need the service-role key.

## 4. Configure the database webhook

In the Supabase Dashboard:

1. Open **Database → Webhooks** and create a webhook.
2. Name it `notify-new-orders-telegram`.
3. Table: `public.orders`.
4. Event: **Insert** only.
5. Type: **HTTP Request**; method: **POST**.
6. URL: `https://kkxfgdjzwtfcnkzdbawt.supabase.co/functions/v1/order-telegram-notify`.
7. Add header `Content-Type: application/json`.
8. Add header `x-order-notify-secret` with the exact same value as `ORDER_WEBHOOK_SECRET`.
9. Save the webhook.

Do not enable UPDATE or DELETE events. The notification should be triggered only when a new order is created.

## 5. Test safely

Create a real pending order only when ready to test. No payment is needed for this test. Confirm that:
- one Telegram notification arrives;
- the order appears in the admin panel as `pending`;
- the program remains locked until payment is actually confirmed by the administrator.

If the notification fails, check **Edge Functions → Logs** and the Database Webhook delivery logs. Never expose bot tokens or webhook secrets in screenshots or messages.
