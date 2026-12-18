// -----------------------------------------------------------------------------
// SmartRent thermostat (`thermostat`).
//
// Attributes: `current_temp`, `current_humidity`, `heating_setpoint`,
// `cooling_setpoint`, `mode` (off, heat, cool, auto, aux_heat), `fan_mode`
// (auto, on) and `operating_state` (idle, heating, cooling...). SmartRent
// works in degrees Fahrenheit (US apartments): the values are published as
// they come, with the Fahrenheit unit, so a setpoint is never rounded twice.
//
// The modes are SmartRent words, not Gladys numbers: they are published as
// `text`/`select` features whose options are the SmartRent values, and the
// command value is the chosen option.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import { parseNumber, parseText } from './attributes.js';

export const THERMOSTAT_FEATURES = {
  TEMPERATURE: 'temperature',
  HUMIDITY: 'humidity',
  HEATING_SETPOINT: 'heating-setpoint',
  COOLING_SETPOINT: 'cooling-setpoint',
  MODE: 'mode',
  FAN_MODE: 'fan-mode',
  OPERATING_STATE: 'operating-state',
};

export const THERMOSTAT_MODES = ['off', 'heat', 'cool', 'auto', 'aux_heat'];
export const FAN_MODES = ['auto', 'on'];

// Setpoint range accepted by the SmartRent thermostats, in °F.
export const SETPOINT_MIN = 40;
export const SETPOINT_MAX = 95;

const MODE_LABELS = {
  off: 'Off',
  heat: 'Heat',
  cool: 'Cool',
  auto: 'Auto',
  aux_heat: 'Auxiliary heat',
};
const FAN_MODE_LABELS = { auto: 'Auto', on: 'On' };

const NUMERIC_ATTRIBUTES = {
  current_temp: THERMOSTAT_FEATURES.TEMPERATURE,
  heating_setpoint: THERMOSTAT_FEATURES.HEATING_SETPOINT,
  cooling_setpoint: THERMOSTAT_FEATURES.COOLING_SETPOINT,
};
const TEXT_ATTRIBUTES = {
  mode: THERMOSTAT_FEATURES.MODE,
  fan_mode: THERMOSTAT_FEATURES.FAN_MODE,
  operating_state: THERMOSTAT_FEATURES.OPERATING_STATE,
};

function setpointFeature(ids, key, name) {
  return {
    name,
    external_id: ids.feature(key),
    category: DEVICE_FEATURE_CATEGORIES.THERMOSTAT,
    type: DEVICE_FEATURE_TYPES.THERMOSTAT.TARGET_TEMPERATURE,
    unit: DEVICE_FEATURE_UNITS.FAHRENHEIT,
    min: SETPOINT_MIN,
    max: SETPOINT_MAX,
    step: 1,
    read_only: false,
    has_feedback: true,
    keep_history: true,
  };
}

function selectFeature(ids, key, name, values, labels) {
  return {
    name,
    external_id: ids.feature(key),
    category: DEVICE_FEATURE_CATEGORIES.TEXT,
    type: DEVICE_FEATURE_TYPES.TEXT.SELECT,
    min: 0,
    max: 0,
    read_only: false,
    has_feedback: true,
    keep_history: true,
    supported_options: values.map((value, index) => ({
      value,
      label: labels[value],
      sort_order: index,
    })),
  };
}

/** A setpoint typed in Gladys, checked and rounded to what the thermostat takes. */
export function toSetpoint(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < SETPOINT_MIN || number > SETPOINT_MAX) {
    throw new Error(`Setpoint out of range (${SETPOINT_MIN}-${SETPOINT_MAX} °F): ${value}`);
  }
  return String(Math.round(number));
}

export function toMode(value) {
  if (!THERMOSTAT_MODES.includes(value)) {
    throw new Error(`Unknown thermostat mode: ${value}`);
  }
  return value;
}

export function toFanMode(value) {
  if (!FAN_MODES.includes(value)) {
    throw new Error(`Unknown fan mode: ${value}`);
  }
  return value;
}

export const thermostat = {
  key: 'thermostat',

  matches(device) {
    return device.type === 'thermostat';
  },

  features(ids) {
    return [
      {
        name: 'Temperature',
        external_id: ids.feature(THERMOSTAT_FEATURES.TEMPERATURE),
        category: DEVICE_FEATURE_CATEGORIES.TEMPERATURE_SENSOR,
        type: DEVICE_FEATURE_TYPES.SENSOR.DECIMAL,
        unit: DEVICE_FEATURE_UNITS.FAHRENHEIT,
        min: -40,
        max: 140,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
      {
        name: 'Humidity',
        external_id: ids.feature(THERMOSTAT_FEATURES.HUMIDITY),
        category: DEVICE_FEATURE_CATEGORIES.HUMIDITY_SENSOR,
        type: DEVICE_FEATURE_TYPES.SENSOR.DECIMAL,
        unit: DEVICE_FEATURE_UNITS.PERCENT,
        min: 0,
        max: 100,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
      setpointFeature(ids, THERMOSTAT_FEATURES.HEATING_SETPOINT, 'Heating setpoint'),
      setpointFeature(ids, THERMOSTAT_FEATURES.COOLING_SETPOINT, 'Cooling setpoint'),
      selectFeature(ids, THERMOSTAT_FEATURES.MODE, 'Mode', THERMOSTAT_MODES, MODE_LABELS),
      selectFeature(ids, THERMOSTAT_FEATURES.FAN_MODE, 'Fan mode', FAN_MODES, FAN_MODE_LABELS),
      {
        name: 'Operating state',
        external_id: ids.feature(THERMOSTAT_FEATURES.OPERATING_STATE),
        category: DEVICE_FEATURE_CATEGORIES.TEXT,
        type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
        min: 0,
        max: 0,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
    ];
  },

  attributeStates(ids, name, value) {
    if (name in NUMERIC_ATTRIBUTES) {
      const number = parseNumber(value);
      return number === null
        ? []
        : [{ device_feature_external_id: ids.feature(NUMERIC_ATTRIBUTES[name]), state: number }];
    }
    if (name === 'current_humidity') {
      // Thermostats without a humidity sensor report 0: nothing to publish.
      const humidity = parseNumber(value);
      return humidity === null || humidity <= 0
        ? []
        : [
            {
              device_feature_external_id: ids.feature(THERMOSTAT_FEATURES.HUMIDITY),
              state: humidity,
            },
          ];
    }
    if (name in TEXT_ATTRIBUTES) {
      const text = parseText(value);
      return text === null
        ? []
        : [{ device_feature_external_id: ids.feature(TEXT_ATTRIBUTES[name]), text }];
    }
    return [];
  },

  command(featureKey, value) {
    switch (featureKey) {
      case THERMOSTAT_FEATURES.HEATING_SETPOINT:
        return [{ name: 'heating_setpoint', value: toSetpoint(value) }];
      case THERMOSTAT_FEATURES.COOLING_SETPOINT:
        return [{ name: 'cooling_setpoint', value: toSetpoint(value) }];
      case THERMOSTAT_FEATURES.MODE:
        return [{ name: 'mode', value: toMode(String(value)) }];
      case THERMOSTAT_FEATURES.FAN_MODE:
        return [{ name: 'fan_mode', value: toFanMode(String(value)) }];
      default:
        throw new Error(`The thermostat feature "${featureKey}" cannot be controlled`);
    }
  },
};
