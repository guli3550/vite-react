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

### Render backend configuration

After generating the VAPID key pair, set these variables on the Render API service
(the private key and shared secret are server-only):

- `WEB_PUSH_INTERNAL_SECRET` — the same high-entropy value as the Cloudflare Worker secret.
- `WEB_PUSH_VAPID_PUBLIC_KEY` — uncompressed P-256 public key, base64url encoded.
- `WEB_PUSH_VAPID_PRIVATE_KEY` — raw 32-byte P-256 private key, base64url encoded.
- `WEB_PUSH_VAPID_SUBJECT` — contact URI, for example `mailto:support@gulii.uz`.
- `WEB_PUSH_GATEWAY_URL` — `https://guli-gateway.parizodabaxtiyorov.workers.dev`.

Generate a fresh key pair locally with Node.js (do not commit or share the private
key):

```bash
node -e "const c=require('crypto');const e=c.createECDH('prime256v1');e.generateKeys();console.log('WEB_PUSH_VAPID_PUBLIC_KEY='+e.getPublicKey().toString('base64url'));console.log('WEB_PUSH_VAPID_PRIVATE_KEY='+e.getPrivateKey().toString('base64url'))"
```

### Supabase setup

Run `supabase/web_push_migration.sql` once in the production Supabase SQL Editor.
The two tables have RLS enabled and no access for `anon` or `authenticated`;
only the backend service role can read or write subscription key material.

### Rollout order

1. Run the Supabase migration.
2. Configure the Render VAPID variables and shared internal secret.
3. Create both Cloudflare Queues and set the Worker secret.
4. Deploy the Render backend and Cloudflare Worker.
5. Open GULI MARKET in a customer browser, open the notification center, and
   explicitly enable push notifications.
6. Test an admin chat reply and an admin order/payment status change while the
   customer browser tab is closed.

Do not merge/deploy the Worker queue consumer before steps 1–3 are complete.


### Isolated Worker Previews

Worker Previews are intentionally isolated from Production:

- Production keeps the `guli-web-push` producer and its Queue consumer.
- Preview builds use only the dedicated `guli-web-push-preview` producer queue.
- Cloudflare does not support Queue consumers on Preview deployments, so Preview
  queue messages are not dispatched. Use Preview only for endpoint/auth/config
  smoke tests; do not treat a Preview enqueue as an end-to-end delivery test.
- Preview API proxying and scheduled backend warm-up are disabled in code to
  prevent a Preview URL from reading or writing the live Render API.
- Configure `WEB_PUSH_INTERNAL_SECRET` in the Cloudflare **Previews Base**
  runtime secrets before creating a Preview. Do not copy the secret into Git.

Create the isolated Preview queue once:

```bash
npx wrangler queues create guli-web-push-preview
```

Before switching an existing Workers Builds project to Worker Previews, verify
that the repository configuration contains the `[previews]` block and the
Preview queue exists. Cloudflare's one-time switch cannot be reversed. After
switching, branch builds use `npx wrangler preview`; Production continues to
use `npx wrangler deploy`.
