// functions/api/telegram.js
// POST /api/telegram  body: { botToken?, chatId?, text }
// ارسال پیام اطلاع‌رسانی به تلگرام از طریق سرور (برای جلوگیری از مشکلات CORS).
// اگر TELEGRAM_BOT_TOKEN یا TELEGRAM_CHAT_ID در Cloudflare Pages تنظیم شده باشد،
// در صورت خالی بودن مقدار ورودی از آن‌ها استفاده می‌شود.

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "بدنه درخواست JSON معتبر نیست" }, 400);
  }

  const botToken = String(body?.botToken || env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = String(body?.chatId || env.TELEGRAM_CHAT_ID || "").trim();
  const text = String(body?.text || "").trim();

  if (!botToken || !chatId) {
    return json({ error: "Bot Token و Chat ID تلگرام الزامی هستند" }, 400);
  }
  if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(botToken)) {
    return json({ error: "فرمت Bot Token تلگرام نامعتبر است" }, 400);
  }
  if (!text) {
    return json({ error: "متن پیام نمی‌تواند خالی باشد" }, 400);
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: text.slice(0, 4000),
        disable_web_page_preview: false,
      }),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) {
      return json(
        { error: data?.description || "ارسال پیام به تلگرام ناموفق بود" },
        res.status || 502
      );
    }

    return json({ ok: true, message_id: data.result?.message_id }, 200);
  } catch (err) {
    return json({ error: "خطا در ارتباط با تلگرام: " + err.message }, 502);
  }
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
