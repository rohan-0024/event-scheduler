// ============================================
// ChronoQ — Queue Service
// ============================================

import db from '../config/database.js';
import { NotFoundError, QueuePausedError } from '@chronoq/shared';
import { slugify, parsePagination, paginatedResponse } from '@chronoq/shared';
import { QUEUE_STATUS, JOB_STATUS } from '@chronoq/shared';
import logger from '../utils/logger.js';
import { broadcast } from '../websocket/index.js';
import { WS_EVENTS } from '@chronoq/shared';

class QueueService {
  /**
   * Create a new queue within a project.
   */
  async create({ name, slug, priority, concurrency_limit, retry_policy_id, tags, rate_limit_per_second }, projectId) {
    const queueSlug = slug || slugify(name);

    const [queue] = await db('queues')
      .insert({
        project_id: projectId,
        name,
        slug: queueSlug,
        priority: priority ?? 5,
        concurrency_limit: concurrency_limit ?? 10,
        retry_policy_id: retry_policy_id || null,
        tags: JSON.stringify(tags || []),
        rate_limit_per_second: rate_limit_per_second || null,
      })
      .returning('*');

    logger.info('Queue created', { queueId: queue.id, name, projectId });
    return queue;
  }

  /**
   * List all queues for a project with live stats.
   */
  async list(projectId, query = {}) {
    const { page, limit, offset } = parsePagination(query);

    const baseQuery = db('queues as q')
      .where('q.project_id', projectId);

    const [{ count }] = await baseQuery.clone().count('* as count');

    const queues = await baseQuery.clone()
      .leftJoin('retry_policies as rp', 'q.retry_policy_id', 'rp.id')
      .select(
        'q.*',
        'rp.name as retry_policy_name',
        'rp.strategy as retry_strategy',
      )
      .orderBy('q.priority', 'desc')
      .limit(limit)
      .offset(offset);

    // Enrich with live job counts
    const enriched = await Promise.all(
      queues.map(async (q) => {
        const counts = await this.getJobCounts(q.id);
        return { ...q, job_counts: counts };
      })
    );

    return paginatedResponse(enriched, parseInt(count), { page, limit });
  }

  /**
   * Get a single queue with full details and stats.
   */
  async getById(queueId) {
    const queue = await db('queues as q')
      .leftJoin('retry_policies as rp', 'q.retry_policy_id', 'rp.id')
      .where('q.id', queueId)
      .select('q.*', 'rp.name as retry_policy_name', 'rp.strategy as retry_strategy', 'rp.max_retries as retry_max_retries')
      .first();

    if (!queue) throw new NotFoundError('Queue', queueId);

    const counts = await this.getJobCounts(queueId);
    return { ...queue, job_counts: counts };
  }

  /**
   * Update queue configuration.
   */
  async update(queueId, updates) {
    const allowed = ['name', 'priority', 'concurrency_limit', 'retry_policy_id', 'tags', 'rate_limit_per_second'];
    const filtered = Object.fromEntries(
      Object.entries(updates).filter(([k]) => allowed.includes(k))
    );

    if (filtered.tags) {
      filtered.tags = JSON.stringify(filtered.tags);
    }

    const [queue] = await db('queues')
      .where({ id: queueId })
      .update(filtered)
      .returning('*');

    if (!queue) throw new NotFoundError('Queue', queueId);
    return queue;
  }

  /**
   * Pause a queue — workers will stop polling it.
   */
  async pause(queueId) {
    const [queue] = await db('queues')
      .where({ id: queueId })
      .update({ status: QUEUE_STATUS.PAUSED })
      .returning('*');

    if (!queue) throw new NotFoundError('Queue', queueId);

    broadcast(WS_EVENTS.QUEUE_PAUSED, { queueId, name: queue.name });
    logger.info('Queue paused', { queueId, name: queue.name });
    return queue;
  }

  /**
   * Resume a paused queue.
   */
  async resume(queueId) {
    const [queue] = await db('queues')
      .where({ id: queueId })
      .update({ status: QUEUE_STATUS.ACTIVE })
      .returning('*');

    if (!queue) throw new NotFoundError('Queue', queueId);

    broadcast(WS_EVENTS.QUEUE_RESUMED, { queueId, name: queue.name });
    logger.info('Queue resumed', { queueId, name: queue.name });
    return queue;
  }

  /**
   * Get live job counts by status for a queue.
   */
  async getJobCounts(queueId) {
    const rows = await db('jobs')
      .where({ queue_id: queueId })
      .groupBy('status')
      .select('status')
      .count('* as count');

    const counts = {
      queued: 0, scheduled: 0, claimed: 0, running: 0,
      completed: 0, failed: 0, dead: 0, cancelled: 0, total: 0,
    };

    rows.forEach((r) => {
      counts[r.status] = parseInt(r.count);
      counts.total += parseInt(r.count);
    });

    return counts;
  }

  /**
   * Get queue throughput statistics.
   */
  async getStats(queueId, { hours = 24 } = {}) {
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);

    // Throughput by hour
    const throughput = await db('jobs')
      .where('queue_id', queueId)
      .where('completed_at', '>=', since)
      .whereIn('status', [JOB_STATUS.COMPLETED, JOB_STATUS.FAILED])
      .select(
        db.raw("date_trunc('hour', completed_at) as hour"),
        db.raw("count(*) FILTER (WHERE status = 'completed') as completed"),
        db.raw("count(*) FILTER (WHERE status = 'failed') as failed"),
      )
      .groupByRaw("date_trunc('hour', completed_at)")
      .orderBy('hour');

    // Average execution time
    const [avgExec] = await db('job_executions as je')
      .join('jobs as j', 'je.job_id', 'j.id')
      .where('j.queue_id', queueId)
      .where('je.created_at', '>=', since)
      .select(
        db.raw('AVG(je.duration_ms) as avg_duration_ms'),
        db.raw('MIN(je.duration_ms) as min_duration_ms'),
        db.raw('MAX(je.duration_ms) as max_duration_ms'),
        db.raw("COUNT(*) FILTER (WHERE je.status = 'completed') as total_completed"),
        db.raw("COUNT(*) FILTER (WHERE je.status = 'failed') as total_failed"),
      );

    return {
      throughput,
      execution_stats: {
        avg_duration_ms: Math.round(avgExec?.avg_duration_ms || 0),
        min_duration_ms: avgExec?.min_duration_ms || 0,
        max_duration_ms: avgExec?.max_duration_ms || 0,
        total_completed: parseInt(avgExec?.total_completed || 0),
        total_failed: parseInt(avgExec?.total_failed || 0),
      },
    };
  }
}

export default new QueueService();
