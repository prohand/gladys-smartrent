// -----------------------------------------------------------------------------
// Manifest actions: buttons of the Configuration screen (manifest `actions`),
// registered by src/app.js with `gladys.onAction(key, ...)`. The resolved
// message is shown under the button.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { STATUS } from './service.js';
import { MESSAGES, connectedMessage } from './messages.js';

const logger = createLogger({ name: 'actions' });

const STATUS_MESSAGES = {
  [STATUS.NOT_CONFIGURED]: MESSAGES.notConfigured,
  [STATUS.AUTH_FAILED]: MESSAGES.invalidCredentials,
  [STATUS.ERROR]: MESSAGES.unreachable,
};

export const ACTIONS = {
  // Reconnect with the saved configuration and tell what was found. On an
  // account with two-factor authentication, it also asks SmartRent for a new
  // code when the previous one expired.
  async test_connection(service) {
    logger.info('Action test_connection');
    await service.start(service.config);
    if (service.connected) {
      return connectedMessage(service.devices.size, service.hubs.length);
    }
    if (service.status === STATUS.TFA_REQUIRED) {
      return MESSAGES.tfaRequired;
    }
    return STATUS_MESSAGES[service.status] ?? MESSAGES.notConnected;
  },
};
