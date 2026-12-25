// functions/api/drop.js
// GET /api/drop?slug=chompnft[&fresh=1]
// این تابع روی سرور (Cloudflare Pages Functions) اجرا می‌شود، پس کلید API هرگز
// در مرورگر کاربر دیده نمی‌شود.
//
// نکته: کلید OPENSEA_API_KEY را باید در تنظیمات پروژه‌ی Cloudflare Pages
// (Settings → Environment variables) به‌عنوان یک متغیر Secret اضافه کنی.

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const slug = (url.searchParams.get("slug") || "").trim();
  const fresh = url.searchParams.get("fresh") === "1";

  if (!slug) {
    return json({ error: "پارامتر slug الزامی است" }, 400);
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(slug)) {
    return json({ error: "فرمت اسلاگ کالکشن نامعتبر است" }, 400);
  }

  if (!env.OPENSEA_API_KEY) {
    return json(
      { error: "OPENSEA_API_KEY روی سرور تنظیم نشده است", code: "MISSING_API_KEY" },
      500
    );
  }

  try {
    const res = await fetch(
      `https://api.opensea.io/api/v2/drops/${encodeURIComponent(slug)}`,
      {
        headers: {
          "X-API-KEY": env.OPENSEA_API_KEY,
          accept: "application/json",
        },
      }
    );

    const data = await safeReadJson(res);

    if (!res.ok) {
      const msg = extractErrorMessage(data, "دراپ پیدا نشد یا اسلاگ اشتباه است");
      return json(
        {
          error: msg,
          code: data?.code || data?.errors?.[0]?.code || `HTTP_${res.status}`,
          status: res.status,
          details: data,
        },
        res.status
      );
    }

    const cacheHeader = fresh ? "no-store" : "public, max-age=15";
    return json(data, 200, cacheHeader);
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
  return fallback;
}

function json(body, status = 200, cache) {
  const headers = { "content-type": "application/json; charset=utf-8" };
  if (cache) headers["cache-control"] = cache;
  return new Response(JSON.stringify(body), { status, headers });
}
