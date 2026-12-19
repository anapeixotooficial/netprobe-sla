import http from 'node:http';
import net, { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { executeProbe, parseTcpEndpoint, probeDns, probeHttp, probeTcp } from '../src/prober/probes.js';
import { TargetConfigSchema } from '../src/types.js';

describe('Active Probers (HTTP, TCP, DNS)', () => {
  let httpServer: http.Server;
  let httpPort: number;
  let tcpServer: net.Server;
  let tcpPort: number;

  beforeAll(async () => {
    httpServer = http.createServer((req, res) => {
      if (req.url === '/ok') {
        res.writeHead(200, { 'content-type': 'text/plain' });
        res.end('ok');
      } else if (req.url === '/error') {
        res.writeHead(503);
        res.end('unavailable');
      } else if (req.url === '/slow') {
        setTimeout(() => {
          res.writeHead(200);
          res.end('slow');
        }, 300);
      } else {
        res.writeHead(404);
        res.end('not found');
      }
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        httpPort = (httpServer.address() as AddressInfo).port;
        resolve();
      });
    });

    tcpServer = net.createServer((socket) => {
      socket.end();
    });
    await new Promise<void>((resolve) => {
      tcpServer.listen(0, '127.0.0.1', () => {
        tcpPort = (tcpServer.address() as AddressInfo).port;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await Promise.all([
      new Promise<void>((resolve) => httpServer.close(() => resolve())),
      new Promise<void>((resolve) => tcpServer.close(() => resolve())),
    ]);
  });

  it('probes a healthy HTTP endpoint and measures latency', async () => {
    const target = TargetConfigSchema.parse({
      id: 'http-ok',
      name: 'HTTP OK',
      type: 'http',
      endpoint: `http://127.0.0.1:${httpPort}/ok`,
      expectedStatus: 200,
    });
    const result = await probeHttp(target);
    expect(result.ok).toBe(true);
    expect(result.statusCode).toBe(200);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(result.error).toBeUndefined();
  });

  it('marks HTTP 503 as failure when 200 is expected', async () => {
    const target = TargetConfigSchema.parse({
      id: 'http-err',
      name: 'HTTP 503',
      type: 'http',
      endpoint: `http://127.0.0.1:${httpPort}/error`,
      expectedStatus: 200,
    });
    const result = await executeProbe(target);
    expect(result.ok).toBe(false);
    expect(result.statusCode).toBe(503);
    expect(result.error).toContain('Expected HTTP 200, got 503');
  });

  it('enforces HTTP timeout on slow endpoints', async () => {
    const target = TargetConfigSchema.parse({
      id: 'http-timeout',
      name: 'HTTP Timeout',
      type: 'http',
      endpoint: `http://127.0.0.1:${httpPort}/slow`,
      timeoutMs: 80,
    });
    const result = await probeHttp(target);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('timeout');
  });

  it('probes an open local TCP port successfully', async () => {
    const target = TargetConfigSchema.parse({
      id: 'tcp-open',
      name: 'TCP Open',
      type: 'tcp',
      endpoint: `127.0.0.1:${tcpPort}`,
      timeoutMs: 1000,
    });
    const result = await probeTcp(target);
    expect(result.ok).toBe(true);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('fails gracefully on invalid TCP endpoint format', async () => {
    expect(() => parseTcpEndpoint('invalid-endpoint')).toThrow();
    const target = TargetConfigSchema.parse({
      id: 'tcp-invalid',
      name: 'TCP Invalid',
      type: 'tcp',
      endpoint: 'no-port-here',
    });
    const result = await probeTcp(target);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('Invalid TCP endpoint');
  });

  it('resolves localhost via DNS prober', async () => {
    const target = TargetConfigSchema.parse({
      id: 'dns-local',
      name: 'DNS Local',
      type: 'dns',
      endpoint: 'localhost',
      timeoutMs: 1000,
    });
    const result = await probeDns(target);
    expect(result.ok).toBe(true);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });
});
