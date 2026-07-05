// ============================================
// ChronoQ — Role-Based Access Control Middleware
// ============================================

import { AuthorizationError } from '@chronoq/shared';
import db from '../config/database.js';

/**
 * Require a specific system-level user role.
 * @param {...string} roles - Allowed roles (e.g., 'admin', 'user')
 */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AuthorizationError('Authentication required'));
    }
    if (!roles.includes(req.user.role)) {
      return next(new AuthorizationError(`Required role: ${roles.join(' or ')}`));
    }
    next();
  };
}

/**
 * Require membership in an organization with a specific role.
 * Reads orgId from req.params.orgId.
 * @param {...string} roles - Allowed org roles (e.g., 'owner', 'admin', 'member')
 */
export function requireOrgRole(...roles) {
  return async (req, res, next) => {
    try {
      const { orgId } = req.params;
      if (!orgId) {
        return next(new AuthorizationError('Organization ID required'));
      }

      // System admins bypass org role checks
      if (req.user.role === 'admin') {
        return next();
      }

      const membership = await db('org_members')
        .where({ org_id: orgId, user_id: req.user.id })
        .first();

      if (!membership) {
        return next(new AuthorizationError('Not a member of this organization'));
      }

      if (!roles.includes(membership.role)) {
        return next(new AuthorizationError(`Required org role: ${roles.join(' or ')}`));
      }

      req.orgMembership = membership;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Require membership in a project with a specific role.
 * Reads projectId from req.params.projectId.
 * @param {...string} roles - Allowed project roles
 */
export function requireProjectRole(...roles) {
  return async (req, res, next) => {
    try {
      const { projectId } = req.params;
      if (!projectId) {
        return next(new AuthorizationError('Project ID required'));
      }

      // System admins bypass
      if (req.user.role === 'admin') {
        return next();
      }

      const membership = await db('project_members')
        .where({ project_id: projectId, user_id: req.user.id })
        .first();

      if (!membership) {
        return next(new AuthorizationError('Not a member of this project'));
      }

      if (!roles.includes(membership.role)) {
        return next(new AuthorizationError(`Required project role: ${roles.join(' or ')}`));
      }

      req.projectMembership = membership;
      next();
    } catch (err) {
      next(err);
    }
  };
}
