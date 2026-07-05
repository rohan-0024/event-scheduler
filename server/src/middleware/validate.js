// ============================================
// ChronoQ — Zod Validation Middleware
// ============================================

import { ValidationError } from '@chronoq/shared';

/**
 * Creates Express middleware that validates request body/query/params against a Zod schema.
 *
 * @param {import('zod').ZodSchema} schema - Zod schema to validate against
 * @param {'body' | 'query' | 'params'} [source='body'] - Request property to validate
 * @returns {import('express').RequestHandler}
 */
export function validate(schema, source = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);

    if (!result.success) {
      const errors = result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
        code: issue.code,
      }));

      return next(new ValidationError('Validation failed', errors));
    }

    // Replace with parsed (and transformed/coerced) values
    req[source] = result.data;
    next();
  };
}
