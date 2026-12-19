import Fastify, { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { NetProbeMonitor } from './monitor.js';
import { TargetSlaReport } from './types.js';
import { renderStatuspageHtml } from './ui/statuspage.js';

const ProbeNowBodySchema = z
  .object({
    targetId: z.string().min(1).optional(),
  })
  .optional();

function formatPrometheusMetrics(reports: TargetSlaReport[]): string {
  const lines: string[] = [
    '# HELP netprobe_target_uptime_percent Target availability percentage in the observation window',
    '# TYPE netprobe_target_uptime_percent gauge',
    '# HELP netprobe_target_latency_ms Target latency percentiles in milliseconds',
    '# TYPE netprobe_target_latency_ms gauge',
    '# HELP netprobe_target_sla_breached Whether target currently violates SLA (1 = breached, 0 = ok)',
    '# TYPE netprobe_target_sla_breached gauge',
    '# HELP netprobe_target_error_budget_remaining_percent Remaining error budget percentage',
    '# TYPE netprobe_target_error_budget_remaining_percent gauge',
  ];

  for (const r of reports) {
    const labels = `target_id="${r.target.id}",type="${r.target.type}"`;
    lines.push(`netprobe_target_uptime_percent{${labels}} ${r.uptimePercent}`);
    lines.push(`netprobe_target_latency_ms{${labels},quantile="0.50"} ${r.p50Ms}`);
    lines.push(`netprobe_target_latency_ms{${labels},quantile="0.95"} ${r.p95Ms}`);
    lines.push(`netprobe_target_latency_ms{${labels},quantile="0.99"} ${r.p99Ms}`);
    lines.push(`netprobe_target_sla_breached{${labels}} ${r.slaBreached ? 1 : 0}`);
    lines.push(`netprobe_target_error_budget_remaining_percent{${labels}} ${r.errorBudgetRemainingPercent}`);
  }

  return lines.join('\n') + '\n';
}

export function buildServer(monitor: NetProbeMonitor): FastifyInstance {
  const app = Fastify({ logger: false });

  app.get('/', async (_request, reply) => {
    reply.header('content-type', 'text/html; charset=utf-8');
    return renderStatuspageHtml();
  });

  app.get('/health', async () => {
    return {
      status: 'ok',
      service: 'netprobe-sla',
      version: '0.1.0',
      timestamp: new Date().toISOString(),
    };
  });

  app.get('/metrics', async (_request, reply) => {
    const reports = monitor.store.getAllReports();
    reply.header('content-type', 'text/plain; version=0.0.4; charset=utf-8');
    return formatPrometheusMetrics(reports);
  });

  app.get('/api/v1/targets', async () => {
    const targets = monitor.store.getAllReports();
    return {
      count: targets.length,
      generatedAt: new Date().toISOString(),
      targets,
    };
  });

  app.post('/api/v1/probe-now', async (request, reply) => {
    const parsed = ProbeNowBodySchema.safeParse(request.body);
    if (!parsed.success) {
      reply.code(400);
      return { error: 'Invalid request body', details: parsed.error.flatten() };
    }

    const targetId = parsed.data?.targetId;
    if (targetId && !monitor.store.getReport(targetId)) {
      reply.code(404);
      return { error: `Target "${targetId}" not found` };
    }

    const outcome = await monitor.probeOnce(targetId);
    return {
      probedCount: outcome.results.length,
      alertsTriggered: outcome.alertsTriggered.length,
      results: outcome.results,
      reports: outcome.reports,
    };
  });

  app.get('/api/v1/alerts', async () => {
    const alerts = monitor.alerts.getAlerts();
    return {
      count: alerts.length,
      alerts,
    };
  });

  return app;
}
