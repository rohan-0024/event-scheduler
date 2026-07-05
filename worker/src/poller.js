// ============================================
// ChronoQ — Queue Poller
// ============================================
// Atomically claims jobs using SELECT FOR UPDATE SKIP LOCKED.
// This is the heart of the distributed job execution system.

import { JOB_STATUS, QUEUE_STATUS, DEFAULTS } from '@chronoq/shared';

class Poller {
  /**
   * @param {import('knex').Knex} db
   * @param {object} options
   * @param {string} options.workerId - This worker's UUID
   * @param {string[]} options.queueIds - Queue IDs to poll
   * @param {number} options.batchSize - Max jobs to claim per poll
   * @param {import('winston').Logger} options.logger
   */
  constructor(db, { workerId, queueIds, batchSize, logger }) {
    this.db = db;
    this.workerId = workerId;
    this.queueIds = queueIds;
    this.batchSize = batchSize || DEFAULTS.BATCH_CLAIM_SIZE;
    this.logger = logger;
  }

  /**
   * Atomically claim jobs from the database.
   * Uses SELECT FOR UPDATE SKIP LOCKED to prevent duplicate execution
   * across multiple worker instances.
   *
   * @param {number} [limit] - Max jobs to claim (overrides batchSize)
   * @returns {Promise<object[]>} Claimed job rows
   */
  async claimJobs(limit) {
    const claimSize = limit || this.batchSize;

    try {
      // This is the critical atomic claiming query.
      // The CTE + UPDATE pattern ensures:
      // 1. SELECT FOR UPDATE locks rows at the row level
      // 2. SKIP LOCKED means other workers simply skip already-locked rows
      // 3. The UPDATE atomically transitions status and assigns the worker
      // 4. If the transaction fails/rolls back, locks are automatically released
      const result = await this.db.raw(`
        WITH claimable AS (
          SELECT j.id
          FROM jobs j
          INNER JOIN queues q ON j.queue_id = q.id
          WHERE j.status = ?
            AND q.status = ?
            AND (j.scheduled_at IS NULL OR j.scheduled_at <= NOW())
            AND (j.depends_on IS NULL OR EXISTS (
              SELECT 1 FROM jobs parent WHERE parent.id = j.depends_on AND parent.status = ?
            ))
            AND q.id = ANY(?)
          ORDER BY j.priority DESC, j.created_at ASC
          LIMIT ?
          FOR UPDATE OF j SKIP LOCKED
        )
        UPDATE jobs
        SET status = ?,
            locked_by = ?,
            locked_at = NOW(),
            attempt_number = attempt_number + 1
        WHERE id IN (SELECT id FROM claimable)
        RETURNING *
      `, [
        JOB_STATUS.QUEUED,
        QUEUE_STATUS.ACTIVE,
        JOB_STATUS.COMPLETED,
        this.queueIds,
        claimSize,
        JOB_STATUS.CLAIMED,
        this.workerId,
      ]);

      const jobs = result.rows || [];

      if (jobs.length > 0) {
        this.logger.debug(`Claimed ${jobs.length} job(s)`, {
          jobIds: jobs.map((j) => j.id),
        });
      }

      return jobs;
    } catch (err) {
      this.logger.error('Failed to claim jobs', err);
      return [];
    }
  }

  /**
   * Update the list of queues this poller is subscribed to.
   */
  updateQueues(queueIds) {
    this.queueIds = queueIds;
  }
}

export default Poller;
