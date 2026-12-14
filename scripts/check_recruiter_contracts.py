from pathlib import Path

source = Path("supabase/functions/sasha-up-recruiter/index.ts").read_text(encoding="utf-8")

required = {
    "lead profile updater": "function updateLeadProfile(",
    "travel interest is explicit": "profile.travel_interest = true",
    "partnership interest is explicit": "profile.partnership_interest = true",
    "profile passed to AI context": "JSON.stringify(leadProfile)",
    "profile persisted with history": "history, leadProfile)",
    "bounded message history": "history.slice(-16)",
    "Cloudflare provider remains configured": "@cf/zai-org/glm-4.7-flash",
    "Telegram webhook secret validation": "x-telegram-bot-api-secret-token",
    "database key is read from runtime secrets": "SUPABASE_SECRET_KEYS",
}

for label, fragment in required.items():
    if fragment not in source:
        raise SystemExit(f"FAIL: {label}")

if "profile.last_message = message" in source:
    raise SystemExit("FAIL: raw user message must not be copied into lead_profile")

print(f"Recruiter contract checks passed: {len(required) + 1}")
