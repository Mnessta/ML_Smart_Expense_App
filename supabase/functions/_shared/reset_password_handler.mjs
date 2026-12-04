const INVALID_CODE_MESSAGE = 'Invalid or expired reset code.';
const UPDATE_FAILURE_MESSAGE =
  'The password could not be updated. Request a new reset code and try again.';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function createResetPasswordHandler({ supabase, logger = console }) {
  return async function handleResetPassword(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ success: false, message: 'Method not allowed.' }, 405);
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return jsonResponse({ success: false, message: 'Invalid request.' }, 400);
    }

    const email = typeof payload?.email === 'string'
      ? payload.email.trim().toLowerCase()
      : '';
    const otp = typeof payload?.otp === 'string' ? payload.otp.trim() : '';
    const newPassword = typeof payload?.newPassword === 'string'
      ? payload.newPassword
      : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(otp)) {
      return jsonResponse({ success: false, message: INVALID_CODE_MESSAGE }, 400);
    }

    if (newPassword.length < 12 || newPassword.trim().length === 0) {
      return jsonResponse({
        success: false,
        message: 'Password must be at least 12 characters.',
      }, 400);
    }

    let userId;
    try {
      const { data, error } = await supabase.rpc('claim_password_reset_otp', {
        p_email: email,
        p_otp: otp,
      });
      if (error) {
        logger.error('Password reset OTP claim failed', {
          code: typeof error.code === 'string' ? error.code : 'unknown',
        });
        return jsonResponse({
          success: false,
          message: 'Password reset is temporarily unavailable. Please try again.',
        }, 503);
      }
      userId = data;
    } catch {
      logger.error('Password reset OTP claim request failed');
      return jsonResponse({
        success: false,
        message: 'Password reset is temporarily unavailable. Please try again.',
      }, 503);
    }

    if (typeof userId !== 'string' || userId.length === 0) {
      return jsonResponse({ success: false, message: INVALID_CODE_MESSAGE }, 400);
    }

    try {
      const { data, error } = await supabase.auth.admin.updateUserById(
        userId,
        { password: newPassword },
      );
      if (error || data?.user?.id !== userId) {
        logger.error('Supabase Auth password update failed', {
          code: typeof error?.code === 'string' ? error.code : 'unknown',
        });
        return jsonResponse({
          success: false,
          message: UPDATE_FAILURE_MESSAGE,
        }, 502);
      }
    } catch {
      logger.error('Supabase Auth password update request failed');
      return jsonResponse({
        success: false,
        message: UPDATE_FAILURE_MESSAGE,
      }, 502);
    }

    return jsonResponse({ success: true });
  };
}
