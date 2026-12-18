// -----------------------------------------------------------------------------
// Integration configuration.
//
// The configuration is filled in by the user in Gladys, from the `config_schema`
// declared in `gladys-assistant-integration.json`. The SDK fetches it for you
// (`gladys.getConfig()`) and notifies you of every change through
// `gladys.onConfigUpdated()`.
//
// Besides the form fields, the integration stores the SmartRent session tokens
// as config keys OUTSIDE the config_schema (never shown in the UI): a refresh
// token survives a restart, so an account protected by two-factor
// authentication does not need a new code every time the container starts.
// -----------------------------------------------------------------------------

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest.
export const DEFAULT_CONFIG = {
  email: '',
  password: '',
  tfa_code: '',
  // Seconds between two full refreshes through the REST API. The real-time
  // socket carries most changes; the refresh catches what it does not carry
  // (online status, battery level) and what it missed while down.
  poll_frequency: 300,
};

export const MIN_POLL_FREQUENCY = 60;
export const MAX_POLL_FREQUENCY = 3600;

// Internal keys (not in config_schema), written by the integration itself.
export const TOKEN_KEYS = ['access_token', 'refresh_token', 'token_expires', 'token_email'];

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const pollFrequency = Number(raw.poll_frequency ?? DEFAULT_CONFIG.poll_frequency);
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    email: String(raw.email ?? '').trim(),
    password: String(raw.password ?? ''),
    // Codes are typed by hand: drop the spaces some apps show in the middle.
    tfa_code: String(raw.tfa_code ?? '').replace(/\s+/g, ''),
    poll_frequency: Number.isFinite(pollFrequency)
      ? Math.min(MAX_POLL_FREQUENCY, Math.max(MIN_POLL_FREQUENCY, pollFrequency))
      : DEFAULT_CONFIG.poll_frequency,
  };
}

/**
 * The part of the config that requires a new SmartRent session when it
 * changes. The token keys are left out: the integration writes them itself,
 * and their echo must not restart the connection.
 */
export function connectionFingerprint(config) {
  return JSON.stringify([config.email, config.password, config.tfa_code, config.poll_frequency]);
}
