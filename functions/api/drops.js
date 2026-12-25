// functions/api/drops.js
// GET /api/drops?type=featured&chains=base&limit=24
// لیست دراپ‌های فعال، آینده یا تازه‌مینت‌شده از OpenSea API v2

const ALLOWED_TYPES = new Set(["featured", "upcoming", "recently_minted"]);

export async function onRequestGet({ request, env }) {
  if (!env.OPENSEA_API_KEY) {
    return json(
      { error: "OPENSEA_API_KEY روی سرور تنظیم نشده است", code: "MISSING_API_KEY" },
      500
    );
  }

  const url = new URL(request.url);
  const rawType = (url.searchParams.get("type") || "featured").trim().toLowerCase();
  const type = ALLOWED_TYPES.has(rawType) ? rawType : "featured";
  const chains = (url.searchParams.get("chains") || "").trim();
  const rawLimit = Number(url.searchParams.get("limit") || 24);
  const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.floor(rawLimit))) : 24;

  const upstream = new URL("https://api.opensea.io/api/v2/drops");
  upstream.searchParams.set("type", type);
  upstream.searchParams.set("limit", String(limit));
  if (chains && /^[a-z0-9_,-]+$/i.test(chains)) {
    upstream.searchParams.set("chains", chains);
  }

  try {
    const res = await fetch(upstream.toString(), {
      headers: {
        "X-API-KEY": env.OPENSEA_API_KEY,
        accept: "application/json",
      },
    });
    const data = await safeReadJson(res);
    if (!res.ok) {
      return json(
        {
          error: extractErrorMessage(data, "دریافت لیست دراپ‌ها ناموفق بود"),
          code: data?.code || `HTTP_${res.status}`,
          status: res.status,
          details: data,
        },
        res.status
      );
    }
    return json(data, 200, "public, max-age=30");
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
