// ============================================
// ChronoQ — Custom Error Classes
// ============================================

/**
 * Base application error with structured error response support.
 */
export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = null) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details && { details: this.details }),
      },
    };
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', details = null) {
    super(message, 400, 'VALIDATION_ERROR', details);
  }
}

export class AuthenticationError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, 401, 'AUTHENTICATION_ERROR');
  }
}

export class AuthorizationError extends AppError {
  constructor(message = 'Insufficient permissions') {
    super(message, 403, 'AUTHORIZATION_ERROR');
  }
}

export class NotFoundError extends AppError {
  constructor(resource = 'Resource', identifier = '') {
    const msg = identifier
      ? `${resource} '${identifier}' not found`
      : `${resource} not found`;
    super(msg, 404, `${resource.toUpperCase().replace(/\s+/g, '_')}_NOT_FOUND`);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource already exists') {
    super(message, 409, 'CONFLICT_ERROR');
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Rate limit exceeded') {
    super(message, 429, 'RATE_LIMIT_EXCEEDED');
  }
}

export class JobClaimError extends AppError {
  constructor(message = 'Failed to claim job') {
    super(message, 409, 'JOB_CLAIM_ERROR');
  }
}

export class QueuePausedError extends AppError {
  constructor(queueName) {
    super(`Queue '${queueName}' is paused`, 409, 'QUEUE_PAUSED');
  }
}

export class IdempotencyError extends ConflictError {
  constructor(key) {
    super(`Job with idempotency key '${key}' already exists`);
    this.code = 'IDEMPOTENCY_CONFLICT';
  }
}
