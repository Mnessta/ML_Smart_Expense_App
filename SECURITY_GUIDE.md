# 🔒 Data Protection & Security Guide

This guide covers all security measures to protect your app's data.

## ✅ Already Implemented

### 1. **Supabase Row Level Security (RLS)**
- ✅ Enabled on financial tables (`expenses`, `budgets`, `finance`)
- ✅ Users can only access their own data
- ✅ Policies enforce user isolation at database level
- **Status**: The schema now scopes `expenses`, `budgets`, and `finance` to the authenticated owner. Existing projects must apply `supabase/admin_setup.sql` after taking a backup.

### 2. **Authentication**
- ✅ Supabase handles password hashing (bcrypt)
- ✅ Secure token-based authentication
- ✅ OAuth support (Google Sign-in)
- ✅ Password reset functionality

### 3. **Network Security**
- ✅ HTTPS for all Supabase communications
- ✅ Encrypted data in transit

### 4. **Input Validation**
- ✅ Password-reset forms and the custom reset RPC require at least 12 characters
- ✅ Email format validation
- ✅ Basic input sanitization

---

## Verified Security Hardening

- Finance RLS is owner-scoped for reads, inserts, updates, and deletes. Existing finance records with `NULL` owners are preserved and are not assigned to a user automatically; admins can inspect them for a separately verified reconciliation.
- The finance table uses `(user_id, id)` uniqueness for owned rows so each user can retain the app's `id = 1` convention. The Flutter restore query filters by both the row id and the authenticated user id.
- `password_resets` has RLS enabled, a deny-all policy, and no direct table grants to application roles; reset access is limited to the explicit RPC grants.
- OTP reset requests return the same response for registered and unregistered addresses. The database uses cryptographically generated codes, permits at most three requests per email per hour, and locks a code after five incorrect attempts. Expired and invalid codes return a uniform response. This throttle is email-keyed; it does not provide source-IP rate limiting. Configure additional source-IP throttling at a trusted API gateway or WAF. Do not derive IP buckets from caller-supplied forwarding headers in the direct database RPC.
- The Vault mail URL is checked against the exact expected HTTPS project host and function path before the internal secret is sent. OTP verification and final reset are gated on a successful `pg_net` HTTP response; failed delivery responses invalidate the code when checked, and pending deliveries do not consume OTP attempts.
- Reset passwords require 12 characters in both the Flutter flow and the custom reset RPC. Set the Supabase Auth password minimum to 12 in the project dashboard to enforce the same requirement on native Auth recovery endpoints.
- Expense values, budget limits, and finance numeric finiteness have database checks. Existing rows are preserved when the migration adds `NOT VALID` constraints; review legacy values before validating the checks.
- Admin CSV exports prefix spreadsheet formula-like values to prevent formula injection.

Before applying `supabase/admin_setup.sql` to an existing project, take a database backup/export and inspect finance rows without an owner. Never infer ownership from the singleton `id = 1`.

## 🛡️ Recommended Security Enhancements

### 1. **Local Database Encryption** ⭐ HIGH PRIORITY

**Why**: SQLite databases are stored in plain text on device. If device is compromised, data is readable.

**Solution**: Use `sqflite_sqlcipher` for encrypted SQLite databases.

```yaml
# Add to pubspec.yaml
dependencies:
  sqflite_sqlcipher: ^2.2.0  # Encrypted SQLite
```

**Implementation**: See `lib/services/secure_db_service.dart` (to be created)

---

### 2. **Secure Storage for Sensitive Data** ⭐ HIGH PRIORITY

**Why**: `SharedPreferences` stores data in plain text. Sensitive info like auth tokens should be encrypted.

**Solution**: Use `flutter_secure_storage` for sensitive data.

```yaml
# Add to pubspec.yaml
dependencies:
  flutter_secure_storage: ^9.0.0
```

**What to store securely**:
- Auth tokens
- User session data
- API keys (if any)
- Biometric authentication keys

**What's OK in SharedPreferences**:
- Theme preferences
- App settings
- Non-sensitive user preferences

---

### 3. **API Key Protection**

**Current Status**: Your Supabase anon key is in code (acceptable for anon keys)

**Best Practices**:
- ✅ Anon key is safe to expose (it's public by design)
- ⚠️ Never commit service_role key to code
- ✅ Use environment variables for different environments (dev/prod)
- ✅ Consider using Flutter's `--dart-define` for build-time secrets

**For Production**:
```bash
flutter build apk --dart-define=SUPABASE_URL=... --dart-define=SUPABASE_KEY=...
```

---

### 4. **Input Sanitization & Validation**

**Already Implemented**:
- ✅ Password validation
- ✅ Email validation

**Additional Recommendations**:
- ✅ Sanitize all user inputs before database insertion
- ✅ Validate data types and ranges
- ✅ Prevent SQL injection (Supabase handles this)
- ✅ Rate limiting on authentication endpoints

---

### 5. **App-Level Security**

#### Android
- ✅ Enable ProGuard/R8 for code obfuscation
- ✅ Use Android App Bundle (AAB) instead of APK
- ✅ Enable backup restrictions for sensitive data

#### iOS
- ✅ Enable App Transport Security (ATS)
- ✅ Use Keychain for sensitive data
- ✅ Enable code signing

---

### 6. **Additional Security Measures**

#### A. **Certificate Pinning** (Optional)
Prevents man-in-the-middle attacks by pinning Supabase certificates.

**Package**: `certificate_pinning` or custom implementation

#### B. **Biometric Authentication**
Add fingerprint/Face ID for app access.

**Package**: `local_auth`

#### C. **Session Management**
- ✅ Automatic token refresh (Supabase handles this)
- ✅ Secure logout (clear all local data)
- ✅ Session timeout (optional)

#### D. **Data Backup Security**
- ✅ Encrypt backups before upload
- ✅ Use secure backup storage
- ✅ Verify backup integrity

---

## 🔐 Security Checklist

### Cloud (Supabase)
- [x] Row Level Security (RLS) enabled
- [x] RLS policies configured correctly
- [x] Strong database password set
- [x] API keys properly managed
- [ ] Enable 2FA for Supabase dashboard (recommended)
- [ ] Set up database backups
- [ ] Review and audit RLS policies regularly

### Local Storage
- [ ] Implement database encryption (sqflite_sqlcipher)
- [ ] Use flutter_secure_storage for sensitive data
- [ ] Remove sensitive data from SharedPreferences
- [ ] Implement secure logout (wipe sensitive data)

### Authentication
- [x] Password-reset validation (12-character minimum)
- [ ] Set Supabase Auth minimum password length to 12 in the project dashboard
- [ ] Add password strength requirements (optional)
- [x] Secure password reset flow
- [ ] Add 2FA/MFA (optional, advanced)
- [ ] Implement session timeout (optional)

### Network
- [x] HTTPS enforced (Supabase default)
- [ ] Certificate pinning (optional, advanced)
- [x] Input validation on all forms
- [x] Per-email throttling for custom OTP requests
- [ ] Configure source-IP rate limiting for public API endpoints at a trusted gateway/WAF

### Code Security
- [ ] Enable ProGuard/R8 (Android)
- [ ] Code obfuscation
- [ ] Remove debug logging in production
- [ ] Secure API key handling
- [ ] Regular dependency updates

---

## 🚨 Security Best Practices

### DO ✅
- ✅ Always use HTTPS
- ✅ Validate and sanitize all user inputs
- ✅ Use parameterized queries (Supabase does this)
- ✅ Store sensitive data in secure storage
- ✅ Encrypt local databases
- ✅ Keep dependencies updated
- ✅ Use strong passwords
- ✅ Enable RLS on all tables
- ✅ Log security events (without sensitive data)

### DON'T ❌
- ❌ Store passwords in plain text
- ❌ Commit API keys to version control (except anon keys)
- ❌ Trust client-side validation alone
- ❌ Expose service_role keys
- ❌ Log sensitive data (passwords, tokens)
- ❌ Use weak encryption
- ❌ Skip input validation
- ❌ Store sensitive data in SharedPreferences

---

## 📦 Recommended Packages

```yaml
dependencies:
  # Secure storage
  flutter_secure_storage: ^9.0.0
  
  # Encrypted database
  sqflite_sqlcipher: ^2.2.0
  
  # Biometric auth (optional)
  local_auth: ^2.2.0
  
  # Certificate pinning (optional, advanced)
  # certificate_pinning: ^2.0.0
```

---

## 🔍 Security Audit Steps

1. **Review Supabase Dashboard**
   - Check RLS policies
   - Review API usage
   - Check for exposed service_role keys

2. **Code Review**
   - Search for hardcoded secrets
   - Review authentication flows
   - Check input validation

3. **Dependency Audit**
   ```bash
   flutter pub outdated
   flutter pub audit  # if available
   ```

4. **Penetration Testing**
   - Test authentication bypass attempts
   - Test SQL injection (should fail with Supabase)
   - Test unauthorized data access

---

## 📚 Additional Resources

- [Supabase Security Best Practices](https://supabase.com/docs/guides/platform/security)
- [OWASP Mobile Top 10](https://owasp.org/www-project-mobile-top-10/)
- [Flutter Security](https://docs.flutter.dev/security)

---

## 🆘 If You Suspect a Security Breach

1. **Immediately**:
   - Rotate all API keys
   - Force password reset for affected users
   - Review access logs

2. **Investigate**:
   - Check Supabase dashboard logs
   - Review recent database changes
   - Audit user accounts

3. **Notify**:
   - Inform affected users
   - Document the incident
   - Implement additional security measures

---

**Last Updated**: 2024
**Security Level**: Basic → Enhanced (with recommended improvements)













