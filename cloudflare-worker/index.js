const DEFAULT_BACKEND = "https://guli-lingerie-api.onrender.com";

function backend(env) {
  return String(env.BACKEND_URL || DEFAULT_BACKEND).replace(/\/$/, "");
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Headers": "Cache-Control, Content-Type, Authorization, X-Telegram-Init-Data, X-GULI-Client, X-Guli-Guest-Token, X-Guli-Linked-Token",
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "Vary": "Origin",
  };
}

async function proxy(request, env) {
  const url = new URL(request.url);
  const target = `${backend(env)}${url.pathname}${url.search}`;
  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.set("X-GULI-Edge", "cloudflare");

  const upstream = await fetch(target, {
    method: request.method,
    headers,
    body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
    redirect: "follow",
  });

  const outHeaders = new Headers(upstream.headers);
  const origin = request.headers.get("Origin") || "*";
  for (const [key, value] of Object.entries(corsHeaders(origin))) outHeaders.set(key, value);
  outHeaders.set("X-GULI-Gateway", "cloudflare-proxy");
  outHeaders.set("X-GULI-Canonical-Upstream", "guli-api");
  if (/^\/api\/v1\/auth\//i.test(url.pathname)) {
    outHeaders.set("Cache-Control", "no-store, no-cache, must-revalidate");
    outHeaders.set("Pragma", "no-cache");
    outHeaders.set("Expires", "0");
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: outHeaders,
  });
}

async function keepBackendWarm(env, controller) {
  const healthUrl = `${backend(env)}/api/health`;
  try {
    const response = await fetch(healthUrl, {
      method: "GET",
      headers: {
        "Accept": "application/json",
        "Cache-Control": "no-cache",
        "X-GULI-Edge": "cloudflare-cron",
        "User-Agent": "GULI-Cloudflare-Gateway-Cron/1.0",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      console.warn("GULI backend warm-up returned non-2xx:", {
        cron: controller.cron,
        status: response.status,
        url: healthUrl,
      });
      return;
    }

    console.log("GULI backend warm-up succeeded:", {
      cron: controller.cron,
      status: response.status,
    });
  } catch (error) {
    console.error("GULI backend warm-up failed:", {
      cron: controller.cron,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "*";
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    const url = new URL(request.url);
    if (url.pathname === "/_internal/web-push/enqueue" && request.method === "POST") {
      const expected = String(env.WEB_PUSH_INTERNAL_SECRET || "");
      const supplied = String(request.headers.get("Authorization") || "").replace(/^Bearer\\s+/i, "");
      if (!expected || supplied !== expected) {
        return new Response(JSON.stringify({ success: false, message: "Unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json", ...corsHeaders(origin), "Cache-Control": "no-store" },
        });
      }
      if (!env.GULI_WEB_PUSH_QUEUE) {
        return new Response(JSON.stringify({ success: false, code: "PUSH_QUEUE_NOT_CONFIGURED" }), {
          status: 503,
          headers: { "Content-Type": "application/json", ...corsHeaders(origin), "Cache-Control": "no-store" },
        });
      }
      try {
        const event = await request.json();
        const subscriberId = String(event?.subscriberId || "").trim();
        const notification = event?.notification;
        if (!subscriberId || !notification || typeof notification !== "object") {
          return new Response(JSON.stringify({ success: false, message: "subscriberId va notification talab qilinadi" }), {
            status: 400,
            headers: { "Content-Type": "application/json", ...corsHeaders(origin), "Cache-Control": "no-store" },
          });
        }
        const body = JSON.stringify({ subscriberId, notification, eventId: String(event.eventId || "") });
        if (body.length > 12_000) {
          return new Response(JSON.stringify({ success: false, message: "Push payload juda katta" }), {
            status: 413,
            headers: { "Content-Type": "application/json", ...corsHeaders(origin), "Cache-Control": "no-store" },
          });
        }
        await env.GULI_WEB_PUSH_QUEUE.send(JSON.parse(body));
        return new Response(JSON.stringify({ success: true, queued: true }), {
          status: 202,
          headers: { "Content-Type": "application/json", ...corsHeaders(origin), "Cache-Control": "no-store" },
        });
      } catch (error) {
        console.error("GULI web-push enqueue failed:", error);
        return new Response(JSON.stringify({ success: false, message: "Push navbatiga qo‘shib bo‘lmadi" }), {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders(origin), "Cache-Control": "no-store" },
        });
      }
    }

    // Preview requests must never proxy to the live Render API. Preview Queue
    // producer bindings target a dedicated test queue and have no consumer.
    if (env.GULI_ENVIRONMENT === "preview") {
      return new Response(JSON.stringify({
        success: false,
        code: "PREVIEW_PROXY_DISABLED",
        message: "Preview muhitida production API proxy o‘chirilgan.",
      }), {
        status: 503,
        headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders(origin), "Cache-Control": "no-store" },
      });
    }

    try {
      return await proxy(request, env);
    } catch (error) {
      console.error("GULI canonical proxy error:", error);
      return new Response(
        JSON.stringify({ success: false, code: "GULI_UPSTREAM_UNAVAILABLE", message: "GULI server vaqtincha mavjud emas" }),
        {
          status: 502,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            ...corsHeaders(origin),
            "Cache-Control": "no-store",
          },
        },
      );
    }
  },

  async queue(batch, env) {
    const dispatchUrl = String(env.PUSH_DISPATCH_URL || `${backend(env)}/api/internal/web-push/dispatch`);
    const secret = String(env.WEB_PUSH_INTERNAL_SECRET || "");
    if (!secret) throw new Error("WEB_PUSH_INTERNAL_SECRET is not configured");

    for (const message of batch.messages) {
      try {
        const response = await fetch(dispatchUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${secret}`,
            "X-GULI-Edge": "cloudflare-queue",
          },
          body: JSON.stringify(message.body),
          signal: AbortSignal.timeout(15000),
        });
        if (response.ok) {
          message.ack();
        } else {
          console.warn("GULI web-push dispatch returned non-2xx:", response.status);
          message.retry();
        }
      } catch (error) {
        console.error("GULI web-push queue delivery failed:", error);
        message.retry();
      }
    }
  },

  async scheduled(controller, env, ctx) {
    if (env.GULI_ENVIRONMENT === "preview") return;
    ctx.waitUntil(keepBackendWarm(env, controller));
  },
};
