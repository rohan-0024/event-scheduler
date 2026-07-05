// ============================================
// ChronoQ — Shared Constants
// ============================================

/** @enum {string} Job status lifecycle states */
export const JOB_STATUS = Object.freeze({
  QUEUED: 'queued',
  SCHEDULED: 'scheduled',
  CLAIMED: 'claimed',
  RUNNING: 'running',
  COMPLETED: 'completed',
  FAILED: 'failed',
  DEAD: 'dead',
  CANCELLED: 'cancelled',
});

/** @enum {string} Queue operational states */
export const QUEUE_STATUS = Object.freeze({
  ACTIVE: 'active',
  PAUSED: 'paused',
  DRAINING: 'draining',
});

/** @enum {string} Worker operational states */
export const WORKER_STATUS = Object.freeze({
  ONLINE: 'online',
  IDLE: 'idle',
  BUSY: 'busy',
  OFFLINE: 'offline',
  DRAINING: 'draining',
});

/** @enum {string} Retry strategy types */
export const RETRY_STRATEGY = Object.freeze({
  FIXED: 'fixed',
  LINEAR: 'linear',
  EXPONENTIAL: 'exponential',
});

/** @enum {string} Job types */
export const JOB_TYPE = Object.freeze({
  DEFAULT: 'default',
  HTTP_WEBHOOK: 'http_webhook',
  COMPUTE: 'compute',
  EMAIL: 'email',
  CUSTOM: 'custom',
});

/** @enum {string} DLQ resolution states */
export const DLQ_RESOLUTION = Object.freeze({
  PENDING: 'pending',
  RETRIED: 'retried',
  DISCARDED: 'discarded',
});

/** @enum {string} Organization member roles */
export const ORG_ROLE = Object.freeze({
  OWNER: 'owner',
  ADMIN: 'admin',
  MEMBER: 'member',
});

/** @enum {string} Project member roles */
export const PROJECT_ROLE = Object.freeze({
  OWNER: 'owner',
  EDITOR: 'editor',
  VIEWER: 'viewer',
});

/** @enum {string} User roles */
export const USER_ROLE = Object.freeze({
  ADMIN: 'admin',
  USER: 'user',
});

/** @enum {string} Log levels */
export const LOG_LEVEL = Object.freeze({
  DEBUG: 'debug',
  INFO: 'info',
  WARN: 'warn',
  ERROR: 'error',
});

/** @enum {string} WebSocket event types */
export const WS_EVENTS = Object.freeze({
  // Job events
  JOB_CREATED: 'job:created',
  JOB_CLAIMED: 'job:claimed',
  JOB_STARTED: 'job:started',
  JOB_COMPLETED: 'job:completed',
  JOB_FAILED: 'job:failed',
  JOB_RETRYING: 'job:retrying',
  JOB_DEAD: 'job:dead',

  // Queue events
  QUEUE_PAUSED: 'queue:paused',
  QUEUE_RESUMED: 'queue:resumed',
  QUEUE_STATS_UPDATE: 'queue:stats',

  // Worker events
  WORKER_ONLINE: 'worker:online',
  WORKER_OFFLINE: 'worker:offline',
  WORKER_HEARTBEAT: 'worker:heartbeat',

  // System events
  METRICS_UPDATE: 'metrics:update',
});

/** Default configuration values */
export const DEFAULTS = Object.freeze({
  QUEUE_PRIORITY: 5,
  QUEUE_CONCURRENCY: 10,
  JOB_PRIORITY: 5,
  MAX_RETRIES: 3,
  BASE_DELAY_MS: 1000,
  MAX_DELAY_MS: 3600000,        // 1 hour
  MULTIPLIER: 2,
  POLL_INTERVAL_MS: 1000,
  HEARTBEAT_INTERVAL_MS: 10000, // 10 seconds
  STALE_THRESHOLD_MS: 60000,    // 60 seconds
  WORKER_CONCURRENCY: 5,
  PAGE_SIZE: 25,
  MAX_PAGE_SIZE: 100,
  RATE_LIMIT_WINDOW_MS: 60000,
  RATE_LIMIT_MAX: 100,
  GRACEFUL_SHUTDOWN_TIMEOUT_MS: 30000,
  BATCH_CLAIM_SIZE: 5,
});
