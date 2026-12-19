import http from 'node:http';
import { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AlertDispatcher } from '../src/alerts/dispatcher.js';
import { NetProbeMonitor } from '../src/monitor.js';
import { buildServer } from '../src/server.js';
import { SlaWindowStore } from '../src/sla/calculator.js';
import { TargetConfigSchema } from '../src/types.js';

describe('Statuspage & Fastify API', () => {
  let upstream: http.Server;
  let upstreamPort: number;

  beforeAll(async () => {
    upstream = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
    await new Promise<void>((resolve) => {
      upstream.listen(0, '127.0.0.1', () => {
        upstreamPort = (upstream.address() as AddressInfo).port;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
  });

  it('serves Statuspage HTML, /health, /api/v1/targets, /api/v1/probe-now, /api/v1/alerts, and /metrics', async () => {
    const target = TargetConfigSchema.parse({
      id: 'local-api',
      name: 'API Local Teste',
      type: 'http',
      endpoint: `http://127.0.0.1:${upstreamPort}/health`,
      slaUptimeTarget: 99.9,
      slaP95ThresholdMs: 300,
    });

    const store = new SlaWindowStore([target], 50);
    const dispatcher = new AlertDispatcher({ cooldownMs: 60000, silentConsole: true });
    const monitor = new NetProbeMonitor(store, dispatcher, 60000);
    const app = buildServer(monitor);

    try {
      const uiRes = await app.inject({ method: 'GET', url: '/' });
      expect(uiRes.statusCode).toBe(200);
      expect(uiRes.headers['content-type']).toContain('text/html');
      expect(uiRes.body).toContain('NetProbe SLA');

      const healthRes = await app.inject({ method: 'GET', url: '/health' });
      expect(healthRes.statusCode).toBe(200);
      expect(healthRes.json().status).toBe('ok');

      const probeRes = await app.inject({
        method: 'POST',
        url: '/api/v1/probe-now',
        payload: { targetId: 'local-api' },
      });
      expect(probeRes.statusCode).toBe(200);
      expect(probeRes.json().probedCount).toBe(1);

      const targetsRes = await app.inject({ method: 'GET', url: '/api/v1/targets' });
      expect(targetsRes.statusCode).toBe(200);
      const body = targetsRes.json();
      expect(body.count).toBe(1);
      expect(body.targets[0].uptimePercent).toBe(100);
      expect(body.targets[0].state).toBe('operational');

      const alertsRes = await app.inject({ method: 'GET', url: '/api/v1/alerts' });
      expect(alertsRes.statusCode).toBe(200);
      expect(alertsRes.json().count).toBe(0);

      const metricsRes = await app.inject({ method: 'GET', url: '/metrics' });
      expect(metricsRes.statusCode).toBe(200);
      expect(metricsRes.body).toContain('netprobe_target_uptime_percent{target_id="local-api",type="http"} 100');
    } finally {
      await app.close();
    }
  });
});
