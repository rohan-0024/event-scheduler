// ============================================
// ChronoQ — JWT Authentication Middleware
// ============================================

import jwt from 'jsonwebtoken';
import { AuthenticationError } from '@chronoq/shared';
import logger from '../utils/logger.js';

const JWT_SECRET = process.env.JWT_SECRET || 'chronoq-dev-secret';

/**
 * Generate access and refresh tokens for a user.
 * @param {object} user - User object with id, email, role
 * @returns {{ accessToken: string, refreshToken: string }}
 */
export function generateTokens(user) {
  const accessToken = jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: process.env.JWT_ACCESS_EXPIRY || '15m', algorithm: 'HS256' }
  );

  const refreshToken = jwt.sign(
    { id: user.id, type: 'refresh' },
    JWT_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRY || '7d', algorithm: 'HS256' }
  );

  return { accessToken, refreshToken };
}

/**
 * Verify a JWT token.
 * @param {string} token
 * @returns {object} Decoded payload
 */
export function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
}

/**
 * Express middleware: authenticate request via Bearer token.
 */
export function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AuthenticationError('Missing or invalid Authorization header');
    }

    const token = authHeader.split(' ')[1];
    const decoded = verifyToken(token);

    // Attach user info to request
    req.user = {
      id: decoded.id,
      email: decoded.email,
      role: decoded.role,
    };

    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new AuthenticationError('Access token expired'));
    }
    if (err.name === 'JsonWebTokenError') {
      return next(new AuthenticationError('Invalid access token'));
    }
    next(err);
  }
}

/**
 * Optional authentication — attaches user if token present, continues otherwise.
 */
export function optionalAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      const decoded = verifyToken(token);
      req.user = { id: decoded.id, email: decoded.email, role: decoded.role };
    }
  } catch {
    // Silently continue without auth
  }
  next();
}
