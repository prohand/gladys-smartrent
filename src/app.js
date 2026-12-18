// -----------------------------------------------------------------------------
// SDK wiring: every Gladys handler, registered before connect(). Kept apart
// from index.js so the tests can run it against the SDK's fake Gladys.
// -----------------------------------------------------------------------------

import { logger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './config.js';
import { SmartRentService } from './service.js';
import { ACTIONS } from './actions.js';
import { SCENE_ACTIONS } from './scenes.js';
import { WIDGETS } from './widgets.js';

/**
 * Register the handlers of the integration on a Gladys client.
 * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
 * @param {object} [options] passed to SmartRentService (tests inject fetch/WebSocket)
 * @returns {SmartRentService}
 */
export function registerHandlers(gladys, options = {}) {
  const service = new SmartRentService(gladys, options);

  // Discovery tab: Gladys asks for the device list.
  gladys.onScanRequest(() => service.scan());

  // The user acts on a feature (lock, setpoint, mode, switch...).
  gladys.onSetValue((device, feature, value) => {
    logger.info(`onSetValue <- ${feature.external_id} = ${value}`);
    return service.setValue(device, feature, value);
  });

  for (const [key, handler] of Object.entries(ACTIONS)) {
    gladys.onAction(key, (fields) => handler(service, { fields }));
  }

  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(key, (fields) => handler(service, { fields }));
  }

  for (const [key, widget] of Object.entries(WIDGETS)) {
    gladys.onWidgetGet(key, (request) => widget.get(service, request));
    gladys.onWidgetAction(key, (actionKey, params, { settings }) =>
      widget.action(service, { actionKey, params, settings }),
    );
  }

  gladys.onConfigUpdated((config) => service.updateConfig(normalizeConfig(config)));

  // Every (re)connection to Gladys restarts from the saved configuration
  // (the stored SmartRent session makes it cheap).
  gladys.on('connected', async () => {
    try {
      await service.start(normalizeConfig(await gladys.getConfig()));
    } catch (err) {
      logger.error('SmartRent start failed', err);
    }
  });

  // Nothing can be published while Gladys is away: pause until it is back.
  gladys.on('disconnected', () => service.stop());

  return service;
}
