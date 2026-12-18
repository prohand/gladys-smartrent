import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import {
  DEVICE_TYPES,
  attributeStates,
  buildDevice,
  commandAttributes,
  deviceIds,
  deviceName,
  deviceStates,
  findDeviceType,
} from '../src/devices/index.js';
import { parseBinary, parseNumber, setAttribute } from '../src/devices/attributes.js';
import { sampleDevices } from './helpers.js';

const gladys = createFakeGladys();
const devices = sampleDevices();
const byId = (id) => devices.find((device) => device.id === id);
const supported = devices.filter((device) => findDeviceType(device));
const featureOf = (payload, key) =>
  payload.features.find((feature) => feature.external_id === `${payload.external_id}:${key}`);

test('every device type exposes the required shape', () => {
  for (const type of DEVICE_TYPES) {
    assert.equal(typeof type.key, 'string');
    for (const method of ['matches', 'features', 'attributeStates', 'command']) {
      assert.equal(typeof type[method], 'function', `${type.key}.${method}`);
    }
  }
  const keys = DEVICE_TYPES.map((type) => type.key);
  assert.equal(new Set(keys).size, keys.length, 'external id namespaces are unique');
});

test('each SmartRent device type maps to its Gladys device type', () => {
  assert.equal(findDeviceType(byId(101)).key, 'lock');
  assert.equal(findDeviceType(byId(102)).key, 'thermostat');
  assert.equal(findDeviceType(byId(103)).key, 'switch');
  assert.equal(findDeviceType(byId(104)).key, 'dimmer');
  assert.equal(findDeviceType(byId(105)).key, 'leak-sensor');
  assert.equal(findDeviceType(byId(106)).key, 'motion-sensor');
  assert.equal(findDeviceType(byId(107)), undefined, 'unsupported types are ignored');
  assert.equal(buildDevice(gladys, byId(107)), null);
});

test('external ids are built from the SmartRent device id, never from the name', () => {
  const renamed = { ...byId(101), name: 'Back door' };
  assert.equal(deviceIds(gladys, renamed).device, deviceIds(gladys, byId(101)).device);
  assert.equal(deviceIds(gladys, byId(101)).device, 'ext:test-integration:lock:101');
});

test('Gladys accepts the discovery payload', async () => {
  // The SDK fake checks the payload like the host API does (prefix, known
  // category/type/unit, the NOT NULL feature columns...).
  const fresh = createFakeGladys();
  await fresh.publishDiscoveredDevices(supported.map((device) => buildDevice(fresh, device)));
  assert.equal(fresh.fake.discoveredDevices.length, supported.length);
});

test('every feature carries the columns Gladys needs to create it', () => {
  for (const device of supported.map((sr) => buildDevice(gladys, sr))) {
    assert.equal(device.should_poll, false, `${device.name}: refreshed by the integration`);
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name ?? feature.external_id}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min must be a finite number`);
      assert.ok(Number.isFinite(feature.max), `${where}: max must be a finite number`);
      assert.ok(feature.min <= feature.max, `${where}: min must not exceed max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
    }
    const ids = device.features.map((feature) => feature.external_id);
    assert.equal(new Set(ids).size, ids.length, `${device.name}: feature ids are unique`);
  }
});

test('a battery-powered device gets a battery feature, a wired one does not', () => {
  const lockDevice = buildDevice(gladys, byId(101));
  const battery = featureOf(lockDevice, 'battery');
  assert.equal(battery.category, DEVICE_FEATURE_CATEGORIES.BATTERY);
  assert.equal(battery.unit, DEVICE_FEATURE_UNITS.PERCENT);
  assert.equal(featureOf(buildDevice(gladys, byId(102)), 'battery'), undefined);
});

test('the lock publishes its state and last event', () => {
  const payload = buildDevice(gladys, byId(101));
  const locked = featureOf(payload, 'locked');
  assert.equal(locked.category, DEVICE_FEATURE_CATEGORIES.LOCK);
  assert.equal(locked.type, DEVICE_FEATURE_TYPES.LOCK.BINARY);
  assert.equal(locked.read_only, false);
  const states = deviceStates(gladys, byId(101));
  assert.deepEqual(states, [
    { device_feature_external_id: `${payload.external_id}:locked`, state: 1 },
    { device_feature_external_id: `${payload.external_id}:last-event`, text: 'Locked by keypad' },
    { device_feature_external_id: `${payload.external_id}:battery`, state: 80 },
  ]);
});

test('the thermostat publishes Fahrenheit readings and its modes as text', () => {
  const payload = buildDevice(gladys, byId(102));
  assert.equal(featureOf(payload, 'temperature').unit, DEVICE_FEATURE_UNITS.FAHRENHEIT);
  assert.equal(featureOf(payload, 'heating-setpoint').unit, DEVICE_FEATURE_UNITS.FAHRENHEIT);
  const mode = featureOf(payload, 'mode');
  assert.equal(mode.type, DEVICE_FEATURE_TYPES.TEXT.SELECT);
  assert.deepEqual(
    mode.supported_options.map((option) => option.value),
    ['off', 'heat', 'cool', 'auto', 'aux_heat'],
  );
  const states = Object.fromEntries(
    deviceStates(gladys, byId(102)).map((state) => [
      state.device_feature_external_id.split(':').at(-1),
      state.state ?? state.text,
    ]),
  );
  assert.deepEqual(states, {
    temperature: 72,
    humidity: 45,
    'heating-setpoint': 68,
    'cooling-setpoint': 76,
    mode: 'heat',
    'fan-mode': 'auto',
    'operating-state': 'idle',
  });
});

test('a thermostat without a humidity sensor (0 %) publishes no humidity', () => {
  const device = byId(102);
  assert.deepEqual(attributeStates(gladys, device, 'current_humidity', '0'), []);
  assert.deepEqual(attributeStates(gladys, device, 'current_temp', 'None'), []);
});

test('switches, dimmers and sensors publish their states', () => {
  assert.equal(deviceStates(gladys, byId(103))[0].state, 0);
  assert.equal(deviceStates(gladys, byId(104))[0].state, 40);
  const leak = deviceStates(gladys, byId(105));
  assert.equal(leak[0].state, 0);
  assert.equal(leak[1].state, 55, 'leak sensor battery');
  assert.equal(attributeStates(gladys, byId(106), 'motion_binary', 'true')[0].state, 1);
  assert.deepEqual(attributeStates(gladys, byId(106), 'leak', 'true'), [], 'other attribute');
});

test('Gladys commands become SmartRent attributes', () => {
  const lockIds = deviceIds(gladys, byId(101));
  assert.deepEqual(commandAttributes(gladys, byId(101), lockIds.feature('locked'), 0), [
    { name: 'locked', value: 'false' },
  ]);
  const thermostatIds = deviceIds(gladys, byId(102));
  assert.deepEqual(
    commandAttributes(gladys, byId(102), thermostatIds.feature('heating-setpoint'), 69.6),
    [{ name: 'heating_setpoint', value: '70' }],
  );
  assert.deepEqual(commandAttributes(gladys, byId(102), thermostatIds.feature('mode'), 'cool'), [
    { name: 'mode', value: 'cool' },
  ]);
  assert.deepEqual(
    commandAttributes(gladys, byId(103), deviceIds(gladys, byId(103)).feature('on-off'), 1),
    [{ name: 'on', value: 'true' }],
  );
  assert.deepEqual(
    commandAttributes(gladys, byId(104), deviceIds(gladys, byId(104)).feature('level'), 120),
    [{ name: 'level', value: '100' }],
  );
});

test('invalid commands are refused before reaching SmartRent', () => {
  const thermostatIds = deviceIds(gladys, byId(102));
  assert.throws(
    () => commandAttributes(gladys, byId(102), thermostatIds.feature('mode'), 'turbo'),
    /Unknown thermostat mode/,
  );
  assert.throws(
    () => commandAttributes(gladys, byId(102), thermostatIds.feature('cooling-setpoint'), 120),
    /out of range/,
  );
  assert.throws(
    () => commandAttributes(gladys, byId(102), thermostatIds.feature('temperature'), 70),
    /cannot be controlled/,
  );
  assert.throws(
    () => commandAttributes(gladys, byId(105), deviceIds(gladys, byId(105)).feature('leak'), 1),
    /read-only/,
  );
  assert.throws(
    () => commandAttributes(gladys, byId(101), deviceIds(gladys, byId(102)).feature('mode'), 1),
    /does not belong/,
  );
});

test('a device without a name gets a readable default name', () => {
  assert.equal(deviceName({ id: 5, type: 'entry_control', name: '  ' }), 'SmartRent Lock 5');
});

test('attribute helpers parse the SmartRent strings', () => {
  assert.equal(parseBinary('true'), 1);
  assert.equal(parseBinary('false'), 0);
  assert.equal(parseBinary('None'), null);
  assert.equal(parseNumber('72.5'), 72.5);
  assert.equal(parseNumber('abc'), null);
  const device = { attributes: [] };
  setAttribute(device, 'locked', 'true');
  setAttribute(device, 'locked', 'false');
  assert.deepEqual(device.attributes, [{ name: 'locked', state: 'false' }]);
});
