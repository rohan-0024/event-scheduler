// ============================================
// ChronoQ — Graceful Shutdown Handler
// ============================================

import { WORKER_STATUS, JOB_STATUS, DEFAULTS } from '@chronoq/shared';

class ShutdownHandler {
  /**
   * @param {import('knex').Knex} db
   * @param {object} options
   * @param {string} options.workerId
   * @param {import('./heartbeat.js').default} options.heartbeat
   * @param {Function} options.getActiveCount - Returns number of active jobs
   * @param {import('winston').Logger} options.logger
   */
  constructor(db, { workerId, heartbeat, getActiveCount, logger }) {
    this.db = db;
    this.workerId = workerId;
    this.heartbeat = heartbeat;
    this.getActiveCount = getActiveCount;
    this.logger = logger;
    this.isShuttingDown = false;
  }

  /**
   * Register signal handlers for graceful shutdown.
   * @param {Function} stopPolling - Callback to stop the polling loop
   */
  register(stopPolling) {
    const handler = async (signal) => {
      if (this.isShuttingDown) return;
      this.isShuttingDown = true;

      this.logger.info(`${signal} received — initiating graceful shutdown...`);

      // 1. Stop polling for new jobs
      stopPolling();

      // 2. Mark worker as draining
      await this.db('workers')
        .where({ id: this.workerId })
        .update({ status: WORKER_STATUS.DRAINING });

      this.logger.info('Worker set to DRAINING — waiting for in-flight jobs...');

      // 3. Wait for in-flight jobs to complete (with timeout)
      const timeout = DEFAULTS.GRACEFUL_SHUTDOWN_TIMEOUT_MS;
      const startWait = Date.now();

      await new Promise((resolve) => {
        const check = setInterval(() => {
          const active = this.getActiveCount();
          const elapsed = Date.now() - startWait;

          if (active === 0) {
            clearInterval(check);
            this.logger.info('All in-flight jobs completed');
            resolve();
          } else if (elapsed >= timeout) {
            clearInterval(check);
            this.logger.warn(`Shutdown timeout reached — ${active} jobs still running`);
            resolve();
          } else {
            this.logger.debug(`Waiting for ${active} job(s) to complete... (${Math.round(elapsed / 1000)}s)`);
          }
        }, 1000);
      });

      // 4. Stop heartbeats
      this.heartbeat.stop();

      // 5. Mark worker as offline and deregister
      await this.db('workers')
        .where({ id: this.workerId })
        .update({
          status: WORKER_STATUS.OFFLINE,
          active_jobs: 0,
        });

      this.logger.info('Worker deregistered — shutdown complete');

      // 6. Close database connection
      await this.db.destroy();

      process.exit(0);
    };

    process.on('SIGTERM', () => handler('SIGTERM'));
    process.on('SIGINT', () => handler('SIGINT'));
  }

  get shuttingDown() {
    return this.isShuttingDown;
  }
}

export default ShutdownHandler;
