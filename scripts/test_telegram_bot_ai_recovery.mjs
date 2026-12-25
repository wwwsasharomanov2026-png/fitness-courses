import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(
  new URL("../supabase/functions/sasha-up-telegram-bot/index.ts", import.meta.url),
  "utf8",
);

assert.match(source, /const extractOutputText = \(responseData: any\): string/);
assert.match(source, /part\?\.type === "output_text" \|\| part\?\.type === "text"/);
assert.match(source, /max_output_tokens: 900/);
assert.match(source, /max_output_tokens: 1200/);
assert.match(source, /retrying once/);
assert.match(source, /incomplete_details\?\.reason/);
assert.match(source, /Поймал техническую заминку при подготовке ответа/);
assert.doesNotMatch(source, /AI structured response missing reply:/);

console.log("Telegram bot AI recovery contract passed.");
