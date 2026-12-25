// functions/api/mint.js
// POST /api/mint
// body: { slug, minter, quantity, stage_uuid?, max_price? }
//
// این تابع کلید API را روی سرور نگه می‌دارد و از OpenSea داده‌ی آماده‌ی
// تراکنش (tx.to / tx.data / tx.value) را می‌گیرد.
// نکته: این اندپوینت فقط تراکنشِ امضانشده می‌سازد و هیچ تراکنشی ارسال نمی‌کند؛
// بنابراین هم برای مینت (Public و Allowlist/WL) و هم برای بررسی dry-run
// واجدشرایط‌بودن یک ولت روی فاز فعال یا انتخابی استفاده می‌شود.

export async function onRequestPost({ request, env }) {
  if (!env.OPENSEA_API_KEY) {
    return json(
      { error: "OPENSEA_API_KEY روی سرور تنظیم نشده است", code: "MISSING_API_KEY" },
      500
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "بدنه‌ی درخواست JSON معتبر نیست", code: "INVALID_JSON" }, 400);
  }

  const { slug, minter, quantity, stage_uuid, max_price } = body || {};
  const cleanSlug = typeof slug === "string" ? slug.trim() : "";
  const cleanMinter = typeof minter === "string" ? minter.trim() : "";
  const qty = Number(quantity);

  if (!cleanSlug || !cleanMinter || !quantity) {
    return json(
      { error: "slug، minter و quantity الزامی هستند", code: "MISSING_PARAMS" },
      400
    );
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(cleanSlug)) {
    return json({ error: "فرمت اسلاگ کالکشن نامعتبر است", code: "INVALID_SLUG" }, 400);
  }
  if (!/^0x[a-fA-F0-9]{40}$/.test(cleanMinter)) {
    return json(
      { error: "آدرس کیف پول (minter) نامعتبر است", code: "INVALID_ADDRESS" },
      400
    );
  }
  if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
    return json(
      { error: "quantity باید عدد صحیح بین ۱ تا ۵۰ باشد", code: "INVALID_QUANTITY" },
      400
    );
  }

  const payload = { minter: cleanMinter, quantity: qty };
  if (typeof stage_uuid === "string" && stage_uuid.trim()) {
    payload.stage_uuid = stage_uuid.trim();
  }
  if (typeof max_price === "string" && /^\d+$/.test(max_price.trim())) {
    payload.max_price = max_price.trim();
  }

  try {
    const res = await fetch(
      `https://api.opensea.io/api/v2/drops/${encodeURIComponent(cleanSlug)}/mint`,
      {
        method: "POST",
        headers: {
          "X-API-KEY": env.OPENSEA_API_KEY,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify(payload),
      }
    );

    const data = await safeReadJson(res);

    if (!res.ok) {
      const retryAfterHeader = res.headers.get("retry-after");
      const retryAfter = retryAfterHeader ? Number(retryAfterHeader) || null : null;
      const code =
        data?.code ||
        data?.errors?.[0]?.code ||
        data?.eligibility_errors?.[0]?.code ||
        `HTTP_${res.status}`;
      const error = extractErrorMessage(data, "ساخت تراکنش مینت ناموفق بود");

      return json(
        {
          error,
          code,
          status: res.status,
          retry_after: retryAfter,
          eligibility_errors: Array.isArray(data?.eligibility_errors)
            ? data.eligibility_errors
            : null,
          details: data,
        },
        res.status
      );
    }

    return json(data, 200);
  } catch (err) {
    return json(
      { error: "خطا در ارتباط با OpenSea: " + err.message, code: "UPSTREAM_ERROR" },
      502
    );
  }
}

async function safeReadJson(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

function extractErrorMessage(data, fallback) {
  if (!data) return fallback;
  if (typeof data.error === "string") return data.error;
  if (typeof data.message === "string") return data.message;
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data.errors) && data.errors.length > 0) {
    const first = data.errors[0];
    if (typeof first === "string") return first;
    if (typeof first?.message === "string") return first.message;
  }
  if (Array.isArray(data.eligibility_errors) && data.eligibility_errors.length > 0) {
    const first = data.eligibility_errors[0];
    if (typeof first?.message === "string") return first.message;
    if (typeof first?.code === "string") return first.code;
  }
  return fallback;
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
