// End-to-end tests: the real handlers (src/app.js) against the SDK's fake
// Gladys, a fake SmartRent cloud and a fake WebSocket.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_TRANSPORTS } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../src/app.js';
import { SCENE_TRIGGERS, STATUS } from '../src/service.js';
import {
  CREDENTIALS,
  attributeFrame,
  createFakeSmartRent,
  createFakeWebSocketClass,
  flush,
} from './helpers.js';

const LOCK = 'ext:test-integration:lock:101';
const THERMOSTAT = 'ext:test-integration:thermostat:102';
const LEAK = 'ext:test-integration:leak-sensor:105';

async function setup({ config = CREDENTIALS, cloudOptions } = {}) {
  const cloud = createFakeSmartRent(cloudOptions);
  const FakeWebSocket = createFakeWebSocketClass();
  const gladys = createFakeGladys({ config: { ...config } });
  const service = registerHandlers(gladys, { fetch: cloud.fetch, WebSocketImpl: FakeWebSocket });
  await gladys.connect();
  await flush();
  FakeWebSocket.last?.open();
  return { cloud, FakeWebSocket, gladys, service };
}

const lockFrames = (ws) => ws.sent.filter((frame) => frame[3] === 'update_attributes');

test('on connection, the devices, their states and transports are published', async (t) => {
  const { gladys, service, FakeWebSocket } = await setup();
  t.after(() => service.stop());

  assert.equal(service.status, STATUS.CONNECTED);
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
  assert.equal(gladys.fake.discoveredDevices.length, 6, 'the unsupported device is left out');
  assert.equal(gladys.fake.lastState(`${LOCK}:locked`), 1);
  assert.equal(gladys.fake.lastState(`${THERMOSTAT}:temperature`), 72);
  assert.ok(
    gladys.fake.transports.every((entry) => entry.transport === DEVICE_TRANSPORTS.CLOUD),
    'every online device is reached through the cloud',
  );
  const joins = FakeWebSocket.last.sent.filter((frame) => frame[3] === 'phx_join');
  assert.equal(joins.length, 6, 'one real-time topic per device');
  assert.equal(gladys.fake.sceneEvents.length, 0, 'the first snapshot fires no event');
});

test('the session is stored outside the form, and reused at the next start', async (t) => {
  const { gladys, service, cloud } = await setup();
  t.after(() => service.stop());
  assert.equal(gladys.fake.config.refresh_token, 'refresh-1');
  assert.equal(gladys.fake.config.token_email, CREDENTIALS.email);

  // A new container: the stored session is used, no new login.
  const FakeWebSocket = createFakeWebSocketClass();
  const next = createFakeGladys({ config: { ...gladys.fake.config } });
  const nextService = registerHandlers(next, { fetch: cloud.fetch, WebSocketImpl: FakeWebSocket });
  t.after(() => nextService.stop());
  const loginsBefore = cloud.calls.filter((call) => call.path === '/api/v2/sessions').length;
  await next.connect();
  assert.equal(nextService.status, STATUS.CONNECTED);
  const loginsAfter = cloud.calls.filter((call) => call.path === '/api/v2/sessions').length;
  assert.equal(loginsAfter, loginsBefore);
});

test('the password never reaches the logs of the requests sent to Gladys', async (t) => {
  const { gladys, service } = await setup();
  t.after(() => service.stop());
  const sent = JSON.stringify(gladys.fake.requests.filter((r) => r.path !== '/config'));
  assert.ok(!sent.includes(CREDENTIALS.password));
});

test('missing credentials are reported in the Configuration screen', async (t) => {
  const { gladys, service } = await setup({ config: {} });
  t.after(() => service.stop());
  assert.equal(service.status, STATUS.NOT_CONFIGURED);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /e-mail and password/);
});

test('a wrong password is reported, without retrying in a loop', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { gladys, service, cloud } = await setup({
    config: { ...CREDENTIALS, password: 'nope' },
  });
  t.after(() => service.stop());
  assert.equal(service.status, STATUS.AUTH_FAILED);
  assert.match(gladys.fake.connectionStatus.message.en, /refused/);
  const attempts = cloud.calls.length;
  t.mock.timers.tick(60 * 60 * 1000);
  await flush();
  assert.equal(cloud.calls.length, attempts, 'no automatic retry');
});

test('two-factor login: the code typed after the challenge opens the session', async (t) => {
  const { gladys, service } = await setup({ cloudOptions: { tfa: true } });
  t.after(() => service.stop());
  assert.equal(service.status, STATUS.TFA_REQUIRED);
  assert.match(gladys.fake.connectionStatus.message.en, /verification code/);
  assert.match(gladys.fake.connectionStatus.message.fr, /code de vérification/);

  await gladys.fake.configUpdated({ ...CREDENTIALS, tfa_code: '123 456' });
  assert.equal(service.status, STATUS.CONNECTED);
  assert.equal(gladys.fake.discoveredDevices.length, 6);
});

test('two-factor login: a wrong code asks SmartRent for a new one', async (t) => {
  const { gladys, service, cloud } = await setup({ cloudOptions: { tfa: true } });
  t.after(() => service.stop());
  await gladys.fake.configUpdated({ ...CREDENTIALS, tfa_code: '000000' });
  assert.equal(service.status, STATUS.TFA_REQUIRED);
  assert.match(gladys.fake.connectionStatus.message.en, /new one/);
  // The new challenge waits for a NEW code: saving the same one sends nothing.
  const logins = cloud.calls.length;
  await gladys.fake.configUpdated({ ...CREDENTIALS, tfa_code: '000000', poll_frequency: 600 });
  const tfaSubmissions = cloud.calls.slice(logins).filter((call) => call.body?.tfa_api_token);
  assert.equal(tfaSubmissions.length, 0);
  await gladys.fake.configUpdated({ ...CREDENTIALS, tfa_code: '123456' });
  assert.equal(service.status, STATUS.CONNECTED);
});

test('SmartRent down: reported, then retried until it is back', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const cloud = createFakeSmartRent();
  cloud.state.down = true;
  const FakeWebSocket = createFakeWebSocketClass();
  const gladys = createFakeGladys({ config: { ...CREDENTIALS } });
  const service = registerHandlers(gladys, { fetch: cloud.fetch, WebSocketImpl: FakeWebSocket });
  t.after(() => service.stop());
  await gladys.connect();
  assert.equal(service.status, STATUS.ERROR);
  assert.match(gladys.fake.connectionStatus.message.en, /cannot be reached/);

  cloud.state.down = false;
  t.mock.timers.tick(60_000);
  for (let i = 0; i < 20 && service.status !== STATUS.CONNECTED; i += 1) {
    await flush();
  }
  assert.equal(service.status, STATUS.CONNECTED);
});

test('a real-time change publishes the state and fires the lock trigger', async (t) => {
  const { gladys, service, FakeWebSocket } = await setup();
  t.after(() => service.stop());
  const ws = FakeWebSocket.last;
  ws.receive(attributeFrame(101, 'notifications', 'Unlocked by keypad code "Alex"'));
  ws.receive(attributeFrame(101, 'locked', 'false'));
  await flush();
  assert.equal(gladys.fake.lastState(`${LOCK}:locked`), 0);
  assert.equal(gladys.fake.sceneEvents.length, 1);
  assert.deepEqual(gladys.fake.sceneEvents[0], {
    key: SCENE_TRIGGERS.LOCK_STATE_CHANGED,
    data: {
      device: LOCK,
      state: 'unlocked',
      device_name: 'Front door',
      last_event: 'Unlocked by keypad code "Alex"',
    },
  });

  // The same state again is not a new transition.
  ws.receive(attributeFrame(101, 'locked', 'false'));
  await flush();
  assert.equal(gladys.fake.sceneEvents.length, 1);
  assert.ok(gladys.fake.widgetRefreshes.includes('smartrent_overview'));
});

test('a leak fires leak_detected once, the clear fires nothing', async (t) => {
  const { gladys, service, FakeWebSocket } = await setup();
  t.after(() => service.stop());
  FakeWebSocket.last.receive(attributeFrame(105, 'leak', 'true'));
  await flush();
  FakeWebSocket.last.receive(attributeFrame(105, 'leak', 'false'));
  await flush();
  assert.deepEqual(gladys.fake.sceneEvents, [
    {
      key: SCENE_TRIGGERS.LEAK_DETECTED,
      data: { device: LEAK, device_name: 'Water heater leak' },
    },
  ]);
  assert.equal(gladys.fake.lastState(`${LEAK}:leak`), 0);
});

test('the refresh fires the connectivity and battery triggers on a change', async (t) => {
  const { gladys, service, cloud } = await setup();
  t.after(() => service.stop());
  const lock = cloud.state.devices.find((device) => device.id === 101);
  lock.online = false;
  lock.battery_level = 15;
  await service.refresh();
  const keys = gladys.fake.sceneEvents.map((event) => event.key);
  assert.deepEqual(keys, [SCENE_TRIGGERS.CONNECTIVITY_CHANGED, SCENE_TRIGGERS.BATTERY_LOW]);
  assert.deepEqual(gladys.fake.sceneEvents[0].data, {
    device: LOCK,
    status: 'offline',
    device_name: 'Front door',
  });
  assert.equal(gladys.fake.sceneEvents[1].data.battery_level, 15);
  const transport = gladys.fake.transports
    .filter((entry) => entry.device_external_id === LOCK)
    .at(-1);
  assert.equal(transport.transport, DEVICE_TRANSPORTS.UNREACHABLE);

  // Still offline and low at the next refresh: no new event.
  await service.refresh();
  assert.equal(gladys.fake.sceneEvents.length, 2);
});

test('a change missed by the socket is caught by the refresh', async (t) => {
  const { gladys, service, cloud } = await setup();
  t.after(() => service.stop());
  const lock = cloud.state.devices.find((device) => device.id === 101);
  lock.attributes[0].state = 'false';
  await service.refresh();
  assert.equal(gladys.fake.lastState(`${LOCK}:locked`), 0);
  assert.equal(gladys.fake.sceneEvents[0].data.state, 'unlocked');
});

test('the refresh runs at the interval of the config', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { service, cloud } = await setup({ config: { ...CREDENTIALS, poll_frequency: 120 } });
  t.after(() => service.stop());
  const hubReads = () => cloud.calls.filter((call) => call.path === '/api/v2/hubs').length;
  const before = hubReads();
  t.mock.timers.tick(119_000);
  assert.equal(hubReads(), before);
  t.mock.timers.tick(1_000);
  await flush();
  assert.equal(hubReads(), before + 1);
});

test('a Gladys command is sent on the socket', async (t) => {
  const { gladys, service, FakeWebSocket } = await setup();
  t.after(() => service.stop());
  const ack = await gladys.fake.setValue(
    { external_id: LOCK },
    { external_id: `${LOCK}:locked` },
    0,
  );
  assert.deepEqual(ack, { success: true });
  const [frame] = lockFrames(FakeWebSocket.last);
  assert.equal(frame[2], 'devices:101');
  assert.deepEqual(frame[4].attributes, [{ name: 'locked', value: 'false' }]);

  const modeAck = await gladys.fake.setValue(
    { external_id: THERMOSTAT },
    { external_id: `${THERMOSTAT}:mode` },
    'cool',
  );
  assert.deepEqual(modeAck, { success: true });
});

test('a command on an unknown device or an invalid value is acked as failed', async (t) => {
  const { gladys, service } = await setup();
  t.after(() => service.stop());
  const unknown = await gladys.fake.setValue(
    { external_id: 'ext:test-integration:lock:999' },
    { external_id: 'ext:test-integration:lock:999:locked' },
    1,
  );
  assert.equal(unknown.success, false);
  const invalid = await gladys.fake.setValue(
    { external_id: THERMOSTAT },
    { external_id: `${THERMOSTAT}:heating-setpoint` },
    200,
  );
  assert.equal(invalid.success, false);
  assert.match(invalid.error, /out of range/);
});

test('saving the same form again does not reconnect', async (t) => {
  const { gladys, service, cloud } = await setup();
  t.after(() => service.stop());
  const calls = cloud.calls.length;
  await gladys.fake.configUpdated({ ...gladys.fake.config });
  assert.equal(cloud.calls.length, calls);
  assert.equal(service.status, STATUS.CONNECTED);
});

test('a scan re-reads and re-publishes the device list', async (t) => {
  const { gladys, service, cloud } = await setup();
  t.after(() => service.stop());
  cloud.state.devices.push({
    id: 110,
    name: 'Patio switch',
    type: 'switch_binary',
    online: true,
    attributes: [{ name: 'on', state: 'true' }],
  });
  await gladys.fake.scanRequest();
  assert.equal(gladys.fake.discoveredDevices.length, 7);
});

test('the test_connection action reports what was found', async (t) => {
  const { gladys, service } = await setup();
  t.after(() => service.stop());
  const ack = await gladys.fake.action('test_connection', {});
  assert.equal(ack.success, true);
  assert.match(ack.data.message.en, /6 device\(s\) on 1 hub\(s\)/);
  assert.match(ack.data.message.fr, /6 appareil/);
});

test('the test_connection action explains a refused login', async (t) => {
  const { gladys, service } = await setup({ config: { ...CREDENTIALS, password: 'nope' } });
  t.after(() => service.stop());
  const ack = await gladys.fake.action('test_connection', {});
  assert.match(ack.data.message.en, /refused/);
});

test('a Gladys disconnection stops the SmartRent socket', async (t) => {
  const { gladys, service, FakeWebSocket } = await setup();
  t.after(() => service.stop());
  await gladys.disconnect();
  assert.equal(service.status, STATUS.STOPPED);
  assert.equal(FakeWebSocket.last.readyState, 3);
});

test('a Gladys that refuses the status does not stop the connection retries', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { gladys, service, cloud } = await setup({ cloudOptions: {} });
  t.after(() => service.stop());
  service.stop();
  cloud.state.down = true;
  t.mock.method(gladys, 'setConnectionStatus', async () => {
    throw new Error('Gladys is restarting');
  });
  await service.connect();
  assert.equal(service.status, STATUS.ERROR);
  assert.ok(service.retryTimer, 'the next attempt is scheduled');
});
