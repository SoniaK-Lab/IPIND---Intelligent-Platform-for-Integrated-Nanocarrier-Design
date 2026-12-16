import { handleMcp } from "./mcp.js";

const HOP_BY_HOP_HEADERS = [
  "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
  "te", "trailer", "transfer-encoding", "upgrade", "host",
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
    const localHttp = origin.protocol === "http:" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname);
    if (origin.protocol !== "https:" && !localHttp) return null;
    if (origin.username || origin.password) return null;
    return origin;
  } catch {
    return null;
  }
}

function portalHtml(request) {
  const base = new URL(request.url);
  const endpoint = new URL("/mcp", base).toString();
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>IPIND · MCP Portal</title>
<style>
:root{color-scheme:dark;--bg:#0b1220;--panel:#121d30;--line:#263650;--muted:#9fb0c8;--ink:#edf4ff;--accent:#65d5c4}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at 85% 0,#17344a 0,transparent 36%),var(--bg);color:var(--ink);font:15px/1.6 Inter,system-ui,sans-serif}
main{max-width:980px;margin:0 auto;padding:56px 22px}.eyebrow{color:var(--accent);letter-spacing:.16em;text-transform:uppercase;font-size:12px;font-weight:700}
h1{font-size:clamp(34px,6vw,58px);line-height:1.05;margin:12px 0}p{color:var(--muted)}.lead{font-size:18px;max-width:700px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin:30px 0}
.card{background:rgba(18,29,48,.92);border:1px solid var(--line);border-radius:16px;padding:20px}
.card h2{font-size:17px;margin:0 0 8px}.number{font-size:12px;color:var(--accent);font-weight:700;letter-spacing:.08em}
code{overflow-wrap:anywhere;background:#08101d;border:1px solid var(--line);border-radius:8px;padding:10px 12px;display:block;color:#b8f5e8}
button{background:var(--accent);color:#08201e;border:0;border-radius:9px;padding:10px 15px;font-weight:750;cursor:pointer;margin-top:12px}
ul{padding-left:20px;color:var(--muted)}li{margin:7px 0}.notice{border-left:3px solid #e8b86b;padding:12px 16px;background:#211e19;border-radius:8px;color:#f2d9aa}
footer{margin-top:42px;border-top:1px solid var(--line);padding-top:18px;color:var(--muted);font-size:13px}
</style></head>
<body><main>
<div class="eyebrow">IPIND · Intelligent Nanocarrier Design</div>
<h1>MCP Portal</h1>
<p class="lead">A secure Model Context Protocol gateway for IPIND. Connect compatible AI clients to nanocarrier design, molecular prediction, validation and job monitoring tools.</p>
<div class="grid">
<section class="card"><div class="number">01 · ENDPOINT</div><h2>Streamable HTTP</h2><p>Use this address in an MCP-compatible client:</p><code id="endpoint">${endpoint}</code><button id="copy">Copy endpoint</button></section>
<section class="card"><div class="number">02 · SERVER</div><h2>ipind-mcp</h2><p>Protocol version: 2025-03-26<br>Transport: HTTP POST / JSON-RPC 2.0<br>Authentication: Bearer API key</p></section>
<section class="card"><div class="number">03 · TOOLS</div><h2>Available capabilities</h2><p>Health · NLP parsing · Property prediction · Candidate validation · Design jobs · Job status</p></section>
</div>
<section class="card"><h2>Connect a client</h2><ul><li>Copy the MCP endpoint above.</li><li>Configure your MCP client to use Streamable HTTP.</li><li>Set the authorization header to <code>Bearer YOUR_MCP_API_KEY</code>.</li><li>Issue a short-lived IPIND JWT at login and pass it only to tools that require it.</li></ul></section>
<p class="notice">Security: keep the MCP API key and IPIND access tokens private. Configure Cloudflare Access and a strong MCP_API_KEY before exposing this endpoint publicly. The IPIND API must be reachable over HTTPS (for example through a Cloudflare Tunnel).</p>
<footer>IPIND MCP Portal · The portal page is informational; API availability depends on the configured IPIND origin.</footer>
</main><script nonce="portal">document.getElementById('copy').addEventListener('click',async()=>{await navigator.clipboard.writeText(document.getElementById('endpoint').textContent);document.getElementById('copy').textContent='Copied'});</script></body></html>`;
}

export default {
  async fetch(request, env) {
    const incoming = new URL(request.url);
    if (incoming.pathname === "/portal" || incoming.pathname === "/portal/") {
      return new Response(portalHtml(request), {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
          "x-content-type-options": "nosniff",
        },
      });
    }
    if (incoming.pathname === "/mcp") return handleMcp(request, env);
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: { allow: "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS", "cache-control": "no-store" },
      });
    }
    const origin = getOrigin(env.IPIND_API_ORIGIN);
    if (!origin) return jsonError(503, "IPIND_API_ORIGIN is not configured. Set an HTTPS Cloudflare Tunnel URL for deployment.");
    const upstreamUrl = new URL(incoming.pathname + incoming.search, origin);
    const headers = new Headers(request.headers);
    for (const name of HOP_BY_HOP_HEADERS) headers.delete(name);
    headers.set("x-forwarded-host", incoming.host);
    headers.set("x-forwarded-proto", incoming.protocol.slice(0, -1));
    if (env.CF_ACCESS_CLIENT_ID && env.CF_ACCESS_CLIENT_SECRET) {
      headers.set("CF-Access-Client-Id", env.CF_ACCESS_CLIENT_ID);
      headers.set("CF-Access-Client-Secret", env.CF_ACCESS_CLIENT_SECRET);
    }
    const init = { method: request.method, headers, redirect: "manual" };
    if (request.method !== "GET" && request.method !== "HEAD") init.body = request.body;
    try {
      const upstream = await fetch(upstreamUrl, init);
      const responseHeaders = new Headers(upstream.headers);
      responseHeaders.set("cache-control", "no-store");
      responseHeaders.set("x-content-type-options", "nosniff");
      responseHeaders.set("referrer-policy", "no-referrer");
      for (const name of HOP_BY_HOP_HEADERS) responseHeaders.delete(name);
      return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: responseHeaders });
    } catch {
      return jsonError(502, "Cannot reach the IPIND API. Check the API and configured origin.");
    }
  },
};
