#!/usr/bin/env bash
set -euo pipefail
SOURCE="${1:-supabase/drafts/sasha-up-telegram-bot-cost-optimized/index.ts}"
test -s "$SOURCE"
grep -q 'PROGRAMS_CACHE_TTL_MS = 60_000' "$SOURCE"
grep -q 'KNOWLEDGE_CACHE_TTL_MS = 5 \* 60_000' "$SOURCE"
grep -q 'if (!topicPattern.test(userText)) return "";' "$SOURCE"
grep -q 'const asksAboutPrograms =' "$SOURCE"
grep -q 'max_output_tokens: /план|программ' "$SOURCE"
grep -q 'data?.incomplete_details?.reason === "max_output_tokens"' "$SOURCE"
grep -q 'max_output_tokens: 850' "$SOURCE"
grep -q 'function logAiUsage(responseData: any, attempt: number)' "$SOURCE"
grep -q 'cached_input_tokens:' "$SOURCE"
grep -q 'never log message text' "$SOURCE"
grep -q 'Short social turns do not need a model call' "$SOURCE"
grep -q 'Что хочешь разобрать по тренировкам' "$SOURCE"
grep -q 'Если появится ещё вопрос' "$SOURCE"
if grep -q 'retrying once' "$SOURCE"; then
  echo "Unbounded retry wording remains" >&2
  exit 1
fi
echo "Bot cost-optimization draft contract: PASS"
