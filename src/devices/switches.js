// -----------------------------------------------------------------------------
// SmartRent switches: on/off (`switch_binary`, attribute `on`) and dimmers
// (`switch_multilevel`, attribute `level`, 0 to 100).
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import { parseBinary, parseNumber } from './attributes.js';

export const SWITCH_FEATURES = { ON_OFF: 'on-off', LEVEL: 'level' };

export const binarySwitch = {
  key: 'switch',

  matches(device) {
    return device.type === 'switch_binary';
  },

  features(ids) {
    return [
      {
        name: 'On/Off',
        external_id: ids.feature(SWITCH_FEATURES.ON_OFF),
        category: DEVICE_FEATURE_CATEGORIES.SWITCH,
        type: DEVICE_FEATURE_TYPES.SWITCH.BINARY,
        min: 0,
        max: 1,
        read_only: false,
        has_feedback: true,
        keep_history: true,
      },
    ];
  },

  attributeStates(ids, name, value) {
    if (name !== 'on') return [];
    const on = parseBinary(value);
    return on === null
      ? []
      : [{ device_feature_external_id: ids.feature(SWITCH_FEATURES.ON_OFF), state: on }];
  },

  command(featureKey, value) {
    if (featureKey === SWITCH_FEATURES.ON_OFF) {
      return [{ name: 'on', value: Number(value) === 1 ? 'true' : 'false' }];
    }
    throw new Error(`The switch feature "${featureKey}" cannot be controlled`);
  },
};

export const multilevelSwitch = {
  key: 'dimmer',

  matches(device) {
    return device.type === 'switch_multilevel';
  },

  features(ids) {
    return [
      {
        name: 'Level',
        external_id: ids.feature(SWITCH_FEATURES.LEVEL),
        category: DEVICE_FEATURE_CATEGORIES.SWITCH,
        type: DEVICE_FEATURE_TYPES.SWITCH.DIMMER,
        unit: DEVICE_FEATURE_UNITS.PERCENT,
        min: 0,
        max: 100,
        read_only: false,
        has_feedback: true,
        keep_history: true,
      },
    ];
  },

  attributeStates(ids, name, value) {
    if (name !== 'level') return [];
    const level = parseNumber(value);
    return level === null
      ? []
      : [
          {
            device_feature_external_id: ids.feature(SWITCH_FEATURES.LEVEL),
            state: Math.round(level),
          },
        ];
  },

  command(featureKey, value) {
    if (featureKey === SWITCH_FEATURES.LEVEL) {
      const level = Math.round(Math.min(100, Math.max(0, Number(value))));
      if (!Number.isFinite(level)) {
        throw new Error(`Invalid level: ${value}`);
      }
      return [{ name: 'level', value: String(level) }];
    }
    throw new Error(`The dimmer feature "${featureKey}" cannot be controlled`);
  },
};
