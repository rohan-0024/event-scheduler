// ============================================
// ChronoQ — Unit Tests: Shared Utilities
// ============================================

import { jest } from '@jest/globals';

describe('Backoff Calculation', () => {
  let calculateBackoff;

  beforeAll(async () => {
    const mod = await import('../../packages/shared/src/utils.js');
    calculateBackoff = mod.calculateBackoff;
  });

  test('fixed strategy returns constant delay', () => {
    const delay1 = calculateBackoff({ strategy: 'fixed', attempt: 1, baseDelay: 5000, jitter: false });
    const delay2 = calculateBackoff({ strategy: 'fixed', attempt: 5, baseDelay: 5000, jitter: false });
    expect(delay1).toBe(5000);
    expect(delay2).toBe(5000);
  });

  test('linear strategy scales linearly', () => {
    const delay1 = calculateBackoff({ strategy: 'linear', attempt: 1, baseDelay: 2000, jitter: false });
    const delay2 = calculateBackoff({ strategy: 'linear', attempt: 3, baseDelay: 2000, jitter: false });
    expect(delay1).toBe(2000);
    expect(delay2).toBe(6000);
  });

  test('exponential strategy doubles each attempt', () => {
    const delay1 = calculateBackoff({ strategy: 'exponential', attempt: 1, baseDelay: 1000, multiplier: 2, jitter: false });
    const delay2 = calculateBackoff({ strategy: 'exponential', attempt: 2, baseDelay: 1000, multiplier: 2, jitter: false });
    const delay3 = calculateBackoff({ strategy: 'exponential', attempt: 3, baseDelay: 1000, multiplier: 2, jitter: false });
    expect(delay1).toBe(1000);  // 1000 * 2^0
    expect(delay2).toBe(2000);  // 1000 * 2^1
    expect(delay3).toBe(4000);  // 1000 * 2^2
  });

  test('respects maxDelay cap', () => {
    const delay = calculateBackoff({
      strategy: 'exponential',
      attempt: 20,
      baseDelay: 1000,
      multiplier: 2,
      maxDelay: 60000,
      jitter: false,
    });
    expect(delay).toBe(60000);
  });

  test('jitter adds randomness within ±30% range', () => {
    const results = new Set();
    for (let i = 0; i < 20; i++) {
      results.add(calculateBackoff({
        strategy: 'fixed',
        attempt: 1,
        baseDelay: 10000,
        jitter: true,
      }));
    }
    // With jitter, we should get multiple different values
    expect(results.size).toBeGreaterThan(1);

    // All values should be within ±30% of 10000 (7000-13000)
    for (const val of results) {
      expect(val).toBeGreaterThanOrEqual(6000);
      expect(val).toBeLessThanOrEqual(14000);
    }
  });
});

describe('Utility Functions', () => {
  let utils;

  beforeAll(async () => {
    utils = await import('../../packages/shared/src/utils.js');
  });

  test('slugify creates URL-safe slugs', () => {
    expect(utils.slugify('Hello World')).toBe('hello-world');
    expect(utils.slugify('Email Notifications!')).toBe('email-notifications');
    expect(utils.slugify('  Spaced  Out  ')).toBe('spaced-out');
    expect(utils.slugify('UPPERCASE')).toBe('uppercase');
  });

  test('parsePagination handles defaults and bounds', () => {
    expect(utils.parsePagination({})).toEqual({ page: 1, limit: 25, offset: 0 });
    expect(utils.parsePagination({ page: '3', limit: '10' })).toEqual({ page: 3, limit: 10, offset: 20 });
    expect(utils.parsePagination({ page: '-1' })).toEqual({ page: 1, limit: 25, offset: 0 });
    expect(utils.parsePagination({ limit: '999' })).toEqual({ page: 1, limit: 100, offset: 0 }); // capped at 100
  });

  test('paginatedResponse builds correct envelope', () => {
    const result = utils.paginatedResponse(['a', 'b'], 50, { page: 2, limit: 25 });
    expect(result.data).toEqual(['a', 'b']);
    expect(result.pagination.page).toBe(2);
    expect(result.pagination.total).toBe(50);
    expect(result.pagination.totalPages).toBe(2);
    expect(result.pagination.hasMore).toBe(false);
  });

  test('isValidCron validates cron expressions', () => {
    expect(utils.isValidCron('* * * * *')).toBe(true);
    expect(utils.isValidCron('0 */5 * * *')).toBe(true);
    expect(utils.isValidCron('invalid')).toBe(false);
    expect(utils.isValidCron('*')).toBe(false);
  });

  test('formatDuration formats correctly', () => {
    expect(utils.formatDuration(500)).toBe('500ms');
    expect(utils.formatDuration(1500)).toBe('1.5s');
    expect(utils.formatDuration(90000)).toBe('1.5m');
    expect(utils.formatDuration(5400000)).toBe('1.5h');
  });

  test('sleep resolves after delay', async () => {
    const start = Date.now();
    await utils.sleep(100);
    const elapsed = Date.now() - start;
    expect(elapsed).toBeGreaterThanOrEqual(90);
  });

  test('sleep can be aborted', async () => {
    const controller = new AbortController();
    const promise = utils.sleep(5000, controller.signal);
    setTimeout(() => controller.abort(), 50);
    await expect(promise).rejects.toThrow('Sleep aborted');
  });
});

describe('Error Classes', () => {
  let errors;

  beforeAll(async () => {
    errors = await import('../../packages/shared/src/errors.js');
  });

  test('AppError has correct structure', () => {
    const err = new errors.AppError('Test error', 400, 'TEST_ERROR', { field: 'test' });
    expect(err.message).toBe('Test error');
    expect(err.statusCode).toBe(400);
    expect(err.code).toBe('TEST_ERROR');
    expect(err.isOperational).toBe(true);
    expect(err.toJSON()).toEqual({
      error: {
        code: 'TEST_ERROR',
        message: 'Test error',
        details: { field: 'test' },
      },
    });
  });

  test('NotFoundError formats resource name', () => {
    const err = new errors.NotFoundError('Queue', 'abc-123');
    expect(err.message).toBe("Queue 'abc-123' not found");
    expect(err.statusCode).toBe(404);
    expect(err.code).toBe('QUEUE_NOT_FOUND');
  });

  test('IdempotencyError has correct status', () => {
    const err = new errors.IdempotencyError('key-1');
    expect(err.statusCode).toBe(409);
    expect(err.code).toBe('IDEMPOTENCY_CONFLICT');
  });
});
