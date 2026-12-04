# Retired: this generator emitted an insecure legacy OTP RPC.
# Use scripts/setup_otp_email.ps1 for the current secret setup workflow.

$ErrorActionPreference = "Stop"
Write-Error "This generator is retired. Apply only the reviewed OTP SQL in supabase_schema.sql or supabase/admin_setup.sql."
