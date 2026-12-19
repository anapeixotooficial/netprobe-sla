import { describe, expect, it } from 'vitest';
import { calculateTargetSla, computePercentile, SlaWindowStore } from '../src/sla/calculator.js';
import { ProbeResult, TargetConfigSchema } from '../src/types.js';

function makeResult(targetId: string, ok: boolean, latencyMs: number): ProbeResult {
  return {
    targetId,
    type: 'http',
    endpoint: 'http://127.0.0.1:8080/health',
    ok,
    latencyMs,
    statusCode: ok ? 200 : 503,
    timestamp: new Date().toISOString(),
  };
}

describe('SLA Calculator & Percentiles', () => {
  it('computes p50, p95, and p99 accurately on a 1..100 dataset', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(computePercentile(values, 50)).toBe(50);
    expect(computePercentile(values, 95)).toBe(95);
    expect(computePercentile(values, 99)).toBe(99);
    expect(computePercentile([], 95)).toBe(0);
  });

  it('reports operational state and 100% error budget when all probes pass within p95', () => {
    const target = TargetConfigSchema.parse({
      id: 'api-fast',
      name: 'API Fast',
      type: 'http',
      endpoint: 'http://127.0.0.1:9000/ok',
      slaUptimeTarget: 99.0,
      slaP95ThresholdMs: 100,
    });
    const results = [10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((ms) => makeResult(target.id, true, ms));
    const report = calculateTargetSla(target, results);

    expect(report.state).toBe('operational');
    expect(report.uptimePercent).toBe(100);
    expect(report.p50Ms).toBe(30);
    expect(report.p95Ms).toBe(55);
    expect(report.slaBreached).toBe(false);
    expect(report.errorBudgetRemainingPercent).toBe(100);
  });

  it('detects p95 SLA breach even with 100% uptime', () => {
    const target = TargetConfigSchema.parse({
      id: 'api-slow',
      name: 'API Slow',
      type: 'http',
      endpoint: 'http://127.0.0.1:9000/slow',
      slaUptimeTarget: 99.0,
      slaP95ThresholdMs: 100,
    });
    const results = [40, 50, 60, 70, 80, 90, 95, 110, 180, 220].map((ms) => makeResult(target.id, true, ms));
    const report = calculateTargetSla(target, results);

    expect(report.uptimePercent).toBe(100);
    expect(report.breach.uptimeBreached).toBe(false);
    expect(report.breach.p95Breached).toBe(true);
    expect(report.slaBreached).toBe(true);
    expect(report.state).toBe('degraded');
  });

  it('computes error budget consumption and uptime SLA breach accurately', () => {
    const target = TargetConfigSchema.parse({
      id: 'api-flaky',
      name: 'API Flaky',
      type: 'http',
      endpoint: 'http://127.0.0.1:9000/flaky',
      slaUptimeTarget: 90.0, // allows 10% failure
      slaP95ThresholdMs: 200,
    });

    // 95 ok, 5 failed => 95% uptime => 50% of 10% error budget consumed
    const halfBudgetResults = [
      ...Array.from({ length: 95 }, () => makeResult(target.id, true, 20)),
      ...Array.from({ length: 5 }, () => makeResult(target.id, false, 20)),
    ];
    const halfReport = calculateTargetSla(target, halfBudgetResults);
    expect(halfReport.uptimePercent).toBe(95);
    expect(halfReport.errorBudgetConsumedPercent).toBe(50);
    expect(halfReport.errorBudgetRemainingPercent).toBe(50);
    expect(halfReport.slaBreached).toBe(false);

    // 80 ok, 20 failed => 80% uptime => 100% budget consumed + SLA breached
    const breachedResults = [
      ...Array.from({ length: 80 }, () => makeResult(target.id, true, 20)),
      ...Array.from({ length: 20 }, () => makeResult(target.id, false, 20)),
    ];
    const breachedReport = calculateTargetSla(target, breachedResults);
    expect(breachedReport.uptimePercent).toBe(80);
    expect(breachedReport.errorBudgetRemainingPercent).toBe(0);
    expect(breachedReport.breach.uptimeBreached).toBe(true);
    expect(breachedReport.slaBreached).toBe(true);
  });

  it('maintains sliding window capacity in SlaWindowStore', () => {
    const target = TargetConfigSchema.parse({
      id: 'win-test',
      name: 'Window Test',
      type: 'http',
      endpoint: 'http://127.0.0.1:9000/ok',
    });
    const store = new SlaWindowStore([target], 5);
    for (let i = 1; i <= 8; i++) {
      store.record(makeResult(target.id, true, i * 10));
    }
    const stored = store.getResults(target.id);
    expect(stored).toHaveLength(5);
    expect(stored[0].latencyMs).toBe(40);
    expect(stored[4].latencyMs).toBe(80);
  });
});
