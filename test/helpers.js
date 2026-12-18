// -----------------------------------------------------------------------------
// Test doubles of the SmartRent cloud: a fake `fetch` serving the REST API
// and a fake WebSocket class. No test touches the network.
// -----------------------------------------------------------------------------

// Device payloads shaped like GET /api/v2/hubs/:id/devices answers.
export function sampleDevices() {
  return [
    {
      id: 101,
      name: 'Front door',
      type: 'entry_control',
      online: true,
      battery_powered: true,
      battery_level: 80,
      attributes: [
        { name: 'locked', state: 'true' },
        { name: 'notifications', state: 'Locked by keypad' },
      ],
    },
    {
      id: 102,
      name: 'Living room thermostat',
      type: 'thermostat',
      online: true,
      battery_powered: false,
      battery_level: null,
      attributes: [
        { name: 'current_temp', state: '72.0' },
        { name: 'current_humidity', state: '45' },
        { name: 'heating_setpoint', state: '68' },
        { name: 'cooling_setpoint', state: '76' },
        { name: 'mode', state: 'heat' },
        { name: 'fan_mode', state: 'auto' },
        { name: 'operating_state', state: 'idle' },
      ],
    },
    {
      id: 103,
      name: 'Kitchen light',
      type: 'switch_binary',
      online: true,
      attributes: [{ name: 'on', state: 'false' }],
    },
    {
      id: 104,
      name: 'Bedroom dimmer',
      type: 'switch_multilevel',
      online: true,
      attributes: [{ name: 'level', state: '40.0' }],
    },
    {
      id: 105,
      name: 'Water heater leak',
      type: 'sensor_notification',
      online: true,
      battery_powered: true,
      battery_level: 55,
      attributes: [{ name: 'leak', state: 'false' }],
    },
    {
      id: 106,
      name: 'Hallway motion',
      type: 'sensor_notification',
      online: true,
      battery_powered: true,
      battery_level: 90,
      attributes: [{ name: 'motion_binary', state: 'false' }],
    },
    // Not supported: ignored by the integration.
    { id: 107, name: 'Mystery box', type: 'garage_door', online: true, attributes: [] },
  ];
}

function jsonResponse(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  };
}

/**
 * A fake SmartRent REST API. `state` is mutable from the tests:
 *   - devices: the device list of the single hub
 *   - tfa: whether the account asks for a two-factor code
 *   - down: every request fails like a network error
 * `calls` records every request (method, path, body, headers).
 */
export function createFakeSmartRent({ devices = sampleDevices(), tfa = false } = {}) {
  const state = {
    email: 'resident@example.com',
    password: 'secret',
    tfaCode: '123456',
    tfa,
    devices,
    down: false,
    tokenCounter: 0,
    validAccess: new Set(),
    validRefresh: new Set(),
    tfaTokens: new Set(),
    expiresIn: 3600,
  };
  const calls = [];

  function issueSession() {
    state.tokenCounter += 1;
    const access = `access-${state.tokenCounter}`;
    const refresh = `refresh-${state.tokenCounter}`;
    state.validAccess.add(access);
    state.validRefresh.add(refresh);
    return {
      access_token: access,
      refresh_token: refresh,
      expires: Math.floor(Date.now() / 1000) + state.expiresIn,
      user_id: 1,
    };
  }

  async function fetch(url, { method = 'GET', headers = {}, body } = {}) {
    const { pathname } = new URL(url);
    const parsed = body ? JSON.parse(body) : undefined;
    calls.push({ method, path: pathname, body: parsed, headers });
    if (state.down) {
      throw new TypeError('fetch failed');
    }
    if (method === 'POST' && pathname === '/api/v2/sessions') {
      if (parsed.tfa_api_token) {
        if (!state.tfaTokens.has(parsed.tfa_api_token) || parsed.token !== state.tfaCode) {
          return jsonResponse(403, { errors: [{ code: 'invalid_token' }] });
        }
        state.tfaTokens.delete(parsed.tfa_api_token);
        return jsonResponse(200, { data: issueSession() });
      }
      if (parsed.email !== state.email || parsed.password !== state.password) {
        return jsonResponse(403, { errors: [{ code: 'unauthorized' }] });
      }
      if (state.tfa) {
        const token = `tfa-${state.tfaTokens.size + 1}-${calls.length}`;
        state.tfaTokens.add(token);
        return jsonResponse(200, { data: { tfa_api_token: token } });
      }
      return jsonResponse(200, issueSession());
    }
    if (method === 'POST' && pathname === '/api/v2/tokens') {
      const refresh = headers['authorization-x-refresh'];
      if (!state.validRefresh.has(refresh)) {
        return jsonResponse(401, { errors: [{ code: 'unauthorized' }] });
      }
      return jsonResponse(200, issueSession());
    }
    const token = (headers.authorization ?? '').replace('Bearer ', '');
    if (!state.validAccess.has(token)) {
      return jsonResponse(401, { errors: [{ code: 'unauthorized' }] });
    }
    if (method === 'GET' && pathname === '/api/v2/hubs') {
      return jsonResponse(200, [{ id: 9001, name: 'Unit 12B' }]);
    }
    if (method === 'GET' && pathname === '/api/v2/hubs/9001/devices') {
      return jsonResponse(200, structuredClone(state.devices));
    }
    return jsonResponse(404, { errors: [{ code: 'not_found' }] });
  }

  return { fetch, state, calls };
}

/**
 * A fake WebSocket class. Every instance is recorded in `FakeWebSocket.instances`;
 * the tests drive it with `open()`, `receive(frame)` and `serverClose()`.
 */
export function createFakeWebSocketClass() {
  class FakeWebSocket {
    static instances = [];

    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.sent = [];
      this.onopen = null;
      this.onmessage = null;
      this.onclose = null;
      this.onerror = null;
      FakeWebSocket.instances.push(this);
    }

    send(data) {
      this.sent.push(JSON.parse(data));
    }

    close() {
      this.readyState = 3;
    }

    // --- test controls ---
    open() {
      this.readyState = 1;
      this.onopen?.();
    }

    receive(frame) {
      this.onmessage?.({ data: JSON.stringify(frame) });
    }

    serverClose() {
      this.readyState = 3;
      this.onclose?.();
    }

    static get last() {
      return FakeWebSocket.instances.at(-1);
    }
  }
  return FakeWebSocket;
}

/** Frame of a SmartRent attribute change, as the socket pushes it. */
export function attributeFrame(deviceId, name, value) {
  return [
    null,
    null,
    `devices:${deviceId}`,
    'attribute_state',
    { device_id: deviceId, type: 'attribute_state', name, last_read_state: value },
  ];
}

// Let the pending promise callbacks run.
export const flush = () => new Promise((resolve) => setImmediate(resolve));

export const CREDENTIALS = { email: 'resident@example.com', password: 'secret' };
