import { z } from 'zod';

export const ProbeTypeSchema = z.enum(['http', 'tcp', 'dns']);
export type ProbeType = z.infer<typeof ProbeTypeSchema>;

export const TargetConfigSchema = z.object({
  id: z.string().min(1).regex(/^[a-zA-Z0-9_-]+$/, 'Target id must be alphanumeric with dashes/underscores'),
  name: z.string().min(1),
  type: ProbeTypeSchema,
  endpoint: z.string().min(1),
  expectedStatus: z.number().int().min(100).max(599).default(200),
  timeoutMs: z.number().int().min(50).max(60000).default(3000),
  slaUptimeTarget: z.number().min(0).max(100).default(99.9),
  slaP95ThresholdMs: z.number().min(1).max(60000).default(300),
  dnsRecordType: z.enum(['A', 'AAAA', 'CNAME', 'MX', 'TXT']).default('A'),
});

export type TargetConfig = z.infer<typeof TargetConfigSchema>;
export type TargetConfigInput = z.input<typeof TargetConfigSchema>;

export interface ProbeResult {
  targetId: string;
  type: ProbeType;
  endpoint: string;
  ok: boolean;
  latencyMs: number;
  statusCode?: number;
  error?: string;
  timestamp: string;
}

export type TargetHealthState = 'operational' | 'degraded' | 'down' | 'unknown';

export interface SlaBreachDetail {
  uptimeBreached: boolean;
  p95Breached: boolean;
  reasons: string[];
}

export interface TargetSlaReport {
  target: TargetConfig;
  state: TargetHealthState;
  totalProbes: number;
  successfulProbes: number;
  failedProbes: number;
  uptimePercent: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  avgMs: number;
  errorBudgetAllowedFailures: number;
  errorBudgetRemainingPercent: number;
  errorBudgetConsumedPercent: number;
  slaBreached: boolean;
  breach: SlaBreachDetail;
  lastProbe?: ProbeResult;
  recentHistory: Array<{ ok: boolean; latencyMs: number; timestamp: string }>;
}

export type AlertSeverity = 'warning' | 'critical' | 'resolved';

export interface AlertEvent {
  id: string;
  targetId: string;
  targetName: string;
  severity: AlertSeverity;
  title: string;
  message: string;
  uptimePercent: number;
  p95Ms: number;
  errorBudgetRemainingPercent: number;
  timestamp: string;
  channelsNotified: string[];
}
