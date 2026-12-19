# NetProbe SLA

Monitor de **SLA (Service Level Agreement)**, **latÃªncia por percentis (p50, p95, p99)**, **Error Budget** e **disponibilidade (Uptime)** com sondagem ativa em **HTTP(S)**, **TCP** e **DNS**, acompanhado de **Statuspage Web** minimalista, mÃ©tricas no formato **Prometheus** e **despacho de alertas com deduplicaÃ§Ã£o** (Console/JSON, Webhook e Telegram).

> Projeto open-source licenciado sob **Apache-2.0** (Copyright 2026 Ana Peixoto).

---

## Principais Recursos

- **Sondas Ativas Multicamada (`src/prober/probes.ts`)**:
  - **HTTP(S)**: `fetch` nativo do Node.js 22 com `AbortController`, validaÃ§Ã£o de cÃ³digo de status esperado e mediÃ§Ã£o de latÃªncia em milissegundos de alta precisÃ£o (`performance.now()`).
  - **TCP**: handshake via `net.createConnection` com timeout determinÃ­stico e fechamento limpo de sockets.
  - **DNS**: resoluÃ§Ã£o via `dns.promises.resolve` / `lookup` com suporte a tipos `A`, `AAAA`, `CNAME`, `MX` e `TXT`.
- **Motor de CÃ¡lculo de SLA e Error Budget (`src/sla/calculator.ts`)**:
  - Janela deslizante configurÃ¡vel (`SlaWindowStore`).
  - CÃ¡lculo exato de **Uptime (%)**, **latÃªncia p50, p95, p99 e mÃ©dia**, **consumo/saldo de Error Budget** e detecÃ§Ã£o automÃ¡tica de **violaÃ§Ã£o de SLA** (por disponibilidade ou por estouro de p95).
- **Gerenciador de Alertas com Cooldown (`src/alerts/dispatcher.ts`)**:
  - DeduplicaÃ§Ã£o por alvo durante janela de cooldown configurÃ¡vel e envio automÃ¡tico de notificaÃ§Ã£o de **recuperaÃ§Ã£o (`resolved`)**.
  - Canais suportados: **Console/JSON estruturado**, **Webhook HTTP** e **Telegram Bot API**.
- **API Fastify + Statuspage Web (`src/server.ts`, `src/ui/statuspage.ts`)**:
  - `GET /`: Statuspage em tempo real com cartÃµes por serviÃ§o, barras de histÃ³rico de sondas, p50/p95/p99, Error Budget e log de incidentes.
  - `GET /health`: verificaÃ§Ã£o de saÃºde do prÃ³prio monitor.
  - `GET /metrics`: exportaÃ§Ã£o no formato texto do Prometheus.
  - `GET /api/v1/targets`: relatÃ³rio consolidado de SLA por alvo.
  - `POST /api/v1/probe-now`: disparo sob demanda de sondagem.
  - `GET /api/v1/alerts`: histÃ³rico de alertas disparados.

---

## Requisitos

- **Node.js >= 22.0.0**
- **npm >= 10** (ou Docker / Docker Compose)

---

## InstalaÃ§Ã£o e ExecuÃ§Ã£o RÃ¡pida

```bash
# 1. Instalar dependÃªncias
npm install

# 2. Configurar variÃ¡veis de ambiente (opcional â€” padrÃ£o aponta para localhost)
cp .env.example .env

# 3. Executar em modo desenvolvimento
npm run dev

# 4. Ou compilar e iniciar em produÃ§Ã£o
npm run build
npm start
```

Acesse a Statuspage em `http://127.0.0.1:3080/`.

### ExecuÃ§Ã£o com Docker

```bash
docker compose up --build
```

---

## DemonstraÃ§Ã£o Automatizada de ViolaÃ§Ã£o de SLA

O comando abaixo sobe **3 servidores locais simulados** (1 saudÃ¡vel rÃ¡pido, 1 degradado lento violando o p95 e 1 indisponÃ­vel retornando HTTP 503), executa 10 rodadas de sondagem ativa contra todos e comprova a detecÃ§Ã£o de violaÃ§Ãµes de SLA, cÃ¡lculo de Error Budget e deduplicaÃ§Ã£o de alertas:

```bash
npm run sla-demo
```

---

## Qualidade, Testes e CI

```bash
npm run lint       # ESLint (TypeScript)
npm run typecheck  # VerificaÃ§Ã£o estrita de tipos (tsc --noEmit)
npm run test       # SuÃ­te Vitest (probers, SLA math, alertas e API)
npm run sla-demo   # ValidaÃ§Ã£o ponta a ponta de degradaÃ§Ã£o e violaÃ§Ã£o de SLA
npm run build      # CompilaÃ§Ã£o para dist/
```

O pipeline em `.github/workflows/ci.yml` executa todas as etapas acima acrescidas de varredura de segredos com **Gitleaks CLI**.

---

## DocumentaÃ§Ã£o e EntregÃ¡veis AcadÃªmicos

- **Manual de Uso (PDF)**: [`docs/manual/Manual-de-Uso.pdf`](docs/manual/Manual-de-Uso.pdf) (gerado via `npm run build:manual` a partir de `docs/manual/manual.md`).

---

## LicenÃ§a

Licenciado sob a **Apache License, Version 2.0**. Consulte o arquivo [LICENSE](LICENSE) para mais detalhes.
