// -----------------------------------------------------------------------------
// SmartRent notification sensors (`sensor_notification`): the attribute names
// tell the kind of sensor — `leak` for a water leak sensor, `motion_binary`
// for a motion sensor. Read-only.
// -----------------------------------------------------------------------------

import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';
import { attributeMap, parseBinary } from './attributes.js';

export const SENSOR_FEATURES = { LEAK: 'leak', MOTION: 'motion' };

function binarySensor({ key, attribute, featureKey, name, category }) {
  return {
    key,

    matches(device) {
      return device.type === 'sensor_notification' && attribute in attributeMap(device);
    },

    features(ids) {
      return [
        {
          name,
          external_id: ids.feature(featureKey),
          category,
          type: DEVICE_FEATURE_TYPES.SENSOR.BINARY,
          min: 0,
          max: 1,
          read_only: true,
          has_feedback: false,
          keep_history: true,
        },
      ];
    },

    attributeStates(ids, attributeName, value) {
      if (attributeName !== attribute) return [];
      const active = parseBinary(value);
      return active === null
        ? []
        : [{ device_feature_external_id: ids.feature(featureKey), state: active }];
    },

    command(featureKey) {
      throw new Error(`The sensor feature "${featureKey}" is read-only`);
    },
  };
}

export const leakSensor = binarySensor({
  key: 'leak-sensor',
  attribute: 'leak',
  featureKey: SENSOR_FEATURES.LEAK,
  name: 'Water leak',
  category: DEVICE_FEATURE_CATEGORIES.LEAK_SENSOR,
});

export const motionSensor = binarySensor({
  key: 'motion-sensor',
  attribute: 'motion_binary',
  featureKey: SENSOR_FEATURES.MOTION,
  name: 'Motion',
  category: DEVICE_FEATURE_CATEGORIES.MOTION_SENSOR,
});
