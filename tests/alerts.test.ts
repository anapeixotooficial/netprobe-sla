import { describe, expect, it, vi } from 'vitest';
import { AlertDispatcher } from '../src/alerts/dispatcher.js';
import { calculateTargetSla } from '../src/sla/calculator.js';
import { ProbeResult, TargetConfigSchema } from '../src/types.js';

function makeProbe(targetId: string, ok: boolean, latencyMs: number): ProbeResult {
  return {
    targetId,
    type: 'http',
    endpoint: 'http://127.0.0.1:9999/health',
    ok,
    latencyMs,
    statusCode: ok ? 200 : 503,
    timestamp: new Date().toISOString(),
  };
}

describe('AlertDispatcher', () => {
  const target = TargetConfigSchema.parse({
    id: 'svc-alert-test',
    name: 'Serviço Teste Alerta',
    type: 'http',
    endpoint: 'http://127.0.0.1:9999/health',
    slaUptimeTarget: 99.9,
    slaP95ThresholdMs: 100,
  });

  it('deduplicates repeated breach alerts within cooldown window and sends recovery', async () => {
    const mockFetch = vi.fn(async () => new Response('ok', { status: 200 }));
    const dispatcher = new AlertDispatcher({
      cooldownMs: 30000,
      webhookUrl: 'http://127.0.0.1:9999/webhook',
      silentConsole: true,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    const breachedReport = calculateTargetSla(target, [makeProbe(target.id, false, 50)]);
    const first = await dispatcher.evaluate(breachedReport, 1000);
    expect(first).not.toBeNull();
    expect(first?.severity).toBe('critical');
    expect(first?.channelsNotified).toContain('webhook');

    // Within cooldown -> suppressed
    const suppressed = await dispatcher.evaluate(breachedReport, 10000);
    expect(suppressed).toBeNull();

    // After cooldown -> allowed again
    const afterCooldown = await dispatcher.evaluate(breachedReport, 35000);
    expect(afterCooldown).not.toBeNull();

    // Recovery -> sends resolved alert immediately
    const healthyReport = calculateTargetSla(target, [makeProbe(target.id, true, 12)]);
    const recovered = await dispatcher.evaluate(healthyReport, 36000);
    expect(recovered).not.toBeNull();
    expect(recovered?.severity).toBe('resolved');
    expect(dispatcher.getAlerts()).toHaveLength(3);
  });
});
