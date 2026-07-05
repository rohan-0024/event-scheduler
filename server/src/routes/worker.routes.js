// ============================================
// ChronoQ — Worker & Metrics Routes
// ============================================

import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import workerService from '../services/worker.service.js';
import metricsService from '../services/metrics.service.js';
import db from '../config/database.js';

const router = Router();

// ── Worker Routes ────────────────────────────

router.get('/workers', authenticate, async (req, res, next) => {
  try {
    const result = await workerService.list(req.query);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/workers/overview', authenticate, async (req, res, next) => {
  try {
    const result = await workerService.getOverview();
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

router.get('/workers/:workerId', authenticate, async (req, res, next) => {
  try {
    const worker = await workerService.getById(req.params.workerId);
    res.json({ data: worker });
  } catch (err) {
    next(err);
  }
});

// ── Metrics Routes ───────────────────────────

router.get('/metrics/overview', authenticate, async (req, res, next) => {
  try {
    const metrics = await metricsService.getOverview();
    res.json({ data: metrics });
  } catch (err) {
    next(err);
  }
});

router.get('/metrics/throughput', authenticate, async (req, res, next) => {
  try {
    const data = await metricsService.getThroughput({
      hours: parseInt(req.query.hours, 10) || 24,
      interval: req.query.interval || 'hour',
    });
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

router.get('/metrics/queues', authenticate, async (req, res, next) => {
  try {
    const data = await metricsService.getQueueMetrics();
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// ── Retry Policies ───────────────────────────

router.get('/retry-policies', authenticate, async (req, res, next) => {
  try {
    const policies = await db('retry_policies').orderBy('created_at', 'desc');
    res.json({ data: policies });
  } catch (err) {
    next(err);
  }
});

router.post('/retry-policies', authenticate, async (req, res, next) => {
  try {
    const [policy] = await db('retry_policies').insert(req.body).returning('*');
    res.status(201).json({ data: policy });
  } catch (err) {
    next(err);
  }
});

export default router;
