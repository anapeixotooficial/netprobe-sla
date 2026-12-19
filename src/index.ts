import { AlertDispatcher } from './alerts/dispatcher.js';
import { loadConfig } from './config.js';
import { NetProbeMonitor } from './monitor.js';
import { buildServer } from './server.js';
import { SlaWindowStore } from './sla/calculator.js';

async function main() {
  const config = loadConfig();
  const store = new SlaWindowStore(config.targets, config.windowSize);
  const dispatcher = new AlertDispatcher({
    cooldownMs: config.alertCooldownMs,
    webhookUrl: config.alertWebhookUrl,
    telegramBotToken: config.telegramBotToken,
    telegramChatId: config.telegramChatId,
  });

  const monitor = new NetProbeMonitor(store, dispatcher, config.probeIntervalMs);
  const server = buildServer(monitor);

  await server.listen({ port: config.port, host: config.host });
  monitor.start();

  console.log(
    `[netprobe-sla] Statuspage & API running at http://${config.host}:${config.port} (${config.targets.length} target(s))`,
  );

  const shutdown = async () => {
    monitor.stop();
    await server.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('[netprobe-sla] Fatal startup error:', err);
  process.exit(1);
});
