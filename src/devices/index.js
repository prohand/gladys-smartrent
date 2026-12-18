// -----------------------------------------------------------------------------
// Device registry: maps a SmartRent device (as the REST API returns it) to a
// Gladys device.
//
// Each device type lives in its own file and exposes the same shape:
//   - key                        : namespace of the external ids (forever)
//   - matches(srDevice)          : whether this type handles the device
//   - features(ids, srDevice)    : the Gladys features. Every feature carries
//     `name`, `min`, `max`, `read_only` and `has_feedback`
//   - attributeStates(ids, name, value): the Gladys states of one SmartRent
//     attribute (REST snapshot or real-time change), [] when nothing to publish
//   - command(featureKey, value) : the SmartRent attributes to send for a
//     Gladys command, throws for a read-only feature or an invalid value
//
// External ids: `gladys.externalIds(type.key, <SmartRent device id>)`. The
// SmartRent id is the unique id the cloud gives the device: it never changes
// when the resident renames it.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import { lock } from './lock.js';
import { thermostat } from './thermostat.js';
import { binarySwitch, multilevelSwitch } from './switches.js';
import { leakSensor, motionSensor } from './sensors.js';
import { attributeMap, parseNumber } from './attributes.js';

export const DEVICE_TYPES = [
  lock,
  thermostat,
  binarySwitch,
  multilevelSwitch,
  leakSensor,
  motionSensor,
];

export const BATTERY_FEATURE = 'battery';

const TYPE_NAMES = {
  [lock.key]: 'Lock',
  [thermostat.key]: 'Thermostat',
  [binarySwitch.key]: 'Switch',
  [multilevelSwitch.key]: 'Dimmer',
  [leakSensor.key]: 'Leak sensor',
  [motionSensor.key]: 'Motion sensor',
};

/** The device type handling a SmartRent device, `undefined` when unsupported. */
export function findDeviceType(srDevice) {
  return DEVICE_TYPES.find((type) => type.matches(srDevice));
}

/** The external ids of a SmartRent device: `{ device, feature(key) }`. */
export function deviceIds(gladys, srDevice, type = findDeviceType(srDevice)) {
  return gladys.externalIds(type.key, String(srDevice.id));
}

export function batteryLevel(srDevice) {
  const level = parseNumber(srDevice.battery_level);
  return level === null ? null : Math.max(0, Math.min(100, Math.round(level)));
}

export function hasBattery(srDevice) {
  return srDevice.battery_powered === true || batteryLevel(srDevice) !== null;
}

/** The discovery payload of one SmartRent device, `null` when unsupported. */
export function buildDevice(gladys, srDevice) {
  const type = findDeviceType(srDevice);
  if (!type) return null;
  const ids = deviceIds(gladys, srDevice, type);
  const features = type.features(ids, srDevice);
  if (hasBattery(srDevice)) {
    features.push({
      name: 'Battery',
      external_id: ids.feature(BATTERY_FEATURE),
      category: DEVICE_FEATURE_CATEGORIES.BATTERY,
      type: DEVICE_FEATURE_TYPES.BATTERY.INTEGER,
      unit: DEVICE_FEATURE_UNITS.PERCENT,
      min: 0,
      max: 100,
      read_only: true,
      has_feedback: false,
      keep_history: true,
    });
  }
  return {
    name: deviceName(srDevice, type),
    external_id: ids.device,
    // Refreshed by the integration's own timer and the real-time socket,
    // never by the Gladys scheduler.
    should_poll: false,
    params: [{ name: 'smartrent_device_id', value: String(srDevice.id) }],
    features,
  };
}

export function deviceName(srDevice, type = findDeviceType(srDevice)) {
  const name = typeof srDevice.name === 'string' ? srDevice.name.trim() : '';
  return name || `SmartRent ${TYPE_NAMES[type?.key] ?? 'device'} ${srDevice.id}`;
}

/** Every Gladys state of a SmartRent device, from a REST snapshot. */
export function deviceStates(gladys, srDevice) {
  const type = findDeviceType(srDevice);
  if (!type) return [];
  const ids = deviceIds(gladys, srDevice, type);
  const states = Object.entries(attributeMap(srDevice)).flatMap(([name, value]) =>
    type.attributeStates(ids, name, value),
  );
  const level = batteryLevel(srDevice);
  if (level !== null) {
    states.push({ device_feature_external_id: ids.feature(BATTERY_FEATURE), state: level });
  }
  return states;
}

/** The Gladys states of one real-time attribute change. */
export function attributeStates(gladys, srDevice, name, value) {
  const type = findDeviceType(srDevice);
  if (!type) return [];
  return type.attributeStates(deviceIds(gladys, srDevice, type), name, value);
}

/**
 * The SmartRent attributes to send for a Gladys command on a feature.
 * Throws for an unsupported device, a read-only feature or an invalid value.
 */
export function commandAttributes(gladys, srDevice, featureExternalId, value) {
  const type = findDeviceType(srDevice);
  if (!type) {
    throw new Error(`Unsupported SmartRent device ${srDevice.id}`);
  }
  const prefix = `${deviceIds(gladys, srDevice, type).device}:`;
  if (!featureExternalId.startsWith(prefix)) {
    throw new Error(`Feature ${featureExternalId} does not belong to device ${srDevice.id}`);
  }
  return type.command(featureExternalId.slice(prefix.length), value);
}
