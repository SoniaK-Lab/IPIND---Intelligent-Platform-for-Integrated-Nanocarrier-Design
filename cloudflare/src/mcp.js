const PROTOCOL_VERSION = "2025-03-26";

const TOOLS = [
  {
    name: "ipind_health",
    description: "Check whether the IPIND API is reachable and whether its model is loaded.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }
  },
  {
    name: "ipind_parse_query",
    description: "Parse a natural-language nanocarrier design request into structured parameters. Requires an IPIND JWT.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", minLength: 1, maxLength: 1000 },
        access_token: { type: "string", description: "Short-lived IPIND bearer JWT; never share it in chat." }
      },
      required: ["query", "access_token"],
      additionalProperties: false
    }
  },
  {
    name: "ipind_predict",
    description: "Predict physicochemical and biological properties for SMILES structures. Requires an IPIND JWT with predict permission.",
    inputSchema: {
      type: "object",
      properties: {
        smiles: { type: "array", items: { type: "string", maxLength: 2048 }, minItems: 1, maxItems: 500 },
        access_token: { type: "string", description: "Short-lived IPIND bearer JWT; never share it in chat." }
      },
      required: ["smiles", "access_token"],
      additionalProperties: false
    }
  },
  {
    name: "ipind_validate",
    description: "Run validation and molecular-dynamics checks for up to 10 candidate SMILES. Requires an IPIND JWT with validate permission.",
    inputSchema: {
      type: "object",
      properties: {
        smiles: { type: "array", items: { type: "string", maxLength: 2048 }, minItems: 1, maxItems: 10 },
        access_token: { type: "string", description: "Short-lived IPIND bearer JWT; never share it in chat." }
      },
      required: ["smiles", "access_token"],
      additionalProperties: false
    }
  },
  {
    name: "ipind_design",
    description: "Submit an asynchronous nanocarrier design job. Requires an IPIND JWT with optimize permission and a loaded model.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", maxLength: 1000 },
        n_generate: { type: "integer", minimum: 50, maximum: 20000, default: 1500 },
        n_pareto: { type: "integer", minimum: 3, maximum: 20, default: 15 },
        n_final: { type: "integer", minimum: 1, maximum: 10, default: 5 },
        run_md: { type: "boolean", default: true },
        explain: { type: "boolean", default: true },
        access_token: { type: "string", description: "Short-lived IPIND bearer JWT; never share it in chat." }
      },
      required: ["query", "access_token"],
      additionalProperties: false
    }
  },
  {
    name: "ipind_job_status",
    description: "Read the status and result of an IPIND design job. Requires an IPIND JWT with read permission.",
    inputSchema: {
      type: "object",
      properties: {
        job_id: { type: "string", minLength: 1, maxLength: 64 },
        access_token: { type: "string", description: "Short-lived IPIND bearer JWT; never share it in chat." }
      },
      required: ["job_id", "access_token"],
      additionalProperties: false
    }
  }
];

function jsonRpc(id, result) {
  return Response.json({ jsonrpc: "2.0", id, result }, {
    headers: { "cache-control": "no-store" }
  });
}

function rpcError(id, code, message) {
  return Response.json({ jsonrpc: "2.0", id, error: { code, message } }, {
    headers: { "cache-control": "no-store" }
  });
}

async function callIpind(env, path, method = "GET", payload, token) {
  const origin = new URL(env.IPIND_API_ORIGIN);
  if (origin.protocol !== "https:" &&
      !(origin.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname))) {
    throw new Error("IPIND API origin must use HTTPS outside local development.");
  }
  const headers = new Headers({ accept: "application/json" });
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (env.CF_ACCESS_CLIENT_ID && env.CF_ACCESS_CLIENT_SECRET) {
    headers.set("CF-Access-Client-Id", env.CF_ACCESS_CLIENT_ID);
    headers.set("CF-Access-Client-Secret", env.CF_ACCESS_CLIENT_SECRET);
  }
  if (payload !== undefined) headers.set("content-type", "application/json");
  const response = await fetch(new URL(path, origin), {
    method,
    headers,
    body: payload === undefined ? undefined : JSON.stringify(payload),
    redirect: "error"
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = { detail: raw.slice(0, 2000) }; }
  if (!response.ok) throw new Error(`IPIND API returned HTTP ${response.status}: ${JSON.stringify(data).slice(0, 1500)}`);
  return data;
}

async function executeTool(name, args, env) {
  if (!env.IPIND_API_ORIGIN) throw new Error("IPIND_API_ORIGIN is not configured.");
  if (name === "ipind_health") {
    return await callIpind(env, "/health");
  }
  const token = args.access_token;
  if (typeof token !== "string" || token.length < 20 || token.length > 8192) {
    throw new Error("A valid short-lived IPIND access_token is required.");
  }
  if (name === "ipind_parse_query") {
    return await callIpind(env, "/nlp/parse", "POST", { query: args.query }, token);
  }
  if (name === "ipind_predict") {
    return await callIpind(env, "/predict", "POST", { smiles: args.smiles }, token);
  }
  if (name === "ipind_validate") {
    return await callIpind(env, "/validate", "POST", { smiles: args.smiles }, token);
  }
  if (name === "ipind_design") {
    const { access_token, ...body } = args;
    return await callIpind(env, "/design", "POST", body, token);
  }
  if (name === "ipind_job_status") {
    return await callIpind(env, `/jobs/${encodeURIComponent(args.job_id)}`, "GET", undefined, token);
  }
  throw new Error(`Unknown tool: ${name}`);
}

export async function handleMcp(request, env) {
  if (request.method !== "POST") {
    return new Response("MCP endpoint accepts POST requests.", {
      status: 405, headers: { allow: "POST", "cache-control": "no-store" }
    });
  }
  if (env.MCP_API_KEY) {
    const supplied = request.headers.get("authorization") || "";
    if (supplied !== `Bearer ${env.MCP_API_KEY}`) {
      return new Response("Unauthorized", { status: 401, headers: { "cache-control": "no-store" } });
    }
  } else if (env.NODE_ENV === "production") {
    return new Response("MCP_API_KEY must be configured before production use.", { status: 503 });
  }

  let message;
  try {
    const text = await request.text();
    if (text.length > 1_000_000) return new Response("Payload too large", { status: 413 });
    message = JSON.parse(text);
  } catch {
    return rpcError(null, -32700, "Parse error");
  }
  if (!message || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    return rpcError(message?.id ?? null, -32600, "Invalid Request");
  }
  const id = message.id ?? null;
  if (message.method === "notifications/initialized" || message.method.startsWith("notifications/")) {
    return new Response(null, { status: 202, headers: { "cache-control": "no-store" } });
  }
  if (message.method === "initialize") {
    return jsonRpc(id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "ipind-mcp", version: "1.0.0" },
      instructions: "IPIND MCP tools call the authenticated IPIND nanocarrier design API. Use short-lived IPIND JWTs with the least required permissions."
    });
  }
  if (message.method === "ping") return jsonRpc(id, {});
  if (message.method === "tools/list") {
    return jsonRpc(id, { tools: TOOLS });
  }
  if (message.method === "tools/call") {
    const name = message.params?.name;
    const args = message.params?.arguments ?? {};
    try {
      const result = await executeTool(name, args, env);
      return jsonRpc(id, {
        content: [{ type: "text", text: JSON.stringify(result) }],
        structuredContent: result,
        isError: false
      });
    } catch (error) {
      return jsonRpc(id, {
        content: [{ type: "text", text: error instanceof Error ? error.message : "Tool execution failed." }],
        isError: true
      });
    }
  }
  return rpcError(id, -32601, `Method not found: ${message.method}`);
}
