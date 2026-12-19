import crypto from 'node:crypto';
import { AlertEvent, AlertSeverity, TargetSlaReport } from '../types.js';

export interface AlertDispatcherOptions {
  cooldownMs: number;
  webhookUrl?: string;
  telegramBotToken?: string;
  telegramChatId?: string;
  silentConsole?: boolean;
  maxHistory?: number;
  fetchImpl?: typeof fetch;
}

export class AlertDispatcher {
  private readonly lastAlertTime = new Map<string, number>();
  private readonly activeBreachState = new Map<string, boolean>();
  private readonly history: AlertEvent[] = [];
  private readonly maxHistory: number;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: AlertDispatcherOptions) {
    this.maxHistory = options.maxHistory ?? 100;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  getAlerts(): AlertEvent[] {
    return [...this.history];
  }

  async evaluate(report: TargetSlaReport, nowMs = Date.now()): Promise<AlertEvent | null> {
    const targetId = report.target.id;
    const wasBreached = this.activeBreachState.get(targetId) ?? false;

    if (report.slaBreached) {
      const lastSent = this.lastAlertTime.get(targetId);
      const dedupKeyExpired = lastSent === undefined || nowMs - lastSent >= this.options.cooldownMs;

      if (!dedupKeyExpired) {
        return null;
      }

      const severity: AlertSeverity = report.state === 'down' ? 'critical' : 'warning';
      const title =
        severity === 'critical'
          ? `[CRÍTICO] Violação de SLA / Serviço Indisponível: ${report.target.name}`
          : `[ALERTA] Degradação de SLA: ${report.target.name}`;

      const event = await this.dispatch({
        targetId,
        targetName: report.target.name,
        severity,
        title,
        message: report.breach.reasons.join('; ') || 'Serviço fora dos parâmetros de SLA',
        uptimePercent: report.uptimePercent,
        p95Ms: report.p95Ms,
        errorBudgetRemainingPercent: report.errorBudgetRemainingPercent,
      });

      this.lastAlertTime.set(targetId, nowMs);
      this.activeBreachState.set(targetId, true);
      return event;
    }

    // Recovery alert when target returns to operational after a breach
    if (wasBreached && report.state === 'operational') {
      this.activeBreachState.set(targetId, false);
      this.lastAlertTime.delete(targetId);
      return this.dispatch({
        targetId,
        targetName: report.target.name,
        severity: 'resolved',
        title: `[RESOLVIDO] SLA Restabelecido: ${report.target.name}`,
        message: `Serviço retornou ao estado operacional (Uptime ${report.uptimePercent.toFixed(2)}%, p95 ${report.p95Ms.toFixed(2)}ms).`,
        uptimePercent: report.uptimePercent,
        p95Ms: report.p95Ms,
        errorBudgetRemainingPercent: report.errorBudgetRemainingPercent,
      });
    }

    return null;
  }

  private async dispatch(
    payload: Omit<AlertEvent, 'id' | 'timestamp' | 'channelsNotified'>,
  ): Promise<AlertEvent> {
    const channelsNotified: string[] = ['console-json'];
    const event: AlertEvent = {
      id: crypto.randomUUID(),
      ...payload,
      timestamp: new Date().toISOString(),
      channelsNotified,
    };

    if (!this.options.silentConsole) {
      console.log(JSON.stringify({ type: 'netprobe.alert', ...event }));
    }

    if (this.options.webhookUrl) {
      try {
        const res = await this.fetchImpl(this.options.webhookUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(event),
        });
        if (res.ok) {
          channelsNotified.push('webhook');
        }
      } catch {
        // Webhook failure must not crash the monitor
      }
    }

    if (this.options.telegramBotToken && this.options.telegramChatId) {
      try {
        const tgUrl = `https://api.telegram.org/bot${this.options.telegramBotToken}/sendMessage`;
        const text = `${event.title}\n${event.message}\nUptime: ${event.uptimePercent.toFixed(2)}% | p95: ${event.p95Ms.toFixed(2)}ms | Error Budget: ${event.errorBudgetRemainingPercent.toFixed(2)}%`;
        const res = await this.fetchImpl(tgUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            chat_id: this.options.telegramChatId,
            text,
          }),
        });
        if (res.ok) {
          channelsNotified.push('telegram');
        }
      } catch {
        // Telegram delivery failure must not crash the monitor
      }
    }

    this.history.unshift(event);
    if (this.history.length > this.maxHistory) {
      this.history.length = this.maxHistory;
    }
    return event;
  }
}
