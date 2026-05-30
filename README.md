# AI Task Orchestration Platform

A demo distributed system with an API gateway, Redis queues, independent workers, an aggregator service, and a realtime dashboard.

**Want to understand how it all works?** Read [ARCHITECTURE.md](./ARCHITECTURE.md) — it has diagrams, examples, and explains each service.

## Quick Start

### Prerequisites
- **Node.js** installed
- **Redis** running (port 6379)
  - If not installed: `npm run start:redis` or download from [redis.io](https://redis.io/download)

### Run the system (6 terminals)

**Terminal 1 — API Gateway:**
```bash
cd apps/api-gateway
node index.js
```

**Terminal 2 — Monitoring Service:**
```bash
cd apps/monitoring-service
node index.js
```

**Terminal 3 — Analysis Worker:**
```bash
cd apps/workers/analysis-worker
node index.js
```

**Terminal 4 — Sentiment Worker:**
```bash
cd apps/workers/sentiment-worker
node index.js
```

**Terminal 5 — Summary Worker:**
```bash
cd apps/workers/summary-worker
node index.js
```

**Terminal 6 — Frontend Dashboard:**
```bash
cd apps/frontend
npm run dev
```

### Open the dashboard
Navigate to: **http://localhost:3000**

---

## What You'll See

1. **Submit Form** — Type a prompt and optionally simulate failure at a stage
2. **Pipeline Animation** — Watch your task flow: Analysis → Sentiment → Summary → Aggregation → Complete
3. **Live Timeline** — See timestamps and status of each stage
4. **Queue Stats** — Pending, active, completed, failed jobs per queue
5. **Service Health** — Status of all workers and services

---

## API Endpoints

- **Submit a task:**
  ```bash
  curl -X POST http://localhost:4000/api/tasks \
    -H "Content-Type: application/json" \
    -d '{"prompt": "Your prompt here", "failureStage": ""}'
  ```

- **Monitor status:**
  ```bash
  curl http://localhost:5000/api/status
  ```

- **Health check:**
  ```bash
  curl http://localhost:4000/api/health
  ```

---

## Failure Simulation

On the dashboard, select a stage under "Failure Simulation" to test:
- **Analysis stage** — Task fails during analysis, then retries
- **Sentiment stage** — Task fails during sentiment analysis, then retries
- **Summary stage** — Task fails during summary, then retries

Watch the dashboard show retries, failures, and recovery in real-time.

---

## Architecture

- `apps/api-gateway` — accepts user tasks and enqueues them.
- `apps/workers/*` — distributed workers for analysis, sentiment, and summary stages.
- `apps/monitoring-service` — aggregates final results and broadcasts live metrics via Socket.IO.
- `apps/frontend` — Next.js dashboard with queue state, worker status, pipeline timeline, and failure simulation.

For detailed architecture explanation with diagrams, see [ARCHITECTURE.md](./ARCHITECTURE.md).
