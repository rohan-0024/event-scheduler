// ============================================
// ChronoQ — Scheduler Service
// ============================================
// Handles cron/recurring jobs and delayed job promotion.
// Runs as a background interval in the API server process.

import db from '../config/database.js';
import cronParser from 'cron-parser';
import { JOB_STATUS, WS_EVENTS } from '@chronoq/shared';
import logger from '../utils/logger.js';
import { broadcast } from '../websocket/index.js';

class SchedulerService {
  constructor() {
    this._cronInterval = null;
    this._promoterInterval = null;
    this._reaperInterval = null;
  }

  /**
   * Start all scheduler loops.
   */
  start() {
    // 1. Cron job scheduler — runs every 30 seconds
    this._cronInterval = setInterval(() => this.processCronJobs(), 30_000);

    // 2. Delayed job promoter — promotes scheduled → queued when time arrives
    this._promoterInterval = setInterval(() => this.promoteScheduledJobs(), 5_000);

    // 3. Stale job reaper — reclaims jobs from dead workers
    this._reaperInterval = setInterval(() => this.reapStaleJobs(), 30_000);

    // 4. Dependency resolver — queues jobs whose parents completed
    this._dependencyInterval = setInterval(() => this.resolveDependencies(), 10_000);

    logger.info('Scheduler service started');
  }

  /**
   * Stop all scheduler loops.
   */
  stop() {
    clearInterval(this._cronInterval);
    clearInterval(this._promoterInterval);
    clearInterval(this._reaperInterval);
    clearInterval(this._dependencyInterval);
    logger.info('Scheduler service stopped');
  }

  /**
   * Process recurring cron jobs — create job instances when due.
   */
  async processCronJobs() {
    try {
      const dueJobs = await db('scheduled_jobs')
        .where({ is_active: true })
        .where('next_run_at', '<=', new Date())
        .select('*');

      for (const scheduledJob of dueJobs) {
        try {
          // Create a job instance from the template
          const template = typeof scheduledJob.job_template === 'string'
            ? JSON.parse(scheduledJob.job_template)
            : scheduledJob.job_template;

          await db('jobs').insert({
            queue_id: scheduledJob.queue_id,
            type: template.type || 'default',
            status: JOB_STATUS.QUEUED,
            priority: template.priority || 5,
            payload: JSON.stringify(template.payload || {}),
            max_retries: template.max_retries || 3,
          });

          // Calculate next run time
          const interval = cronParser.parseExpression(scheduledJob.cron_expression);
          const nextRun = interval.next().toDate();

          await db('scheduled_jobs')
            .where({ id: scheduledJob.id })
            .update({
              last_run_at: new Date(),
              next_run_at: nextRun,
              run_count: db.raw('run_count + 1'),
            });

          logger.debug('Cron job fired', {
            scheduledJobId: scheduledJob.id,
            name: scheduledJob.name,
            nextRun,
          });
        } catch (err) {
          logger.error(`Failed to process cron job ${scheduledJob.id}`, err);
        }
      }
    } catch (err) {
      logger.error('Cron scheduler error', err);
    }
  }

  /**
   * Promote delayed/scheduled jobs to queued when their scheduled_at time arrives.
   */
  async promoteScheduledJobs() {
    try {
      const promoted = await db('jobs')
        .where({ status: JOB_STATUS.SCHEDULED })
        .whereNotNull('scheduled_at')
        .where('scheduled_at', '<=', new Date())
        .whereNull('depends_on')   // Don't promote jobs waiting on dependencies
        .update({ status: JOB_STATUS.QUEUED })
        .returning(['id', 'queue_id']);

      if (promoted.length > 0) {
        logger.info(`Promoted ${promoted.length} scheduled jobs to queued`);
      }
    } catch (err) {
      logger.error('Job promoter error', err);
    }
  }

  /**
   * Reclaim jobs from workers that have stopped sending heartbeats.
   */
  async reapStaleJobs() {
    try {
      const staleThreshold = parseInt(process.env.WORKER_STALE_THRESHOLD_MS, 10) || 60000;
      const cutoff = new Date(Date.now() - staleThreshold);

      // Find dead workers
      const deadWorkers = await db('workers')
        .whereIn('status', ['online', 'busy', 'idle'])
        .where('last_heartbeat_at', '<', cutoff)
        .select('id', 'hostname');

      if (deadWorkers.length === 0) return;

      const deadWorkerIds = deadWorkers.map((w) => w.id);

      // Mark workers as offline
      await db('workers')
        .whereIn('id', deadWorkerIds)
        .update({ status: 'offline', active_jobs: 0 });

      // Reclaim their jobs
      const reclaimed = await db('jobs')
        .whereIn('locked_by', deadWorkerIds)
        .whereIn('status', [JOB_STATUS.CLAIMED, JOB_STATUS.RUNNING])
        .update({
          status: JOB_STATUS.QUEUED,
          locked_by: null,
          locked_at: null,
        })
        .returning(['id', 'queue_id']);

      if (reclaimed.length > 0) {
        logger.warn(`Reclaimed ${reclaimed.length} jobs from ${deadWorkers.length} dead workers`, {
          workerIds: deadWorkerIds,
          jobIds: reclaimed.map((j) => j.id),
        });

        // Log to each job
        for (const job of reclaimed) {
          await db('job_logs').insert({
            job_id: job.id,
            level: 'warn',
            message: 'Job reclaimed from dead worker — will be retried',
          });
        }
      }

      for (const w of deadWorkers) {
        broadcast(WS_EVENTS.WORKER_OFFLINE, { workerId: w.id, hostname: w.hostname });
      }
    } catch (err) {
      logger.error('Stale job reaper error', err);
    }
  }

  /**
   * Resolve job dependencies — queue jobs whose parent completed.
   */
  async resolveDependencies() {
    try {
      // Find scheduled jobs that depend on completed parents
      const resolved = await db('jobs as j')
        .join('jobs as parent', 'j.depends_on', 'parent.id')
        .where('j.status', JOB_STATUS.SCHEDULED)
        .where('parent.status', JOB_STATUS.COMPLETED)
        .select('j.id');

      if (resolved.length === 0) return;

      const ids = resolved.map((r) => r.id);

      await db('jobs')
        .whereIn('id', ids)
        .update({ status: JOB_STATUS.QUEUED });

      logger.info(`Resolved ${ids.length} job dependencies`);
    } catch (err) {
      logger.error('Dependency resolver error', err);
    }
  }

  /**
   * Create a recurring cron job definition.
   */
  async createCronJob({ name, cron_expression, job_template }, queueId) {
    // Validate cron expression
    try {
      cronParser.parseExpression(cron_expression);
    } catch {
      throw new (await import('@chronoq/shared')).ValidationError(
        `Invalid cron expression: ${cron_expression}`
      );
    }

    // Calculate first run
    const interval = cronParser.parseExpression(cron_expression);
    const nextRun = interval.next().toDate();

    const [scheduled] = await db('scheduled_jobs')
      .insert({
        queue_id: queueId,
        name,
        cron_expression,
        job_template: JSON.stringify(job_template),
        next_run_at: nextRun,
      })
      .returning('*');

    logger.info('Cron job created', { id: scheduled.id, name, cron_expression, nextRun });
    return scheduled;
  }

  /**
   * List scheduled/cron job definitions.
   */
  async listCronJobs(queueId) {
    return db('scheduled_jobs')
      .where({ queue_id: queueId })
      .orderBy('created_at', 'desc');
  }

  /**
   * Toggle a cron job active/inactive.
   */
  async toggleCronJob(cronJobId, isActive) {
    const updates = { is_active: isActive };

    if (isActive) {
      // Recalculate next_run_at
      const cronJob = await db('scheduled_jobs').where({ id: cronJobId }).first();
      if (cronJob) {
        const interval = cronParser.parseExpression(cronJob.cron_expression);
        updates.next_run_at = interval.next().toDate();
      }
    }

    const [result] = await db('scheduled_jobs')
      .where({ id: cronJobId })
      .update(updates)
      .returning('*');

    return result;
  }
}

export default new SchedulerService();
