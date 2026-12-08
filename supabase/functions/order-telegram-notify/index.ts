// Sends a Telegram notification for a newly created pending order.
// This function is called by a Supabase Database Webhook, not by the public website.
// Secrets are stored only in Supabase Edge Function secrets, never in client code.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const expectedSecret = Deno.env.get("ORDER_WEBHOOK_SECRET");
  const suppliedSecret = req.headers.get("x-order-notify-secret");
  if (!expectedSecret || !suppliedSecret || suppliedSecret !== expectedSecret) {
    return json({ error: "Unauthorized" }, 401);
  }

  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const chatId = Deno.env.get("TELEGRAM_CHAT_ID");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");

  if (!botToken || !chatId || !supabaseUrl || !anonKey) {
    console.error("Order notification is missing required environment configuration");
    return json({ error: "Notification is not configured" }, 500);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  // Supabase Database Webhook payload: { type, table, schema, record, old_record }.
  if (payload.type !== "INSERT" || payload.table !== "orders" || payload.schema !== "public") {
    return json({ ok: true, skipped: true });
  }

  const record = payload.record as Record<string, unknown> | null;
  if (!record || record.status !== "pending" || typeof record.id !== "string") {
    return json({ ok: true, skipped: true });
  }

  const programId = typeof record.program_id === "string" ? record.program_id : "";
  let programTitle = "Программа";
  if (programId) {
    try {
      const url = new URL("/rest/v1/programs", supabaseUrl);
      url.searchParams.set("id", `eq.${programId}`);
      url.searchParams.set("select", "title");
      url.searchParams.set("limit", "1");
      const response = await fetch(url, {
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      });
      if (response.ok) {
        const rows = await response.json();
        if (Array.isArray(rows) && typeof rows[0]?.title === "string") {
          programTitle = rows[0].title;
        }
      } else {
        console.error("Could not read public program title", response.status);
      }
    } catch (error) {
      console.error("Program lookup failed", error);
    }
  }

  const amount = typeof record.amount === "number" || typeof record.amount === "string"
    ? String(record.amount)
    : "не указана";
  const currency = typeof record.currency === "string" ? record.currency : "";
  const orderId = record.id;
  const createdAt = typeof record.created_at === "string" ? record.created_at : "";

  const message = [
    "🛒 Новый заказ на SASHA ROMANOV × FORM",
    "",
    `Программа: ${programTitle}`,
    `Сумма: ${amount} ${currency}`.trim(),
    `Статус: ожидает оплаты`,
    `Заказ: ${orderId}`,
    createdAt ? `Создан: ${createdAt}` : "",
    "",
    "Проверь заказ в админ-панели. Не подтверждай оплату, пока деньги фактически не поступили.",
  ].filter(Boolean).join("\n");

  try {
    const telegramResponse = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: message, disable_web_page_preview: true }),
    });
    const telegramResult = await telegramResponse.json();
    if (!telegramResponse.ok || telegramResult?.ok !== true) {
      console.error("Telegram send failed", telegramResponse.status, telegramResult?.description ?? "unknown error");
      return json({ error: "Telegram delivery failed" }, 502);
    }
  } catch (error) {
    console.error("Telegram request failed", error);
    return json({ error: "Telegram request failed" }, 502);
  }

  return json({ ok: true });
});
