// ============================================
// ChronoQ — Job Executor
// ============================================
// Executes claimed jobs concurrently with configurable parallelism.
// Handles success, failure, retries, and DLQ escalation.

import { JOB_STATUS, WS_EVENTS, calculateBackoff } from '@chronoq/shared';

class Executor {
  /**
   * @param {import('knex').Knex} db
   * @param {object} options
   * @param {string} options.workerId
   * @param {Map<string, Function>} options.handlers - Job type → handler function
   * @param {import('winston').Logger} options.logger
   */
  constructor(db, { workerId, handlers, logger }) {
    this.db = db;
    this.workerId = workerId;
    this.handlers = handlers;
    this.logger = logger;
    this.activeJobs = new Set();
  }

  /**
   * Execute a claimed job.
   * @param {object} job - The claimed job row
   */
  async execute(job) {
    this.activeJobs.add(job.id);

    const startTime = Date.now();
    let executionId;

    try {
      // 1. Mark as RUNNING and create execution record
      await this.db('jobs')
        .where({ id: job.id })
        .update({ status: JOB_STATUS.RUNNING, started_at: new Date() });

      [{ id: executionId }] = await this.db('job_executions')
        .insert({
          job_id: job.id,
          worker_id: this.workerId,
          attempt_number: job.attempt_number,
          status: 'running',
          started_at: new Date(),
        })
        .returning('id');

      await this.db('job_logs').insert({
        job_id: job.id,
        level: 'info',
        message: `Job started on worker (attempt ${job.attempt_number})`,
        metadata: JSON.stringify({ worker_id: this.workerId }),
      });

      // 2. Resolve handler
      const handler = this.handlers.get(job.type) || this.handlers.get('default');
      if (!handler) {
        throw new Error(`No handler registered for job type: ${job.type}`);
      }

      // 3. Execute the handler with the job payload
      const payload = typeof job.payload === 'string' ? JSON.parse(job.payload) : job.payload;
      const result = await handler(payload, job);

      // 4. Mark as COMPLETED
      const duration = Date.now() - startTime;

      await this.db('jobs')
        .where({ id: job.id })
        .update({
          status: JOB_STATUS.COMPLETED,
          result: JSON.stringify(result || {}),
          completed_at: new Date(),
          locked_by: null,
          locked_at: null,
        });

      await this.db('job_executions')
        .where({ id: executionId })
        .update({
          status: 'completed',
          finished_at: new Date(),
          duration_ms: duration,
          result: JSON.stringify(result || {}),
        });

      // Increment queue counters
      await this.db('queues')
        .where({ id: job.queue_id })
        .increment('total_processed', 1);

      await this.db('job_logs').insert({
        job_id: job.id,
        level: 'info',
        message: `Job completed successfully in ${duration}ms`,
      });

      this.logger.info(`Job ${job.id} completed`, { duration, type: job.type });

    } catch (err) {
      // 5. Handle failure
      const duration = Date.now() - startTime;
      await this.handleFailure(job, err, executionId, duration);
    } finally {
      this.activeJobs.delete(job.id);
    }
  }

  /**
   * Handle a job failure — retry or escalate to DLQ.
   */
  async handleFailure(job, error, executionId, duration) {
    const errorMessage = error.message || 'Unknown error';
    const stackTrace = error.stack || '';

    this.logger.error(`Job ${job.id} failed`, {
      error: errorMessage,
      attempt: job.attempt_number,
      maxRetries: job.max_retries,
    });

    // Update execution record
    if (executionId) {
      await this.db('job_executions')
        .where({ id: executionId })
        .update({
          status: 'failed',
          finished_at: new Date(),
          duration_ms: duration,
          error_message: errorMessage,
          stack_trace: stackTrace,
        });
    }

    // Check if retries remain
    if (job.attempt_number < job.max_retries) {
      // Calculate retry delay
      const retryPolicy = await this.db('queues as q')
        .leftJoin('retry_policies as rp', 'q.retry_policy_id', 'rp.id')
        .where('q.id', job.queue_id)
        .select('rp.*')
        .first();

      const delay = calculateBackoff({
        strategy: retryPolicy?.strategy || 'exponential',
        attempt: job.attempt_number,
        baseDelay: retryPolicy?.base_delay_ms || 1000,
        multiplier: retryPolicy?.multiplier || 2,
        maxDelay: retryPolicy?.max_delay_ms || 3600000,
        jitter: retryPolicy?.jitter_enabled ?? true,
      });

      const nextRunAt = new Date(Date.now() + delay);

      await this.db('jobs')
        .where({ id: job.id })
        .update({
          status: JOB_STATUS.QUEUED,
          scheduled_at: nextRunAt,
          locked_by: null,
          locked_at: null,
        });

      await this.db('job_logs').insert({
        job_id: job.id,
        level: 'warn',
        message: `Job failed, retrying in ${Math.round(delay / 1000)}s (attempt ${job.attempt_number}/${job.max_retries})`,
        metadata: JSON.stringify({ error: errorMessage, next_run_at: nextRunAt }),
      });

      this.logger.warn(`Job ${job.id} scheduled for retry`, {
        attempt: job.attempt_number,
        maxRetries: job.max_retries,
        retryIn: `${Math.round(delay / 1000)}s`,
      });
    } else {
      // Max retries exhausted → Dead Letter Queue
      await this.db('jobs')
        .where({ id: job.id })
        .update({
          status: JOB_STATUS.DEAD,
          completed_at: new Date(),
          locked_by: null,
          locked_at: null,
        });

      // Get execution history for DLQ entry
      const execHistory = await this.db('job_executions')
        .where({ job_id: job.id })
        .orderBy('attempt_number')
        .select('attempt_number', 'status', 'error_message', 'duration_ms', 'started_at');

      await this.db('dead_letter_entries').insert({
        original_job_id: job.id,
        queue_id: job.queue_id,
        original_payload: typeof job.payload === 'string' ? job.payload : JSON.stringify(job.payload),
        failure_reason: errorMessage,
        total_attempts: job.attempt_number,
        execution_history: JSON.stringify(execHistory),
      });

      // Increment queue failure counter
      await this.db('queues')
        .where({ id: job.queue_id })
        .increment('total_failed', 1);

      await this.db('job_logs').insert({
        job_id: job.id,
        level: 'error',
        message: `Job permanently failed after ${job.attempt_number} attempts — moved to Dead Letter Queue`,
        metadata: JSON.stringify({ error: errorMessage }),
      });

      this.logger.error(`Job ${job.id} moved to DLQ`, {
        attempts: job.attempt_number,
        queueId: job.queue_id,
      });
    }
  }

  /**
   * Get the set of currently executing job IDs.
   */
  getActiveJobIds() {
    return [...this.activeJobs];
  }

  /**
   * Get count of currently executing jobs.
   */
  getActiveCount() {
    return this.activeJobs.size;
  }
}

export default Executor;
