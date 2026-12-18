// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`), registered by src/app.js with
// `gladys.onWidgetGet` / `gladys.onWidgetAction`.
//
// `smartrent_overview` shows the essentials of the apartment at a glance:
// how many doors are locked, the live temperature of the thermostats, the
// state of every lock and leak sensor, the devices offline — with two
// shortcuts, "Lock all" and "Refresh". The content is declarative (the core
// renders it); src/service.js nudges it when a lock, a leak or the
// connection changes.
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { OVERVIEW_WIDGET, STATUS } from './service.js';
import { deviceIds, deviceName, findDeviceType } from './devices/index.js';
import { attributeValue, parseBinary } from './devices/attributes.js';
import { lock } from './devices/lock.js';
import { thermostat, THERMOSTAT_FEATURES } from './devices/thermostat.js';
import { leakSensor } from './devices/sensors.js';
import { MESSAGES, lockedAllMessage, refreshedMessage } from './messages.js';

const logger = createLogger({ name: 'widgets' });

export { OVERVIEW_WIDGET };

export const OVERVIEW_ACTIONS = { LOCK_ALL: 'lock_all', REFRESH: 'refresh' };

const MAX_STATUS_ITEMS = 10;
const MAX_TEMPERATURE_TILES = 2;

const TEXT = {
  locks: {
    en: 'Locked doors',
    fr: 'Portes verrouillées',
    de: 'Verriegelte Türen',
    es: 'Puertas cerradas',
  },
  locked: { en: 'Locked', fr: 'Verrouillée', de: 'Verriegelt', es: 'Cerrada' },
  unlocked: { en: 'Unlocked', fr: 'Déverrouillée', de: 'Entriegelt', es: 'Abierta' },
  leak: { en: 'Leak!', fr: 'Fuite !', de: 'Leck!', es: '¡Fuga!' },
  dry: { en: 'Dry', fr: 'Sec', de: 'Trocken', es: 'Seco' },
  offline: { en: 'Offline', fr: 'Hors ligne', de: 'Offline', es: 'Sin conexión' },
  unknown: { en: 'Unknown', fr: 'Inconnu', de: 'Unbekannt', es: 'Desconocido' },
  lockAll: { en: 'Lock all', fr: 'Tout verrouiller', de: 'Alle verriegeln', es: 'Cerrar todo' },
  refresh: { en: 'Refresh', fr: 'Actualiser', de: 'Aktualisieren', es: 'Actualizar' },
  noDevice: {
    en: 'No supported SmartRent device on this account.',
    fr: 'Aucun appareil SmartRent compatible sur ce compte.',
    de: 'Kein unterstütztes SmartRent-Gerät in diesem Konto.',
    es: 'Ningún dispositivo SmartRent compatible en esta cuenta.',
  },
};

const STATUS_TEXTS = {
  [STATUS.NOT_CONFIGURED]: MESSAGES.notConfigured,
  [STATUS.TFA_REQUIRED]: MESSAGES.tfaRequired,
  [STATUS.AUTH_FAILED]: MESSAGES.invalidCredentials,
  [STATUS.ERROR]: MESSAGES.unreachable,
};

function lockItem(device) {
  const locked = parseBinary(attributeValue(device, 'locked'));
  return {
    label: deviceName(device).slice(0, 40),
    icon: locked === 0 ? 'unlock' : 'lock',
    value: locked === null ? TEXT.unknown : locked === 1 ? TEXT.locked : TEXT.unlocked,
    color:
      locked === null
        ? WIDGET_COLORS.NEUTRAL
        : locked === 1
          ? WIDGET_COLORS.SUCCESS
          : WIDGET_COLORS.WARNING,
  };
}

function leakItem(device) {
  const leak = parseBinary(attributeValue(device, 'leak'));
  return {
    label: deviceName(device).slice(0, 40),
    icon: 'droplet',
    value: leak === 1 ? TEXT.leak : leak === 0 ? TEXT.dry : TEXT.unknown,
    color: leak === 1 ? WIDGET_COLORS.DANGER : WIDGET_COLORS.SUCCESS,
  };
}

function offlineItem(device) {
  return {
    label: deviceName(device).slice(0, 40),
    icon: 'wifi-off',
    value: TEXT.offline,
    color: WIDGET_COLORS.DANGER,
  };
}

/** The content of the overview widget, from the cached SmartRent devices. */
export function buildOverviewContent(service) {
  if (!service.connected) {
    return {
      ttl_seconds: 60,
      components: [{ type: 'text', text: STATUS_TEXTS[service.status] ?? MESSAGES.notConnected }],
    };
  }
  const devices = [...service.devices.values()];
  if (devices.length === 0) {
    return { ttl_seconds: 300, components: [{ type: 'text', text: TEXT.noDevice }] };
  }
  const locks = devices.filter((device) => findDeviceType(device) === lock);
  const thermostats = devices.filter((device) => findDeviceType(device) === thermostat);
  const leaks = devices.filter((device) => findDeviceType(device) === leakSensor);
  const components = [];

  if (locks.length > 0) {
    const lockedCount = locks.filter(
      (device) => parseBinary(attributeValue(device, 'locked')) === 1,
    ).length;
    components.push({
      type: 'value',
      label: TEXT.locks,
      icon: 'lock',
      value: `${lockedCount}/${locks.length}`,
      color: lockedCount === locks.length ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.WARNING,
    });
  }
  // Live tiles: they follow the published states without any refresh.
  for (const device of thermostats.slice(0, MAX_TEMPERATURE_TILES)) {
    components.push({
      type: 'value',
      label: deviceName(device).slice(0, 24),
      icon: 'thermometer',
      device_feature: deviceIds(service.gladys, device).feature(THERMOSTAT_FEATURES.TEMPERATURE),
    });
  }

  // What needs attention first: leaks, offline devices, unlocked doors.
  const items = [
    ...leaks.filter((device) => parseBinary(attributeValue(device, 'leak')) === 1).map(leakItem),
    ...devices.filter((device) => device.online === false).map(offlineItem),
    ...locks.map(lockItem),
    ...leaks.filter((device) => parseBinary(attributeValue(device, 'leak')) !== 1).map(leakItem),
  ].slice(0, MAX_STATUS_ITEMS);
  if (items.length > 0) {
    components.push({ type: 'status', items });
  }

  if (locks.length > 0) {
    components.push({
      type: 'button',
      label: TEXT.lockAll,
      icon: 'lock',
      style: 'primary',
      action: { key: OVERVIEW_ACTIONS.LOCK_ALL, confirm: true },
    });
  }
  components.push({
    type: 'button',
    label: TEXT.refresh,
    icon: 'refresh-cw',
    style: 'secondary',
    action: { key: OVERVIEW_ACTIONS.REFRESH },
  });

  return {
    // The service nudges the widget on every lock, leak or connection
    // change: the TTL is only a safety net.
    ttl_seconds: 300,
    components,
  };
}

export const WIDGETS = {
  [OVERVIEW_WIDGET]: {
    async get(service) {
      logger.debug(`onWidgetGet <- ${OVERVIEW_WIDGET}`);
      return buildOverviewContent(service);
    },

    async action(service, { actionKey }) {
      logger.info(`onWidgetAction <- ${OVERVIEW_WIDGET}.${actionKey}`);
      if (actionKey === OVERVIEW_ACTIONS.LOCK_ALL) {
        return lockedAllMessage(await service.lockAll());
      }
      if (actionKey === OVERVIEW_ACTIONS.REFRESH) {
        if (!service.connected) {
          throw new Error(MESSAGES.notConnected.en);
        }
        const { device_count: deviceCount } = await service.refresh();
        return refreshedMessage(deviceCount);
      }
      // Throwing acks the action as failed: the message reaches the user.
      throw new Error(`Unknown widget action: ${actionKey}`);
    },
  },
};
