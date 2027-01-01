import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const APP_ORIGIN = "https://wwwsasharomanov2026-png.github.io";
const MAX_INIT_AGE_SECONDS = 600;
const encoder = new TextEncoder();

function cors(origin: string | null) {
  const allowed = origin === APP_ORIGIN || origin === "http://localhost:5173";
  return {
    "Access-Control-Allow-Origin": allowed ? origin! : APP_ORIGIN,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
function json(data: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors(origin), "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
function getSecretKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    return keys.default ?? Object.values(keys)[0] ?? "";
  } catch {
    return "";
  }
}
function getPublishableKey(): string {
  const direct = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
  if (direct) return direct;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
    return keys.default ?? Object.values(keys)[0] ?? "";
  } catch {
    return "";
  }
}
async function hmac(keyBytes: Uint8Array, message: string): Promise<Uint8Array> {
  const keyMaterial = new ArrayBuffer(keyBytes.byteLength);
  new Uint8Array(keyMaterial).set(keyBytes);
  const key = await crypto.subtle.importKey("raw", keyMaterial, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}
function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function verifyTelegramInitData(raw: string, botToken: string) {
  if (!raw || raw.length > 12_000) throw new Error("INVALID_INIT_DATA");
  const params = new URLSearchParams(raw);
  const receivedHash = params.get("hash") ?? "";
  const authDate = Number(params.get("auth_date") ?? "");
  const userRaw = params.get("user") ?? "";
  if (!/^[0-9a-f]{64}$/i.test(receivedHash) || !Number.isInteger(authDate) || !userRaw) {
    throw new Error("INVALID_INIT_DATA");
  }
  const now = Math.floor(Date.now() / 1000);
  if (authDate > now + 30 || now - authDate > MAX_INIT_AGE_SECONDS) throw new Error("EXPIRED_INIT_DATA");
  const dataCheckString = [...params.entries()]
    .filter(([key]) => key !== "hash")
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = await hmac(encoder.encode("WebAppData"), botToken);
  const calculatedHash = toHex(await hmac(secretKey, dataCheckString));
  if (!safeEqual(calculatedHash.toLowerCase(), receivedHash.toLowerCase())) {
    throw new Error("INVALID_SIGNATURE");
  }
  let user: { id?: number; first_name?: string; last_name?: string; username?: string };
  try { user = JSON.parse(userRaw); } catch { throw new Error("INVALID_INIT_DATA"); }
  if (!Number.isSafeInteger(user.id) || Number(user.id) <= 0) throw new Error("INVALID_INIT_DATA");
  const chatType = params.get("chat_type");
  if (chatType && chatType !== "private") throw new Error("PRIVATE_CHAT_REQUIRED");
  return { userId: Number(user.id), user };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405, origin);

  try {
    const authHeader = req.headers.get("authorization") ?? "";
    const accessToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!accessToken) return json({ error: "AUTH_REQUIRED" }, 401, origin);

    const projectUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const publishableKey = getPublishableKey();
    const secretKey = getSecretKey();
    const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
    if (!projectUrl || !publishableKey || !secretKey || !botToken) {
      console.error("Mini App auth is missing required server configuration.");
      return json({ error: "SERVER_NOT_CONFIGURED" }, 500, origin);
    }

    const userClient = createClient(projectUrl, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authHeader } },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser(accessToken);
    if (authError || !authData.user) return json({ error: "INVALID_SUPABASE_SESSION" }, 401, origin);
    const authUserId = authData.user.id;

    const body = await req.json();
    const initData = typeof body?.initData === "string" ? body.initData : "";
    const action = typeof body?.action === "string" ? body.action : "status";
    if (!["status", "link", "save_profile"].includes(action)) {
      return json({ error: "UNKNOWN_ACTION" }, 400, origin);
    }
    const telegram = await verifyTelegramInitData(initData, botToken);

    const admin = createClient(projectUrl, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const [byTelegram, byAccount, byChat] = await Promise.all([
      admin.from("sasha_up_telegram_accounts").select("user_id,telegram_user_id,chat_id").eq("telegram_user_id", telegram.userId).maybeSingle(),
      admin.from("sasha_up_telegram_accounts").select("user_id,telegram_user_id,chat_id").eq("user_id", authUserId).maybeSingle(),
      admin.from("sasha_up_telegram_accounts").select("user_id,telegram_user_id,chat_id").eq("chat_id", telegram.userId).maybeSingle(),
    ]);
    if (byTelegram.error || byAccount.error || byChat.error) {
      console.error("Telegram account lookup failed.");
      return json({ error: "ACCOUNT_LOOKUP_FAILED" }, 500, origin);
    }
    const conflicts = [byTelegram.data, byAccount.data, byChat.data].filter(Boolean);
    if (conflicts.some(row => row!.user_id !== authUserId || row!.telegram_user_id !== telegram.userId)) {
      return json({ error: "ACCOUNT_ALREADY_LINKED" }, 409, origin);
    }
    const alreadyLinked = Boolean(byTelegram.data && byAccount.data &&
      byTelegram.data.user_id === authUserId &&
      byTelegram.data.telegram_user_id === telegram.userId &&
      byAccount.data.telegram_user_id === telegram.userId);
    if (action === "status") {
      return json({ ok: true, linked: alreadyLinked }, 200, origin);
    }
    if (action === "save_profile" && !alreadyLinked) {
      return json({ error: "TELEGRAM_LINK_REQUIRED" }, 403, origin);
    }
    if (action === "link" && !alreadyLinked && body?.confirmLink !== true) {
      return json({ error: "LINK_CONFIRMATION_REQUIRED" }, 428, origin);
    }

    if (!alreadyLinked) {
      const { error: insertError } = await admin.from("sasha_up_telegram_accounts").insert({
        telegram_user_id: telegram.userId,
        chat_id: telegram.userId,
        user_id: authUserId,
      });
      if (insertError) {
        const { data: retryRow, error: retryError } = await admin.from("sasha_up_telegram_accounts")
          .select("user_id,telegram_user_id").eq("telegram_user_id", telegram.userId).maybeSingle();
        if (retryError || !retryRow || retryRow.user_id !== authUserId || retryRow.telegram_user_id !== telegram.userId) {
          return json({ error: "ACCOUNT_LINK_CONFLICT" }, 409, origin);
        }
      }
    }

    if (action === "save_profile") {
      const profile = body?.profile ?? {};
      const clean = (value: unknown, max: number) =>
        typeof value === "string" && value.trim().length > 0 && value.trim().length <= max ? value.trim() : null;
      const goal = clean(profile.goal, 120);
      const experience = clean(profile.experience, 60);
      const trainingPlace = clean(profile.training_place, 60);
      const preferredDays = clean(profile.preferred_days, 120);
      const notes = clean(profile.notes, 500);
      if (!goal || !experience || !trainingPlace) return json({ error: "PROFILE_FIELDS_REQUIRED" }, 400, origin);
      const { error: profileError } = await admin.from("sasha_up_member_profiles").upsert({
        user_id: authUserId,
        goal,
        experience,
        training_place: trainingPlace,
        preferred_days: preferredDays,
        notes,
        updated_at: new Date().toISOString(),
      }, { onConflict: "user_id" });
      if (profileError) {
        console.error("Member profile save failed.");
        return json({ error: "PROFILE_SAVE_FAILED" }, 500, origin);
      }
    }

    return json({
      ok: true,
      linked: true,
      profileSaved: action === "save_profile",
      telegram: {
        id: telegram.userId,
        first_name: telegram.user.first_name ?? null,
        username: telegram.user.username ?? null,
      },
    }, 200, origin);
  } catch (error) {
    const code = error instanceof Error ? error.message : "UNKNOWN_ERROR";
    const status = code === "EXPIRED_INIT_DATA" ? 401
      : code === "PRIVATE_CHAT_REQUIRED" ? 403
      : code === "INVALID_SIGNATURE" ? 403
      : code === "INVALID_INIT_DATA" ? 400 : 500;
    if (status >= 500) console.error("Mini App auth request failed:", code);
    return json({ error: code }, status, origin);
  }
});
