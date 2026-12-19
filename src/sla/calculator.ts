import {
  ProbeResult,
  SlaBreachDetail,
  TargetConfig,
  TargetHealthState,
  TargetSlaReport,
} from '../types.js';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Computes the nearest-rank percentile on a numeric sample array.
 * Returns 0 for an empty array.
 */
export function computePercentile(values: number[], percentile: number): number {
  if (values.length === 0) return 0;
  const clamped = Math.min(100, Math.max(0, percentile));
  const sorted = [...values].sort((a, b) => a - b);
  if (clamped === 0) return round2(sorted[0]);
  const rank = Math.ceil((clamped / 100) * sorted.length);
  const idx = Math.min(sorted.length - 1, Math.max(0, rank - 1));
  return round2(sorted[idx]);
}

export function calculateTargetSla(
  target: TargetConfig,
  results: ProbeResult[],
  historyDisplayLimit = 30,
): TargetSlaReport {
  const totalProbes = results.length;
  if (totalProbes === 0) {
    return {
      target,
      state: 'unknown',
      totalProbes: 0,
      successfulProbes: 0,
      failedProbes: 0,
      uptimePercent: 100,
      p50Ms: 0,
      p95Ms: 0,
      p99Ms: 0,
      avgMs: 0,
      errorBudgetAllowedFailures: 0,
      errorBudgetRemainingPercent: 100,
      errorBudgetConsumedPercent: 0,
      slaBreached: false,
      breach: {
        uptimeBreached: false,
        p95Breached: false,
        reasons: [],
      },
      recentHistory: [],
    };
  }

  const successfulProbes = results.filter((r) => r.ok).length;
  const failedProbes = totalProbes - successfulProbes;
  const uptimePercent = round2((successfulProbes / totalProbes) * 100);

  // Latency percentiles computed across successful probes (fallback to all if 100% failed)
  const successLatencies = results.filter((r) => r.ok).map((r) => r.latencyMs);
  const latencySample = successLatencies.length > 0 ? successLatencies : results.map((r) => r.latencyMs);

  const p50Ms = computePercentile(latencySample, 50);
  const p95Ms = computePercentile(latencySample, 95);
  const p99Ms = computePercentile(latencySample, 99);
  const avgMs = round2(latencySample.reduce((sum, v) => sum + v, 0) / latencySample.length);

  // Error budget based on target SLA uptime in the observation window
  const allowedFailureFraction = Math.max(0, (100 - target.slaUptimeTarget) / 100);
  const errorBudgetAllowedFailures = round2(allowedFailureFraction * totalProbes);

  let errorBudgetConsumedPercent: number;
  if (allowedFailureFraction === 0) {
    errorBudgetConsumedPercent = failedProbes > 0 ? 100 : 0;
  } else {
    const actualFailureFraction = failedProbes / totalProbes;
    errorBudgetConsumedPercent = round2(Math.min(100, (actualFailureFraction / allowedFailureFraction) * 100));
  }
  const errorBudgetRemainingPercent = round2(Math.max(0, 100 - errorBudgetConsumedPercent));

  const uptimeBreached = uptimePercent < target.slaUptimeTarget;
  const p95Breached = successLatencies.length > 0 && p95Ms > target.slaP95ThresholdMs;

  const reasons: string[] = [];
  if (uptimeBreached) {
    reasons.push(`Uptime ${uptimePercent.toFixed(2)}% abaixo do SLA de ${target.slaUptimeTarget}%`);
  }
  if (p95Breached) {
    reasons.push(`Latência p95 de ${p95Ms.toFixed(2)}ms acima do limiar de ${target.slaP95ThresholdMs}ms`);
  }

  const breach: SlaBreachDetail = {
    uptimeBreached,
    p95Breached,
    reasons,
  };

  const slaBreached = uptimeBreached || p95Breached;
  const lastProbe = results[results.length - 1];

  let state: TargetHealthState;
  if (!lastProbe.ok && successfulProbes === 0) {
    state = 'down';
  } else if (!lastProbe.ok || uptimeBreached) {
    state = uptimePercent < 50 ? 'down' : 'degraded';
  } else if (p95Breached) {
    state = 'degraded';
  } else {
    state = 'operational';
  }

  const recentHistory = results.slice(-historyDisplayLimit).map((r) => ({
    ok: r.ok,
    latencyMs: r.latencyMs,
    timestamp: r.timestamp,
  }));

  return {
    target,
    state,
    totalProbes,
    successfulProbes,
    failedProbes,
    uptimePercent,
    p50Ms,
    p95Ms,
    p99Ms,
    avgMs,
    errorBudgetAllowedFailures,
    errorBudgetRemainingPercent,
    errorBudgetConsumedPercent,
    slaBreached,
    breach,
    lastProbe,
    recentHistory,
  };
}

export class SlaWindowStore {
  private readonly samples = new Map<string, ProbeResult[]>();
  private readonly targets = new Map<string, TargetConfig>();

  constructor(
    initialTargets: TargetConfig[],
    private readonly windowSize = 200,
  ) {
    for (const target of initialTargets) {
      this.registerTarget(target);
    }
  }

  registerTarget(target: TargetConfig): void {
    this.targets.set(target.id, target);
    if (!this.samples.has(target.id)) {
      this.samples.set(target.id, []);
    }
  }

  getTargets(): TargetConfig[] {
    return Array.from(this.targets.values());
  }

  record(result: ProbeResult): void {
    const list = this.samples.get(result.targetId) ?? [];
    list.push(result);
    if (list.length > this.windowSize) {
      list.splice(0, list.length - this.windowSize);
    }
    this.samples.set(result.targetId, list);
  }

  getResults(targetId: string): ProbeResult[] {
    return [...(this.samples.get(targetId) ?? [])];
  }

  getReport(targetId: string): TargetSlaReport | undefined {
    const target = this.targets.get(targetId);
    if (!target) return undefined;
    return calculateTargetSla(target, this.samples.get(targetId) ?? []);
  }

  getAllReports(): TargetSlaReport[] {
    return this.getTargets().map((t) => calculateTargetSla(t, this.samples.get(t.id) ?? []));
  }
}
