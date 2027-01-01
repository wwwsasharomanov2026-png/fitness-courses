# Telegram launch — prepared, not applied

Target URL after the branch is accepted and GitHub Pages publishes the folder:

`https://wwwsasharomanov2026-png.github.io/fitness-courses/mini-app/`

## Add a launch button without replacing the existing bot menu

In the existing bot's `persistentKeyboard`, add one extra row while preserving every current row and command:

```ts
[{ text: "🚀 Открыть SASHA UP", web_app: { url: MINI_APP_URL } }],
```

Define the URL server-side:

```ts
const MINI_APP_URL =
  "https://wwwsasharomanov2026-png.github.io/fitness-courses/mini-app/";
```

Optional global menu button (apply only after the URL is live and the app passes testing):

```ts
await telegram("setChatMenuButton", {
  menu_button: {
    type: "web_app",
    text: "SASHA UP",
    web_app: { url: MINI_APP_URL },
  },
});
```

## Rollout sequence

1. Publish the Mini App folder to GitHub Pages and confirm the HTTPS URL loads.
2. Deploy and test the two new Edge Functions in the agreed environment.
3. Test sign-in, Telegram linking, program visibility, order request, workout autosave and resume.
4. Add the new button as an additional row; do not remove or rename existing bot actions.
5. Test on iOS Telegram and Android Telegram.
6. If anything fails, remove only the new launch button and keep the existing bot unchanged.

No bot source or Telegram menu has been changed by this preparation.