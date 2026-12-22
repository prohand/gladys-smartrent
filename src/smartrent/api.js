// -----------------------------------------------------------------------------
// SmartRent cloud REST client.
//
// SmartRent has no local API: the hub of the apartment talks to the cloud
// only, so everything goes through control.smartrent.com, like the official
// app and the Home Assistant integration (smartrent-py) do:
//   - POST /api/v2/sessions  { email, password }      -> tokens, or a 2FA challenge
//   - POST /api/v2/sessions  { tfa_api_token, token } -> tokens (2FA code)
//   - POST /api/v2/tokens    header authorization-x-refresh -> new tokens
//   - GET  /api/v2/hubs, GET /api/v2/hubs/:id/devices
//
// Tokens are secrets: never log them, nor the password.
// -----------------------------------------------------------------------------

export const SMARTRENT_BASE_URL = 'https://control.smartrent.com';
const API_PREFIX = '/api/v2';

// Refresh the access token this long before it expires.
const EXPIRY_MARGIN_SECONDS = 60;

// `fetch` alone waits up to 5 minutes for a silent server.
export const REQUEST_TIMEOUT_MS = 15_000;

export class SmartRentAuthError extends Error {
  /**
   * @param {'invalid_credentials' | 'tfa_required' | 'tfa_invalid'} code
   */
  constructor(code, message) {
    super(message);
    this.name = 'SmartRentAuthError';
    this.code = code;
  }
}

export class SmartRentApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'SmartRentApiError';
    this.status = status;
  }
}

function errorCodes(body) {
  return Array.isArray(body?.errors) ? body.errors.map((error) => error?.code) : [];
}

function isUnauthorized(status, body) {
  return status === 401 || status === 403 || errorCodes(body).includes('unauthorized');
}

// Some accounts get the session wrapped in `data` (smartrent-py issue #15).
function unwrap(body) {
  return body?.data && typeof body.data === 'object' && !Array.isArray(body.data)
    ? body.data
    : body;
}

// Lists arrive bare, or wrapped in `data` / `records` depending on the API version.
function asList(body) {
  if (Array.isArray(body)) return body;
  if (Array.isArray(body?.data)) return body.data;
  if (Array.isArray(body?.records)) return body.records;
  return [];
}

export class SmartRentApi {
  /**
   * @param {object} [options]
   * @param {typeof fetch} [options.fetch] injected in the tests
   * @param {string} [options.baseUrl]
   * @param {() => number} [options.now] current time in ms
   * @param {(tokens: object) => void} [options.onTokens] called with every new
   *   session (login, 2FA, refresh), to persist it
   */
  constructor({
    fetch = globalThis.fetch,
    baseUrl = SMARTRENT_BASE_URL,
    now = Date.now,
    onTokens = () => {},
  } = {}) {
    this.fetch = fetch;
    this.baseUrl = baseUrl;
    this.now = now;
    this.onTokens = onTokens;
    this.tokens = null; // { access_token, refresh_token, expires (unix s) }
  }

  get accessToken() {
    return this.tokens?.access_token ?? null;
  }

  setTokens(tokens) {
    this.tokens = tokens?.refresh_token
      ? {
          access_token: tokens.access_token || null,
          refresh_token: tokens.refresh_token,
          expires: Number(tokens.expires) || 0,
        }
      : null;
  }

  isTokenFresh() {
    return (
      Boolean(this.tokens?.access_token) &&
      this.tokens.expires > this.now() / 1000 + EXPIRY_MARGIN_SECONDS
    );
  }

  async request(method, path, { body, headers = {} } = {}) {
    const response = await this.fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        accept: 'application/json',
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    let json;
    try {
      json = await response.json();
    } catch (err) {
      if (err?.name === 'TimeoutError') {
        throw err;
      }
      // An empty or non-JSON body (a proxy error page...).
      json = null;
    }
    return { status: response.status, ok: response.ok, body: json };
  }

  storeSession(body) {
    const session = unwrap(body);
    if (!session?.access_token || !session?.refresh_token) {
      throw new SmartRentApiError(0, 'SmartRent answered without a session token');
    }
    this.setTokens(session);
    this.onTokens(this.tokens);
    return this.tokens;
  }

  /**
   * Open a session with the account credentials.
   * Resolves the tokens, or `{ tfaApiToken }` when the account asks for a
   * two-factor code (SmartRent sends it by text message or e-mail).
   */
  async login(email, password) {
    const { status, ok, body } = await this.request('POST', `${API_PREFIX}/sessions`, {
      body: { email, password },
    });
    const session = unwrap(body);
    if (session?.tfa_api_token) {
      return { tfaApiToken: session.tfa_api_token };
    }
    if (!ok || errorCodes(body).length > 0) {
      if (status >= 500) {
        throw new SmartRentApiError(status, `SmartRent login failed (HTTP ${status})`);
      }
      throw new SmartRentAuthError('invalid_credentials', 'Invalid SmartRent e-mail or password');
    }
    return this.storeSession(body);
  }

  /** Complete a two-factor login with the code the user received. */
  async submitTfaCode(tfaApiToken, code) {
    const { status, ok, body } = await this.request('POST', `${API_PREFIX}/sessions`, {
      body: { tfa_api_token: tfaApiToken, token: code },
    });
    if (!ok || errorCodes(body).length > 0) {
      if (status >= 500) {
        throw new SmartRentApiError(status, `SmartRent login failed (HTTP ${status})`);
      }
      throw new SmartRentAuthError('tfa_invalid', 'Invalid or expired two-factor code');
    }
    return this.storeSession(body);
  }

  /** Renew the access token with the refresh token. */
  async refresh() {
    if (!this.tokens?.refresh_token) {
      throw new SmartRentAuthError('invalid_credentials', 'No SmartRent session to refresh');
    }
    const { status, ok, body } = await this.request('POST', `${API_PREFIX}/tokens`, {
      headers: { 'authorization-x-refresh': this.tokens.refresh_token },
    });
    if (!ok || errorCodes(body).length > 0) {
      if (isUnauthorized(status, body) || (status >= 400 && status < 500)) {
        this.tokens = null;
        throw new SmartRentAuthError('invalid_credentials', 'The SmartRent session expired');
      }
      throw new SmartRentApiError(status, `SmartRent token refresh failed (HTTP ${status})`);
    }
    return this.storeSession(body);
  }

  /** A valid access token, refreshed when it is about to expire. */
  async getAccessToken() {
    if (!this.isTokenFresh()) {
      await this.refresh();
    }
    return this.tokens.access_token;
  }

  async authorizedGet(path) {
    let token = await this.getAccessToken();
    let response = await this.request('GET', path, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (isUnauthorized(response.status, response.body)) {
      // The token can be revoked before its expiry: refresh once and retry.
      await this.refresh();
      token = this.tokens.access_token;
      response = await this.request('GET', path, {
        headers: { authorization: `Bearer ${token}` },
      });
    }
    if (!response.ok) {
      if (isUnauthorized(response.status, response.body)) {
        throw new SmartRentAuthError('invalid_credentials', 'SmartRent refused the session');
      }
      throw new SmartRentApiError(
        response.status,
        `SmartRent request failed (HTTP ${response.status})`,
      );
    }
    return response.body;
  }

  async listHubs() {
    return asList(await this.authorizedGet(`${API_PREFIX}/hubs`));
  }

  /** Every device of every hub of the account, each tagged with its hub id. */
  async listDevices() {
    const hubs = await this.listHubs();
    const devices = [];
    for (const hub of hubs) {
      const hubDevices = asList(await this.authorizedGet(`${API_PREFIX}/hubs/${hub.id}/devices`));
      for (const device of hubDevices) {
        devices.push({ ...device, hub_id: hub.id });
      }
    }
    return { hubs, devices };
  }
}
