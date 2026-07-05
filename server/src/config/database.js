// ============================================
// ChronoQ — Database Configuration (Knex)
// ============================================

import knex from 'knex';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load .env from project root
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const config = {
  client: 'pg',
  connection: process.env.DATABASE_URL || {
    host: 'localhost',
    port: 5432,
    user: 'chronoq',
    password: 'chronoq_secret',
    database: 'chronoq',
  },
  pool: {
    min: parseInt(process.env.DB_POOL_MIN, 10) || 2,
    max: parseInt(process.env.DB_POOL_MAX, 10) || 10,
    // Reap idle connections after 30s
    idleTimeoutMillis: 30000,
  },
  migrations: {
    directory: path.resolve(__dirname, '../db/migrations'),
    tableName: 'knex_migrations',
  },
  seeds: {
    directory: path.resolve(__dirname, '../db/seeds'),
  },
};

/** Singleton database connection */
const db = knex(config);

export { config };
export default db;
