// ============================================
// ChronoQ — Metrics Service
// ============================================

import db from '../config/database.js';
import { JOB_STATUS } from '@chronoq/shared';

class MetricsService {
  /**
   * Get system-wide overview metrics.
   */
  async getOverview() {
    // Total jobs by status
    const jobsByStatus = await db('jobs')
      .groupBy('status')
      .select('status')
      .count('* as count');

    const statusCounts = {};
    let totalJobs = 0;
    jobsByStatus.forEach((r) => {
      statusCounts[r.status] = parseInt(r.count);
      totalJobs += parseInt(r.count);
    });

    // Active queues
    const [{ count: activeQueues }] = await db('queues')
      .where({ status: 'active' })
      .count('* as count');

    // Online workers
    const [{ count: onlineWorkers }] = await db('workers')
      .whereIn('status', ['online', 'busy', 'idle'])
      .count('* as count');

    // Today's throughput
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [todayStats] = await db('jobs')
      .where('completed_at', '>=', today)
      .select(
        db.raw("count(*) FILTER (WHERE status = 'completed') as completed_today"),
        db.raw("count(*) FILTER (WHERE status = 'failed') as failed_today"),
      );

    // Average execution time (last 24h)
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [execStats] = await db('job_executions')
      .where('created_at', '>=', yesterday)
      .select(
        db.raw('AVG(duration_ms) as avg_duration_ms'),
        db.raw('COUNT(*) as total_executions'),
      );

    // DLQ count
    const [{ count: dlqCount }] = await db('dead_letter_entries')
      .where({ resolution_status: 'pending' })
      .count('* as count');

    // Success rate (last 24h)
    const completedToday = parseInt(todayStats?.completed_today || 0);
    const failedToday = parseInt(todayStats?.failed_today || 0);
    const totalToday = completedToday + failedToday;
    const successRate = totalToday > 0
      ? ((completedToday / totalToday) * 100).toFixed(1)
      : 100;

    return {
      total_jobs: totalJobs,
      jobs_by_status: statusCounts,
      active_queues: parseInt(activeQueues),
      online_workers: parseInt(onlineWorkers),
      completed_today: completedToday,
      failed_today: failedToday,
      success_rate: parseFloat(successRate),
      avg_execution_ms: Math.round(execStats?.avg_duration_ms || 0),
      total_executions_24h: parseInt(execStats?.total_executions || 0),
      dlq_pending: parseInt(dlqCount),
    };
  }

  /**
   * Get throughput time-series data for charting.
   */
  async getThroughput({ hours = 24, interval = 'hour' } = {}) {
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);
    const truncTo = interval === 'minute' ? 'minute' : 'hour';

    const data = await db('jobs')
      .where('created_at', '>=', since)
      .select(
        db.raw(`date_trunc('${truncTo}', created_at) as time_bucket`),
        db.raw("count(*) FILTER (WHERE status = 'completed') as completed"),
        db.raw("count(*) FILTER (WHERE status = 'failed') as failed"),
        db.raw("count(*) as total_created"),
      )
      .groupByRaw(`date_trunc('${truncTo}', created_at)`)
      .orderBy('time_bucket');

    return data;
  }

  /**
   * Get per-queue performance metrics.
   */
  async getQueueMetrics() {
    const queues = await db('queues as q')
      .select(
        'q.id',
        'q.name',
        'q.status',
        'q.total_processed',
        'q.total_failed',
        db.raw("(SELECT count(*) FROM jobs j WHERE j.queue_id = q.id AND j.status = 'queued') as pending_count"),
        db.raw("(SELECT count(*) FROM jobs j WHERE j.queue_id = q.id AND j.status = 'running') as running_count"),
      )
      .orderBy('q.priority', 'desc');

    return queues;
  }
}

export default new MetricsService();
