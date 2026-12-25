# Deploy

You need a Cloudflare account (the free plan is enough) and Node.js.

```sh
npx wrangler login
npx wrangler deploy
```

The Worker is served at `https://stack-viz.<your-subdomain>.workers.dev`.

For a custom domain, go to Workers → stack-viz → Settings → Domains & Routes in the Cloudflare dashboard.

Logs are enabled (`[observability]` in `wrangler.toml`). Errors appear in Workers Logs as `card_error` and `icon_error`.
