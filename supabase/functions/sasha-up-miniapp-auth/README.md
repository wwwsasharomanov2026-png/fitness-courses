# sasha-up-miniapp-auth

Source for the Mini App Telegram-account linking function.

## Deployment settings

- Function name: `sasha-up-miniapp-auth`
- **Verify JWT: enabled**. The caller must already have a valid Supabase Auth session.
- Required server secrets: `TELEGRAM_BOT_TOKEN`, plus the project's Supabase URL and publishable/anon and secret/service-role keys. Use existing project secrets; never add their values to Git.
- Allowed browser origin: `https://wwwsasharomanov2026-png.github.io` (localhost:5173 is included for local testing).

## Request

Authenticated POST JSON:

```json
{
  "action": "status",
  "initData": "<raw Telegram.WebApp.initData>"
}
```

If the Telegram identity is not yet linked, the user must explicitly confirm the link in the Mini App. The frontend first calls `status`; a new link request must include `confirmLink: true`. The server rejects a link request without that explicit confirmation. Profile writes are accepted only after the same Telegram identity is already linked.

For the first profile questionnaire:

```json
{
  "action": "save_profile",
  "initData": "<raw Telegram.WebApp.initData>",
  "profile": {
    "goal": "start",
    "experience": "new",
    "training_place": "gym"
  }
}
```

The function verifies the raw Telegram init data with the bot token, checks its age (10 minutes), verifies the Supabase user session, and then enforces the one-to-one relationship between Telegram identity and Supabase user. It never accepts a client-supplied user_id. Profile writes use the verified Supabase user ID on the server because the current member-profile table has an owner-read policy but no confirmed client write policy.

## Important boundaries

- This source is not deployed.
- Do not disable JWT verification.
- Do not expose a secret/service-role key to the browser.
- Existing bot and website code are not modified by this function.
- Account conflicts must be resolved by a verified account owner; do not silently relink.
- Test against a non-production environment before production deployment.
