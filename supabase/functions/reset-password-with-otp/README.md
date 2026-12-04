# reset-password-with-otp

Changes a password after the Edge Function independently claims a valid reset OTP from `public.password_resets`. The function uses Supabase Auth Admin API with the server-side `SUPABASE_SERVICE_ROLE_KEY`; that key must never be placed in Flutter or browser code.

The Supabase config explicitly enables JWT verification for this function. Deploy without a `--no-verify-jwt` override:

```bash
supabase functions deploy reset-password-with-otp
```

Do not pass `--no-verify-jwt`. The Flutter client invokes this function with its Supabase client credentials. The function then calls the `service_role`-only `claim_password_reset_otp` RPC, which locks, validates, and consumes the OTP in one database transaction before returning the user ID. Only after that succeeds does the function call `auth.admin.updateUserById`.

The database claim requires a recorded successful mail-function response and consumes the OTP atomically. Pending delivery responses are not counted as failed OTP attempts; recorded delivery failures make the code unusable. The database claim and Auth Admin request cannot share one transaction. If the Auth Admin update fails after the OTP is claimed, the function returns an error and the user must request a new code. It never reports success unless Auth confirms the password update.

The email request response is intentionally generic to prevent account enumeration. A successful response means the email request was accepted for asynchronous delivery, not that the provider delivered it; see the mail function README for delivery diagnostics.
