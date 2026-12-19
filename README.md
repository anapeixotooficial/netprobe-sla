# NetProbe SLA

Monitor de **SLA (Service Level Agreement)**, **latência por percentis (p50, p95, p99)**, **Error Budget** e **disponibilidade (Uptime)** com sondagem ativa em **HTTP(S)**, **TCP** e **DNS**, acompanhado de **Statuspage Web** minimalista, métricas no formato **Prometheus** e **despacho de alertas com deduplicação** (Console/JSON, Webhook e Telegram).

> Projeto open-source licenciado sob **Apache-2.0** (Copyright 2026 Ana Peixoto).

---

## Principais Recursos

- **Sondas Ativas Multicamada (`src/prober/probes.ts`)**:
  - **HTTP(S)**: `fetch` nativo do Node.js 22 com `AbortController`, validação de código de status esperado e medição de latência em milissegundos de alta precisão (`performance.now()`).
  - **TCP**: handshake via `net.createConnection` com timeout determinístico e fechamento limpo de sockets.
  - **DNS**: resolução via `dns.promises.resolve` / `lookup` com suporte a tipos `A`, `AAAA`, `CNAME`, `MX` e `TXT`.
- **Motor de Cálculo de SLA e Error Budget (`src/sla/calculator.ts`)**:
  - Janela deslizante configurável (`SlaWindowStore`).
  - Cálculo exato de **Uptime (%)**, **latência p50, p95, p99 e média**, **consumo/saldo de Error Budget** e detecção automática de **violação de SLA** (por disponibilidade ou por estouro de p95).
- **Gerenciador de Alertas com Cooldown (`src/alerts/dispatcher.ts`)**:
  - Deduplicação por alvo durante janela de cooldown configurável e envio automático de notificação de **recuperação (`resolved`)**.
  - Canais suportados: **Console/JSON estruturado**, **Webhook HTTP** e **Telegram Bot API**.
- **API Fastify + Statuspage Web (`src/server.ts`, `src/ui/statuspage.ts`)**:
  - `GET /`: Statuspage em tempo real com cartões por serviço, barras de histórico de sondas, p50/p95/p99, Error Budget e log de incidentes.
  - `GET /health`: verificação de saúde do próprio monitor.
  - `GET /metrics`: exportação no formato texto do Prometheus.
  - `GET /api/v1/targets`: relatório consolidado de SLA por alvo.
  - `POST /api/v1/probe-now`: disparo sob demanda de sondagem.
  - `GET /api/v1/alerts`: histórico de alertas disparados.

---

## Requisitos

- **Node.js >= 22.0.0**
- **npm >= 10** (ou Docker / Docker Compose)

---

## Instalação e Execução Rápida

```bash
# 1. Instalar dependências
npm install

# 2. Configurar variáveis de ambiente (opcional — padrão aponta para localhost)
cp .env.example .env

# 3. Executar em modo desenvolvimento
npm run dev

# 4. Ou compilar e iniciar em produção
npm run build
npm start
```

Acesse a Statuspage em `http://127.0.0.1:3080/`.

### Execução com Docker

```bash
docker compose up --build
```

---

## Demonstração Automatizada de Violação de SLA

O comando abaixo sobe **3 servidores locais simulados** (1 saudável rápido, 1 degradado lento violando o p95 e 1 indisponível retornando HTTP 503), executa 10 rodadas de sondagem ativa contra todos e comprova a detecção de violações de SLA, cálculo de Error Budget e deduplicação de alertas:

```bash
npm run sla-demo
```

---

## Qualidade, Testes e CI

```bash
npm run lint       # ESLint (TypeScript)
npm run typecheck  # Verificação estrita de tipos (tsc --noEmit)
npm run test       # Suíte Vitest (probers, SLA math, alertas e API)
npm run sla-demo   # Validação ponta a ponta de degradação e violação de SLA
npm run build      # Compilação para dist/
```

O pipeline em `.github/workflows/ci.yml` executa todas as etapas acima acrescidas de varredura de segredos com **Gitleaks CLI**.

---

## Documentação e Entregáveis Acadêmicos

- **Manual de Uso (PDF)**: [`docs/manual/Manual-de-Uso.pdf`](docs/manual/Manual-de-Uso.pdf) (gerado via `npm run build:manual` a partir de `docs/manual/manual.md`).

---

## Licença

Licenciado sob a **Apache License, Version 2.0**. Consulte o arquivo [LICENSE](LICENSE) para mais detalhes.
