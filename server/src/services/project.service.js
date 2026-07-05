// ============================================
// ChronoQ — Project Service
// ============================================

import db from '../config/database.js';
import { NotFoundError, ConflictError } from '@chronoq/shared';
import { slugify, parsePagination, paginatedResponse } from '@chronoq/shared';
import logger from '../utils/logger.js';

class ProjectService {
  // ── Organizations ──────────────────────────────────

  async createOrg({ name, slug }, userId) {
    const orgSlug = slug || slugify(name);

    const [org] = await db('organizations')
      .insert({ name, slug: orgSlug })
      .returning('*');

    // Add creator as owner
    await db('org_members').insert({
      org_id: org.id,
      user_id: userId,
      role: 'owner',
    });

    logger.info('Organization created', { orgId: org.id, name });
    return org;
  }

  async listOrgs(userId) {
    return db('organizations as o')
      .join('org_members as om', 'o.id', 'om.org_id')
      .where('om.user_id', userId)
      .select('o.*', 'om.role as member_role');
  }

  async getOrg(orgId) {
    const org = await db('organizations').where({ id: orgId }).first();
    if (!org) throw new NotFoundError('Organization', orgId);
    return org;
  }

  // ── Projects ───────────────────────────────────────

  async createProject({ name, slug, description }, orgId, userId) {
    const projectSlug = slug || slugify(name);

    const [project] = await db('projects')
      .insert({
        org_id: orgId,
        name,
        slug: projectSlug,
        description: description || null,
      })
      .returning('*');

    // Add creator as project owner
    await db('project_members').insert({
      project_id: project.id,
      user_id: userId,
      role: 'owner',
    });

    logger.info('Project created', { projectId: project.id, name });
    return project;
  }

  async listProjects(orgId, query = {}) {
    const { page, limit, offset } = parsePagination(query);

    const baseQuery = db('projects')
      .where({ org_id: orgId, is_active: true });

    const [{ count }] = await baseQuery.clone().count('* as count');
    const data = await baseQuery.clone()
      .select('*')
      .orderBy('created_at', 'desc')
      .limit(limit)
      .offset(offset);

    return paginatedResponse(data, parseInt(count), { page, limit });
  }

  async getProject(projectId) {
    const project = await db('projects').where({ id: projectId }).first();
    if (!project) throw new NotFoundError('Project', projectId);

    // Get queue count
    const [{ count: queueCount }] = await db('queues')
      .where({ project_id: projectId })
      .count('* as count');

    return { ...project, queue_count: parseInt(queueCount) };
  }

  async updateProject(projectId, updates) {
    const [project] = await db('projects')
      .where({ id: projectId })
      .update(updates)
      .returning('*');

    if (!project) throw new NotFoundError('Project', projectId);
    return project;
  }
}

export default new ProjectService();
