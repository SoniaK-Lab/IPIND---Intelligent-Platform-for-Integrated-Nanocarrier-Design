const HOP_BY_HOP_HEADERS = [
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
];

function jsonError(status, detail) {
  return new Response(JSON.stringify({ detail }), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

function getOrigin(raw) {
  if (!raw) return null;
  try {
    const origin = new URL(raw);
    const localHttp =
      origin.protocol === "http:" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname);
    if (origin.protocol !== "https:" && !localHttp) return null;
    if (origin.username || origin.password) return null;
    return origin;
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "allow": "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS",
          "cache-control": "no-store",
        },
      });
    }

    const origin = getOrigin(env.IPIND_API_ORIGIN);
    if (!origin) {
      return jsonError(
        503,
        "IPIND_API_ORIGIN is not configured. Set it to the local API for Wrangler dev or to the HTTPS Cloudflare Tunnel URL after deployment."
      );
    }

    const incoming = new URL(request.url);
    const upstreamUrl = new URL(incoming.pathname + incoming.search, origin);
    const headers = new Headers(request.headers);

    for (const name of HOP_BY_HOP_HEADERS) headers.delete(name);
    headers.set("x-forwarded-host", incoming.host);
    headers.set("x-forwarded-proto", incoming.protocol.slice(0, -1));

    // Optional Cloudflare Access service-token credentials for a Tunnel
    // protected by a Cloudflare Access self-hosted application.
    if (env.CF_ACCESS_CLIENT_ID && env.CF_ACCESS_CLIENT_SECRET) {
      headers.set("CF-Access-Client-Id", env.CF_ACCESS_CLIENT_ID);
      headers.set("CF-Access-Client-Secret", env.CF_ACCESS_CLIENT_SECRET);
    }

    const init = {
      method: request.method,
      headers,
      redirect: "manual",
    };
    if (request.method !== "GET" && request.method !== "HEAD") {
      init.body = request.body;
    }

    try {
      const upstream = await fetch(upstreamUrl, init);
      const responseHeaders = new Headers(upstream.headers);
      responseHeaders.set("cache-control", "no-store");
      responseHeaders.set("x-content-type-options", "nosniff");
      responseHeaders.set("referrer-policy", "no-referrer");
      for (const name of HOP_BY_HOP_HEADERS) responseHeaders.delete(name);

      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: responseHeaders,
      });
    } catch {
      return jsonError(
        502,
        "Cannot reach the IPIND API. Check that the API and its configured origin are available."
      );
    }
  },
};
