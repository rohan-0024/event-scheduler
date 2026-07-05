# ChronoQ — Distributed Job Scheduling Platform

> A production-inspired distributed job scheduling system with PostgreSQL-backed queues, atomic job claiming, configurable retry strategies, and a real-time monitoring dashboard.

![Node.js](https://img.shields.io/badge/Node.js-20+-339933?logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.x-000000?logo=express&logoColor=white)

## 🏗️ Architecture

```
┌─────────────────┐     ┌──────────────────┐     ┌──────────────────┐
│   React Dashboard│────▶│   API Server     │◀────│  Worker Service  │
│   (Vite + CSS)  │◀────│  (Express + WS)  │────▶│  (Node.js)       │
└─────────────────┘     └────────┬─────────┘     └────────┬─────────┘
       WebSocket            │                          │
                     ┌──────┴──────┐            ┌──────┴──────┐
                     │  PostgreSQL  │◀───────────│  SKIP LOCKED │
                     │  (Queue DB)  │            │  (Atomic)    │
                     └─────────────┘            └──────────────┘
```

### Key Design Decisions

- **PostgreSQL as Queue**: No Redis/Kafka dependency — uses `SELECT FOR UPDATE SKIP LOCKED` for atomic job claiming with ACID guarantees
- **Leaderless Workers**: Every worker is autonomous, competing for jobs without leader election
- **Monorepo**: npm workspaces for shared code between API and Worker services
- **JWT Auth**: Short-lived access tokens (15min) + refresh token rotation
- **WebSocket**: Real-time dashboard updates for job state changes and worker heartbeats

## 📁 Project Structure

```
event scheduler/
├── packages/shared/        # Shared constants, errors, utilities
├── server/                 # Express.js API server + WebSocket + Scheduler
│   └── src/
│       ├── config/         # Database configuration
│       ├── db/             # Migrations and seeds
│       ├── middleware/     # Auth, RBAC, validation, rate limiting, errors
│       ├── routes/         # REST API route handlers
│       ├── services/       # Business logic layer
│       ├── websocket/      # WebSocket server
│       └── utils/          # Logger, pagination helpers
├── worker/                 # Distributed worker service
│   └── src/
│       ├── handlers/       # Pluggable job type handlers
│       ├── poller.js       # Atomic job claiming (SKIP LOCKED)
│       ├── executor.js     # Concurrent execution + retry/DLQ
│       ├── heartbeat.js    # Periodic health reporting
│       └── shutdown.js     # Graceful shutdown handler
├── dashboard/              # React 18 + Vite frontend
│   └── src/
│       ├── api/            # REST client + WebSocket hook
│       └── pages/          # Dashboard, Queues, Jobs, Workers
└── docs/                   # Architecture, API, ER diagrams, design decisions
```

## 🚀 Quick Start

### Prerequisites

- **Node.js** 20+ (for ES Modules + `--watch` support)
- **Docker** (for PostgreSQL) OR a local PostgreSQL 15+ instance
- **npm** 9+

### 1. Clone & Install

```bash
cd "event scheduler"
npm install
```

### 2. Start PostgreSQL

```bash
docker-compose up -d
```

Or configure `DATABASE_URL` in `.env` to point to your existing PostgreSQL instance.

### 3. Run Migrations & Seed

```bash
npm run migrate
npm run seed
```

This creates the full schema (14 tables) and seeds:
- Admin user: `admin@chronoq.dev` / `admin123`
- Default organization, project, retry policies, and 4 sample queues

### 4. Start the API Server

```bash
npm run dev:server
```

API available at `http://localhost:3000` · WebSocket at `ws://localhost:3000/ws`

### 5. Start a Worker

```bash
npm run dev:worker
```

The worker automatically discovers active queues and starts polling.

### 6. Start the Dashboard

```bash
npm run dev:dashboard
```

Dashboard available at `http://localhost:5173`

### All Services at Once

```bash
npm run dev    # Starts API server + Dashboard concurrently
# Then in another terminal:
npm run dev:worker
```

## 📊 Database Schema

14 tables designed in 3NF with UUID primary keys:

| Table | Purpose |
|:---|:---|
| `users` | User accounts with bcrypt password hashing |
| `organizations` | Multi-tenant organization support |
| `org_members` | Organization membership with roles |
| `projects` | Project containers for queues |
| `project_members` | Project-level RBAC |
| `retry_policies` | Configurable retry strategies (shared) |
| `queues` | Job queues with priority, concurrency, pause/resume |
| `jobs` | Core job table with full lifecycle state |
| `job_executions` | Per-attempt execution records |
| `job_logs` | Structured job lifecycle logs |
| `scheduled_jobs` | Recurring cron job definitions |
| `dead_letter_entries` | Failed jobs after max retries |
| `workers` | Registered worker instances |
| `worker_heartbeats` | Periodic health check records |

Key indexes optimized for:
- **Worker polling**: `(queue_id, status, priority DESC, created_at)` partial index
- **Stale detection**: `(status, locked_at)` for orphaned job recovery
- **Idempotency**: Unique partial index on `idempotency_key`

## 🔌 API Endpoints

| Area | Endpoints |
|:---|:---|
| **Auth** | POST register, login, refresh, logout; GET me |
| **Organizations** | POST create; GET list |
| **Projects** | POST create; GET list, detail; PATCH update |
| **Queues** | POST create; GET list, detail, stats; PATCH update; POST pause/resume |
| **Jobs** | POST create, batch, cron; GET list, detail, logs, executions; POST retry, cancel |
| **DLQ** | GET list; POST retry, discard |
| **Workers** | GET list, detail, overview |
| **Metrics** | GET overview, throughput, queue metrics |
| **Retry Policies** | GET list; POST create |

Full API documentation: [`docs/API.md`](docs/API.md)

## ⚙️ Worker Architecture

```
Worker Process
├── Poller          ── SELECT FOR UPDATE SKIP LOCKED (atomic claiming)
├── Executor        ── Concurrent execution (configurable parallelism)
│   └── Handlers    ── Pluggable per job type (default, HTTP, compute)
├── Heartbeat       ── Periodic health reporting (10s interval)
└── Shutdown        ── SIGTERM → drain in-flight → deregister → exit
```

### Retry Strategies

| Strategy | Formula | Use Case |
|:---|:---|:---|
| **Fixed** | `delay = base_delay` | Simple retry with constant delay |
| **Linear** | `delay = base_delay × attempt` | Gradually increasing delay |
| **Exponential** | `delay = base_delay × multiplier^(attempt-1)` | Standard production backoff |

All strategies support ±30% jitter to prevent thundering herd.

## 🖥️ Dashboard Features

- **Dashboard**: Overview cards, throughput chart, status distribution, worker fleet
- **Queues**: Live job counts, pause/resume, create/edit, retry policy config
- **Job Explorer**: Filter by status/type, pagination, detail modal with logs timeline
- **Workers**: Fleet overview, utilization bars, heartbeat resource charts
- **Real-time**: WebSocket live updates with connection status indicator

## 📝 License

MIT
