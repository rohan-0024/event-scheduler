// ============================================
// ChronoQ — Worker Service (API side)
// ============================================

import db from '../config/database.js';
import { parsePagination, paginatedResponse, NotFoundError } from '@chronoq/shared';
import logger from '../utils/logger.js';

class WorkerService {
  /**
   * List all registered workers.
   */
  async list(query = {}) {
    const { page, limit, offset } = parsePagination(query);

    const baseQuery = db('workers');
    const [{ count }] = await baseQuery.clone().count('* as count');

    const data = await baseQuery.clone()
      .select('*')
      .orderBy('last_heartbeat_at', 'desc')
      .limit(limit)
      .offset(offset);

    return paginatedResponse(data, parseInt(count), { page, limit });
  }

  /**
   * Get a single worker with heartbeat history.
   */
  async getById(workerId) {
    const worker = await db('workers').where({ id: workerId }).first();
    if (!worker) throw new NotFoundError('Worker', workerId);

    // Get recent heartbeats
    const heartbeats = await db('worker_heartbeats')
      .where({ worker_id: workerId })
      .orderBy('created_at', 'desc')
      .limit(50);

    // Get currently running jobs
    const activeJobs = await db('jobs')
      .where({ locked_by: workerId })
      .whereIn('status', ['claimed', 'running'])
      .select('id', 'type', 'status', 'started_at', 'queue_id');

    return { ...worker, heartbeats, active_jobs_detail: activeJobs };
  }

  /**
   * Get all workers with their current status.
   */
  async getOverview() {
    const workers = await db('workers').select('*').orderBy('last_heartbeat_at', 'desc');

    const summary = {
      total: workers.length,
      online: workers.filter((w) => ['online', 'busy', 'idle'].includes(w.status)).length,
      offline: workers.filter((w) => w.status === 'offline').length,
      draining: workers.filter((w) => w.status === 'draining').length,
      total_active_jobs: workers.reduce((sum, w) => sum + (w.active_jobs || 0), 0),
      total_concurrency: workers.reduce((sum, w) => sum + (w.concurrency || 0), 0),
    };

    return { workers, summary };
  }
}

export default new WorkerService();
