# ChronoQ — API Documentation

**Base URL**: `http://localhost:3000/api/v1`

All endpoints (except auth) require a Bearer token in the Authorization header:
```
Authorization: Bearer <access_token>
```

## Response Format

### Success
```json
{
  "data": { ... }
}
```

### Paginated
```json
{
  "data": [...],
  "pagination": {
    "page": 1,
    "limit": 25,
    "total": 150,
    "totalPages": 6,
    "hasMore": true
  }
}
```

### Error
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "details": [
      { "field": "email", "message": "Valid email required", "code": "invalid_string" }
    ]
  }
}
```

---

## Authentication

### POST `/auth/register`
Create a new user account.

**Body:**
```json
{
  "email": "user@example.com",
  "password": "securepass",
  "name": "John Doe"
}
```

**Response:** `201 Created`
```json
{
  "data": {
    "user": { "id": "uuid", "email": "...", "name": "...", "role": "user" },
    "accessToken": "jwt...",
    "refreshToken": "jwt..."
  }
}
```

### POST `/auth/login`
Authenticate with email and password.

**Body:**
```json
{
  "email": "admin@chronoq.dev",
  "password": "admin123"
}
```

### POST `/auth/refresh`
Refresh an expired access token.

**Body:** `{ "refreshToken": "jwt..." }`

### POST `/auth/logout`
🔒 Invalidate refresh token.

### GET `/auth/me`
🔒 Get current user profile.

---

## Organizations

### POST `/orgs`
🔒 Create an organization.

**Body:** `{ "name": "My Org", "slug": "my-org" }`

### GET `/orgs`
🔒 List user's organizations.

---

## Projects

### POST `/orgs/:orgId/projects`
🔒 Create a project within an organization.

**Body:** `{ "name": "My Project", "description": "..." }`

### GET `/orgs/:orgId/projects`
🔒 List projects with pagination. Query: `?page=1&limit=25`

### GET `/projects/:projectId`
🔒 Get project details with queue count.

---

## Queues

### POST `/projects/:projectId/queues`
🔒 Create a new queue.

**Body:**
```json
{
  "name": "Email Notifications",
  "priority": 7,
  "concurrency_limit": 10,
  "retry_policy_id": "uuid",
  "tags": ["email", "notifications"],
  "rate_limit_per_second": 50
}
```

### GET `/projects/:projectId/queues`
🔒 List queues with live job counts.

### GET `/queues/:queueId`
🔒 Get queue details with stats.

### PATCH `/queues/:queueId`
🔒 Update queue configuration.

### POST `/queues/:queueId/pause`
🔒 Pause queue — workers stop polling it.

### POST `/queues/:queueId/resume`
🔒 Resume a paused queue.

### GET `/queues/:queueId/stats`
🔒 Get throughput statistics. Query: `?hours=24`

---

## Jobs

### POST `/queues/:queueId/jobs`
🔒 Create a job (immediate, delayed, or scheduled).

**Body:**
```json
{
  "type": "http_webhook",
  "payload": { "url": "https://example.com/webhook", "method": "POST" },
  "priority": 8,
  "scheduled_at": "2025-12-31T00:00:00Z",
  "idempotency_key": "unique-key-123",
  "max_retries": 5,
  "depends_on": "parent-job-uuid",
  "expires_at": "2025-12-31T23:59:59Z"
}
```

### POST `/queues/:queueId/jobs/batch`
🔒 Create multiple jobs atomically.

**Body:**
```json
{
  "jobs": [
    { "type": "default", "payload": { "index": 0 } },
    { "type": "default", "payload": { "index": 1 } }
  ]
}
```

### POST `/queues/:queueId/jobs/cron`
🔒 Create a recurring cron job.

**Body:**
```json
{
  "name": "Hourly Report",
  "cron_expression": "0 * * * *",
  "job_template": {
    "type": "compute",
    "payload": { "operation": "fibonacci" },
    "priority": 5
  }
}
```

### GET `/queues/:queueId/jobs`
🔒 List jobs with filtering and pagination.

**Query params:** `?status=failed&type=email&sort=created_at&order=desc&page=1&limit=25&from=2025-01-01&to=2025-12-31`

### GET `/jobs/:jobId`
🔒 Get job detail with execution history.

### POST `/jobs/:jobId/retry`
🔒 Retry a failed/dead/cancelled job.

### POST `/jobs/:jobId/cancel`
🔒 Cancel a queued/scheduled job.

### GET `/jobs/:jobId/logs`
🔒 Get job execution logs. Query: `?level=error&page=1`

### GET `/jobs/:jobId/executions`
🔒 Get execution attempt history.

---

## Dead Letter Queue

### GET `/queues/:queueId/dlq`
🔒 List DLQ entries. Query: `?resolution_status=pending`

### POST `/dlq/:entryId/retry`
🔒 Requeue a DLQ entry.

### POST `/dlq/:entryId/discard`
🔒 Mark DLQ entry as permanently discarded.

---

## Workers

### GET `/workers`
🔒 List all registered workers.

### GET `/workers/overview`
🔒 Get worker fleet summary (online count, capacity, utilization).

### GET `/workers/:workerId`
🔒 Get worker detail with heartbeat history and active jobs.

---

## Metrics

### GET `/metrics/overview`
🔒 System-wide metrics.

**Response:**
```json
{
  "data": {
    "total_jobs": 15420,
    "jobs_by_status": { "completed": 12000, "failed": 200, "queued": 50 },
    "active_queues": 4,
    "online_workers": 3,
    "completed_today": 500,
    "failed_today": 12,
    "success_rate": 97.7,
    "avg_execution_ms": 1250,
    "dlq_pending": 8
  }
}
```

### GET `/metrics/throughput`
🔒 Time-series throughput data. Query: `?hours=24&interval=hour`

### GET `/metrics/queues`
🔒 Per-queue performance metrics.

---

## Retry Policies

### GET `/retry-policies`
🔒 List all retry policies.

### POST `/retry-policies`
🔒 Create a new retry policy.

**Body:**
```json
{
  "name": "Aggressive Retry",
  "strategy": "exponential",
  "max_retries": 10,
  "base_delay_ms": 500,
  "multiplier": 2,
  "max_delay_ms": 600000,
  "jitter_enabled": true
}
```

---

## Health Check

### GET `/api/health`
No authentication required.

```json
{
  "status": "healthy",
  "service": "chronoq-api",
  "version": "1.0.0",
  "timestamp": "2025-07-05T12:00:00.000Z",
  "uptime": 3600
}
```

---

## WebSocket

**URL**: `ws://localhost:3000/ws?token=<access_token>`

### Event Format
```json
{
  "type": "job:completed",
  "data": { "jobId": "uuid", "queueId": "uuid" },
  "timestamp": "2025-07-05T12:00:00.000Z"
}
```

### Event Types
| Event | Description |
|:---|:---|
| `connection` | Connection established |
| `job:created` | New job created |
| `job:claimed` | Job claimed by worker |
| `job:started` | Job execution started |
| `job:completed` | Job completed successfully |
| `job:failed` | Job execution failed |
| `job:retrying` | Job scheduled for retry |
| `job:dead` | Job moved to DLQ |
| `queue:paused` | Queue paused |
| `queue:resumed` | Queue resumed |
| `worker:online` | Worker came online |
| `worker:offline` | Worker went offline |
| `metrics:update` | System metrics updated |
