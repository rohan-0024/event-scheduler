// ============================================
// ChronoQ — Shared Utilities
// ============================================

import { RETRY_STRATEGY, DEFAULTS } from './constants.js';

/**
 * Calculate retry backoff delay based on strategy.
 *
 * @param {object} options
 * @param {string} options.strategy - fixed | linear | exponential
 * @param {number} options.attempt - Current attempt number (1-based)
 * @param {number} [options.baseDelay] - Base delay in ms
 * @param {number} [options.multiplier] - Multiplier for exponential
 * @param {number} [options.maxDelay] - Maximum delay cap in ms
 * @param {boolean} [options.jitter] - Add random jitter
 * @returns {number} Delay in milliseconds
 */
export function calculateBackoff({
  strategy,
  attempt,
  baseDelay = DEFAULTS.BASE_DELAY_MS,
  multiplier = DEFAULTS.MULTIPLIER,
  maxDelay = DEFAULTS.MAX_DELAY_MS,
  jitter = true,
}) {
  let delay;

  switch (strategy) {
    case RETRY_STRATEGY.FIXED:
      delay = baseDelay;
      break;
    case RETRY_STRATEGY.LINEAR:
      delay = baseDelay * attempt;
      break;
    case RETRY_STRATEGY.EXPONENTIAL:
      delay = baseDelay * Math.pow(multiplier, attempt - 1);
      break;
    default:
      delay = baseDelay;
  }

  // Cap at max delay
  delay = Math.min(delay, maxDelay);

  // Add ±30% jitter to prevent thundering herd
  if (jitter) {
    const jitterRange = delay * 0.3;
    delay += (Math.random() * 2 - 1) * jitterRange;
    delay = Math.max(0, Math.round(delay));
  }

  return Math.round(delay);
}

/**
 * Generate a URL-safe slug from a string.
 * @param {string} text
 * @returns {string}
 */
export function slugify(text) {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/--+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Parse pagination parameters from query string.
 * @param {object} query
 * @param {number} [defaultLimit]
 * @returns {{ page: number, limit: number, offset: number }}
 */
export function parsePagination(query, defaultLimit = DEFAULTS.PAGE_SIZE) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(
    DEFAULTS.MAX_PAGE_SIZE,
    Math.max(1, parseInt(query.limit, 10) || defaultLimit)
  );
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

/**
 * Build a paginated response envelope.
 */
export function paginatedResponse(data, total, { page, limit }) {
  return {
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasMore: page * limit < total,
    },
  };
}

/**
 * Generate a short unique identifier for workers.
 * @returns {string}
 */
export function generateWorkerId() {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  return `wrk_${timestamp}_${random}`;
}

/**
 * Sleep for given milliseconds (for worker polling loops).
 * @param {number} ms
 * @param {AbortSignal} [signal]
 * @returns {Promise<void>}
 */
export function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new Error('Sleep aborted'));
      }, { once: true });
    }
  });
}

/**
 * Validate a cron expression (basic validation).
 * @param {string} expression
 * @returns {boolean}
 */
export function isValidCron(expression) {
  const parts = expression.trim().split(/\s+/);
  return parts.length === 5 || parts.length === 6;
}

/**
 * Format duration in ms to human-readable string.
 * @param {number} ms
 * @returns {string}
 */
export function formatDuration(ms) {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  if (ms < 3600000) return `${(ms / 60000).toFixed(1)}m`;
  return `${(ms / 3600000).toFixed(1)}h`;
}
