// ============================================
// ChronoQ — Job Service
// ============================================

import db from '../config/database.js';
import { v4 as uuidv4 } from 'uuid';
import {
  NotFoundError,
  ConflictError,
  IdempotencyError,
  QueuePausedError,
  ValidationError,
  JOB_STATUS,
  QUEUE_STATUS,
  WS_EVENTS,
} from '@chronoq/shared';
import { parsePagination, paginatedResponse } from '@chronoq/shared';
import logger from '../utils/logger.js';
import { broadcast } from '../websocket/index.js';

class JobService {
  /**
   * Create a single job (immediate, delayed, or scheduled).
   */
  async create({ type, payload, priority, scheduled_at, idempotency_key, max_retries, depends_on, expires_at }, queueId) {
    // Check queue exists and is active
    const queue = await db('queues').where({ id: queueId }).first();
    if (!queue) throw new NotFoundError('Queue', queueId);
    if (queue.status === QUEUE_STATUS.PAUSED) {
      throw new QueuePausedError(queue.name);
    }

    // Idempotency check
    if (idempotency_key) {
      const existing = await db('jobs').where({ idempotency_key }).first();
      if (existing) throw new IdempotencyError(idempotency_key);
    }

    // Determine initial status
    let status = JOB_STATUS.QUEUED;
    let scheduledAt = null;

    if (scheduled_at) {
      const scheduledDate = new Date(scheduled_at);
      if (scheduledDate > new Date()) {
        status = JOB_STATUS.SCHEDULED;
        scheduledAt = scheduledDate;
      }
    }

    // Check dependency
    if (depends_on) {
      const parentJob = await db('jobs').where({ id: depends_on }).first();
      if (!parentJob) throw new NotFoundError('Parent Job', depends_on);
      if (parentJob.status !== JOB_STATUS.COMPLETED) {
        status = JOB_STATUS.SCHEDULED; // Wait for parent to complete
      }
    }

    // Determine max_retries from queue's retry policy or override
    let effectiveMaxRetries = max_retries ?? 3;
    if (queue.retry_policy_id && max_retries === undefined) {
      const policy = await db('retry_policies').where({ id: queue.retry_policy_id }).first();
      if (policy) effectiveMaxRetries = policy.max_retries;
    }

    const [job] = await db('jobs')
      .insert({
        queue_id: queueId,
        type: type || 'default',
        status,
        priority: priority ?? queue.priority ?? 5,
        payload: JSON.stringify(payload || {}),
        max_retries: effectiveMaxRetries,
        idempotency_key: idempotency_key || null,
        scheduled_at: scheduledAt,
        depends_on: depends_on || null,
        expires_at: expires_at ? new Date(expires_at) : null,
      })
      .returning('*');

    // Log creation
    await db('job_logs').insert({
      job_id: job.id,
      level: 'info',
      message: `Job created with status: ${status}`,
      metadata: JSON.stringify({ type: job.type, priority: job.priority }),
    });

    broadcast(WS_EVENTS.JOB_CREATED, {
      jobId: job.id,
      queueId,
      type: job.type,
      status: job.status,
    });

    logger.info('Job created', { jobId: job.id, queueId, type: job.type, status });
    return job;
  }

  /**
   * Create a batch of jobs atomically.
   */
  async createBatch(jobs, queueId) {
    const queue = await db('queues').where({ id: queueId }).first();
    if (!queue) throw new NotFoundError('Queue', queueId);

    const batchId = uuidv4();
    const results = [];

    await db.transaction(async (trx) => {
      for (const jobData of jobs) {
        const [job] = await trx('jobs')
          .insert({
            queue_id: queueId,
            type: jobData.type || 'default',
            status: JOB_STATUS.QUEUED,
            priority: jobData.priority ?? queue.priority ?? 5,
            payload: JSON.stringify(jobData.payload || {}),
            max_retries: jobData.max_retries ?? 3,
            batch_id: batchId,
          })
          .returning('*');

        results.push(job);
      }
    });

    logger.info('Batch created', { batchId, count: results.length, queueId });
    return { batch_id: batchId, jobs: results, count: results.length };
  }

  /**
   * List jobs with filtering, sorting, and pagination.
   */
  async list(queueId, query = {}) {
    const { page, limit, offset } = parsePagination(query);

    let baseQuery = db('jobs').where({ queue_id: queueId });

    // Filters
    if (query.status) {
      baseQuery = baseQuery.where({ status: query.status });
    }
    if (query.type) {
      baseQuery = baseQuery.where({ type: query.type });
    }
    if (query.batch_id) {
      baseQuery = baseQuery.where({ batch_id: query.batch_id });
    }
    if (query.from) {
      baseQuery = baseQuery.where('created_at', '>=', new Date(query.from));
    }
    if (query.to) {
      baseQuery = baseQuery.where('created_at', '<=', new Date(query.to));
    }

    const [{ count }] = await baseQuery.clone().count('* as count');

    // Sorting
    const sortField = query.sort || 'created_at';
    const sortOrder = query.order || 'desc';
    const allowedSorts = ['created_at', 'priority', 'status', 'started_at', 'completed_at'];
    const safeSortField = allowedSorts.includes(sortField) ? sortField : 'created_at';

    const data = await baseQuery.clone()
      .select('*')
      .orderBy(safeSortField, sortOrder)
      .limit(limit)
      .offset(offset);

    return paginatedResponse(data, parseInt(count), { page, limit });
  }

  /**
   * Get a single job with execution history.
   */
  async getById(jobId) {
    const job = await db('jobs as j')
      .leftJoin('queues as q', 'j.queue_id', 'q.id')
      .where('j.id', jobId)
      .select('j.*', 'q.name as queue_name', 'q.slug as queue_slug')
      .first();

    if (!job) throw new NotFoundError('Job', jobId);

    // Get execution history
    const executions = await db('job_executions')
      .where({ job_id: jobId })
      .orderBy('attempt_number', 'desc');

    return { ...job, executions };
  }

  /**
   * Retry a failed or dead job.
   */
  async retry(jobId) {
    const job = await db('jobs').where({ id: jobId }).first();
    if (!job) throw new NotFoundError('Job', jobId);

    if (![JOB_STATUS.FAILED, JOB_STATUS.DEAD, JOB_STATUS.CANCELLED].includes(job.status)) {
      throw new ValidationError(`Cannot retry job with status '${job.status}'`);
    }

    const [updated] = await db('jobs')
      .where({ id: jobId })
      .update({
        status: JOB_STATUS.QUEUED,
        attempt_number: 0,
        locked_by: null,
        locked_at: null,
        started_at: null,
        completed_at: null,
        result: null,
      })
      .returning('*');

    await db('job_logs').insert({
      job_id: jobId,
      level: 'info',
      message: 'Job manually retried',
    });

    // If it was in DLQ, update the DLQ entry
    if (job.status === JOB_STATUS.DEAD) {
      await db('dead_letter_entries')
        .where({ original_job_id: jobId, resolution_status: 'pending' })
        .update({ resolution_status: 'retried', resolved_at: new Date() });
    }

    broadcast(WS_EVENTS.JOB_RETRYING, { jobId, queueId: job.queue_id });
    logger.info('Job retried', { jobId });
    return updated;
  }

  /**
   * Cancel a queued or scheduled job.
   */
  async cancel(jobId) {
    const job = await db('jobs').where({ id: jobId }).first();
    if (!job) throw new NotFoundError('Job', jobId);

    if (![JOB_STATUS.QUEUED, JOB_STATUS.SCHEDULED].includes(job.status)) {
      throw new ValidationError(`Cannot cancel job with status '${job.status}'`);
    }

    const [updated] = await db('jobs')
      .where({ id: jobId })
      .update({ status: JOB_STATUS.CANCELLED, completed_at: new Date() })
      .returning('*');

    await db('job_logs').insert({
      job_id: jobId,
      level: 'info',
      message: 'Job cancelled',
    });

    return updated;
  }

  /**
   * Get execution logs for a job.
   */
  async getLogs(jobId, query = {}) {
    const { page, limit, offset } = parsePagination(query);

    const baseQuery = db('job_logs').where({ job_id: jobId });

    if (query.level) {
      baseQuery.where({ level: query.level });
    }

    const [{ count }] = await baseQuery.clone().count('* as count');
    const data = await baseQuery.clone()
      .select('*')
      .orderBy('created_at', 'desc')
      .limit(limit)
      .offset(offset);

    return paginatedResponse(data, parseInt(count), { page, limit });
  }

  /**
   * Get execution attempts for a job.
   */
  async getExecutions(jobId) {
    return db('job_executions as je')
      .leftJoin('workers as w', 'je.worker_id', 'w.id')
      .where('je.job_id', jobId)
      .select('je.*', 'w.hostname as worker_hostname')
      .orderBy('je.attempt_number', 'desc');
  }
}

export default new JobService();
