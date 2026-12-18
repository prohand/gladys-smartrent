// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`), registered by src/app.js with
// `gladys.onSceneAction(key, ...)`.
//
//   - `fields` arrive RESOLVED (scene variables substituted, defaults applied,
//     validated by the core); a `"source": "devices"` field is the chosen
//     device external_id — any device of the integration, so the handlers
//     check its type;
//   - each handler resolves the declared `outputs` (scalars only);
//   - throwing fails THIS action only: the scene logs it and continues.
//   - no scene event is ever fired as a consequence of an action (the lock
//     events come from what the lock reports, not from the command).
//
// Scene TRIGGERS are fired by src/service.js (publishSceneEvent).
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'scenes' });

export const SCENE_ACTIONS = {
  async refresh_devices(service) {
    logger.info('Scene action refresh_devices');
    if (!service.connected) {
      throw new Error('The integration is not connected to SmartRent');
    }
    return service.refresh();
  },

  async set_lock(service, { fields }) {
    logger.info(`Scene action set_lock <- ${fields.device} (${fields.action})`);
    const locked = fields.action !== 'unlock';
    await service.setLocked(fields.device, locked);
    return { locked };
  },

  async lock_all(service) {
    logger.info('Scene action lock_all');
    return { locked_count: await service.lockAll() };
  },

  async set_thermostat(service, { fields }) {
    logger.info(`Scene action set_thermostat <- ${fields.device}`);
    const updated = await service.setThermostat(fields.device, {
      mode: fields.mode,
      fan_mode: fields.fan_mode,
      heating_setpoint: fields.heating_setpoint,
      cooling_setpoint: fields.cooling_setpoint,
    });
    return { updated_count: updated };
  },
};
