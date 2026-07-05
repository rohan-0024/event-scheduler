// ============================================
// ChronoQ — Worker Service Entry Point
// ============================================
// Autonomous worker process that polls queues, claims jobs,
// executes them concurrently, and sends heartbeats.

import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import os from 'os';
import knex from 'knex';
import winston from 'winston';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import { DEFAULTS, WORKER_STATUS, sleep } from '@chronoq/shared';
import Poller from './poller.js';
import Executor from './executor.js';
import Heartbeat from './heartbeat.js';
import ShutdownHandler from './shutdown.js';
import { defaultHandler } from './handlers/default.handler.js';
import { httpHandler } from './handlers/http.handler.js';
import { computeHandler } from './handlers/compute.handler.js';

// ── Logger ──────────────────────────────────
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.errors({ stack: true }),
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
    winston.format.colorize(),
    winston.format.printf(({ level, message, timestamp, stack, ...meta }) => {
      const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
      return `${timestamp} [WORKER] [${level}] ${stack || message}${metaStr}`;
    }),
  ),
  transports: [new winston.transports.Console()],
});

// ── Database Connection ─────────────────────
const db = knex({
  client: 'pg',
  connection: process.env.DATABASE_URL,
  pool: {
    min: 2,
    max: parseInt(process.env.DB_POOL_MAX, 10) || 10,
  },
});

// ── Configuration ───────────────────────────
const CONCURRENCY = parseInt(process.env.WORKER_CONCURRENCY, 10) || DEFAULTS.WORKER_CONCURRENCY;
const POLL_INTERVAL = parseInt(process.env.WORKER_POLL_INTERVAL_MS, 10) || DEFAULTS.POLL_INTERVAL_MS;
const HEARTBEAT_INTERVAL = parseInt(process.env.WORKER_HEARTBEAT_INTERVAL_MS, 10) || DEFAULTS.HEARTBEAT_INTERVAL_MS;

// ── Job Handlers Registry ───────────────────
const handlers = new Map([
  ['default', defaultHandler],
  ['http_webhook', httpHandler],
  ['compute', computeHandler],
  ['email', defaultHandler], // Use default for email simulation
  ['custom', defaultHandler],
]);

// ── Main Worker Bootstrap ───────────────────
async function main() {
  logger.info('Starting ChronoQ worker...');

  // 1. Register this worker in the database
  const [worker] = await db('workers')
    .insert({
      hostname: os.hostname(),
      pid: process.pid,
      status: WORKER_STATUS.ONLINE,
      concurrency: CONCURRENCY,
      active_jobs: 0,
      queues_subscribed: JSON.stringify([]),
    })
    .returning('*');

  const workerId = worker.id;
  logger.info(`Worker registered: ${workerId} (${os.hostname()}:${process.pid})`);

  // 2. Discover available queues
  const queues = await db('queues').where({ status: 'active' }).select('id', 'name');
  const queueIds = queues.map((q) => q.id);

  if (queueIds.length === 0) {
    logger.warn('No active queues found — worker will poll until queues appear');
  } else {
    logger.info(`Subscribed to ${queueIds.length} queue(s): ${queues.map((q) => q.name).join(', ')}`);
  }

  // Update worker with subscribed queues
  await db('workers')
    .where({ id: workerId })
    .update({ queues_subscribed: JSON.stringify(queueIds) });

  // 3. Initialize components
  const executor = new Executor(db, { workerId, handlers, logger });

  const poller = new Poller(db, {
    workerId,
    queueIds,
    batchSize: Math.min(CONCURRENCY, DEFAULTS.BATCH_CLAIM_SIZE),
    logger,
  });

  const heartbeat = new Heartbeat(db, {
    workerId,
    getActiveJobs: () => executor.getActiveJobIds(),
    intervalMs: HEARTBEAT_INTERVAL,
    logger,
  });

  const shutdown = new ShutdownHandler(db, {
    workerId,
    heartbeat,
    getActiveCount: () => executor.getActiveCount(),
    logger,
  });

  // 4. Start heartbeat
  heartbeat.start();

  // 5. Start polling loop
  let isPolling = true;

  shutdown.register(() => {
    isPolling = false;
  });

  logger.info(`
╔══════════════════════════════════════════════════╗
║                                                  ║
║   ⚙️  ChronoQ Worker                             ║
║                                                  ║
║   🆔  ID:          ${workerId.substring(0, 20)}...      ║
║   🖥️  Host:        ${os.hostname().padEnd(25)}  ║
║   📊  Concurrency: ${String(CONCURRENCY).padEnd(25)}  ║
║   ⏱️  Poll:        ${String(POLL_INTERVAL + 'ms').padEnd(25)}  ║
║   💓  Heartbeat:   ${String(HEARTBEAT_INTERVAL + 'ms').padEnd(25)}  ║
║                                                  ║
╚══════════════════════════════════════════════════╝
  `);

  // Main polling loop
  while (isPolling) {
    try {
      // Check if we have capacity
      const activeCount = executor.getActiveCount();
      const availableSlots = CONCURRENCY - activeCount;

      if (availableSlots > 0) {
        // Refresh queue list periodically (every 30 seconds in practice)
        const currentQueues = await db('queues').where({ status: 'active' }).select('id');
        const currentQueueIds = currentQueues.map((q) => q.id);
        poller.updateQueues(currentQueueIds);

        if (currentQueueIds.length > 0) {
          // Claim jobs
          const jobs = await poller.claimJobs(availableSlots);

          // Execute claimed jobs concurrently (fire and forget)
          for (const job of jobs) {
            executor.execute(job).catch((err) => {
              logger.error(`Unhandled execution error for job ${job.id}`, err);
            });
          }
        }
      }
    } catch (err) {
      logger.error('Polling loop error', err);
    }

    // Wait before next poll
    try {
      await sleep(POLL_INTERVAL);
    } catch {
      // Sleep interrupted by shutdown
      break;
    }
  }
}

// ── Start ───────────────────────────────────
main().catch((err) => {
  logger.error('Worker fatal error', err);
  process.exit(1);
});
