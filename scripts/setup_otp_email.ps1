# Configure the OTP email Edge Function and write Vault SQL to an ignored local file.
# Run from the repository root: pwsh -File scripts/setup_otp_email.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$envFile = Join-Path $root '.env'
if (-not (Test-Path -LiteralPath $envFile)) {
  throw '.env not found. Copy .env.example to .env first.'
}

$projectUrl = $null
foreach ($line in Get-Content -LiteralPath $envFile) {
  if ($line -match '^\s*SUPABASE_URL\s*=\s*(.+)\s*$') {
    $projectUrl = $Matches[1].Trim().Trim('"')
    break
  }
}
if ([string]::IsNullOrWhiteSpace($projectUrl)) {
  throw 'SUPABASE_URL not found in .env.'
}

$resendApiKeySecure = Read-Host -Prompt 'Resend API key' -AsSecureString
if ($resendApiKeySecure.Length -eq 0) {
  throw 'Resend API key cannot be empty.'
}
$resendApiKeyPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($resendApiKeySecure)
try {
  $resendApiKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($resendApiKeyPointer)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($resendApiKeyPointer)
}

$otpFromEmail = Read-Host -Prompt 'Sender email (for example: ML Smart Expense <noreply@your-domain.com>)'
if ([string]::IsNullOrWhiteSpace($otpFromEmail)) {
  $otpFromEmail = 'ML Smart Expense <onboarding@resend.dev>'
}
if ($otpFromEmail -match '[\r\n]') {
  throw 'Sender email must be a single line.'
}

$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$randomBytes = New-Object 'System.Byte[]' 32
try {
  $rng.GetBytes($randomBytes)
} finally {
  $rng.Dispose()
}
$internalSecret = ([System.BitConverter]::ToString($randomBytes) -replace '-', '').ToLowerInvariant()
[Array]::Clear($randomBytes, 0, $randomBytes.Length)

$outDir = Join-Path $PSScriptRoot '_generated'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$edgeSecretsFile = Join-Path $outDir ('edge-secrets-{0}.env' -f [guid]::NewGuid().ToString('N'))
$edgeSecrets = @(
  "RESEND_API_KEY=$resendApiKey"
  "OTP_FROM_EMAIL=$otpFromEmail"
  "INTERNAL_OTP_MAIL_SECRET=$internalSecret"
) -join [Environment]::NewLine

try {
  Write-Host 'Deploying send-password-reset-otp...' -ForegroundColor Cyan
  & supabase functions deploy send-password-reset-otp
  if ($LASTEXITCODE -ne 0) {
    throw 'Supabase CLI could not deploy send-password-reset-otp.'
  }

  Set-Content -LiteralPath $edgeSecretsFile -Value $edgeSecrets -Encoding ascii
  & supabase secrets set --env-file $edgeSecretsFile
  if ($LASTEXITCODE -ne 0) {
    throw 'Supabase CLI could not set the Edge Function secrets.'
  }
} finally {
  if (Test-Path -LiteralPath $edgeSecretsFile) {
    Remove-Item -LiteralPath $edgeSecretsFile -Force
  }
}

$escapedProjectUrl = $projectUrl.TrimEnd('/').Replace("'", "''")
$vaultSqlPath = Join-Path $outDir 'otp_mail_vault_setup.sql'
$vaultSql = @(
  'create extension if not exists pg_net;'
  ''
  'select vault.create_secret('
  "  '$escapedProjectUrl/functions/v1/send-password-reset-otp',"
  "  'otp_mail_edge_url'"
  ');'
  ''
  'select vault.create_secret('
  "  '$internalSecret',"
  "  'otp_mail_internal_secret'"
  ');'
) -join [Environment]::NewLine
Set-Content -LiteralPath $vaultSqlPath -Value $vaultSql -Encoding utf8

Write-Host 'Sensitive Vault SQL was written to the ignored scripts/_generated directory.' -ForegroundColor Yellow
Write-Host "Apply $vaultSqlPath in the SQL Editor, then delete it. Do not share or commit it." -ForegroundColor Yellow
Write-Host 'Use the reviewed request_password_reset_otp definition from supabase_schema.sql or supabase/admin_setup.sql.' -ForegroundColor White

$resendApiKey = $null
$internalSecret = $null
$edgeSecrets = $null
$vaultSql = $null
