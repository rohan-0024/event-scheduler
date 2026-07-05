# ChronoQ — Database Design Document

## ER Diagram

```
┌─────────────┐     ┌────────────────┐     ┌──────────────┐
│   USERS     │     │ ORGANIZATIONS  │     │  ORG_MEMBERS │
│─────────────│     │────────────────│     │──────────────│
│ id (PK)     │◄──┐ │ id (PK)        │◄──┐ │ id (PK)      │
│ email (UQ)  │   └─│                │   └─│ org_id (FK)  │
│ password    │     │ name           │     │ user_id (FK) │
│ name        │     │ slug (UQ)      │     │ role         │
│ role        │     │ created_at     │     │ joined_at    │
│ refresh_tok │     │ updated_at     │     │ UQ(org,user) │
│ created_at  │     └────────┬───────┘     └──────────────┘
│ updated_at  │              │
└──────┬──────┘              │
       │              ┌──────┴───────┐     ┌────────────────┐
       │              │   PROJECTS   │     │PROJECT_MEMBERS │
       └──────────┐   │──────────────│     │────────────────│
                  └──▶│ id (PK)      │◄──┐ │ id (PK)        │
                      │ org_id (FK)  │   └─│ project_id(FK) │
                      │ name         │     │ user_id (FK)   │
                      │ slug         │     │ role           │
                      │ description  │     │ added_at       │
                      │ is_active    │     └────────────────┘
                      │ UQ(org,slug) │
                      └──────┬───────┘
                             │
        ┌───────────────┐    │    ┌─────────────────┐
        │RETRY_POLICIES │    │    │     QUEUES       │
        │───────────────│    │    │─────────────────│
        │ id (PK)       │◄───┼──▶│ id (PK)         │
        │ name          │    │    │ project_id (FK) │
        │ strategy      │    │    │ name            │
        │ max_retries   │    │    │ slug            │
        │ base_delay    │    │    │ priority        │
        │ multiplier    │    │    │ concurrency     │
        │ max_delay     │    │    │ status          │
        │ jitter        │    │    │ retry_policy(FK)│
        └───────────────┘    │    │ total_processed │
                             │    │ total_failed    │
                             │    │ rate_limit      │
                             │    │ UQ(proj,slug)   │
                             │    └────────┬────────┘
                             │             │
                             │    ┌────────┴────────┐
                             │    │      JOBS       │ ◄─── Core Table
                             │    │─────────────────│
                             │    │ id (PK)         │
                             │    │ queue_id (FK)   │
                             │    │ type            │
                 ┌───────────┼───▶│ status          │◄──────────┐
                 │           │    │ priority        │           │
                 │           │    │ payload (JSONB) │           │
                 │           │    │ result (JSONB)  │           │
                 │           │    │ attempt_number  │           │
                 │           │    │ max_retries     │           │
                 │           │    │ idempotency_key │           │
                 │           │    │ scheduled_at    │           │
                 │           │    │ started_at      │           │
                 │           │    │ completed_at    │           │
                 │           │    │ locked_by (FK)  │──▶WORKERS │
                 │           │    │ locked_at       │           │
                 │           │    │ batch_id        │           │
                 │           │    │ depends_on (FK) │──self-ref │
                 │           │    └────────┬────────┘           │
                 │           │             │                    │
        ┌────────┴──────┐    │    ┌────────┴────────┐  ┌───────┴───────┐
        │SCHEDULED_JOBS │    │    │JOB_EXECUTIONS   │  │    WORKERS    │
        │───────────────│    │    │─────────────────│  │───────────────│
        │ id (PK)       │    │    │ id (PK)         │  │ id (PK)       │
        │ queue_id (FK) │────┘    │ job_id (FK)     │  │ hostname      │
        │ name          │         │ worker_id (FK)  │──│ pid           │
        │ cron_expr     │         │ attempt_number  │  │ status        │
        │ job_template  │         │ status          │  │ concurrency   │
        │ is_active     │         │ started_at      │  │ active_jobs   │
        │ last_run_at   │         │ finished_at     │  │ queues_sub    │
        │ next_run_at   │         │ duration_ms     │  │ registered_at │
        │ run_count     │         │ result          │  │ last_heartbeat│
        └───────────────┘         │ error_message   │  └───────┬───────┘
                                  │ stack_trace     │          │
                                  └─────────────────┘  ┌───────┴───────┐
                                                       │WORKER_BEATS   │
        ┌─────────────────┐    ┌─────────────────┐     │───────────────│
        │   JOB_LOGS      │    │DEAD_LETTER_ENTRIES│    │ id (PK)       │
        │─────────────────│    │─────────────────│     │ worker_id(FK) │
        │ id (PK)         │    │ id (PK)         │     │ active_jobs   │
        │ job_id (FK)     │    │ orig_job_id(FK) │     │ cpu_usage     │
        │ level           │    │ queue_id (FK)   │     │ memory_usage  │
        │ message         │    │ orig_payload    │     │ job_ids       │
        │ metadata(JSONB) │    │ failure_reason  │     │ created_at    │
        │ created_at      │    │ total_attempts  │     └───────────────┘
        └─────────────────┘    │ exec_history    │
                               │ resolution_stat │
                               │ dead_at         │
                               │ resolved_at     │
                               └─────────────────┘
```

## Index Strategy

### Performance-Critical Indexes

| Index | Type | Table | Columns | Purpose |
|:---|:---|:---|:---|:---|
| `idx_jobs_claimable` | Partial B-tree | jobs | `(queue_id, status, priority DESC, created_at)` WHERE status='queued' | **HOT PATH**: Worker poll query. Partial index keeps it tiny. |
| `idx_jobs_stale` | Partial B-tree | jobs | `(status, locked_at)` WHERE status IN ('claimed','running') | Stale job reaper finds orphaned jobs |
| `idx_jobs_scheduled` | Partial B-tree | jobs | `(scheduled_at)` WHERE status='scheduled' | Scheduler promotes delayed jobs |
| `idx_jobs_idempotency` | Unique partial | jobs | `(idempotency_key)` WHERE idempotency_key IS NOT NULL | Prevents duplicate job creation |
| `idx_jobs_batch` | Partial B-tree | jobs | `(batch_id)` WHERE batch_id IS NOT NULL | Batch job lookup |
| `idx_jobs_depends_on` | Partial B-tree | jobs | `(depends_on)` WHERE depends_on IS NOT NULL | Dependency resolution |
| `idx_scheduled_jobs_active` | B-tree | scheduled_jobs | `(is_active, next_run_at)` | Cron scheduler scan |
| `idx_workers_status` | B-tree | workers | `(status, last_heartbeat_at)` | Dead worker detection |

### Why Partial Indexes?

The `jobs` table is the highest-volume table. At scale:
- 95%+ of jobs are in terminal states (completed, failed, dead)
- Only ~5% are in active states (queued, running, scheduled)
- Partial indexes on active states keep the index 20x smaller
- Smaller index = better cache utilization = faster queries

## Cascading Behavior

```
Organization CASCADE ──▶ Projects CASCADE ──▶ Queues CASCADE ──▶ Jobs CASCADE ──▶ Executions
                              │                    │                    │            Job Logs
                              ▼                    ▼                    │            DLQ Entries
                         Project Members      Scheduled Jobs           │
                                                                       ▼
                                                              Workers SET NULL
                                                              (don't delete workers
                                                               when job is deleted)
```

## Normalization

- **3NF**: All tables are in Third Normal Form
- **Retry policies** extracted to avoid duplication across queues
- **Job executions** separated from jobs to track per-attempt history
- **Worker heartbeats** separated from workers for historical tracking
- **DLQ entries** contain full execution history snapshot (intentional denormalization for forensics)

## JSONB Usage

| Table | Column | Content | Rationale |
|:---|:---|:---|:---|
| jobs | payload | Job input data | Schema-free; varies by job type |
| jobs | result | Job output data | Schema-free; varies by handler |
| job_logs | metadata | Structured context | Flexible key-value pairs |
| queues | tags | Array of strings | Lightweight categorization |
| workers | queues_subscribed | Array of UUIDs | Dynamic subscription list |
| worker_heartbeats | current_job_ids | Array of UUIDs | Snapshot of active jobs |
| scheduled_jobs | job_template | Job creation template | Flexible job definition |
| dead_letter_entries | execution_history | Array of attempt records | Forensic snapshot |
