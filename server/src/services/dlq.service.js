// ============================================
// ChronoQ — Dead Letter Queue Service
// ============================================

import db from '../config/database.js';
import { NotFoundError, JOB_STATUS, DLQ_RESOLUTION } from '@chronoq/shared';
import { parsePagination, paginatedResponse } from '@chronoq/shared';
import logger from '../utils/logger.js';

class DLQService {
  /**
   * List DLQ entries for a queue.
   */
  async list(queueId, query = {}) {
    const { page, limit, offset } = parsePagination(query);

    let baseQuery = db('dead_letter_entries as d')
      .where('d.queue_id', queueId);

    if (query.resolution_status) {
      baseQuery = baseQuery.where('d.resolution_status', query.resolution_status);
    }

    const [{ count }] = await baseQuery.clone().count('* as count');

    const data = await baseQuery.clone()
      .leftJoin('jobs as j', 'd.original_job_id', 'j.id')
      .select('d.*', 'j.type as job_type', 'j.attempt_number as job_attempts')
      .orderBy('d.dead_at', 'desc')
      .limit(limit)
      .offset(offset);

    return paginatedResponse(data, parseInt(count), { page, limit });
  }

  /**
   * Retry a DLQ entry — requeue the original job.
   */
  async retry(entryId) {
    const entry = await db('dead_letter_entries').where({ id: entryId }).first();
    if (!entry) throw new NotFoundError('DLQ Entry', entryId);

    if (entry.resolution_status !== DLQ_RESOLUTION.PENDING) {
      throw new Error(`DLQ entry already resolved as '${entry.resolution_status}'`);
    }

    // Requeue the original job
    await db('jobs')
      .where({ id: entry.original_job_id })
      .update({
        status: JOB_STATUS.QUEUED,
        attempt_number: 0,
        locked_by: null,
        locked_at: null,
        started_at: null,
        completed_at: null,
        result: null,
      });

    // Mark DLQ entry as retried
    await db('dead_letter_entries')
      .where({ id: entryId })
      .update({
        resolution_status: DLQ_RESOLUTION.RETRIED,
        resolved_at: new Date(),
      });

    logger.info('DLQ entry retried', { entryId, jobId: entry.original_job_id });
    return { message: 'Job requeued successfully' };
  }

  /**
   * Discard a DLQ entry — mark as permanently discarded.
   */
  async discard(entryId) {
    const entry = await db('dead_letter_entries').where({ id: entryId }).first();
    if (!entry) throw new NotFoundError('DLQ Entry', entryId);

    await db('dead_letter_entries')
      .where({ id: entryId })
      .update({
        resolution_status: DLQ_RESOLUTION.DISCARDED,
        resolved_at: new Date(),
      });

    logger.info('DLQ entry discarded', { entryId, jobId: entry.original_job_id });
    return { message: 'DLQ entry discarded' };
  }
}

export default new DLQService();
