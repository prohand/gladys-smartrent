import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SmartRentApi, SmartRentApiError, SmartRentAuthError } from '../src/smartrent/api.js';
import { CREDENTIALS, createFakeSmartRent } from './helpers.js';

test('login stores the session and lists the devices of every hub', async () => {
  const cloud = createFakeSmartRent();
  const saved = [];
  const api = new SmartRentApi({ fetch: cloud.fetch, onTokens: (tokens) => saved.push(tokens) });
  const tokens = await api.login(CREDENTIALS.email, CREDENTIALS.password);
  assert.equal(tokens.access_token, 'access-1');
  assert.equal(saved.length, 1, 'the new session is handed over to be stored');

  const { hubs, devices } = await api.listDevices();
  assert.equal(hubs.length, 1);
  assert.equal(devices.length, 7);
  assert.equal(devices[0].hub_id, 9001);
  const hubsCall = cloud.calls.find((call) => call.path === '/api/v2/hubs');
  assert.equal(hubsCall.headers.authorization, 'Bearer access-1');
});

test('a wrong password is an authentication error', async () => {
  const cloud = createFakeSmartRent();
  const api = new SmartRentApi({ fetch: cloud.fetch });
  await assert.rejects(api.login(CREDENTIALS.email, 'wrong'), (err) => {
    assert.ok(err instanceof SmartRentAuthError);
    assert.equal(err.code, 'invalid_credentials');
    return true;
  });
});

test('a two-factor account answers a challenge, completed with the code', async () => {
  const cloud = createFakeSmartRent({ tfa: true });
  const api = new SmartRentApi({ fetch: cloud.fetch });
  const challenge = await api.login(CREDENTIALS.email, CREDENTIALS.password);
  assert.ok(challenge.tfaApiToken, 'a challenge, no session yet');
  assert.equal(api.accessToken, null);

  await assert.rejects(api.submitTfaCode(challenge.tfaApiToken, '000000'), {
    code: 'tfa_invalid',
  });
  const second = await api.login(CREDENTIALS.email, CREDENTIALS.password);
  const tokens = await api.submitTfaCode(second.tfaApiToken, cloud.state.tfaCode);
  assert.ok(tokens.access_token, 'the session is open');
  const tfaCall = cloud.calls.at(-1);
  assert.deepEqual(tfaCall.body, { tfa_api_token: second.tfaApiToken, token: '123456' });
});

test('an expired access token is refreshed with the refresh token', async () => {
  const cloud = createFakeSmartRent();
  let now = Date.now();
  const api = new SmartRentApi({ fetch: cloud.fetch, now: () => now });
  await api.login(CREDENTIALS.email, CREDENTIALS.password);
  now += 2 * 3600 * 1000;
  await api.listHubs();
  const refreshCall = cloud.calls.find((call) => call.path === '/api/v2/tokens');
  assert.equal(refreshCall.headers['authorization-x-refresh'], 'refresh-1');
  assert.equal(api.accessToken, 'access-2');
});

test('a revoked access token is refreshed once and the request retried', async () => {
  const cloud = createFakeSmartRent();
  const api = new SmartRentApi({ fetch: cloud.fetch });
  await api.login(CREDENTIALS.email, CREDENTIALS.password);
  cloud.state.validAccess.clear();
  const hubs = await api.listHubs();
  assert.equal(hubs.length, 1);
  assert.equal(api.accessToken, 'access-2');
});

test('a refused refresh token drops the session', async () => {
  const cloud = createFakeSmartRent();
  const api = new SmartRentApi({ fetch: cloud.fetch });
  api.setTokens({ access_token: 'old', refresh_token: 'revoked', expires: 0 });
  await assert.rejects(api.listHubs(), { code: 'invalid_credentials' });
  assert.equal(api.tokens, null);
});

test('a server error is not mistaken for a wrong password', async () => {
  const api = new SmartRentApi({
    fetch: async () => ({ status: 503, ok: false, json: async () => ({}) }),
  });
  await assert.rejects(api.login(CREDENTIALS.email, CREDENTIALS.password), (err) => {
    assert.ok(err instanceof SmartRentApiError);
    assert.equal(err.status, 503);
    return true;
  });
});

test('lists wrapped in data are read too', async () => {
  const responses = {
    '/api/v2/hubs': { data: [{ id: 1 }] },
    '/api/v2/hubs/1/devices': { records: [{ id: 5, type: 'thermostat' }] },
  };
  const api = new SmartRentApi({
    fetch: async (url) => ({
      status: 200,
      ok: true,
      json: async () => responses[new URL(url).pathname],
    }),
  });
  api.setTokens({ access_token: 'a', refresh_token: 'r', expires: Date.now() / 1000 + 3600 });
  const { devices } = await api.listDevices();
  assert.deepEqual(devices, [{ id: 5, type: 'thermostat', hub_id: 1 }]);
});

test('every request has a deadline, a body cut by it is not an empty answer', async () => {
  let signal;
  const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
  const api = new SmartRentApi({
    fetch: async (_url, options) => {
      signal = options.signal;
      return { status: 200, ok: true, json: () => Promise.reject(timeout) };
    },
  });
  await assert.rejects(api.login(CREDENTIALS.email, CREDENTIALS.password), {
    name: 'TimeoutError',
  });
  assert.ok(signal instanceof AbortSignal);
});
