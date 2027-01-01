import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const APP_ORIGIN = "https://wwwsasharomanov2026-png.github.io";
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
function getKey(envName: string, jsonName: string): string {
  const direct = Deno.env.get(envName) ?? "";
  if (direct) return direct;
  try {
    const keys = JSON.parse(Deno.env.get(jsonName) ?? "{}");
    return keys.default ?? Object.values(keys)[0] ?? "";
  } catch { return ""; }
}
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405, origin);

  try {
    const authHeader = req.headers.get("authorization") ?? "";
    const accessToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!accessToken) return json({ error: "AUTH_REQUIRED" }, 401, origin);

    const projectUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const publishableKey = getKey("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS") || getKey("SUPABASE_PUBLISHABLE_KEY", "SUPABASE_PUBLISHABLE_KEYS");
    const secretKey = getKey("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS");
    if (!projectUrl || !publishableKey || !secretKey) return json({ error: "SERVER_NOT_CONFIGURED" }, 500, origin);

    const userClient = createClient(projectUrl, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authHeader } },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser(accessToken);
    if (authError || !authData.user) return json({ error: "INVALID_SUPABASE_SESSION" }, 401, origin);
    const userId = authData.user.id;

    const admin = createClient(projectUrl, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: linked, error: linkError } = await admin.from("sasha_up_telegram_accounts")
      .select("telegram_user_id").eq("user_id", userId).maybeSingle();
    if (linkError) return json({ error: "ACCOUNT_LOOKUP_FAILED" }, 500, origin);
    if (!linked) return json({ error: "TELEGRAM_NOT_LINKED" }, 403, origin);

    const body = await req.json();
    const action = typeof body?.action === "string" ? body.action : "";
    if (action === "start") {
      const programName = typeof body.program_name === "string" && body.program_name.trim()
        ? body.program_name.trim().slice(0, 120) : "Личный дневник";
      const active = await admin.from("workout_sessions").select("id,program_name")
        .eq("user_id", userId).is("finished_at", null)
        .order("started_at", { ascending: false }).limit(1).maybeSingle();
      if (active.error) return json({ error: "SESSION_LOOKUP_FAILED" }, 500, origin);
      if (active.data) return json({ ok: true, session: active.data, resumed: true }, 200, origin);
      const created = await admin.from("workout_sessions").insert({ user_id: userId, program_name: programName })
        .select("id,program_name").single();
      let sessionData = created.data;
      if (created.error) {
        const retry = await admin.from("workout_sessions").select("id,program_name")
          .eq("user_id", userId).is("finished_at", null)
          .order("started_at", { ascending: false }).limit(1).maybeSingle();
        if (retry.error || !retry.data) return json({ error: "SESSION_CREATE_FAILED" }, 500, origin);
        sessionData = retry.data;
      }
      if (!sessionData) return json({ error: "SESSION_CREATE_FAILED" }, 500, origin);
      return json({ ok: true, session: sessionData, resumed: false }, 200, origin);
    }

    if (action === "save_set") {
      const sessionId = String(body.session_id ?? "");
      const operationId = String(body.operation_id ?? "");
      const setNumber = Number(body.set_number);
      const exercise = typeof body.exercise === "string" ? body.exercise.trim() : "";
      const reps = Number(body.reps);
      const weight = body.weight_kg === null || body.weight_kg === "" || body.weight_kg === undefined ? null : Number(body.weight_kg);
      const programName = typeof body.program_name === "string" ? body.program_name.trim().slice(0, 120) : "Личный дневник";
      const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 500) : null;
      const workoutDate = typeof body.workout_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.workout_date)
        ? body.workout_date : new Date().toISOString().slice(0, 10);
      if (!uuidPattern.test(sessionId) || !uuidPattern.test(operationId) ||
          !Number.isInteger(setNumber) || setNumber < 1 || setNumber > 30 ||
          !exercise || exercise.length > 120 || !Number.isInteger(reps) || reps < 1 || reps > 100 ||
          (weight !== null && (!Number.isFinite(weight) || weight < 0 || weight > 2000))) {
        return json({ error: "INVALID_SET_DATA" }, 400, origin);
      }
      const { data: session, error: sessionError } = await admin.from("workout_sessions")
        .select("id").eq("id", sessionId).eq("user_id", userId).is("finished_at", null).maybeSingle();
      if (sessionError) return json({ error: "SESSION_LOOKUP_FAILED" }, 500, origin);
      if (!session) return json({ error: "SESSION_NOT_FOUND_OR_CLOSED" }, 404, origin);

      const values = {
        user_id: userId, program_name: programName || "Личный дневник",
        exercise, sets: 1, reps, weight_kg: weight, workout_date: workoutDate,
        notes, session_id: sessionId, set_number: setNumber, workout_session_id: sessionId,
      };
      // The database enforces this tuple with a partial unique index. Avoid ON CONFLICT
      // inference against a partial index: look up the caller-owned set, then update it.
      const existing = await admin.from("workout_logs").select("id")
        .eq("user_id", userId).eq("session_id", sessionId).eq("set_number", setNumber).maybeSingle();
      if (existing.error) return json({ error: "SET_LOOKUP_FAILED" }, 500, origin);
      if (existing.data) {
        const { error: updateError } = await admin.from("workout_logs").update(values)
          .eq("id", existing.data.id).eq("user_id", userId)
          .eq("session_id", sessionId).eq("set_number", setNumber);
        if (updateError) {
          console.error("Workout set update failed:", updateError.code ?? "database_error");
          return json({ error: "SET_SAVE_FAILED" }, 500, origin);
        }
        return json({ ok: true, saved: true, operation_id: existing.data.id }, 200, origin);
      }
      const { error: insertError } = await admin.from("workout_logs")
        .insert({ ...values, id: operationId });
      if (insertError) {
        // A concurrent retry may have inserted the same set after our lookup.
        const retry = await admin.from("workout_logs").select("id")
          .eq("user_id", userId).eq("session_id", sessionId).eq("set_number", setNumber).maybeSingle();
        if (retry.error || !retry.data) {
          console.error("Workout set insert failed:", insertError.code ?? "database_error");
          return json({ error: "SET_SAVE_FAILED" }, 500, origin);
        }
        const { error: retryUpdateError } = await admin.from("workout_logs").update(values)
          .eq("id", retry.data.id).eq("user_id", userId)
          .eq("session_id", sessionId).eq("set_number", setNumber);
        if (retryUpdateError) return json({ error: "SET_SAVE_FAILED" }, 500, origin);
        return json({ ok: true, saved: true, operation_id: retry.data.id }, 200, origin);
      }
      return json({ ok: true, saved: true, operation_id: operationId }, 200, origin);
    }

    if (action === "finish") {
      const sessionId = String(body.session_id ?? "");
      if (!uuidPattern.test(sessionId)) return json({ error: "INVALID_SESSION_ID" }, 400, origin);
      const { data, error } = await admin.from("workout_sessions")
        .update({ finished_at: new Date().toISOString() })
        .eq("id", sessionId).eq("user_id", userId).is("finished_at", null)
        .select("id").maybeSingle();
      if (error) return json({ error: "SESSION_FINISH_FAILED" }, 500, origin);
      if (!data) return json({ error: "SESSION_NOT_FOUND_OR_CLOSED" }, 404, origin);
      return json({ ok: true, finished: true, session_id: sessionId }, 200, origin);
    }

    return json({ error: "UNKNOWN_ACTION" }, 400, origin);
  } catch (error) {
    console.error("Mini App workout API failed:", error instanceof Error ? error.message : "unknown");
    return json({ error: "INTERNAL_ERROR" }, 500, origin);
  }
});
