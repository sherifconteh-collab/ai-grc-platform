'use strict';
process.env.NODE_ENV = 'test';
jest.mock('../../src/config/database', () => ({ query: jest.fn() }));
const dgram = require('dgram');
const dns = require('dns');
const { forwardEventDirect } = require('../../src/services/siemService');
const cfg = { provider: 'syslog', syslog_protocol: 'udp', syslog_host: 'logs.example.com' };
afterEach(() => jest.restoreAllMocks());
test('public UDP destination uses a real local wildcard bind', async () => {
  jest.spyOn(dns.promises, 'lookup').mockResolvedValue([{ address: '203.0.113.9', family: 4 }]);
  const create = dgram.createSocket;
  const spy = jest.spyOn(dgram, 'createSocket').mockImplementation((options) => {
    const socket = create(options);
    socket.send = (buf, port, host, done) => {
      expect(host).toBe('203.0.113.9');
      socket.bind(0, () => done(null));
    };
    return socket;
  });
  await expect(forwardEventDirect(cfg, 'event', {})).resolves.toBe('sent');
  expect(spy).toHaveBeenCalledWith('udp4');
});
test('mixed public/private DNS answers are refused before socket creation', async () => {
  jest.spyOn(dns.promises, 'lookup').mockResolvedValue([{ address: '203.0.113.9', family: 4 }, { address: '127.0.0.1', family: 4 }]);
  const create = jest.spyOn(dgram, 'createSocket');
  await expect(forwardEventDirect(cfg, 'event', {})).rejects.toMatchObject({ code: 'EPRIVATEHOST' });
  expect(create).not.toHaveBeenCalled();
});
test('socket errors reject the send and close the socket', async () => {
  jest.spyOn(dns.promises, 'lookup').mockResolvedValue([{ address: '203.0.113.9', family: 4 }]);
  const { EventEmitter } = require('events');
  const socket = new EventEmitter();
  socket.close = jest.fn();
  socket.send = () => setImmediate(() => socket.emit('error', new Error('bind failed')));
  jest.spyOn(dgram, 'createSocket').mockReturnValue(socket);
  await expect(forwardEventDirect(cfg, 'event', {})).rejects.toThrow('bind failed');
  expect(socket.close).toHaveBeenCalledTimes(1);
});
