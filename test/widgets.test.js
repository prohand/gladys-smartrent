import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../src/app.js';
import { OVERVIEW_ACTIONS, OVERVIEW_WIDGET } from '../src/widgets.js';
import {
  CREDENTIALS,
  attributeFrame,
  createFakeSmartRent,
  createFakeWebSocketClass,
  flush,
} from './helpers.js';

async function setup({ config = CREDENTIALS, devices } = {}) {
  const cloud = createFakeSmartRent(devices ? { devices } : undefined);
  const FakeWebSocket = createFakeWebSocketClass();
  const gladys = createFakeGladys({ config: { ...config } });
  const service = registerHandlers(gladys, { fetch: cloud.fetch, WebSocketImpl: FakeWebSocket });
  await gladys.connect();
  await flush();
  FakeWebSocket.last?.open();
  return { cloud, FakeWebSocket, gladys, service };
}

async function getContent(gladys) {
  const ack = await gladys.fake.widgetGet(OVERVIEW_WIDGET, {
    settings: {},
    language: 'en',
    units: 'us',
  });
  assert.equal(ack.success, true);
  return ack.data.content;
}

test('the overview is rendered exactly as sent', async (t) => {
  const { gladys, service } = await setup();
  t.after(() => service.stop());
  const content = await getContent(gladys);
  // [] = nothing the core would drop, truncate or trim to the content budget.
  assert.deepEqual(validateWidgetContent(content), []);
  const tiles = content.components.filter((component) => component.type === 'value');
  assert.equal(tiles[0].value, '1/1', 'one lock, locked');
  assert.equal(tiles[0].color, WIDGET_COLORS.SUCCESS);
  assert.equal(
    tiles[1].device_feature,
    'ext:test-integration:thermostat:102:temperature',
    'live temperature tile',
  );
});

test('the live tiles reference features the integration publishes', async (t) => {
  const { gladys, service } = await setup();
  t.after(() => service.stop());
  const featureIds = new Set(
    gladys.fake.discoveredDevices.flatMap((device) => device.features.map((f) => f.external_id)),
  );
  const content = await getContent(gladys);
  for (const tile of content.components.filter((c) => c.device_feature)) {
    assert.ok(featureIds.has(tile.device_feature), `unknown feature ${tile.device_feature}`);
  }
});

test('a leak, an unlocked door and an offline device need attention first', async (t) => {
  const { gladys, service, cloud, FakeWebSocket } = await setup();
  t.after(() => service.stop());
  cloud.state.devices.find((device) => device.id === 103).online = false;
  await service.refresh();
  FakeWebSocket.last.receive(attributeFrame(105, 'leak', 'true'));
  FakeWebSocket.last.receive(attributeFrame(101, 'locked', 'false'));
  await flush();
  const content = await getContent(gladys);
  assert.deepEqual(validateWidgetContent(content), []);
  const { items } = content.components.find((component) => component.type === 'status');
  assert.deepEqual(
    items.slice(0, 3).map((item) => [item.label, item.color]),
    [
      ['Water heater leak', WIDGET_COLORS.DANGER],
      ['Kitchen light', WIDGET_COLORS.DANGER],
      ['Front door', WIDGET_COLORS.WARNING],
    ],
  );
  const lockTile = content.components.find((component) => component.type === 'value');
  assert.equal(lockTile.value, '0/1');
});

test('the texts are translated in the four languages', async (t) => {
  const { gladys, service } = await setup();
  t.after(() => service.stop());
  const content = await getContent(gladys);
  const button = content.components.find((component) => component.type === 'button');
  assert.deepEqual(Object.keys(button.label).sort(), ['de', 'en', 'es', 'fr']);
});

test('"Lock all" and "Refresh" are handled and answer a short toast', async (t) => {
  const { gladys, service, FakeWebSocket } = await setup();
  t.after(() => service.stop());
  FakeWebSocket.last.receive(attributeFrame(101, 'locked', 'false'));
  await flush();
  const content = await getContent(gladys);
  const buttons = content.components.filter((c) => c.type === 'button' && c.action);
  assert.deepEqual(
    buttons.map((button) => button.action.key),
    [OVERVIEW_ACTIONS.LOCK_ALL, OVERVIEW_ACTIONS.REFRESH],
  );
  assert.equal(buttons[0].action.confirm, true, 'locking asks for a confirmation');
  for (const { action } of buttons) {
    const ack = await gladys.fake.widgetAction(OVERVIEW_WIDGET, action.key, action.params ?? {}, {
      settings: {},
    });
    assert.equal(ack.success, true, action.key);
    const message = ack.data.message;
    assert.ok(message.en.length <= 200, 'toasts are capped at 200 characters');
    assert.ok(message.fr && message.de && message.es);
  }
  const lockCommand = FakeWebSocket.last.sent.find((frame) => frame[3] === 'update_attributes');
  assert.deepEqual(lockCommand[4].attributes, [{ name: 'locked', value: 'true' }]);
});

test('an unknown widget action fails, so the user sees the error', async (t) => {
  const { gladys, service } = await setup();
  t.after(() => service.stop());
  const ack = await gladys.fake.widgetAction(OVERVIEW_WIDGET, 'unknown', {}, { settings: {} });
  assert.equal(ack.success, false);
  assert.match(ack.error, /Unknown widget action/);
});

test('while not connected, the widget explains why', async (t) => {
  const { gladys, service } = await setup({ config: {} });
  t.after(() => service.stop());
  const content = await getContent(gladys);
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(content.components[0].type, 'text');
  assert.match(content.components[0].text.en, /e-mail and password/);
});

test('an account without supported devices shows an empty state', async (t) => {
  const { gladys, service } = await setup({ devices: [] });
  t.after(() => service.stop());
  const content = await getContent(gladys);
  assert.deepEqual(validateWidgetContent(content), []);
  assert.match(content.components[0].text.en, /No supported/);
});
