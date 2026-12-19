import { AlertDispatcher } from './alerts/dispatcher.js';
import { executeProbe } from './prober/probes.js';
import { SlaWindowStore } from './sla/calculator.js';
import { AlertEvent, ProbeResult, TargetConfig, TargetSlaReport } from './types.js';

export interface MonitorRunResult {
  results: ProbeResult[];
  reports: TargetSlaReport[];
  alertsTriggered: AlertEvent[];
}

export class NetProbeMonitor {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    public readonly store: SlaWindowStore,
    public readonly alerts: AlertDispatcher,
    private readonly intervalMs: number,
  ) {}

  addTarget(target: TargetConfig): void {
    this.store.registerTarget(target);
  }

  async probeOnce(targetId?: string): Promise<MonitorRunResult> {
    const targets = targetId
      ? this.store.getTargets().filter((t) => t.id === targetId)
      : this.store.getTargets();

    const results = await Promise.all(targets.map((target) => executeProbe(target)));
    const reports: TargetSlaReport[] = [];
    const alertsTriggered: AlertEvent[] = [];

    for (const res of results) {
      this.store.record(res);
      const report = this.store.getReport(res.targetId);
      if (report) {
        reports.push(report);
        const alert = await this.alerts.evaluate(report);
        if (alert) {
          alertsTriggered.push(alert);
        }
      }
    }

    return { results, reports, alertsTriggered };
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    void this.probeOnce();
    this.timer = setInterval(() => {
      void this.probeOnce();
    }, this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }
}
