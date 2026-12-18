import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectionFingerprint, normalizeConfig, DEFAULT_CONFIG } from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
});

test('normalizeConfig trims the e-mail and removes the spaces of the code', () => {
  const config = normalizeConfig({ email: ' me@example.com ', tfa_code: '123 456' });
  assert.equal(config.email, 'me@example.com');
  assert.equal(config.tfa_code, '123456');
});

test('normalizeConfig coerces and bounds the refresh interval', () => {
  assert.equal(normalizeConfig({ poll_frequency: '600' }).poll_frequency, 600);
  assert.equal(normalizeConfig({ poll_frequency: 5 }).poll_frequency, 60);
  assert.equal(normalizeConfig({ poll_frequency: 99999 }).poll_frequency, 3600);
  assert.equal(
    normalizeConfig({ poll_frequency: 'abc' }).poll_frequency,
    DEFAULT_CONFIG.poll_frequency,
  );
});

test('normalizeConfig keeps the stored session keys', () => {
  const config = normalizeConfig({ refresh_token: 'r', token_email: 'me@example.com' });
  assert.equal(config.refresh_token, 'r');
  assert.equal(config.token_email, 'me@example.com');
});

test('the connection fingerprint ignores the stored session', () => {
  const base = normalizeConfig({ email: 'me@example.com', password: 'p' });
  const withTokens = normalizeConfig({ ...base, access_token: 'a', refresh_token: 'r' });
  assert.equal(connectionFingerprint(base), connectionFingerprint(withTokens));
  assert.notEqual(
    connectionFingerprint(base),
    connectionFingerprint(normalizeConfig({ ...base, password: 'q' })),
  );
});
