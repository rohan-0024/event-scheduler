// ============================================
// ChronoQ — Project & Organization Routes
// ============================================

import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import { requireOrgRole } from '../middleware/rbac.js';
import projectService from '../services/project.service.js';

const router = Router();

// ── Validation Schemas ───────────────────────

const createOrgSchema = z.object({
  name: z.string().min(1).max(255),
  slug: z.string().max(255).optional(),
});

const createProjectSchema = z.object({
  name: z.string().min(1).max(255),
  slug: z.string().max(255).optional(),
  description: z.string().max(1000).optional(),
});

// ── Organization Routes ──────────────────────

router.post('/orgs', authenticate, validate(createOrgSchema), async (req, res, next) => {
  try {
    const org = await projectService.createOrg(req.body, req.user.id);
    res.status(201).json({ data: org });
  } catch (err) {
    next(err);
  }
});

router.get('/orgs', authenticate, async (req, res, next) => {
  try {
    const orgs = await projectService.listOrgs(req.user.id);
    res.json({ data: orgs });
  } catch (err) {
    next(err);
  }
});

router.get('/orgs/:orgId', authenticate, async (req, res, next) => {
  try {
    const org = await projectService.getOrg(req.params.orgId);
    res.json({ data: org });
  } catch (err) {
    next(err);
  }
});

// ── Project Routes ───────────────────────────

router.post(
  '/orgs/:orgId/projects',
  authenticate,
  requireOrgRole('owner', 'admin'),
  validate(createProjectSchema),
  async (req, res, next) => {
    try {
      const project = await projectService.createProject(req.body, req.params.orgId, req.user.id);
      res.status(201).json({ data: project });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/orgs/:orgId/projects', authenticate, async (req, res, next) => {
  try {
    const result = await projectService.listProjects(req.params.orgId, req.query);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/projects/:projectId', authenticate, async (req, res, next) => {
  try {
    const project = await projectService.getProject(req.params.projectId);
    res.json({ data: project });
  } catch (err) {
    next(err);
  }
});

router.patch('/projects/:projectId', authenticate, async (req, res, next) => {
  try {
    const project = await projectService.updateProject(req.params.projectId, req.body);
    res.json({ data: project });
  } catch (err) {
    next(err);
  }
});

export default router;
