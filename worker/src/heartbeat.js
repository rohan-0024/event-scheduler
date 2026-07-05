// ============================================
// ChronoQ — Worker Heartbeat Emitter
// ============================================

import os from 'os';

class Heartbeat {
  /**
   * @param {import('knex').Knex} db
   * @param {object} options
   * @param {string} options.workerId
   * @param {Function} options.getActiveJobs - Returns current active job IDs
   * @param {number} options.intervalMs
   * @param {import('winston').Logger} options.logger
   */
  constructor(db, { workerId, getActiveJobs, intervalMs, logger }) {
    this.db = db;
    this.workerId = workerId;
    this.getActiveJobs = getActiveJobs;
    this.intervalMs = intervalMs;
    this.logger = logger;
    this._interval = null;
  }

  /**
   * Start emitting heartbeats at regular intervals.
   */
  start() {
    this._interval = setInterval(() => this.emit(), this.intervalMs);
    // Emit first heartbeat immediately
    this.emit();
    this.logger.info(`Heartbeat started (every ${this.intervalMs / 1000}s)`);
  }

  /**
   * Stop emitting heartbeats.
   */
  stop() {
    if (this._interval) {
      clearInterval(this._interval);
      this._interval = null;
    }
  }

  /**
   * Emit a single heartbeat.
   */
  async emit() {
    try {
      const activeJobIds = this.getActiveJobs();
      const cpuUsage = os.loadavg()[0]; // 1-minute load average
      const totalMem = os.totalmem();
      const freeMem = os.freemem();
      const memoryUsage = ((totalMem - freeMem) / totalMem * 100).toFixed(1);

      // Update worker status
      const workerStatus = activeJobIds.length > 0 ? 'busy' : 'idle';

      await this.db('workers')
        .where({ id: this.workerId })
        .update({
          status: workerStatus,
          active_jobs: activeJobIds.length,
          last_heartbeat_at: new Date(),
        });

      // Insert heartbeat record
      await this.db('worker_heartbeats').insert({
        worker_id: this.workerId,
        active_jobs: activeJobIds.length,
        cpu_usage: parseFloat(cpuUsage.toFixed(2)),
        memory_usage: parseFloat(memoryUsage),
        current_job_ids: JSON.stringify(activeJobIds),
      });
    } catch (err) {
      this.logger.error('Heartbeat emission failed', err);
    }
  }
}

export default Heartbeat;
