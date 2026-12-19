import { z } from 'zod';
import { TargetConfig, TargetConfigSchema } from './types.js';

export interface AppConfig {
  port: number;
  host: string;
  probeIntervalMs: number;
  windowSize: number;
  alertCooldownMs: number;
  targets: TargetConfig[];
  alertWebhookUrl?: string;
  telegramBotToken?: string;
  telegramChatId?: string;
}

const DEFAULT_TARGETS: TargetConfig[] = [
  TargetConfigSchema.parse({
    id: 'self-health',
    name: 'NetProbe Self Health',
    type: 'http',
    endpoint: 'http://127.0.0.1:3080/health',
    expectedStatus: 200,
    timeoutMs: 2000,
    slaUptimeTarget: 99.9,
    slaP95ThresholdMs: 150,
  }),
  TargetConfigSchema.parse({
    id: 'local-dns',
    name: 'Localhost DNS Check',
    type: 'dns',
    endpoint: 'localhost',
    timeoutMs: 2000,
    slaUptimeTarget: 99.9,
    slaP95ThresholdMs: 100,
  }),
];

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3080),
  HOST: z.string().min(1).default('127.0.0.1'),
  PROBE_INTERVAL_MS: z.coerce.number().int().min(500).max(3600000).default(15000),
  WINDOW_SIZE: z.coerce.number().int().min(5).max(10000).default(200),
  ALERT_COOLDOWN_MS: z.coerce.number().int().min(0).max(86400000).default(60000),
  TARGETS_JSON: z.string().optional(),
  ALERT_WEBHOOK_URL: z.string().optional(),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.parse(env);

  let targets: TargetConfig[] = DEFAULT_TARGETS;
  if (parsed.TARGETS_JSON && parsed.TARGETS_JSON.trim().length > 0) {
    const raw = JSON.parse(parsed.TARGETS_JSON) as unknown;
    targets = z.array(TargetConfigSchema).parse(raw);
  }

  return {
    port: parsed.PORT,
    host: parsed.HOST,
    probeIntervalMs: parsed.PROBE_INTERVAL_MS,
    windowSize: parsed.WINDOW_SIZE,
    alertCooldownMs: parsed.ALERT_COOLDOWN_MS,
    targets,
    alertWebhookUrl: parsed.ALERT_WEBHOOK_URL?.trim() || undefined,
    telegramBotToken: parsed.TELEGRAM_BOT_TOKEN?.trim() || undefined,
    telegramChatId: parsed.TELEGRAM_CHAT_ID?.trim() || undefined,
  };
}
