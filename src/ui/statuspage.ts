export function renderStatuspageHtml(): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NetProbe SLA — Statuspage &amp; Observabilidade</title>
  <style>
    :root {
      --bg: #0b1120;
      --surface: #111827;
      --surface-2: #1e293b;
      --border: #263248;
      --text: #f8fafc;
      --muted: #94a3b8;
      --ok: #10b981;
      --warn: #f59e0b;
      --down: #ef4444;
      --accent: #38bdf8;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
      padding: 2rem 1.25rem 4rem;
    }
    .container { max-width: 1080px; margin: 0 auto; }
    header {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
      gap: 1rem; margin-bottom: 1.75rem; padding-bottom: 1.25rem; border-bottom: 1px solid var(--border);
    }
    .brand h1 { font-size: 1.5rem; letter-spacing: -0.02em; }
    .brand p { color: var(--muted); font-size: 0.9rem; }
    .actions { display: flex; gap: 0.75rem; align-items: center; }
    button {
      background: var(--accent); color: #082f49; border: none; border-radius: 8px;
      padding: 0.55rem 1rem; font-weight: 600; cursor: pointer; font-size: 0.88rem;
      transition: opacity 0.15s ease;
    }
    button:hover { opacity: 0.9; }
    button:disabled { opacity: 0.5; cursor: wait; }
    .banner {
      display: flex; align-items: center; justify-content: space-between;
      padding: 1rem 1.25rem; border-radius: 12px; margin-bottom: 1.75rem;
      background: var(--surface); border: 1px solid var(--border);
    }
    .banner.operational { border-left: 4px solid var(--ok); }
    .banner.degraded { border-left: 4px solid var(--warn); }
    .banner.down { border-left: 4px solid var(--down); }
    .banner-title { font-weight: 600; font-size: 1.05rem; }
    .banner-sub { color: var(--muted); font-size: 0.85rem; }
    .grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
      gap: 1rem; margin-bottom: 2rem;
    }
    .card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 12px; padding: 1.15rem; display: flex; flex-direction: column; gap: 0.85rem;
    }
    .card-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; }
    .card-title { font-weight: 600; font-size: 1rem; }
    .card-endpoint { color: var(--muted); font-size: 0.78rem; font-family: ui-monospace, monospace; word-break: break-all; }
    .pill {
      font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em;
      padding: 0.22rem 0.6rem; border-radius: 999px; white-space: nowrap;
    }
    .pill.operational { background: rgba(16,185,129,0.16); color: #34d399; }
    .pill.degraded { background: rgba(245,158,11,0.16); color: #fbbf24; }
    .pill.down { background: rgba(239,68,68,0.16); color: #f87171; }
    .pill.unknown { background: rgba(148,163,184,0.16); color: #cbd5e1; }
    .metrics { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.5rem; }
    .metric { background: var(--surface-2); padding: 0.5rem; border-radius: 8px; text-align: center; }
    .metric .label { font-size: 0.68rem; color: var(--muted); text-transform: uppercase; }
    .metric .val { font-size: 0.92rem; font-weight: 700; margin-top: 0.1rem; }
    .bars { display: flex; gap: 3px; height: 22px; align-items: stretch; }
    .bar { flex: 1; border-radius: 3px; background: var(--surface-2); min-width: 4px; }
    .bar.ok { background: var(--ok); }
    .bar.fail { background: var(--down); }
    .budget { display: flex; justify-content: space-between; font-size: 0.78rem; color: var(--muted); }
    .section-title { font-size: 1.05rem; font-weight: 600; margin-bottom: 0.75rem; }
    .alerts {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 12px; overflow: hidden;
    }
    .alert-item {
      padding: 0.85rem 1.15rem; border-bottom: 1px solid var(--border);
      display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem;
    }
    .alert-item:last-child { border-bottom: none; }
    .alert-title { font-weight: 600; font-size: 0.9rem; }
    .alert-msg { color: var(--muted); font-size: 0.82rem; margin-top: 0.15rem; }
    .alert-time { color: var(--muted); font-size: 0.75rem; white-space: nowrap; }
    .empty { padding: 1.25rem; text-align: center; color: var(--muted); font-size: 0.88rem; }
    footer { margin-top: 2rem; text-align: center; color: var(--muted); font-size: 0.8rem; }
    a { color: var(--accent); text-decoration: none; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="brand">
        <h1>NetProbe SLA</h1>
        <p>Monitoramento Ativo HTTP/TCP/DNS · Latência p50/p95/p99 · Error Budget</p>
      </div>
      <div class="actions">
        <button id="probeBtn" onclick="triggerProbe()">Executar Sonda Agora</button>
      </div>
    </header>

    <div id="globalBanner" class="banner operational">
      <div>
        <div id="bannerTitle" class="banner-title">Carregando status dos serviços...</div>
        <div id="bannerSub" class="banner-sub">Aguardando leitura da API</div>
      </div>
      <div id="lastUpdate" class="banner-sub"></div>
    </div>

    <div id="targetsGrid" class="grid"></div>

    <h2 class="section-title">Registro de Incidentes e Alertas de SLA</h2>
    <div id="alertsList" class="alerts">
      <div class="empty">Nenhum incidente registrado na janela atual.</div>
    </div>

    <footer>
      NetProbe SLA v0.1.0 · Endpoints: <a href="/api/v1/targets">/api/v1/targets</a> · <a href="/api/v1/alerts">/api/v1/alerts</a> · <a href="/metrics">/metrics</a> · <a href="/health">/health</a>
    </footer>
  </div>

  <script>
    const STATE_LABEL = {
      operational: 'Operacional',
      degraded: 'Degradado',
      down: 'Indisponível',
      unknown: 'Sem Dados'
    };

    function escapeHtml(str) {
      return String(str).replace(/[&<>"']/g, (m) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      }[m]));
    }

    async function loadData() {
      const [targetsRes, alertsRes] = await Promise.all([
        fetch('/api/v1/targets'),
        fetch('/api/v1/alerts')
      ]);
      const targetsData = await targetsRes.json();
      const alertsData = await alertsRes.json();

      renderBanner(targetsData.targets || []);
      renderTargets(targetsData.targets || []);
      renderAlerts(alertsData.alerts || []);
      document.getElementById('lastUpdate').textContent = 'Atualizado: ' + new Date().toLocaleTimeString('pt-BR');
    }

    function renderBanner(targets) {
      const banner = document.getElementById('globalBanner');
      const title = document.getElementById('bannerTitle');
      const sub = document.getElementById('bannerSub');
      const hasDown = targets.some((t) => t.state === 'down');
      const hasDegraded = targets.some((t) => t.state === 'degraded');

      banner.className = 'banner ' + (hasDown ? 'down' : hasDegraded ? 'degraded' : 'operational');
      if (hasDown) {
        title.textContent = 'Interrupção Detectada em Um ou Mais Serviços';
        sub.textContent = 'Há alvos indisponíveis com violação ativa de SLA.';
      } else if (hasDegraded) {
        title.textContent = 'Degradação Parcial de Desempenho / SLA';
        sub.textContent = 'Latência p95 ou disponibilidade fora da meta configurada.';
      } else {
        title.textContent = 'Todos os Serviços Operacionais';
        sub.textContent = targets.length + ' alvo(s) dentro dos parâmetros de SLA.';
      }
    }

    function renderTargets(targets) {
      const grid = document.getElementById('targetsGrid');
      if (!targets.length) {
        grid.innerHTML = '<div class="empty">Nenhum alvo configurado.</div>';
        return;
      }
      grid.innerHTML = targets.map((r) => {
        const bars = (r.recentHistory || []).map((h) =>
          '<div class="bar ' + (h.ok ? 'ok' : 'fail') + '" title="' + (h.ok ? 'OK' : 'FALHA') + ' · ' + h.latencyMs + 'ms"></div>'
        ).join('');
        return '<div class="card">' +
          '<div class="card-top">' +
            '<div>' +
              '<div class="card-title">' + escapeHtml(r.target.name) + '</div>' +
              '<div class="card-endpoint">' + escapeHtml(r.target.type.toUpperCase()) + ' · ' + escapeHtml(r.target.endpoint) + '</div>' +
            '</div>' +
            '<span class="pill ' + escapeHtml(r.state) + '">' + escapeHtml(STATE_LABEL[r.state] || r.state) + '</span>' +
          '</div>' +
          '<div class="metrics">' +
            '<div class="metric"><div class="label">Uptime</div><div class="val">' + r.uptimePercent.toFixed(2) + '%</div></div>' +
            '<div class="metric"><div class="label">p50</div><div class="val">' + r.p50Ms.toFixed(1) + 'ms</div></div>' +
            '<div class="metric"><div class="label">p95</div><div class="val">' + r.p95Ms.toFixed(1) + 'ms</div></div>' +
            '<div class="metric"><div class="label">p99</div><div class="val">' + r.p99Ms.toFixed(1) + 'ms</div></div>' +
          '</div>' +
          '<div class="bars">' + (bars || '<div class="bar"></div>') + '</div>' +
          '<div class="budget">' +
            '<span>Meta SLA: ' + r.target.slaUptimeTarget + '% · p95 &le; ' + r.target.slaP95ThresholdMs + 'ms</span>' +
            '<span>Error Budget: ' + r.errorBudgetRemainingPercent.toFixed(1) + '%</span>' +
          '</div>' +
        '</div>';
      }).join('');
    }

    function renderAlerts(alerts) {
      const el = document.getElementById('alertsList');
      if (!alerts.length) {
        el.innerHTML = '<div class="empty">Nenhum incidente registrado na janela atual.</div>';
        return;
      }
      el.innerHTML = alerts.map((a) =>
        '<div class="alert-item">' +
          '<div>' +
            '<div class="alert-title">' + escapeHtml(a.title) + '</div>' +
            '<div class="alert-msg">' + escapeHtml(a.message) + '</div>' +
          '</div>' +
          '<div class="alert-time">' + new Date(a.timestamp).toLocaleString('pt-BR') + '</div>' +
        '</div>'
      ).join('');
    }

    async function triggerProbe() {
      const btn = document.getElementById('probeBtn');
      btn.disabled = true;
      try {
        await fetch('/api/v1/probe-now', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
        await loadData();
      } finally {
        btn.disabled = false;
      }
    }

    loadData();
    setInterval(loadData, 10000);
  </script>
</body>
</html>`;
}
