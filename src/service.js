// -----------------------------------------------------------------------------
// SmartRent service: the link between the SmartRent cloud and Gladys.
//
//   - opens the SmartRent session (credentials, two-factor code, stored
//     refresh token) and reports it through setConnectionStatus;
//   - lists the devices of every hub of the account and publishes them;
//   - follows their changes on the real-time socket, plus a REST refresh at
//     the interval of the config for what the socket does not carry (online
//     status, battery level) or missed while down;
//   - sends the Gladys commands on the socket;
//   - fires the scene triggers (lock changed, leak, connectivity, battery).
// -----------------------------------------------------------------------------

import { createLogger, DEVICE_TRANSPORTS } from '@gladysassistant/integration-sdk';
import { SmartRentApi, SmartRentAuthError } from './smartrent/api.js';
import { SmartRentSocket } from './smartrent/socket.js';
import { connectionFingerprint, normalizeConfig } from './config.js';
import {
  attributeStates,
  batteryLevel,
  buildDevice,
  commandAttributes,
  deviceIds,
  deviceName,
  deviceStates,
  findDeviceType,
} from './devices/index.js';
import { attributeValue, parseBinary, parseText, setAttribute } from './devices/attributes.js';
import { lock } from './devices/lock.js';
import { thermostat, toFanMode, toMode, toSetpoint } from './devices/thermostat.js';
import { leakSensor } from './devices/sensors.js';
import { MESSAGES } from './messages.js';

const logger = createLogger({ name: 'smartrent' });

// Scene trigger keys, as declared in the manifest `scene_triggers`: forever.
export const SCENE_TRIGGERS = {
  LOCK_STATE_CHANGED: 'lock_state_changed',
  LEAK_DETECTED: 'leak_detected',
  CONNECTIVITY_CHANGED: 'device_connectivity_changed',
  BATTERY_LOW: 'battery_low',
};

// Widget key, as declared in the manifest `widgets` (see src/widgets.js).
export const OVERVIEW_WIDGET = 'smartrent_overview';

export const BATTERY_LOW_THRESHOLD = 20;

// An unchanged value is re-sent this often, so it stays recently dated.
const STATE_HEARTBEAT_MS = 30 * 60 * 1000;
const RETRY_BASE_MS = 60_000;
const RETRY_MAX_MS = 15 * 60_000;
const TRANSPORT_BATCH = 100;

export const STATUS = {
  STOPPED: 'stopped',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  NOT_CONFIGURED: 'not_configured',
  TFA_REQUIRED: 'tfa_required',
  AUTH_FAILED: 'auth_failed',
  ERROR: 'error',
};

export class SmartRentService {
  /**
   * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
   * @param {object} [options] injected in the tests
   * @param {typeof fetch} [options.fetch]
   * @param {typeof WebSocket} [options.WebSocketImpl]
   * @param {() => number} [options.now]
   */
  constructor(gladys, { fetch, WebSocketImpl, now = Date.now } = {}) {
    this.gladys = gladys;
    this.now = now;
    this.config = normalizeConfig();
    this.fingerprint = null;
    this.status = STATUS.STOPPED;
    this.devices = new Map(); // SmartRent id -> SmartRent device (cached)
    this.hubs = [];
    this.lastRefresh = null;
    this.pendingTfa = null; // { token, code }: a 2FA challenge waiting for its code
    this.discoverySignature = null;
    this.generation = 0;
    this.pollTimer = null;
    this.retryTimer = null;
    this.retries = 0;
    this.api = new SmartRentApi({
      fetch,
      now,
      onTokens: (tokens) => {
        this.saveTokens(tokens).catch((err) => logger.warn(`Cannot store the session: ${err}`));
      },
    });
    this.socket = new SmartRentSocket({
      WebSocketImpl,
      getToken: () => this.api.getAccessToken(),
      onAttribute: (deviceId, payload) => {
        this.handleAttribute(deviceId, payload).catch((err) =>
          logger.error('Real-time update failed', err),
        );
      },
    });
  }

  get connected() {
    return this.status === STATUS.CONNECTED;
  }

  // --- Lifecycle ------------------------------------------------------------

  /** (Re)start with a configuration: new session, devices, socket. */
  async start(config) {
    this.stop();
    if (config.email !== this.config.email) {
      // Another account: the stored session and challenge are not its own.
      this.api.setTokens(null);
      this.pendingTfa = null;
    }
    this.config = config;
    this.fingerprint = connectionFingerprint(config);
    this.retries = 0;
    await this.connect();
  }

  /** The user saved the configuration form. */
  async updateConfig(config) {
    if (connectionFingerprint(config) === this.fingerprint) {
      // Only the stored tokens changed (our own setConfig): nothing to redo.
      this.config = config;
      return;
    }
    await this.start(config);
  }

  stop() {
    this.generation += 1;
    clearInterval(this.pollTimer);
    clearTimeout(this.retryTimer);
    this.pollTimer = null;
    this.retryTimer = null;
    this.socket.stop();
    if (this.status !== STATUS.STOPPED) {
      this.status = STATUS.STOPPED;
    }
  }

  async connect() {
    const generation = this.generation;
    const { email, password } = this.config;
    if (!email || !password) {
      this.status = STATUS.NOT_CONFIGURED;
      await this.reportStatus(false, MESSAGES.notConfigured);
      return;
    }
    this.status = STATUS.CONNECTING;
    try {
      await this.authenticate();
      if (generation !== this.generation) return;
      await this.refresh({ fireEvents: false });
      if (generation !== this.generation) return;
      this.socket.start([...this.devices.keys()]);
      this.pollTimer = setInterval(() => {
        this.refresh().catch((err) => logger.warn(`SmartRent refresh failed: ${err.message}`));
      }, this.config.poll_frequency * 1000);
      this.status = STATUS.CONNECTED;
      this.retries = 0;
      logger.info(`Connected to SmartRent: ${this.devices.size} supported device(s)`);
      await this.reportStatus(true);
      this.requestWidgetRefresh();
    } catch (err) {
      if (generation !== this.generation) return;
      await this.handleConnectError(err);
    }
  }

  /**
   * Never throws: called from the retry timer, that nobody awaits. A Gladys
   * that is restarting would otherwise stop the container, or the retries.
   */
  async reportStatus(connected, message) {
    try {
      await this.gladys.setConnectionStatus(connected, message);
    } catch (err) {
      logger.warn(`Could not report the connection status: ${err.message}`);
    }
  }

  async handleConnectError(err) {
    this.socket.stop();
    clearInterval(this.pollTimer);
    this.pollTimer = null;
    if (err instanceof SmartRentAuthError) {
      const message = {
        tfa_required: MESSAGES.tfaRequired,
        tfa_invalid: MESSAGES.tfaInvalid,
      }[err.code];
      this.status = message ? STATUS.TFA_REQUIRED : STATUS.AUTH_FAILED;
      logger.warn(`SmartRent login: ${err.message}`);
      // No automatic retry: it would only be refused again (and could lock
      // the account). The next configuration save tries again.
      await this.reportStatus(false, message ?? MESSAGES.invalidCredentials);
      this.requestWidgetRefresh();
      return;
    }
    this.status = STATUS.ERROR;
    const delay = Math.min(RETRY_BASE_MS * 2 ** this.retries, RETRY_MAX_MS);
    this.retries += 1;
    logger.warn(`SmartRent unreachable (${err.message}), retry in ${delay / 1000} s`);
    await this.reportStatus(false, MESSAGES.unreachable);
    this.requestWidgetRefresh();
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, delay);
  }

  // --- Session --------------------------------------------------------------

  async authenticate() {
    const { config } = this;
    // 1. The session stored by a previous run, for this same account.
    if (!this.api.tokens && config.refresh_token && config.token_email === config.email) {
      this.api.setTokens({
        access_token: config.access_token,
        refresh_token: config.refresh_token,
        expires: config.token_expires,
      });
    }
    if (this.api.tokens) {
      try {
        await this.api.getAccessToken();
        return;
      } catch (err) {
        if (!(err instanceof SmartRentAuthError)) throw err;
        this.api.setTokens(null);
      }
    }
    // 2. A challenge waiting for the code the user has just typed. A code
    // typed BEFORE the challenge belongs to an older one: it is not sent.
    if (this.pendingTfa && config.tfa_code && config.tfa_code !== this.pendingTfa.code) {
      const pending = this.pendingTfa;
      this.pendingTfa = null;
      try {
        await this.api.submitTfaCode(pending.token, config.tfa_code);
        return;
      } catch (err) {
        if (!(err instanceof SmartRentAuthError)) throw err;
        // Ask for a new code right away, so the user can type it.
        await this.loginWithCredentials();
        throw err;
      }
    }
    // 3. The credentials.
    if (await this.loginWithCredentials()) {
      throw new SmartRentAuthError('tfa_required', 'SmartRent asks for a two-factor code');
    }
  }

  /**
   * Log in with the e-mail and password. Resolves `true` when SmartRent
   * answered with a two-factor challenge (it sends the code to the user).
   */
  async loginWithCredentials() {
    const result = await this.api.login(this.config.email, this.config.password);
    if (result.tfaApiToken) {
      this.pendingTfa = { token: result.tfaApiToken, code: this.config.tfa_code };
      return true;
    }
    return false;
  }

  /** Store the session in the config (keys outside config_schema). */
  async saveTokens(tokens) {
    const stored = {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      token_expires: tokens.expires,
      token_email: this.config.email,
    };
    Object.assign(this.config, stored);
    await this.gladys.setConfig(stored);
  }

  // --- Devices --------------------------------------------------------------

  /**
   * Read every device through the REST API and publish what changed.
   * Resolves `{ device_count, offline_count }`.
   */
  async refresh({ fireEvents = true } = {}) {
    const { hubs, devices } = await this.api.listDevices();
    const previous = this.devices;
    const supported = devices.filter((device) => findDeviceType(device));
    const ignored = devices.length - supported.length;
    if (ignored > 0) {
      logger.debug(`${ignored} SmartRent device(s) of an unsupported type ignored`);
    }
    this.hubs = hubs;
    this.devices = new Map(supported.map((device) => [String(device.id), device]));
    this.lastRefresh = new Date(this.now());

    await this.publishDiscoveredDevices();
    await this.gladys.publishChangedStates(
      supported.flatMap((device) => deviceStates(this.gladys, device)),
      { heartbeat: STATE_HEARTBEAT_MS },
    );
    await this.publishTransports();
    if (fireEvents) {
      for (const device of supported) {
        const before = previous.get(String(device.id));
        if (before) {
          await this.fireSnapshotEvents(before, device);
        }
      }
    }
    if (this.connected) {
      this.socket.setDevices([...this.devices.keys()]);
    }
    this.requestWidgetRefresh();
    return this.counts();
  }

  counts() {
    const devices = [...this.devices.values()];
    return {
      device_count: devices.length,
      offline_count: devices.filter((device) => device.online === false).length,
    };
  }

  /** Publish the discovered devices: on a change, or when `force` (scan). */
  async publishDiscoveredDevices({ force = false } = {}) {
    const payload = [...this.devices.values()].map((device) => buildDevice(this.gladys, device));
    const signature = JSON.stringify(payload);
    if (!force && signature === this.discoverySignature) return;
    await this.gladys.publishDiscoveredDevices(payload);
    this.discoverySignature = signature;
  }

  /** Gladys asks for the device list (Discovery tab). */
  async scan() {
    if (this.connected) {
      await this.refresh();
    }
    await this.publishDiscoveredDevices({ force: true });
  }

  /** Per-device badge: reached through the cloud, or offline. */
  async publishTransports() {
    const entries = [...this.devices.values()].map((device) => ({
      external_id: deviceIds(this.gladys, device).device,
      transport: device.online === false ? DEVICE_TRANSPORTS.UNREACHABLE : DEVICE_TRANSPORTS.CLOUD,
    }));
    for (let i = 0; i < entries.length; i += TRANSPORT_BATCH) {
      await this.gladys.publishTransports(entries.slice(i, i + TRANSPORT_BATCH));
    }
  }

  // --- Real-time changes and scene events -------------------------------------

  async handleAttribute(deviceId, payload) {
    const device = this.devices.get(String(deviceId));
    if (!device) return;
    const { name } = payload;
    const value = payload.last_read_state ?? payload.state ?? payload.value;
    const before = attributeValue(device, name);
    setAttribute(device, name, value);
    const states = attributeStates(this.gladys, device, name, value);
    if (states.length > 0) {
      await this.gladys.publishChangedStates(states, { heartbeat: STATE_HEARTBEAT_MS });
    }
    if (await this.fireAttributeEvent(device, name, before, value)) {
      this.requestWidgetRefresh();
    }
  }

  /**
   * Fire the scene trigger of one attribute change, on the TRANSITION only.
   * Resolves `true` when an event was fired.
   */
  async fireAttributeEvent(device, name, before, after) {
    const type = findDeviceType(device);
    const previous = parseBinary(before);
    const current = parseBinary(after);
    if (previous === null || current === null || previous === current) return false;
    const externalId = deviceIds(this.gladys, device, type).device;
    if (type === lock && name === 'locked') {
      await this.publishSceneEvent(SCENE_TRIGGERS.LOCK_STATE_CHANGED, {
        device: externalId,
        state: current === 1 ? 'locked' : 'unlocked',
        device_name: deviceName(device, type),
        last_event: parseText(attributeValue(device, 'notifications')) ?? '',
      });
      return true;
    }
    if (type === leakSensor && name === 'leak' && current === 1) {
      await this.publishSceneEvent(SCENE_TRIGGERS.LEAK_DETECTED, {
        device: externalId,
        device_name: deviceName(device, type),
      });
      return true;
    }
    return type === leakSensor && name === 'leak';
  }

  /** Compare two REST snapshots of the same device and fire the events. */
  async fireSnapshotEvents(before, after) {
    const type = findDeviceType(after);
    const externalId = deviceIds(this.gladys, after, type).device;
    const name = deviceName(after, type);
    for (const attribute of ['locked', 'leak']) {
      await this.fireAttributeEvent(
        after,
        attribute,
        attributeValue(before, attribute),
        attributeValue(after, attribute),
      );
    }
    if (typeof before.online === 'boolean' && typeof after.online === 'boolean') {
      if (before.online !== after.online) {
        await this.publishSceneEvent(SCENE_TRIGGERS.CONNECTIVITY_CHANGED, {
          device: externalId,
          status: after.online ? 'online' : 'offline',
          device_name: name,
        });
      }
    }
    const levelBefore = batteryLevel(before);
    const levelAfter = batteryLevel(after);
    if (
      levelBefore !== null &&
      levelAfter !== null &&
      levelBefore >= BATTERY_LOW_THRESHOLD &&
      levelAfter < BATTERY_LOW_THRESHOLD
    ) {
      await this.publishSceneEvent(SCENE_TRIGGERS.BATTERY_LOW, {
        device: externalId,
        battery_level: levelAfter,
        device_name: name,
      });
    }
  }

  async publishSceneEvent(key, data) {
    try {
      await this.gladys.publishSceneEvent(key, data);
    } catch (err) {
      // A refused event (rate limit...) must not break the state updates.
      logger.warn(`Scene event ${key} refused: ${err.message}`);
    }
  }

  requestWidgetRefresh() {
    this.gladys.requestWidgetRefresh(OVERVIEW_WIDGET);
  }

  // --- Commands ---------------------------------------------------------------

  /** The cached SmartRent device behind a Gladys device external_id. */
  deviceByExternalId(externalId) {
    for (const device of this.devices.values()) {
      if (deviceIds(this.gladys, device).device === externalId) {
        return device;
      }
    }
    return undefined;
  }

  requireDevice(externalId, expectedType) {
    if (!this.connected) {
      throw new Error(MESSAGES.notConnected.en);
    }
    const device = this.deviceByExternalId(externalId);
    if (!device) {
      throw new Error(`Unknown SmartRent device: ${externalId}`);
    }
    if (expectedType && findDeviceType(device) !== expectedType) {
      throw new Error(`${deviceName(device)} is not a SmartRent ${expectedType.key}`);
    }
    return device;
  }

  /** A Gladys command on a feature (onSetValue). */
  async setValue(gladysDevice, feature, value) {
    const device = this.requireDevice(gladysDevice.external_id);
    const attributes = commandAttributes(this.gladys, device, feature.external_id, value);
    this.socket.sendCommand(device.id, attributes);
  }

  async setLocked(externalId, locked) {
    const device = this.requireDevice(externalId, lock);
    this.socket.sendCommand(device.id, [{ name: 'locked', value: locked ? 'true' : 'false' }]);
  }

  /** Lock every lock that is not locked yet. Resolves the number of commands sent. */
  async lockAll() {
    if (!this.connected) {
      throw new Error(MESSAGES.notConnected.en);
    }
    let count = 0;
    for (const device of this.devices.values()) {
      if (findDeviceType(device) === lock && parseBinary(attributeValue(device, 'locked')) !== 1) {
        this.socket.sendCommand(device.id, [{ name: 'locked', value: 'true' }]);
        count += 1;
      }
    }
    return count;
  }

  /**
   * Change the settings of a thermostat; only the given ones are sent.
   * Resolves the number of attributes sent.
   */
  async setThermostat(externalId, { mode, fan_mode, heating_setpoint, cooling_setpoint }) {
    const device = this.requireDevice(externalId, thermostat);
    const attributes = [];
    if (mode) attributes.push({ name: 'mode', value: toMode(mode) });
    if (fan_mode) attributes.push({ name: 'fan_mode', value: toFanMode(fan_mode) });
    if (heating_setpoint !== undefined && heating_setpoint !== null && heating_setpoint !== '') {
      attributes.push({ name: 'heating_setpoint', value: toSetpoint(heating_setpoint) });
    }
    if (cooling_setpoint !== undefined && cooling_setpoint !== null && cooling_setpoint !== '') {
      attributes.push({ name: 'cooling_setpoint', value: toSetpoint(cooling_setpoint) });
    }
    if (attributes.length > 0) {
      this.socket.sendCommand(device.id, attributes);
    }
    return attributes.length;
  }
}
