# Manual de Uso — NetProbe SLA

**Versão:** 0.1.0  
**Autora:** Ana Beatriz Moreira Peixoto  
**Licença:** Apache-2.0  

---

## 1. Visão Geral do Sistema

O **NetProbe SLA** é um monitor ativo de disponibilidade (*uptime*), latência estatística por percentis (**p50, p95 e p99**) e **Acordos de Nível de Serviço (SLA)** voltado para equipes de Engenharia de Confiabilidade (SRE), DevOps e operações de infraestrutura.

Diferentemente de ferramentas que reportam apenas médias aritméticas de latência — métrica conhecida por mascarar caudas longas (*tail latency*) que degradam a experiência real dos usuários —, o NetProbe SLA coleta amostras periódicas em memória com janela deslizante configurável, calcula percentis exatos pelo método do posto mais próximo (*nearest-rank*), acompanha o consumo de **Error Budget** em tempo real e dispara alertas deduplicados sempre que um serviço viola o limiar de disponibilidade ou de latência p95.

### 1.1 Protocolos de Sondagem Suportados

| Protocolo | Mecanismo Interno | Critério de Sucesso | Métricas Coletadas |
| :--- | :--- | :--- | :--- |
| **HTTP / HTTPS** | `fetch` nativo (Node 22) + `AbortController` | Código HTTP idêntico a `expectedStatus` dentro de `timeoutMs` | Latência total (ms), código HTTP, erro de rede/timeout |
| **TCP** | `net.createConnection` | Handshake TCP estabelecido antes de `timeoutMs` | Tempo de conexão (ms), erro de socket/recusa |
| **DNS** | `dns.promises.resolve` / `lookup` | Resolução válida do registro (`A`, `AAAA`, `CNAME`, `MX`, `TXT`) | Tempo de resolução (ms), erro NXDOMAIN/timeout |

---

## 2. Arquitetura e Fluxo de Dados

A arquitetura do NetProbe SLA segue um modelo modular e desacoplado, composto por cinco subsistemas principais:

1. **Carregador de Configuração (`src/config.ts`)**: valida variáveis de ambiente e a lista de alvos em JSON por meio de esquemas **Zod**, impedindo que configurações inválidas cheguem ao agendador.
2. **Motor de Sondagem Ativa (`src/prober/probes.ts`)**: executa sondas concorrentes (`Promise.all`) para HTTP(S), TCP e DNS, cronometrando cada operação com `performance.now()`.
3. **Armazenamento em Janela Deslizante e Calculadora de SLA (`src/sla/calculator.ts`)**: mantém até `WINDOW_SIZE` resultados recentes por alvo e deriva Uptime %, p50, p95, p99, média, Error Budget restante e diagnóstico de violação.
4. **Despachante de Alertas (`src/alerts/dispatcher.ts`)**: aplica controle de *cooldown* por alvo para evitar tempestades de alertas (*alert fatigue*), emite logs JSON estruturados e, opcionalmente, notifica **Webhook HTTP** e **Telegram Bot API**. Quando o serviço retorna ao estado `operational`, dispara automaticamente um evento `resolved`.
5. **Servidor HTTP Fastify e Statuspage (`src/server.ts`, `src/ui/statuspage.ts`)**: expõe a interface web em `GET /`, endpoints REST em `/api/v1/*`, verificação de saúde em `/health` e métricas no formato **Prometheus** em `/metrics`.

---

## 3. Instalação e Configuração

### 3.1 Pré-requisitos

- **Node.js 22 LTS** ou superior;
- **npm 10+** (no Windows PowerShell com política restrita, utilize `npm.cmd`);
- Opcionalmente, **Docker** e **Docker Compose** para execução em contêiner.

### 3.2 Passo a Passo Local

```bash
# Clonar o repositório e instalar dependências
git clone <url-do-repositorio>
cd netprobe-sla
npm install

# Copiar o arquivo de exemplo de variáveis de ambiente
cp .env.example .env

# Iniciar em modo de desenvolvimento com recarregamento automático
npm run dev
```

Para compilação e execução em produção:

```bash
npm run build
npm start
```

### 3.3 Variáveis de Ambiente

| Variável | Padrão | Descrição |
| :--- | :--- | :--- |
| `HOST` | `127.0.0.1` | Endereço de escuta do servidor Fastify (`0.0.0.0` em Docker). |
| `PORT` | `3080` | Porta TCP da API e da Statuspage Web. |
| `PROBE_INTERVAL_MS` | `15000` | Intervalo entre rodadas automáticas de sondagem (ms). |
| `WINDOW_SIZE` | `200` | Quantidade máxima de sondas mantidas por alvo na janela deslizante. |
| `ALERT_COOLDOWN_MS` | `60000` | Tempo mínimo (ms) entre alertas repetidos para o mesmo alvo. |
| `TARGETS_JSON` | Alvos locais | Array JSON com os alvos monitorados (esquema Zod). |
| `ALERT_WEBHOOK_URL` | *(vazio)* | URL opcional para envio de alertas via HTTP POST JSON. |
| `TELEGRAM_BOT_TOKEN` | *(vazio)* | Token opcional de bot do Telegram para notificações. |
| `TELEGRAM_CHAT_ID` | *(vazio)* | ID do chat ou grupo do Telegram que receberá os alertas. |

### 3.4 Exemplo de Configuração de Alvos (`TARGETS_JSON`)

```json
[
  {
    "id": "api-pagamentos",
    "name": "API Pagamentos (Local)",
    "type": "http",
    "endpoint": "http://127.0.0.1:8080/health",
    "expectedStatus": 200,
    "timeoutMs": 2000,
    "slaUptimeTarget": 99.9,
    "slaP95ThresholdMs": 150
  },
  {
    "id": "banco-tcp",
    "name": "Porta TCP Banco Local",
    "type": "tcp",
    "endpoint": "127.0.0.1:5432",
    "timeoutMs": 1500,
    "slaUptimeTarget": 99.95,
    "slaP95ThresholdMs": 50
  },
  {
    "id": "dns-interno",
    "name": "Resolução DNS Local",
    "type": "dns",
    "endpoint": "localhost",
    "dnsRecordType": "A",
    "timeoutMs": 1000,
    "slaUptimeTarget": 99.9,
    "slaP95ThresholdMs": 80
  }
]
```

---

## 4. Guia da API REST, Métricas Prometheus e Statuspage

### 4.1 Statuspage Web (`GET /`)

Ao acessar `http://127.0.0.1:3080/` no navegador, o operador visualiza:

- **Banner Global de Estado**: indica imediatamente se todos os serviços estão operacionais, se há degradação parcial ou se existe interrupção crítica.
- **Cartões por Alvo**: exibem protocolo, endpoint, selo de status (`Operacional`, `Degradado`, `Indisponível`), **Uptime %**, **p50**, **p95**, **p99**, barra visual das últimas 30 sondas e **Error Budget restante**.
- **Botão "Executar Sonda Agora"**: dispara `POST /api/v1/probe-now` sem aguardar o próximo ciclo do agendador.
- **Registro de Incidentes**: lista os alertas disparados e recuperações ocorridas na janela ativa.

### 4.2 Endpoints da API

- **`GET /health`**: retorna `{ "status": "ok", "service": "netprobe-sla", "version": "0.1.0", "timestamp": "..." }`.
- **`GET /api/v1/targets`**: retorna a lista completa de relatórios de SLA de todos os alvos monitorados.
- **`POST /api/v1/probe-now`**: aceita corpo JSON opcional `{ "targetId": "api-pagamentos" }` para sondar um alvo específico ou `{}` para sondar todos.
- **`GET /api/v1/alerts`**: retorna o histórico recente de eventos de alerta (`warning`, `critical` e `resolved`).
- **`GET /metrics`**: expõe séries temporais compatíveis com **Prometheus**:
  - `netprobe_target_uptime_percent{target_id,type}`
  - `netprobe_target_latency_ms{target_id,type,quantile="0.50|0.95|0.99"}`
  - `netprobe_target_sla_breached{target_id,type}`
  - `netprobe_target_error_budget_remaining_percent{target_id,type}`

---

## 5. Modelo Matemático de SLA, Percentis e Error Budget

### 5.1 Disponibilidade (Uptime)

Para uma janela de $N$ sondas executadas, das quais $S$ obtiveram sucesso e $F = N - S$ falharam:

$$\text{Uptime (\%)} = \frac{S}{N} \times 100$$

### 5.2 Percentis de Latência (p50, p95, p99)

Dada a lista ordenada crescente de latências bem-sucedidas $L_1 \le L_2 \le \dots \le L_k$, o percentil $p \in (0, 100]$ é calculado pelo método *nearest-rank*:

$$\text{índice} = \lceil \frac{p}{100} \cdot k \rceil$$

Assim, **p50** representa a mediana (experiência típica), **p95** representa o limite superior para 95% das requisições (métrica principal de contrato de SLA de latência) e **p99** captura os eventos extremos da cauda longa.

### 5.3 Error Budget (Orçamento de Erros)

Se a meta de SLA é $U_{\text{meta}}$ (por exemplo, $99{,}9\%$), a fração de falhas tolerada é $E_{\max} = \frac{100 - U_{\text{meta}}}{100}$. A fração real de falhas na janela é $E_{\text{real}} = \frac{F}{N}$. O consumo do Error Budget é:

$$\text{Consumido (\%)} = \min\left(100, \frac{E_{\text{real}}}{E_{\max}} \times 100\right), \quad \text{Restante (\%)} = 100 - \text{Consumido (\%)}$$

Quando o orçamento de erros chega a **0%**, qualquer falha adicional configura violação formal de SLA, devendo priorizar ações de confiabilidade em vez de novos lançamentos de funcionalidades.

---

## 6. Demonstração Prática e Solução de Problemas

### 6.1 Executando a Simulação de Degradação (`sla-demo`)

O script `scripts/sla-demo.ts` permite validar todo o motor sem depender de infraestrutura externa:

```bash
npm run sla-demo
```

Ele instancia três servidores HTTP efêmeros em `127.0.0.1`:
1. **API Pagamentos (Saudável)**: responde HTTP 200 em ~8 ms (permanece `OPERATIONAL`, 100% Error Budget).
2. **API Busca (Degradada)**: responde HTTP 200 em ~145 ms (viola o limiar `p95 <= 80 ms`, entra em `DEGRADED` e gera alerta `WARNING`).
3. **Gateway Parceiro (Indisponível)**: responde HTTP 503 (uptime 0%, Error Budget 0%, entra em `DOWN` e gera alerta `CRITICAL`).

Mesmo com 10 rodadas consecutivas, a deduplicação garante que apenas **2 alertas** sejam emitidos (um para a API degradada e um para o gateway indisponível), evitando inundação de notificações.

### 6.2 Resolução de Problemas Comuns

- **Porta 3080 em uso (`EADDRINUSE`)**: altere `PORT=3090` no `.env` ou finalize o processo anterior.
- **Execução de scripts bloqueada no PowerShell**: utilize `npm.cmd run <script>` em vez de `npm run <script>`.
- **Alertas não chegam ao Webhook/Telegram**: verifique se `ALERT_WEBHOOK_URL` ou `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` estão preenchidos sem espaços extras e se o alvo efetivamente violou o SLA fora da janela de cooldown.
- **Falsos positivos de timeout em redes lentas**: aumente `timeoutMs` na definição do alvo dentro de `TARGETS_JSON`.
