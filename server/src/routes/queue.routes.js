// ============================================
// ChronoQ — Queue Routes
// ============================================

import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import queueService from '../services/queue.service.js';
import dlqService from '../services/dlq.service.js';

const router = Router();

// ── Validation Schemas ───────────────────────

const createQueueSchema = z.object({
  name: z.string().min(1).max(255),
  slug: z.string().max(255).optional(),
  priority: z.number().int().min(0).max(10).optional(),
  concurrency_limit: z.number().int().min(1).max(1000).optional(),
  retry_policy_id: z.string().uuid().optional(),
  tags: z.array(z.string()).optional(),
  rate_limit_per_second: z.number().int().min(1).optional(),
});

const updateQueueSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  priority: z.number().int().min(0).max(10).optional(),
  concurrency_limit: z.number().int().min(1).max(1000).optional(),
  retry_policy_id: z.string().uuid().nullable().optional(),
  tags: z.array(z.string()).optional(),
  rate_limit_per_second: z.number().int().min(1).nullable().optional(),
});

// ── Queue CRUD ───────────────────────────────

router.post(
  '/projects/:projectId/queues',
  authenticate,
  validate(createQueueSchema),
  async (req, res, next) => {
    try {
      const queue = await queueService.create(req.body, req.params.projectId);
      res.status(201).json({ data: queue });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/projects/:projectId/queues', authenticate, async (req, res, next) => {
  try {
    const result = await queueService.list(req.params.projectId, req.query);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/queues/:queueId', authenticate, async (req, res, next) => {
  try {
    const queue = await queueService.getById(req.params.queueId);
    res.json({ data: queue });
  } catch (err) {
    next(err);
  }
});

router.patch('/queues/:queueId', authenticate, validate(updateQueueSchema), async (req, res, next) => {
  try {
    const queue = await queueService.update(req.params.queueId, req.body);
    res.json({ data: queue });
  } catch (err) {
    next(err);
  }
});

// ── Queue Actions ────────────────────────────

router.post('/queues/:queueId/pause', authenticate, async (req, res, next) => {
  try {
    const queue = await queueService.pause(req.params.queueId);
    res.json({ data: queue });
  } catch (err) {
    next(err);
  }
});

router.post('/queues/:queueId/resume', authenticate, async (req, res, next) => {
  try {
    const queue = await queueService.resume(req.params.queueId);
    res.json({ data: queue });
  } catch (err) {
    next(err);
  }
});

router.get('/queues/:queueId/stats', authenticate, async (req, res, next) => {
  try {
    const stats = await queueService.getStats(req.params.queueId, {
      hours: parseInt(req.query.hours, 10) || 24,
    });
    res.json({ data: stats });
  } catch (err) {
    next(err);
  }
});

// ── DLQ Routes ───────────────────────────────

router.get('/queues/:queueId/dlq', authenticate, async (req, res, next) => {
  try {
    const result = await dlqService.list(req.params.queueId, req.query);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/dlq/:entryId/retry', authenticate, async (req, res, next) => {
  try {
    const result = await dlqService.retry(req.params.entryId);
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

router.post('/dlq/:entryId/discard', authenticate, async (req, res, next) => {
  try {
    const result = await dlqService.discard(req.params.entryId);
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

export default router;
