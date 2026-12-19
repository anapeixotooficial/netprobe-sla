import http from 'node:http';
import { AddressInfo } from 'node:net';
import { AlertDispatcher } from '../src/alerts/dispatcher.js';
import { NetProbeMonitor } from '../src/monitor.js';
import { SlaWindowStore } from '../src/sla/calculator.js';
import { TargetConfigSchema } from '../src/types.js';

function startMockServer(handler: http.RequestListener): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve({ server, port: addr.port });
    });
  });
}

function closeServer(server: http.Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

async function runDemo() {
  console.log('========================================================================');
  console.log(' NetProbe SLA — Demonstração Automatizada de Degradação e Violação SLA');
  console.log('========================================================================\n');

  // 1. Healthy fast service (~5-15ms, HTTP 200)
  const healthy = await startMockServer((_req, res) => {
    setTimeout(() => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, tier: 'healthy-fast' }));
    }, 8);
  });

  // 2. Degraded slow service (~140-170ms, HTTP 200, violates p95 <= 80ms SLA)
  const degraded = await startMockServer((_req, res) => {
    setTimeout(() => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, tier: 'degraded-slow' }));
    }, 145);
  });

  // 3. Down service (HTTP 503 Service Unavailable)
  const down = await startMockServer((_req, res) => {
    res.writeHead(503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'upstream overloaded' }));
  });

  try {
    const targets = [
      TargetConfigSchema.parse({
        id: 'svc-healthy',
        name: 'API Pagamentos (Saudável)',
        type: 'http',
        endpoint: `http://127.0.0.1:${healthy.port}/health`,
        expectedStatus: 200,
        timeoutMs: 2000,
        slaUptimeTarget: 99.9,
        slaP95ThresholdMs: 80,
      }),
      TargetConfigSchema.parse({
        id: 'svc-degraded',
        name: 'API Busca (Degradada / p95 Alto)',
        type: 'http',
        endpoint: `http://127.0.0.1:${degraded.port}/search`,
        expectedStatus: 200,
        timeoutMs: 2000,
        slaUptimeTarget: 99.9,
        slaP95ThresholdMs: 80,
      }),
      TargetConfigSchema.parse({
        id: 'svc-down',
        name: 'Gateway Parceiro (Indisponível 503)',
        type: 'http',
        endpoint: `http://127.0.0.1:${down.port}/status`,
        expectedStatus: 200,
        timeoutMs: 2000,
        slaUptimeTarget: 99.9,
        slaP95ThresholdMs: 80,
      }),
    ];

    const store = new SlaWindowStore(targets, 100);
    const dispatcher = new AlertDispatcher({
      cooldownMs: 60000,
      silentConsole: false,
    });
    const monitor = new NetProbeMonitor(store, dispatcher, 10000);

    const rounds = 10;
    console.log(`Executando ${rounds} rodadas de sondagem ativa contra 3 alvos locais...\n`);

    for (let i = 0; i < rounds; i++) {
      await monitor.probeOnce();
    }

    const reports = store.getAllReports();
    const alerts = dispatcher.getAlerts();

    console.log('\n--------------------- RELATÓRIO RESUMIDO DE SLA ---------------------');
    for (const r of reports) {
      const statusTag = r.slaBreached ? 'VIOLAÇÃO SLA' : 'DENTRO DO SLA';
      console.log(
        [
          `• ${r.target.name} [${r.state.toUpperCase()} | ${statusTag}]`,
          `  Sondas: ${r.successfulProbes}/${r.totalProbes} OK | Uptime: ${r.uptimePercent.toFixed(2)}% (Meta: ${r.target.slaUptimeTarget}%)`,
          `  Latência: p50=${r.p50Ms.toFixed(2)}ms | p95=${r.p95Ms.toFixed(2)}ms (Limite: ${r.target.slaP95ThresholdMs}ms) | p99=${r.p99Ms.toFixed(2)}ms`,
          `  Error Budget restante: ${r.errorBudgetRemainingPercent.toFixed(2)}%`,
          r.breach.reasons.length > 0 ? `  Motivos: ${r.breach.reasons.join(' | ')}` : '  Motivos: Nenhum',
        ].join('\n'),
      );
      console.log('');
    }

    console.log(`Total de alertas disparados (com deduplicação ativa): ${alerts.length}`);
    for (const a of alerts) {
      console.log(`  - [${a.severity.toUpperCase()}] ${a.title} (${a.channelsNotified.join(', ')})`);
    }

    // Assertions to guarantee demo correctness in CI
    const healthyReport = reports.find((r) => r.target.id === 'svc-healthy')!;
    const degradedReport = reports.find((r) => r.target.id === 'svc-degraded')!;
    const downReport = reports.find((r) => r.target.id === 'svc-down')!;

    if (healthyReport.slaBreached || healthyReport.state !== 'operational') {
      throw new Error('Expected svc-healthy to be operational without SLA breach.');
    }
    if (!degradedReport.breach.p95Breached || degradedReport.state !== 'degraded') {
      throw new Error('Expected svc-degraded to breach p95 SLA and be degraded.');
    }
    if (!downReport.breach.uptimeBreached || downReport.state !== 'down') {
      throw new Error('Expected svc-down to breach uptime SLA and be down.');
    }
    if (alerts.length !== 2) {
      throw new Error(`Expected exactly 2 deduplicated alerts (degraded + down), got ${alerts.length}.`);
    }

    console.log('\n[OK] Demonstração validada com sucesso: detecção de SLA p95, indisponibilidade 503 e deduplicação de alertas confirmadas.');
  } finally {
    await Promise.all([
      closeServer(healthy.server),
      closeServer(degraded.server),
      closeServer(down.server),
    ]);
  }
}

runDemo().catch((err) => {
  console.error('[ERRO] Falha na demonstração SLA:', err);
  process.exit(1);
});
