import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SmartRentSocket } from '../src/smartrent/socket.js';
import { attributeFrame, createFakeWebSocketClass, flush } from './helpers.js';

function createSocket(overrides = {}) {
  const FakeWebSocket = createFakeWebSocketClass();
  const received = [];
  const statuses = [];
  const socket = new SmartRentSocket({
    WebSocketImpl: FakeWebSocket,
    getToken: async () => 'token/1',
    onAttribute: (deviceId, payload) => received.push({ deviceId, payload }),
    onStatus: (connected) => statuses.push(connected),
    ...overrides,
  });
  return { socket, FakeWebSocket, received, statuses };
}

test('the socket joins one topic per device and relays the attribute changes', async () => {
  const { socket, FakeWebSocket, received, statuses } = createSocket();
  socket.start([101, 102]);
  await flush();
  const ws = FakeWebSocket.last;
  assert.equal(
    ws.url,
    'wss://control.smartrent.com/socket/websocket?token=token%2F1&vsn=2.0.0',
    'the token travels URL-encoded',
  );
  ws.open();
  assert.deepEqual(statuses, [true]);
  assert.deepEqual(
    ws.sent.map((frame) => [frame[2], frame[3]]),
    [
      ['devices:101', 'phx_join'],
      ['devices:102', 'phx_join'],
    ],
  );

  ws.receive(attributeFrame(101, 'locked', 'false'));
  ws.receive([null, '1', 'devices:101', 'phx_reply', { status: 'ok', response: {} }]);
  assert.deepEqual(received, [
    {
      deviceId: '101',
      payload: {
        device_id: 101,
        type: 'attribute_state',
        name: 'locked',
        last_read_state: 'false',
      },
    },
  ]);
  socket.stop();
});

test('a command is an update_attributes frame on the device topic', async () => {
  const { socket, FakeWebSocket } = createSocket();
  socket.start([101]);
  await flush();
  FakeWebSocket.last.open();
  socket.sendCommand(101, [{ name: 'locked', value: 'true' }]);
  const [joinRef, , topic, event, payload] = FakeWebSocket.last.sent.at(-1);
  assert.equal(topic, 'devices:101');
  assert.equal(event, 'update_attributes');
  assert.equal(joinRef, FakeWebSocket.last.sent[0][0], 'sent with the join ref of the topic');
  assert.deepEqual(payload, { device_id: 101, attributes: [{ name: 'locked', value: 'true' }] });
  socket.stop();
});

test('a command while the socket is down fails with a clear message', () => {
  const { socket } = createSocket();
  assert.throws(() => socket.sendCommand(101, [{ name: 'on', value: 'true' }]), /not open/);
});

test('new devices are joined on a live socket', async () => {
  const { socket, FakeWebSocket } = createSocket();
  socket.start([101]);
  await flush();
  FakeWebSocket.last.open();
  socket.setDevices([101, 103]);
  const joins = FakeWebSocket.last.sent.filter((frame) => frame[3] === 'phx_join');
  assert.deepEqual(
    joins.map((frame) => frame[2]),
    ['devices:101', 'devices:103'],
  );
  socket.stop();
});

test('the socket sends a heartbeat and reconnects after a close', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const { socket, FakeWebSocket, statuses } = createSocket();
  socket.start([101]);
  await flush();
  FakeWebSocket.last.open();
  t.mock.timers.tick(30_000);
  assert.deepEqual(FakeWebSocket.last.sent.at(-1).slice(2, 4), ['phoenix', 'heartbeat']);

  FakeWebSocket.last.serverClose();
  assert.deepEqual(statuses, [true, false]);
  assert.equal(FakeWebSocket.instances.length, 1);
  t.mock.timers.tick(2_000);
  await flush();
  assert.equal(FakeWebSocket.instances.length, 2, 'a new socket after the backoff');
  socket.stop();
});

test('a channel error triggers a reconnection with a fresh token', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  let tokens = 0;
  const { socket, FakeWebSocket } = createSocket({
    getToken: async () => {
      tokens += 1;
      return `token-${tokens}`;
    },
  });
  socket.start([101]);
  await flush();
  FakeWebSocket.last.open();
  FakeWebSocket.last.receive([null, null, 'devices:101', 'phx_error', {}]);
  assert.equal(socket.connected, false);
  t.mock.timers.tick(2_000);
  await flush();
  assert.match(FakeWebSocket.last.url, /token=token-2/);
  socket.stop();
});

test('stop() closes the socket and cancels the reconnection', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const { socket, FakeWebSocket } = createSocket();
  socket.start([101]);
  await flush();
  FakeWebSocket.last.open();
  FakeWebSocket.last.serverClose();
  socket.stop();
  t.mock.timers.tick(60_000);
  await flush();
  assert.equal(FakeWebSocket.instances.length, 1);
});
