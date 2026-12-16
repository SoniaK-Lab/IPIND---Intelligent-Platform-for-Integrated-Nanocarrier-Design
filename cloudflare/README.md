# IPIND Dashboard and MCP Portal on Cloudflare Workers

This Worker serves the existing IPIND FastAPI dashboard, an informational MCP
Portal at `/portal`, and a Streamable HTTP MCP endpoint at `/mcp`.

## MCP capabilities

The MCP endpoint implements JSON-RPC 2.0 with protocol version
`2025-03-26`. It exposes these tools:

- `ipind_health` — API and model health.
- `ipind_parse_query` — parse a natural-language design request.
- `ipind_predict` — predict properties for SMILES structures.
- `ipind_validate` — validate up to 10 candidate structures.
- `ipind_design` — submit an asynchronous design job.
- `ipind_job_status` — retrieve a design job's status/result.

Every MCP request requires the `Authorization: Bearer <MCP_API_KEY>` header.
Tools that access protected IPIND functions also require a short-lived IPIND
JWT in their arguments. The IPIND API's existing role and permission checks
remain authoritative. Never place either token in source control or chat.

## Local development

Requirements: Node.js/npm and the IPIND API running on `127.0.0.1:8000`.

From the repository root:

```powershell
npx wrangler@latest dev --config cloudflare/wrangler.toml
```

Open the local URL printed by Wrangler (normally `http://localhost:8787`).
The dashboard is at `/`, and the MCP Portal is at `/portal`. For local MCP
testing, set a local `MCP_API_KEY` secret in Wrangler before sending requests.

## Deploying to Cloudflare

A deployed Worker cannot connect to `127.0.0.1` on your laptop. To use the
deployed dashboard with the API on this machine, create a Cloudflare Tunnel
to the API's loopback address and protect that hostname with a Cloudflare
Access self-hosted application. Keep the API bound to `127.0.0.1:8000`;
do not bind it to `0.0.0.0`.

Configure these Worker values in the Cloudflare dashboard:

- Variable `IPIND_API_ORIGIN`: the HTTPS origin of the Tunnel
  (for example `https://ipind-api.example.com`).
- Secret `MCP_API_KEY`: a long, random secret used by MCP clients.
- Secrets `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`: a
  Cloudflare Access service token authorized to reach the Tunnel.

Then deploy the Worker from the GitHub-connected Cloudflare Workers project.
Protect the Worker hostname itself with Cloudflare Access as well; the
service token is only for Worker-to-Tunnel traffic.

If you only want local use, do not deploy a public Worker.

## Security notes

- The Worker never stores application passwords, JWT signing keys, database
  keys, or TOTP secrets in browser code.
- The FastAPI application's existing login and role checks remain in force.
- MCP access is denied unless `MCP_API_KEY` is configured.
- The local API must remain bound to loopback. A public Worker hostname must
  be protected by Cloudflare Access; a Tunnel alone is not an access policy.
- Keep `IPIND_API_ORIGIN` HTTPS for deployed environments. The Worker
  rejects non-local HTTP origins.
