// ============================================
// ChronoQ — Job Routes
// ============================================

import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import jobService from '../services/job.service.js';
import schedulerService from '../services/scheduler.service.js';

const router = Router();

// ── Validation Schemas ───────────────────────

const createJobSchema = z.object({
  type: z.string().max(100).optional(),
  payload: z.record(z.unknown()).optional(),
  priority: z.number().int().min(0).max(10).optional(),
  scheduled_at: z.string().datetime().optional(),
  idempotency_key: z.string().max(255).optional(),
  max_retries: z.number().int().min(0).max(50).optional(),
  depends_on: z.string().uuid().optional(),
  expires_at: z.string().datetime().optional(),
});

const createBatchSchema = z.object({
  jobs: z.array(z.object({
    type: z.string().max(100).optional(),
    payload: z.record(z.unknown()).optional(),
    priority: z.number().int().min(0).max(10).optional(),
    max_retries: z.number().int().min(0).max(50).optional(),
  })).min(1).max(1000),
});

const createCronSchema = z.object({
  name: z.string().min(1).max(255),
  cron_expression: z.string().min(9).max(100), // minimum: "* * * * *"
  job_template: z.object({
    type: z.string().max(100).optional(),
    payload: z.record(z.unknown()).optional(),
    priority: z.number().int().min(0).max(10).optional(),
    max_retries: z.number().int().min(0).max(50).optional(),
  }),
});

// ── Job CRUD ─────────────────────────────────

router.post(
  '/queues/:queueId/jobs',
  authenticate,
  validate(createJobSchema),
  async (req, res, next) => {
    try {
      const job = await jobService.create(req.body, req.params.queueId);
      res.status(201).json({ data: job });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/queues/:queueId/jobs/batch',
  authenticate,
  validate(createBatchSchema),
  async (req, res, next) => {
    try {
      const result = await jobService.createBatch(req.body.jobs, req.params.queueId);
      res.status(201).json({ data: result });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/queues/:queueId/jobs/cron',
  authenticate,
  validate(createCronSchema),
  async (req, res, next) => {
    try {
      const result = await schedulerService.createCronJob(req.body, req.params.queueId);
      res.status(201).json({ data: result });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/queues/:queueId/jobs', authenticate, async (req, res, next) => {
  try {
    const result = await jobService.list(req.params.queueId, req.query);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/queues/:queueId/cron-jobs', authenticate, async (req, res, next) => {
  try {
    const result = await schedulerService.listCronJobs(req.params.queueId);
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

// ── Single Job Operations ────────────────────

router.get('/jobs/:jobId', authenticate, async (req, res, next) => {
  try {
    const job = await jobService.getById(req.params.jobId);
    res.json({ data: job });
  } catch (err) {
    next(err);
  }
});

router.post('/jobs/:jobId/retry', authenticate, async (req, res, next) => {
  try {
    const job = await jobService.retry(req.params.jobId);
    res.json({ data: job });
  } catch (err) {
    next(err);
  }
});

router.post('/jobs/:jobId/cancel', authenticate, async (req, res, next) => {
  try {
    const job = await jobService.cancel(req.params.jobId);
    res.json({ data: job });
  } catch (err) {
    next(err);
  }
});

router.get('/jobs/:jobId/logs', authenticate, async (req, res, next) => {
  try {
    const result = await jobService.getLogs(req.params.jobId, req.query);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/jobs/:jobId/executions', authenticate, async (req, res, next) => {
  try {
    const executions = await jobService.getExecutions(req.params.jobId);
    res.json({ data: executions });
  } catch (err) {
    next(err);
  }
});

export default router;
