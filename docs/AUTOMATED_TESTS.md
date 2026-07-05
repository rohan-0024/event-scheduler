# ChronoQ — Automated Testing Documentation

This document outlines the automated testing strategy, the critical functionality covered by the test suites, and instructions on how to execute them.

## 🧪 Testing Strategy

ChronoQ uses **Jest** as its primary testing framework. The testing strategy is divided into three layers to ensure the reliability of the distributed job scheduling platform:

1. **Unit Tests:** For pure functions, shared utilities, backoff algorithms, and error classes.
2. **Integration Tests:** For database interactions, authentication flows, and API route validation.
3. **Concurrency Simulation:** (Manual/E2E) Validating the atomic `SKIP LOCKED` behavior across multiple worker processes.

---

## 🚀 Running the Tests

To run the automated test suite, ensure you have installed the project dependencies:

```bash
cd "event scheduler"
npm install
```

Run all tests across the monorepo:

```bash
npm run test
```

To run tests in watch mode during development:

```bash
cd server
npm run test:watch
```

---

## 🛡️ Critical Functionality Tested

### 1. Exponential Backoff & Retry Logic
**Location:** `server/tests/shared.test.js`

Ensuring jobs retry at the correct intervals is critical for system stability and avoiding thundering herds.

- **Fixed Strategy:** Validates that delays remain constant.
- **Linear Strategy:** Validates that delays increase proportionally with attempts.
- **Exponential Strategy:** Validates that delays double with each attempt (`baseDelay * multiplier^(attempt-1)`).
- **Max Delay Cap:** Ensures backoff never exceeds the configured `max_delay_ms`.
- **Jitter Generation:** Verifies that random jitter (±30%) is applied correctly to distribute load, producing varying values within the expected boundaries.

### 2. Authentication & Security
**Location:** `server/tests/auth.test.js`

Validates the security mechanisms protecting the API and dashboard.

- **Password Hashing:** Verifies that bcrypt hashes passwords correctly with 12 rounds of salting, and that plaintext passwords are never exposed.
- **JWT Generation & Verification:** Ensures Access Tokens (15m expiry) and Refresh Tokens (7d expiry) are generated with correct payloads and algorithms (`HS256`).
- **Token Expiry Validation:** Mocks time to verify the system strictly rejects expired JWT tokens.
- **Signature Validation:** Ensures tokens signed with invalid secrets throw signature validation errors.
- **Input Validation:** Uses Zod schemas to ensure invalid emails or short passwords are rejected before hitting the database.

### 3. Utility & Helper Functions
**Location:** `server/tests/shared.test.js`

- **Pagination Engine:** Tests edge cases in limit/offset calculations, negative bounds, and maximum caps (e.g., capping limit at 100).
- **Cron Validation:** Verifies the `isValidCron` utility correctly accepts standard 5-part cron expressions and rejects invalid or partial strings.
- **Slugification:** Ensures human-readable strings are safely converted to URL-friendly unique identifiers.
- **Asynchronous Control (`sleep`):** Tests the non-blocking delay function, including its ability to be aborted via `AbortController` (used in graceful shutdown).

---

## 🔬 E2E & Concurrency Testing Methodology

While unit tests cover logic, the most critical part of ChronoQ is its **distributed concurrency model**. This is verified through controlled integration testing and simulated workloads.

### Atomic Claiming (`SKIP LOCKED`) Validation
To verify that two workers never claim the same job:
1. Seed the database with 100 jobs of the same priority.
2. Start 5 worker instances simultaneously, each with `CONCURRENCY=10`.
3. Monitor the `job_executions` table.
4. **Pass Criteria:** Exactly 100 successful executions are recorded. No single `job_id` has multiple executions with `attempt_number = 1`.

### Stale Job Recovery (Reaper) Validation
To verify the system recovers from crashed workers:
1. Start a worker and let it claim a 5-minute `compute` job.
2. Force-kill the worker process (`kill -9 <pid>`) to simulate an OOM or hardware crash. The heartbeat stops.
3. Wait for the API server's background scheduler interval (reaper).
4. **Pass Criteria:** The worker's status is changed to `offline`, and the locked job is transitioned back to `queued` state so another worker can claim it.

### Dead Letter Queue (DLQ) Escalation
To verify permanent failure handling:
1. Create a job configured with `max_retries = 3` and a payload designed to throw an error (e.g., `should_fail: true`).
2. **Pass Criteria:** 
   - The job fails 3 times, incrementing `attempt_number`.
   - On the 4th failure, the job state changes to `dead`.
   - A new row appears in `dead_letter_entries` containing the full `execution_history` JSON payload detailing all previous attempts.
