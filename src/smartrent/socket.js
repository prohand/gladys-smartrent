// -----------------------------------------------------------------------------
// SmartRent real-time socket.
//
// The SmartRent cloud pushes the attribute changes of every device (lock
// locked/unlocked, temperature, leak...) on a Phoenix channels WebSocket, and
// takes the commands on the same socket (`update_attributes`). Protocol
// (Phoenix serializer v2): every frame is a JSON array
//   [join_ref, ref, topic, event, payload]
// with one topic per device, `devices:<id>`.
//
// The socket uses the WebSocket built into Node 22+: no extra dependency.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

export const SMARTRENT_SOCKET_URL = 'wss://control.smartrent.com/socket/websocket';

// Phoenix closes a socket that sent nothing for 60 s.
const HEARTBEAT_MS = 30_000;
const RECONNECT_BASE_MS = 2_000;
const RECONNECT_MAX_MS = 5 * 60_000;

const OPEN = 1;

const logger = createLogger({ name: 'smartrent-socket' });

export class SmartRentSocket {
  /**
   * @param {object} options
   * @param {() => Promise<string>} options.getToken a valid access token
   * @param {(deviceId: string, payload: object) => void} options.onAttribute
   * @param {(connected: boolean) => void} [options.onStatus]
   * @param {typeof WebSocket} [options.WebSocketImpl] injected in the tests
   * @param {string} [options.url]
   */
  constructor({
    getToken,
    onAttribute,
    onStatus = () => {},
    WebSocketImpl = globalThis.WebSocket,
    url = SMARTRENT_SOCKET_URL,
  }) {
    this.getToken = getToken;
    this.onAttribute = onAttribute;
    this.onStatus = onStatus;
    this.WebSocketImpl = WebSocketImpl;
    this.url = url;
    this.ws = null;
    this.deviceIds = new Set();
    // device id -> join ref of its topic (sent again with the commands).
    this.joined = new Map();
    this.ref = 0;
    this.running = false;
    this.attempts = 0;
    this.heartbeat = null;
    this.reconnectTimer = null;
  }

  get connected() {
    return this.ws?.readyState === OPEN;
  }

  nextRef() {
    this.ref += 1;
    return String(this.ref);
  }

  /** Connect and follow the given devices (SmartRent device ids). */
  start(deviceIds = []) {
    this.running = true;
    this.setDevices(deviceIds);
    if (!this.ws) {
      this.connect();
    }
  }

  /** Follow a new list of devices: join the topics not joined yet. */
  setDevices(deviceIds) {
    this.deviceIds = new Set(deviceIds.map(String));
    if (this.connected) {
      for (const id of this.deviceIds) {
        this.join(id);
      }
    }
  }

  stop() {
    this.running = false;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.teardown();
  }

  teardown() {
    clearInterval(this.heartbeat);
    this.heartbeat = null;
    this.joined.clear();
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
      try {
        ws.close();
      } catch {
        // Already closed.
      }
      this.onStatus(false);
    }
  }

  async connect() {
    if (!this.running) return;
    let token;
    try {
      token = await this.getToken();
    } catch (err) {
      logger.warn(`Cannot get a SmartRent token for the socket: ${err.message}`);
      this.scheduleReconnect();
      return;
    }
    if (!this.running || this.ws) return;
    const url = `${this.url}?token=${encodeURIComponent(token)}&vsn=2.0.0`;
    let ws;
    try {
      ws = new this.WebSocketImpl(url);
    } catch (err) {
      logger.warn(`SmartRent socket failed to open: ${err.message}`);
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      logger.info('SmartRent real-time socket connected');
      this.attempts = 0;
      for (const id of this.deviceIds) {
        this.join(id);
      }
      this.heartbeat = setInterval(() => {
        this.send([null, this.nextRef(), 'phoenix', 'heartbeat', {}]);
      }, HEARTBEAT_MS);
      this.onStatus(true);
    };
    ws.onmessage = (event) => this.handleFrame(event.data);
    ws.onerror = () => {
      // The close event follows and drives the reconnection.
    };
    ws.onclose = () => {
      logger.warn('SmartRent real-time socket closed');
      this.teardown();
      this.scheduleReconnect();
    };
  }

  scheduleReconnect() {
    if (!this.running || this.reconnectTimer) return;
    const delay = Math.min(RECONNECT_BASE_MS * 2 ** this.attempts, RECONNECT_MAX_MS);
    this.attempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  /** Close and reconnect with a fresh token (channel or auth error). */
  reconnect() {
    this.teardown();
    this.scheduleReconnect();
  }

  join(deviceId) {
    if (this.joined.has(deviceId)) return;
    const ref = this.nextRef();
    this.send([ref, ref, `devices:${deviceId}`, 'phx_join', {}]);
    this.joined.set(deviceId, ref);
  }

  send(frame) {
    if (!this.connected) return false;
    this.ws.send(JSON.stringify(frame));
    return true;
  }

  handleFrame(raw) {
    let frame;
    try {
      frame = JSON.parse(typeof raw === 'string' ? raw : String(raw));
    } catch {
      return;
    }
    if (!Array.isArray(frame) || frame.length < 5) return;
    const [, , topic, event, payload] = frame;
    if (typeof topic !== 'string' || !topic.startsWith('devices:')) return;
    const deviceId = topic.slice('devices:'.length);
    const unauthorized = JSON.stringify(payload ?? {})
      .toLowerCase()
      .includes('unauthoriz');
    if (event === 'phx_error' || event === 'phx_close' || unauthorized) {
      logger.warn(`SmartRent socket reported "${event}" on ${topic}, reconnecting`);
      this.reconnect();
      return;
    }
    // Attribute changes carry { type, name, last_read_state }; the replies to
    // our own frames (phx_reply) carry none of them.
    if (payload && typeof payload === 'object' && payload.name !== undefined) {
      try {
        this.onAttribute(deviceId, payload);
      } catch (err) {
        logger.error('SmartRent attribute handling failed', err);
      }
    }
  }

  /**
   * Send a command: set attributes of one device, e.g.
   * `[{ name: 'locked', value: 'true' }]`. Values are strings, like the app
   * sends them. The new state comes back as an attribute change.
   */
  sendCommand(deviceId, attributes) {
    const id = String(deviceId);
    if (!this.connected) {
      throw new Error('The SmartRent real-time connection is not open, try again in a moment');
    }
    this.join(id);
    const ref = this.nextRef();
    this.send([
      this.joined.get(id),
      ref,
      `devices:${id}`,
      'update_attributes',
      {
        device_id: Number.isNaN(Number(id)) ? id : Number(id),
        attributes: attributes.map(({ name, value }) => ({ name, value: String(value) })),
      },
    ]);
  }
}
