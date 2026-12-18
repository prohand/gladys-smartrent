// -----------------------------------------------------------------------------
// SmartRent door lock (`entry_control`).
//
// Attributes: `locked` ("true"/"false") and `notifications`, the last event
// told by the lock ("Unlocked by keypad", "Auto-locked"...). Command: set
// `locked` to "true" or "false".
// -----------------------------------------------------------------------------

import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';
import { parseBinary, parseText } from './attributes.js';

export const LOCK_FEATURES = { LOCKED: 'locked', LAST_EVENT: 'last-event' };

export const lock = {
  // Namespace of the external ids: forever.
  key: 'lock',

  matches(device) {
    return device.type === 'entry_control';
  },

  features(ids) {
    return [
      {
        name: 'Lock',
        external_id: ids.feature(LOCK_FEATURES.LOCKED),
        category: DEVICE_FEATURE_CATEGORIES.LOCK,
        type: DEVICE_FEATURE_TYPES.LOCK.BINARY,
        min: 0,
        max: 1,
        read_only: false,
        // The lock confirms through the real-time socket.
        has_feedback: true,
        keep_history: true,
      },
      {
        name: 'Last lock event',
        external_id: ids.feature(LOCK_FEATURES.LAST_EVENT),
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
    if (name === 'locked') {
      const locked = parseBinary(value);
      return locked === null
        ? []
        : [{ device_feature_external_id: ids.feature(LOCK_FEATURES.LOCKED), state: locked }];
    }
    if (name === 'notifications') {
      const text = parseText(value);
      return text === null
        ? []
        : [{ device_feature_external_id: ids.feature(LOCK_FEATURES.LAST_EVENT), text }];
    }
    return [];
  },

  command(featureKey, value) {
    if (featureKey === LOCK_FEATURES.LOCKED) {
      return [{ name: 'locked', value: Number(value) === 1 ? 'true' : 'false' }];
    }
    throw new Error(`The lock feature "${featureKey}" cannot be controlled`);
  },
};
