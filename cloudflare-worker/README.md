# GULI Cloudflare Gateway

This Worker is an optional fast edge gateway in front of the existing Render API. It does **not** replace the backend until the migration is verified.

## Local validation

From `cloudflare-worker/`:

```bash
npx wrangler deploy --dry-run
```

## First deployment

1. Open Cloudflare Dashboard → Workers & Pages → Create → Worker.
2. Deploy the `cloudflare-worker` directory using the Wrangler configuration in this folder, or connect the GitHub repository and select this Worker.
3. Keep `BACKEND_URL` as `https://guli-lingerie-api.onrender.com`.
4. Add `TELEGRAM_BOT_TOKEN` as a **Worker Secret**. Never put the token in GitHub.
5. Copy the resulting `https://<worker-name>.<account>.workers.dev` URL.

## Smoke tests before changing the frontend

```text
GET  /api/health
GET  /api/products?limit=20
GET  /api/products/<product_code>
POST /api/telegram/webhook (Telegram will call this after webhook configuration)
```

Expected gateway health response includes:

```json
{"success":true,"status":"online","gateway":"cloudflare","coldStart":false}
```

## Important migration rule

Do **not** change `VITE_API_URL`, Telegram Menu Button URL, webhook URL, or Supabase redirect URLs until the Worker URL has been independently tested. Keep the existing Vercel/Render production path as rollback during migration.

## Telegram webhook

The current Render runtime configures the webhook at `/api/telegram/webhook`. During migration, point Telegram to the Worker URL only after the Worker has the `TELEGRAM_BOT_TOKEN` secret and `/api/telegram/webhook` returns HTTP 200.

## Rollback

If the Worker fails, restore the existing frontend API URL and Telegram webhook URL to the Render endpoint. No database rollback is required.

## Browser Web Push delivery (new)

The existing `public/sw.js` now also handles the native `push` and
`notificationclick` events. Its existing image-cache behavior is preserved.

The gateway now has a private queue-producer endpoint:

`POST /_internal/web-push/enqueue`

It accepts only server-to-server requests authenticated with
`Authorization: Bearer <WEB_PUSH_INTERNAL_SECRET>`. The Worker validates the
payload and writes it to the `guli-web-push` Cloudflare Queue. The queue consumer
forwards jobs to the Render backend at
`/api/internal/web-push/dispatch`, retries non-2xx/network failures, and sends
exhausted jobs to `guli-web-push-dlq`.

### One-time Cloudflare setup

Run from `cloudflare-worker/` after authenticating Wrangler to the correct
Cloudflare account:

```bash
npx wrangler queues create guli-web-push
npx wrangler queues create guli-web-push-dlq
npx wrangler secret put WEB_PUSH_INTERNAL_SECRET
```

Use the same high-entropy secret for the Render backend environment variable
`WEB_PUSH_INTERNAL_SECRET`. Set `PUSH_DISPATCH_URL` only if the backend dispatch
endpoint is hosted at a non-default URL.

Do not deploy the queue consumer until the Render dispatch endpoint and Web Push
subscription storage/sender are deployed. The queue configuration references
those queue names and will not work until they exist in the Cloudflare account.

### Delivery contract

Queue messages have this shape:

```json
{
  "subscriberId": "verified-customer-id",
  "eventId": "unique-event-id",
  "notification": {
    "title": "GULI MARKET",
    "body": "Sizga yangi xabar keldi",
    "url": "/"
  }
}
```

The Render dispatch endpoint must resolve the subscriber's active browser
subscriptions, send the encrypted Web Push payload using VAPID, remove expired
subscriptions on HTTP 404/410, and be idempotent by `eventId`. Never accept
subscriber identity supplied by a browser without validating its existing GULI
customer session first.
