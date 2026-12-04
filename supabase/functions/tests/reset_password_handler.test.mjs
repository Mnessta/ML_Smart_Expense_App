import assert from 'node:assert/strict';
import test from 'node:test';
import { createResetPasswordHandler } from '../_shared/reset_password_handler.mjs';
import { isAuthorizedInternalRequest } from '../_shared/otp_security.mjs';

function makeRequest(body, method = 'POST') {
  return new Request('https://edge.example.test/reset-password-with-otp', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });
}

function makeSupabase({ claimData, claimError, updateError, updateUser } = {}) {
  const calls = { rpc: [], updates: [] };
  const supabase = {
    rpc: async (...args) => {
      calls.rpc.push(args);
      return { data: claimData ?? null, error: claimError ?? null };
    },
    auth: {
      admin: {
        updateUserById: async (...args) => {
          calls.updates.push(args);
          return {
            data: { user: updateUser ?? { id: args[0] } },
            error: updateError ?? null,
          };
        },
      },
    },
  };
  return { supabase, calls };
}

const validPayload = {
  email: ' person@example.com ',
  otp: '123456',
  newPassword: 'a-new-password-123',
};

test('claims the OTP before using Supabase Auth Admin API', async () => {
  const userId = 'e013e474-5976-4f4f-9f7a-f45841bb1c4d';
  const { supabase, calls } = makeSupabase({ claimData: userId });
  const handler = createResetPasswordHandler({ supabase, logger: { error() {} } });

  const response = await handler(makeRequest(validPayload));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true });
  assert.deepEqual(calls.rpc, [[
    'claim_password_reset_otp',
    { p_email: 'person@example.com', p_otp: '123456' },
  ]]);
  assert.deepEqual(calls.updates, [[userId, { password: validPayload.newPassword }]]);
});

test('rejects invalid OTP without changing the password', async () => {
  const { supabase, calls } = makeSupabase();
  const handler = createResetPasswordHandler({ supabase, logger: { error() {} } });

  const response = await handler(makeRequest(validPayload));
  assert.equal(response.status, 400);
  assert.deepEqual(calls.updates, []);
});

test('fails closed when the database claim fails', async () => {
  const { supabase, calls } = makeSupabase({
    claimError: { code: 'XX000' },
  });
  const handler = createResetPasswordHandler({ supabase, logger: { error() {} } });

  const response = await handler(makeRequest(validPayload));
  assert.equal(response.status, 503);
  assert.deepEqual(calls.updates, []);
});

test('reports Auth Admin failures and does not claim success', async () => {
  const { supabase } = makeSupabase({
    claimData: 'e013e474-5976-4f4f-9f7a-f45841bb1c4d',
    updateError: { code: 'auth_error' },
  });
  const handler = createResetPasswordHandler({ supabase, logger: { error() {} } });

  const response = await handler(makeRequest(validPayload));
  assert.equal(response.status, 502);
  assert.equal((await response.json()).success, false);
});

test('rejects short passwords before claiming the OTP', async () => {
  const { supabase, calls } = makeSupabase();
  const handler = createResetPasswordHandler({ supabase, logger: { error() {} } });

  const response = await handler(makeRequest({ ...validPayload, newPassword: 'short' }));
  assert.equal(response.status, 400);
  assert.deepEqual(calls.rpc, []);
});

test('rejects malformed email and OTP before claiming the code', async () => {
  const { supabase, calls } = makeSupabase();
  const handler = createResetPasswordHandler({ supabase, logger: { error() {} } });

  const response = await handler(makeRequest({
    ...validPayload,
    email: 'not-an-email',
    otp: '12345x',
  }));
  assert.equal(response.status, 400);
  assert.deepEqual(calls.rpc, []);
});

test('returns failure when the OTP claim request throws', async () => {
  const { supabase, calls } = makeSupabase();
  supabase.rpc = async () => {
    throw new Error('database connection failure');
  };
  const handler = createResetPasswordHandler({ supabase, logger: { error() {} } });

  const response = await handler(makeRequest(validPayload));
  assert.equal(response.status, 503);
  assert.deepEqual(calls.updates, []);
});

test('returns failure when the Auth Admin request throws', async () => {
  const { supabase } = makeSupabase({
    claimData: 'e013e474-5976-4f4f-9f7a-f45841bb1c4d',
  });
  supabase.auth.admin.updateUserById = async () => {
    throw new Error('Auth service unavailable');
  };
  const handler = createResetPasswordHandler({ supabase, logger: { error() {} } });

  const response = await handler(makeRequest(validPayload));
  assert.equal(response.status, 502);
  assert.equal((await response.json()).success, false);
});

test('requires Auth Admin to confirm the same user was updated', async () => {
  const { supabase } = makeSupabase({
    claimData: 'e013e474-5976-4f4f-9f7a-f45841bb1c4d',
    updateUser: { id: 'a-different-user' },
  });
  const handler = createResetPasswordHandler({ supabase, logger: { error() {} } });

  const response = await handler(makeRequest(validPayload));
  assert.equal(response.status, 502);
  assert.equal((await response.json()).success, false);
});

test('validates the internal mail-function secret', () => {
  assert.equal(isAuthorizedInternalRequest('secret-value', 'secret-value'), true);
  assert.equal(isAuthorizedInternalRequest('secret-value', 'wrong-value'), false);
  assert.equal(isAuthorizedInternalRequest(undefined, 'secret-value'), false);
  assert.equal(isAuthorizedInternalRequest('secret-value', 'secret'), false);
});
