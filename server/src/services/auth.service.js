// ============================================
// ChronoQ — Authentication Service
// ============================================

import bcrypt from 'bcryptjs';
import db from '../config/database.js';
import { generateTokens, verifyToken } from '../middleware/auth.js';
import {
  AuthenticationError,
  ConflictError,
  ValidationError,
} from '@chronoq/shared';
import logger from '../utils/logger.js';

const SALT_ROUNDS = 12;

class AuthService {
  /**
   * Register a new user.
   */
  async register({ email, password, name }) {
    // Check if user exists
    const existing = await db('users').where({ email }).first();
    if (existing) {
      throw new ConflictError('A user with this email already exists');
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    const [user] = await db('users')
      .insert({
        email: email.toLowerCase().trim(),
        password_hash: passwordHash,
        name: name.trim(),
        role: 'user',
      })
      .returning(['id', 'email', 'name', 'role', 'created_at']);

    const tokens = generateTokens(user);

    // Store refresh token hash
    await db('users')
      .where({ id: user.id })
      .update({ refresh_token: tokens.refreshToken });

    logger.info('User registered', { userId: user.id, email: user.email });

    return {
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      ...tokens,
    };
  }

  /**
   * Authenticate user with email/password.
   */
  async login({ email, password }) {
    const user = await db('users')
      .where({ email: email.toLowerCase().trim() })
      .first();

    if (!user) {
      throw new AuthenticationError('Invalid email or password');
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      throw new AuthenticationError('Invalid email or password');
    }

    const tokens = generateTokens(user);

    // Store refresh token
    await db('users')
      .where({ id: user.id })
      .update({ refresh_token: tokens.refreshToken });

    logger.info('User logged in', { userId: user.id });

    return {
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      ...tokens,
    };
  }

  /**
   * Refresh access token using refresh token.
   */
  async refresh(refreshToken) {
    if (!refreshToken) {
      throw new AuthenticationError('Refresh token required');
    }

    let decoded;
    try {
      decoded = verifyToken(refreshToken);
    } catch {
      throw new AuthenticationError('Invalid or expired refresh token');
    }

    if (decoded.type !== 'refresh') {
      throw new AuthenticationError('Invalid token type');
    }

    const user = await db('users').where({ id: decoded.id }).first();
    if (!user || user.refresh_token !== refreshToken) {
      throw new AuthenticationError('Refresh token revoked');
    }

    const tokens = generateTokens(user);

    // Rotate refresh token
    await db('users')
      .where({ id: user.id })
      .update({ refresh_token: tokens.refreshToken });

    return {
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      ...tokens,
    };
  }

  /**
   * Logout — invalidate refresh token.
   */
  async logout(userId) {
    await db('users')
      .where({ id: userId })
      .update({ refresh_token: null });

    logger.info('User logged out', { userId });
  }

  /**
   * Get user profile.
   */
  async getProfile(userId) {
    const user = await db('users')
      .where({ id: userId })
      .select('id', 'email', 'name', 'role', 'created_at')
      .first();

    if (!user) {
      throw new AuthenticationError('User not found');
    }

    return user;
  }
}

export default new AuthService();
