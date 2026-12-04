import { createClient } from 'jsr:@supabase/supabase-js@2';
import { createResetPasswordHandler } from '../_shared/reset_password_handler.mjs';

const supabaseUrl = Deno.env.get('SUPABASE_URL');
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error('Supabase server credentials are not configured.');
}

const adminClient = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

Deno.serve(createResetPasswordHandler({ supabase: adminClient }));
