import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../src/app.js';
import { SCENE_TRIGGERS } from '../src/service.js';
import {
  CREDENTIALS,
  attributeFrame,
  createFakeSmartRent,
  createFakeWebSocketClass,
  flush,
} from './helpers.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);

const LOCK = 'ext:test-integration:lock:101';
const THERMOSTAT = 'ext:test-integration:thermostat:102';

const declarationOf = (list, key) => manifest[list].find((entry) => entry.key === key);
const keysOf = (list) => (list ?? []).map((entry) => entry.key);

async function setup() {
  const cloud = createFakeSmartRent();
  const FakeWebSocket = createFakeWebSocketClass();
  const gladys = createFakeGladys({ config: { ...CREDENTIALS } });
  const service = registerHandlers(gladys, { fetch: cloud.fetch, WebSocketImpl: FakeWebSocket });
  await gladys.connect();
  await flush();
  FakeWebSocket.last.open();
  return { cloud, FakeWebSocket, gladys, service };
}

const commands = (ws) => ws.sent.filter((frame) => frame[3] === 'update_attributes');

function assertDeclaredOutputs(key, outputs) {
  const declared = keysOf(declarationOf('scene_actions', key).outputs);
  for (const name of Object.keys(outputs)) {
    assert.ok(declared.includes(name), `${key}: output "${name}" is not declared`);
  }
}

test('every fired scene event only carries keys its trigger declares', async (t) => {
  const { gladys, service, cloud, FakeWebSocket } = await setup();
  t.after(() => service.stop());
  // Fire each trigger once.
  FakeWebSocket.last.receive(attributeFrame(101, 'locked', 'false'));
  FakeWebSocket.last.receive(attributeFrame(105, 'leak', 'true'));
  await flush();
  const lock = cloud.state.devices.find((device) => device.id === 101);
  lock.online = false;
  lock.battery_level = 10;
  await service.refresh();

  const fired = new Set(gladys.fake.sceneEvents.map((event) => event.key));
  assert.deepEqual([...fired].sort(), Object.values(SCENE_TRIGGERS).sort());
  for (const { key, data } of gladys.fake.sceneEvents) {
    const trigger = declarationOf('scene_triggers', key);
    const declared = [...keysOf(trigger.fields), ...keysOf(trigger.variables)];
    for (const [name, value] of Object.entries(data)) {
      assert.ok(declared.includes(name), `${key}: data.${name} is not declared`);
      assert.ok(value === null || typeof value !== 'object', `${key}: data.${name} primitive`);
    }
    // Filter values must be among the declared options.
    for (const field of trigger.fields.filter((f) => f.options)) {
      assert.ok(
        field.options.some((option) => option.value === data[field.key]),
        `${key}: data.${field.key} "${data[field.key]}" is not an option`,
      );
    }
  }
});

test('set_lock sends the command and returns the declared output', async (t) => {
  const { gladys, service, FakeWebSocket } = await setup();
  t.after(() => service.stop());
  const ack = await gladys.fake.sceneAction('set_lock', { device: LOCK, action: 'unlock' });
  assert.equal(ack.success, true);
  assert.deepEqual(ack.data.outputs, { locked: false });
  assertDeclaredOutputs('set_lock', ack.data.outputs);
  assert.deepEqual(commands(FakeWebSocket.last).at(-1)[4].attributes, [
    { name: 'locked', value: 'false' },
  ]);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'an action never fires an event itself');
});

test('set_lock on a device that is not a lock fails this action only', async (t) => {
  const { gladys, service } = await setup();
  t.after(() => service.stop());
  const ack = await gladys.fake.sceneAction('set_lock', { device: THERMOSTAT, action: 'lock' });
  assert.equal(ack.success, false);
  assert.match(ack.error, /not a SmartRent lock/);
});

test('lock_all locks only the doors that are not locked yet', async (t) => {
  const { gladys, service, FakeWebSocket } = await setup();
  t.after(() => service.stop());
  let ack = await gladys.fake.sceneAction('lock_all', {});
  assert.deepEqual(ack.data.outputs, { locked_count: 0 }, 'the front door is already locked');
  FakeWebSocket.last.receive(attributeFrame(101, 'locked', 'false'));
  await flush();
  ack = await gladys.fake.sceneAction('lock_all', {});
  assert.deepEqual(ack.data.outputs, { locked_count: 1 });
  assertDeclaredOutputs('lock_all', ack.data.outputs);
});

test('set_thermostat sends only the filled fields', async (t) => {
  const { gladys, service, FakeWebSocket } = await setup();
  t.after(() => service.stop());
  const ack = await gladys.fake.sceneAction('set_thermostat', {
    device: THERMOSTAT,
    mode: 'cool',
    cooling_setpoint: 74,
  });
  assert.deepEqual(ack.data.outputs, { updated_count: 2 });
  assertDeclaredOutputs('set_thermostat', ack.data.outputs);
  assert.deepEqual(commands(FakeWebSocket.last).at(-1)[4].attributes, [
    { name: 'mode', value: 'cool' },
    { name: 'cooling_setpoint', value: '74' },
  ]);
  const invalid = await gladys.fake.sceneAction('set_thermostat', {
    device: THERMOSTAT,
    heating_setpoint: 20,
  });
  assert.equal(invalid.success, false);
});

test('refresh_devices re-reads SmartRent and counts the devices', async (t) => {
  const { gladys, service, cloud } = await setup();
  t.after(() => service.stop());
  cloud.state.devices.find((device) => device.id === 103).online = false;
  const ack = await gladys.fake.sceneAction('refresh_devices', {});
  assert.deepEqual(ack.data.outputs, { device_count: 6, offline_count: 1 });
  assertDeclaredOutputs('refresh_devices', ack.data.outputs);
});

test('scene actions fail cleanly while disconnected from SmartRent', async (t) => {
  const gladys = createFakeGladys({ config: {} });
  const service = registerHandlers(gladys, {
    fetch: createFakeSmartRent().fetch,
    WebSocketImpl: createFakeWebSocketClass(),
  });
  t.after(() => service.stop());
  await gladys.connect();
  for (const key of keysOf(manifest.scene_actions)) {
    const ack = await gladys.fake.sceneAction(key, { device: LOCK, action: 'lock' });
    assert.equal(ack.success, false, `${key} fails`);
    assert.match(ack.error, /not connected/);
  }
});
