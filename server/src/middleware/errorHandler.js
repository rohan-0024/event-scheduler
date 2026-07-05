// ============================================
// ChronoQ — Global Error Handler
// ============================================

import { AppError } from '@chronoq/shared';
import logger from '../utils/logger.js';

/**
 * Global Express error handling middleware.
 * Must be the LAST middleware registered.
 */
export function errorHandler(err, req, res, _next) {
  // Operational errors (expected — thrown by our code)
  if (err instanceof AppError) {
    logger.warn(`[${err.code}] ${err.message}`, {
      statusCode: err.statusCode,
      path: req.path,
      method: req.method,
      userId: req.user?.id,
    });

    return res.status(err.statusCode).json(err.toJSON());
  }

  // Knex/PostgreSQL constraint violations
  if (err.code === '23505') {
    logger.warn('Unique constraint violation', { detail: err.detail });
    return res.status(409).json({
      error: {
        code: 'DUPLICATE_ENTRY',
        message: 'A resource with these values already exists.',
        details: err.detail,
      },
    });
  }

  if (err.code === '23503') {
    logger.warn('Foreign key constraint violation', { detail: err.detail });
    return res.status(400).json({
      error: {
        code: 'INVALID_REFERENCE',
        message: 'Referenced resource does not exist.',
        details: err.detail,
      },
    });
  }

  // Unexpected errors (bugs — these need investigation)
  logger.error('Unhandled error', err);

  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: process.env.NODE_ENV === 'production'
        ? 'An unexpected error occurred.'
        : err.message,
    },
  });
}

/**
 * 404 handler for unknown routes.
 */
export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `Cannot ${req.method} ${req.path}`,
    },
  });
}
