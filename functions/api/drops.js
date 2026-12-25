// functions/api/drops.js
// GET /api/drops?type=all|featured|upcoming|recently_minted&chains=base&limit=100
// لیست دراپ‌های فعال، آینده یا تازه‌مینت‌شده مستقیم از OpenSea API v2

const ALLOWED_TYPES = new Set(["featured", "upcoming", "recently_minted"]);

export async function onRequestGet({ request, env }) {
  if (!env.OPENSEA_API_KEY) {
    return json(
      { error: "OPENSEA_API_KEY روی سرور تنظیم نشده است", code: "MISSING_API_KEY" },
      500
    );
  }

  const url = new URL(request.url);
  const rawType = (url.searchParams.get("type") || "all").trim().toLowerCase();
  const chains = (url.searchParams.get("chains") || "").trim();
  const rawLimit = Number(url.searchParams.get("limit") || 100);
  const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.floor(rawLimit))) : 100;

  const typesToFetch = rawType === "all"
    ? ["featured", "upcoming", "recently_minted"]
    : [ALLOWED_TYPES.has(rawType) ? rawType : "featured"];

  try {
    const results = await Promise.all(
      typesToFetch.map((t) => fetchDropsByType(env.OPENSEA_API_KEY, t, chains, limit))
    );

    // اگر همه درخواست‌ها خطا دادند، اولین خطا را برگردان
    const successes = results.filter((r) => r.ok);
    if (!successes.length) {
      const firstErr = results[0];
      return json(
        {
          error: extractErrorMessage(firstErr.data, "دریافت لیست دراپ‌ها ناموفق بود"),
          status: firstErr.status,
          details: firstErr.data,
        },
        firstErr.status || 502
      );
    }

    // ادغام و حذف تکراری بر اساس collection_slug
    const seen = new Set();
    const merged = [];
    for (const r of successes) {
      const list = Array.isArray(r.data?.drops)
        ? r.data.drops
        : Array.isArray(r.data?.results)
        ? r.data.results
        : Array.isArray(r.data)
        ? r.data
        : [];
      for (const item of list) {
        const key = item?.collection_slug || item?.collectionSlug || item?.slug || JSON.stringify(item);
        if (!seen.has(key)) {
          seen.add(key);
          merged.push({ ...item, _category: r.type });
        }
      }
    }

    return json(
      {
        drops: merged,
        total: merged.length,
        sources: successes.map((r) => ({ type: r.type, count: Array.isArray(r.data?.drops) ? r.data.drops.length : 0 })),
      },
      200,
      "public, max-age=30"
    );
  } catch (err) {
    return json(
      { error: "خطا در ارتباط با OpenSea: " + err.message, code: "UPSTREAM_ERROR" },
      502
    );
  }
}

async function fetchDropsByType(apiKey, type, chains, limit) {
  const upstream = new URL("https://api.opensea.io/api/v2/drops");
  upstream.searchParams.set("type", type);
  upstream.searchParams.set("limit", String(limit));
  if (chains && /^[a-z0-9_,-]+$/i.test(chains)) {
    upstream.searchParams.set("chains", chains);
  }
  const res = await fetch(upstream.toString(), {
    headers: {
      "X-API-KEY": apiKey,
      accept: "application/json",
    },
  });
  const data = await safeReadJson(res);
  return { ok: res.ok, status: res.status, data, type };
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
