# IPIND dashboard on Cloudflare Workers

This Worker is a same-origin reverse proxy for the existing IPIND FastAPI
dashboard. It keeps the current dashboard UI and forwards API requests to the
Python service, so browser code does not need a separately exposed API URL.

## Local development (API remains on this laptop)

Requirements: Node.js/npm and a Cloudflare account for Wrangler.

From the repository root, in a second terminal while the IPIND API is running
on `127.0.0.1:8000`:

```powershell
npm create cloudflare@latest -- --help
npx wrangler dev --config cloudflare/wrangler.toml
```

Open the local URL printed by Wrangler (normally http://localhost:8787).
The Worker forwards the dashboard and API calls to the local FastAPI server.

If Wrangler is not installed, install it with:

```powershell
npm install --save-dev wrangler
```

## Deploying to Cloudflare

A deployed Worker cannot connect to `127.0.0.1` on your laptop. To use the
deployed dashboard with the API on this machine, first create a Cloudflare
Tunnel to the API's loopback address and protect that hostname with a
Cloudflare Access self-hosted application. Keep the API bound to
`127.0.0.1:8000`; do not bind it to `0.0.0.0`.

Then, from the repository root:

```powershell
npx wrangler secret put IPIND_API_ORIGIN --config cloudflare/wrangler.toml
npx wrangler secret put CF_ACCESS_CLIENT_ID --config cloudflare/wrangler.toml
npx wrangler secret put CF_ACCESS_CLIENT_SECRET --config cloudflare/wrangler.toml
npx wrangler deploy --config cloudflare/wrangler.toml
```

When prompted, enter the HTTPS origin of the Tunnel (for example,
`https://ipind-api.example.com`) and the Cloudflare Access service-token
credentials. Do not put these values in source control or paste them into
chat. Configure Cloudflare Access to protect the Worker hostname for your
own identity as well; the service token is only for Worker-to-Tunnel traffic.

If you only want local use, stop after the Local development section and do
not deploy a public Worker.

## Security notes

- The Worker never stores application passwords, JWT signing keys, database
  keys, or TOTP secrets in browser code.
- The FastAPI application's existing login and role checks remain in force.
- The local API must remain bound to loopback. A public Worker hostname must
  be protected by Cloudflare Access; a Tunnel alone is not an access policy.
- Keep `IPIND_API_ORIGIN` HTTPS for deployed environments. The Worker rejects
  non-local HTTP origins.
