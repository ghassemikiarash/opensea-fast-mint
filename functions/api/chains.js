// functions/api/chains.js
// GET /api/chains
// دریافت لیست کامل و زنده تمام شبکه‌هایی که OpenSea هم‌اکنون پشتیبانی می‌کند

export async function onRequestGet({ env }) {
  if (!env.OPENSEA_API_KEY) {
    return json(
      { error: "OPENSEA_API_KEY روی سرور تنظیم نشده است", code: "MISSING_API_KEY" },
      500
    );
  }

  try {
    const res = await fetch("https://api.opensea.io/api/v2/chains", {
      headers: {
        "X-API-KEY": env.OPENSEA_API_KEY,
        accept: "application/json",
      },
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return json(
        { error: data?.error || data?.message || "دریافت لیست شبکه‌ها ناموفق بود" },
        res.status
      );
    }
    return json(data, 200, "public, max-age=3600");
  } catch (err) {
    return json({ error: "خطا در ارتباط با OpenSea: " + err.message }, 502);
  }
}

function json(body, status = 200, cache) {
  const headers = { "content-type": "application/json; charset=utf-8" };
  if (cache) headers["cache-control"] = cache;
  return new Response(JSON.stringify(body), { status, headers });
}
