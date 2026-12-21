'use strict';

process.env.NODE_ENV = 'test';

jest.mock('../../src/config/database', () => ({ query: jest.fn() }));
jest.mock('../../src/utils/netGuard', () => ({
  safeFetch: jest.fn(),
  guardedLookup: jest.fn(),
  resolvePinnedAddress: jest.fn(),
  assertPublicHostLiteral: jest.requireActual('../../src/utils/netGuard').assertPublicHostLiteral
}));

const dgram = require('dgram');
const net = require('net');
const { safeFetch, guardedLookup, resolvePinnedAddress } = require('../../src/utils/netGuard');
const siem = require('../../src/services/siemService');

beforeEach(() => {
  jest.clearAllMocks();
  resolvePinnedAddress.mockImplementation(async (host) => {
    require('../../src/utils/netGuard').assertPublicHostLiteral(host);
    return { address: host === 'logs.example.com' ? '203.0.113.9' : host, family: 4 };
  });
});

describe('SIEM HTTP destinations', () => {
  const cfg = { provider: 'webhook', endpoint_url: 'https://siem.example.com/in', api_key: 'k' };

  test('send through safeFetch and do not return the remote body', async () => {
    safeFetch.mockResolvedValue(new Response('internal page contents', { status: 200 }));
    const out = await siem.forwardEventDirect(cfg, 'x.y', { a: 1 });
    expect(safeFetch).toHaveBeenCalledTimes(1);
    expect(safeFetch.mock.calls[0][0]).toBe('https://siem.example.com/in');
    expect(safeFetch.mock.calls[0][1].method).toBe('POST');
    expect(out).toBe('HTTP 200');
    expect(String(out)).not.toMatch(/internal/);
  });

  test('an error status reports the code without the body', async () => {
    safeFetch.mockResolvedValue(new Response('secret stack trace', { status: 500 }));
    await expect(siem.forwardEventDirect(cfg, 'x.y', {})).rejects.toThrow(/^HTTP 500$/);
  });

  test('a refused private target surfaces the guard error', async () => {
    safeFetch.mockRejectedValue(new Error('URL must not point to a private network host'));
    await expect(siem.forwardEventDirect({ ...cfg, endpoint_url: 'https://[::ffff:7f00:1]/' }, 'x', {}))
      .rejects.toThrow(/private network host/);
  });

  test('splunk and elastic use the guard too', async () => {
    safeFetch.mockImplementation(async () => new Response('', { status: 200 }));
    await siem.forwardEventDirect({ provider: 'splunk', endpoint_url: 'https://s.example.com/e', api_key: 'k' }, 'x', {});
    await siem.forwardEventDirect({ provider: 'elastic', endpoint_url: 'https://e.example.com', api_key: 'k' }, 'x', {});
    expect(safeFetch).toHaveBeenCalledTimes(2);
  });
});

describe('syslog', () => {
  test('syslogField removes line breaks and control characters', () => {
    expect(siem.syslogField('a\r\n<134>forged\nline')).toBe('a <134>forged line');
    expect(siem.syslogField(null)).toBe('');
  });

  test('the event type cannot start a new line and sockets use the guarded lookup', async () => {
    const sent = [];
    const spy = jest.spyOn(dgram, 'createSocket').mockImplementation((opts) => {
      expect(opts).toBe('udp4');
      return { once: () => {}, send: (buf, port, host, cb) => { sent.push(buf.toString()); cb(null); }, close: () => {} };
    });
    await siem.forwardEventDirect({ provider: 'syslog', syslog_host: 'logs.example.com', syslog_port: 514, syslog_protocol: 'udp' },
      'evt\n<134>forged', { note: 'a\nb' });
    spy.mockRestore();
    expect(sent).toHaveLength(1);
    expect(sent[0].match(/\n/g)).toHaveLength(1);
    expect(sent[0].endsWith('\n')).toBe(true);
  });

  test.each([
    ['udp', '10.0.0.5'], ['tcp', '127.0.0.1'], ['tls', '169.254.169.254'], ['udp', '::1'], ['tcp', '[::1]'], ['udp', '::ffff:7f00:1']
  ])('%s syslog to the private address literal %s is refused before any socket opens', async (proto, host) => {
    const udp = jest.spyOn(dgram, 'createSocket');
    const tcp = jest.spyOn(net, 'createConnection');
    await expect(siem.forwardEventDirect({ provider: 'syslog', syslog_host: host, syslog_protocol: proto }, 'x', {}))
      .rejects.toMatchObject({ code: 'EPRIVATEHOST' });
    expect(udp).not.toHaveBeenCalled();
    expect(tcp).not.toHaveBeenCalled();
    udp.mockRestore();
    tcp.mockRestore();
  });

  test('a public address literal is allowed through to the socket', async () => {
    const sent = [];
    const spy = jest.spyOn(dgram, 'createSocket').mockImplementation(() => ({ once: () => {}, send: (buf, port, host, cb) => { sent.push(host); cb(null); }, close: () => {} }));
    await siem.forwardEventDirect({ provider: 'syslog', syslog_host: '203.0.113.9', syslog_protocol: 'udp' }, 'x', {});
    spy.mockRestore();
    expect(sent).toEqual(['203.0.113.9']);
  });

  test('tcp connections pass the guarded lookup and a refused address rejects', async () => {
    const spy = jest.spyOn(net, 'createConnection').mockImplementation((opts) => {
      expect(opts.lookup).toBe(guardedLookup);
      const handlers = {};
      const socket = { on: (e, f) => { handlers[e] = f; }, setTimeout: () => {} };
      setImmediate(() => handlers.error(Object.assign(new Error('URL must not point to a private network host'), { code: 'EPRIVATEHOST' })));
      return socket;
    });
    await expect(siem.forwardEventDirect({ provider: 'syslog', syslog_host: 'logs.example.com', syslog_protocol: 'tcp' }, 'x', {}))
      .rejects.toThrow(/private network host/);
    spy.mockRestore();
  });
});
