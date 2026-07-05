# ChronoQ — Architecture Document

## System Architecture Overview

```
                    ┌────────────────────────────────────┐
                    │         Client Layer                │
                    │  ┌──────────────┐ ┌──────────────┐ │
                    │  │ React        │ │ REST API     │ │
                    │  │ Dashboard    │ │ Clients      │ │
                    │  └──────┬───────┘ └──────┬───────┘ │
                    └─────────┼────────────────┼─────────┘
                              │                │
              ┌───────────────┼────────────────┼──────────────────┐
              │       ┌───────┴────────────────┴──────────┐       │
              │       │        API Server (Express.js)     │       │
              │       │  ┌──────────────────────────────┐  │       │
              │       │  │   Middleware Pipeline         │  │       │
              │       │  │  ┌───────┐ ┌──────┐ ┌─────┐ │  │       │
              │       │  │  │ Auth  │→│ RBAC │→│ Zod │ │  │       │
              │       │  │  │ (JWT) │ │      │ │ Val │ │  │       │
              │       │  │  └───────┘ └──────┘ └─────┘ │  │       │
              │       │  └──────────────────────────────┘  │       │
              │       │  ┌──────────────────────────────┐  │       │
              │       │  │   Service Layer               │  │       │
              │       │  │  Auth · Project · Queue ·     │  │       │
              │       │  │  Job · Scheduler · DLQ ·      │  │       │
              │       │  │  Worker · Metrics             │  │       │
              │       │  └──────────────────────────────┘  │       │
              │       │  ┌──────────┐ ┌─────────────────┐  │       │
              │       │  │WebSocket │ │ Scheduler        │  │       │
              │       │  │ Server   │ │ (Cron + Reaper)  │  │       │
              │       │  └──────────┘ └─────────────────┘  │       │
              │       └────────────────┬───────────────────┘       │
              └────────────────────────┼──────────────────────────-┘
                                       │
                              ┌────────┴────────┐
                              │   PostgreSQL     │
                              │   (Source of     │
                              │    Truth + Queue)│
                              └────────┬────────┘
                                       │
              ┌────────────────────────┼──────────────────────────┐
              │       ┌────────────────┴───────────────────┐      │
              │       │      Worker Service (Node.js)       │      │
              │       │  ┌─────────┐ ┌──────────────────┐  │      │
              │       │  │ Poller  │→│ Executor         │  │      │
              │       │  │ (SKIP   │ │ (Concurrent)     │  │      │
              │       │  │ LOCKED) │ │ ┌──────────────┐ │  │      │
              │       │  └─────────┘ │ │ Job Handlers │ │  │      │
              │       │  ┌─────────┐ │ │ · Default    │ │  │      │
              │       │  │Heartbeat│ │ │ · HTTP       │ │  │      │
              │       │  │ (10s)   │ │ │ · Compute    │ │  │      │
              │       │  └─────────┘ │ └──────────────┘ │  │      │
              │       │  ┌─────────┐ └──────────────────┘  │      │
              │       │  │Shutdown │                        │      │
              │       │  │(Graceful│                        │      │
              │       │  └─────────┘                        │      │
              │       └────────────────────────────────────┘      │
              │       Can run N instances (leaderless)             │
              └───────────────────────────────────────────────────┘
```

## Component Interactions

### Job Lifecycle Flow

```
User/API                API Server              PostgreSQL             Worker
   │                        │                       │                    │
   │── POST /jobs ─────────▶│                       │                    │
   │                        │── INSERT (queued) ───▶│                    │
   │                        │◀─ job record ────────│                    │
   │◀─ 201 Created ────────│                       │                    │
   │                        │                       │                    │
   │                        │                       │    ┌─────────────┐ │
   │                        │                       │◀───│ SELECT ...  │─│
   │                        │                       │    │ FOR UPDATE  │ │
   │                        │                       │    │ SKIP LOCKED │ │
   │                        │                       │───▶│ UPDATE      │─│
   │                        │                       │    │ (claimed)   │ │
   │                        │                       │    └─────────────┘ │
   │                        │                       │                    │
   │                        │                       │    ┌─────────────┐ │
   │                        │                       │◀───│ UPDATE      │─│
   │                        │                       │    │ (running)   │ │
   │                        │                       │    └─────────────┘ │
   │                        │                       │                    │
   │                        │                       │          ▼         │
   │                        │                       │    [Execute Job]   │
   │                        │                       │          │         │
   │                        │                       │    ┌─────┴─────┐   │
   │                        │                       │    │ Success?  │   │
   │                        │                       │    └─────┬─────┘   │
   │                        │                       │     Yes  │  No     │
   │                        │                       │     ┌────┘  └────┐ │
   │                        │                       │◀──completed  failed│
   │                        │                       │     │      Retries?│
   │                        │                       │     │    Yes │ No  │
   │                        │                       │     │  ┌────┘ └──┐│
   │                        │                       │◀── │ queued    dead│
   │                        │                       │    │ (backoff)  DLQ│
```

### Worker Heartbeat Protocol

```
Worker                   PostgreSQL               API Server (Reaper)
   │                        │                          │
   │── UPDATE heartbeat ──▶│                          │
   │   (every 10s)          │                          │
   │                        │                          │
   │── UPDATE heartbeat ──▶│                          │
   │                        │                          │
   │    ✕ Worker crashes    │                          │
   │                        │                          │
   │                        │    (every 30s)           │
   │                        │◀── SELECT stale workers ─│
   │                        │    WHERE heartbeat       │
   │                        │    > 60s ago             │
   │                        │                          │
   │                        │◀── UPDATE worker=offline │
   │                        │◀── UPDATE jobs=queued    │
   │                        │    (reclaim orphans)     │
```

## Data Flow

### Request Pipeline

```
Request → CORS → Helmet → JSON Parser → Rate Limiter → Auth (JWT) → RBAC → Validation (Zod) → Controller → Service → Database → Response
                                                                                                                         ↓
                                                                                                              WebSocket Broadcast
```

### Retry Strategy Calculation

```
attempt = 1: delay = 1000ms  (base)
attempt = 2: delay = 2000ms  (×2)
attempt = 3: delay = 4000ms  (×4)
attempt = 4: delay = 8000ms  (×8)
attempt = 5: delay = 16000ms (×16)
           + jitter: ±30%
           = capped at max_delay
```

## Scalability Considerations

| Component | Scaling Strategy |
|:---|:---|
| API Server | Horizontal (stateless, behind load balancer) |
| Workers | Horizontal (add more instances, they self-coordinate) |
| PostgreSQL | Vertical (larger instance) + read replicas for metrics queries |
| WebSocket | Horizontal with Redis pub/sub backplane (future enhancement) |
| Jobs Table | Range partitioning by `created_at` for high-volume (future) |
