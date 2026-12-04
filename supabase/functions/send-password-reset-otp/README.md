# send-password-reset-otp

Sends the 6-digit password reset OTP by email (via [Resend](https://resend.com)).

## Deploy

From the project root (with [Supabase CLI](https://supabase.com/docs/guides/cli) installed and linked):

```bash
supabase secrets set RESEND_API_KEY=re_xxxxxxxx
supabase secrets set INTERNAL_OTP_MAIL_SECRET=your-long-random-string
supabase secrets set OTP_FROM_EMAIL="Your App <noreply@your-verified-domain.com>"
supabase functions deploy send-password-reset-otp
```

The Supabase config explicitly disables JWT verification only for this internal sender. It is called by `pg_net`, and every request must provide the matching `x-internal-secret`; keep `INTERNAL_OTP_MAIL_SECRET` and the Vault value `otp_mail_internal_secret` identical and private. The password-reset client must never call this mail function directly. The database separately pins the Vault URL to the exact expected project host and function path before including this secret.

Set `OTP_FROM_EMAIL` to a sender verified with Resend. The function returns an error when that value or `RESEND_API_KEY` is missing. Do not treat a successful `request_password_reset_otp` RPC as delivery confirmation: `pg_net` queues the call asynchronously. The RPC records its `delivery_request_id` in `password_resets`; verification/reset waits for the corresponding HTTP 200, and a recorded failure makes the code unusable. Inspect `net._http_response` using that ID and the Edge Function logs to troubleshoot provider failures. Logs do not include the OTP or recipient address.

## Troubleshooting: email still contains a “click this link” reset

That message is from **Supabase Auth**, not this function. Common causes:

- Vault secret **`otp_mail_edge_url`** points at an **Auth** URL (e.g. `/auth/v1/...`) instead of **`.../functions/v1/send-password-reset-otp`**.
- Something still calls **`resetPasswordForEmail`** when requesting a custom OTP (the recovery-link flow remains available separately).

Re-check the Vault URL and re-run the `request_password_reset_otp` function from `supabase_schema.sql` so the URL validation runs.

## Test

Only use a test recipient and a short-lived test secret.

```bash
curl -X POST "$SUPABASE_URL/functions/v1/send-password-reset-otp" \
  -H "Content-Type: application/json" \
  -H "x-internal-secret: YOUR_INTERNAL_OTP_MAIL_SECRET" \
  -d '{"email":"you@example.com","otp":"123456"}'
```
