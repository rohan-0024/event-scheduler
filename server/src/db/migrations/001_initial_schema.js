// ============================================
// ChronoQ — Database Migration: Full Schema
// ============================================
// Creates all tables, indexes, triggers, and functions
// for the distributed job scheduling platform.

/**
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  // ── Enable UUID extension ──────────────────────────────
  await knex.raw('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');

  // ══════════════════════════════════════════════════════
  // 1. USERS
  // ══════════════════════════════════════════════════════
  await knex.schema.createTable('users', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    t.string('email', 255).notNullable().unique();
    t.string('password_hash', 255).notNullable();
    t.string('name', 255).notNullable();
    t.enum('role', ['admin', 'user']).notNullable().defaultTo('user');
    t.text('refresh_token').nullable();
    t.timestamps(true, true); // created_at, updated_at
  });

  // ══════════════════════════════════════════════════════
  // 2. ORGANIZATIONS
  // ══════════════════════════════════════════════════════
  await knex.schema.createTable('organizations', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    t.string('name', 255).notNullable();
    t.string('slug', 255).notNullable().unique();
    t.timestamps(true, true);
  });

  // ══════════════════════════════════════════════════════
  // 3. ORG_MEMBERS (junction: users ↔ organizations)
  // ══════════════════════════════════════════════════════
  await knex.schema.createTable('org_members', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    t.uuid('org_id').notNullable()
      .references('id').inTable('organizations').onDelete('CASCADE');
    t.uuid('user_id').notNullable()
      .references('id').inTable('users').onDelete('CASCADE');
    t.enum('role', ['owner', 'admin', 'member']).notNullable().defaultTo('member');
    t.timestamp('joined_at').notNullable().defaultTo(knex.fn.now());
    t.unique(['org_id', 'user_id']);
  });

  // ══════════════════════════════════════════════════════
  // 4. PROJECTS
  // ══════════════════════════════════════════════════════
  await knex.schema.createTable('projects', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    t.uuid('org_id').notNullable()
      .references('id').inTable('organizations').onDelete('CASCADE');
    t.string('name', 255).notNullable();
    t.string('slug', 255).notNullable();
    t.text('description').nullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    t.timestamps(true, true);
    t.unique(['org_id', 'slug']);
  });

  // ══════════════════════════════════════════════════════
  // 5. PROJECT_MEMBERS (junction: users ↔ projects)
  // ══════════════════════════════════════════════════════
  await knex.schema.createTable('project_members', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    t.uuid('project_id').notNullable()
      .references('id').inTable('projects').onDelete('CASCADE');
    t.uuid('user_id').notNullable()
      .references('id').inTable('users').onDelete('CASCADE');
    t.enum('role', ['owner', 'editor', 'viewer']).notNullable().defaultTo('viewer');
    t.timestamp('added_at').notNullable().defaultTo(knex.fn.now());
    t.unique(['project_id', 'user_id']);
  });

  // ══════════════════════════════════════════════════════
  // 6. RETRY_POLICIES
  // ══════════════════════════════════════════════════════
  await knex.schema.createTable('retry_policies', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    t.string('name', 255).notNullable();
    t.enum('strategy', ['fixed', 'linear', 'exponential']).notNullable().defaultTo('exponential');
    t.integer('max_retries').notNullable().defaultTo(3);
    t.integer('base_delay_ms').notNullable().defaultTo(1000);
    t.float('multiplier').notNullable().defaultTo(2.0);
    t.integer('max_delay_ms').notNullable().defaultTo(3600000);
    t.boolean('jitter_enabled').notNullable().defaultTo(true);
    t.timestamps(true, true);
  });

  // ══════════════════════════════════════════════════════
  // 7. QUEUES
  // ══════════════════════════════════════════════════════
  await knex.schema.createTable('queues', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    t.uuid('project_id').notNullable()
      .references('id').inTable('projects').onDelete('CASCADE');
    t.string('name', 255).notNullable();
    t.string('slug', 255).notNullable();
    t.integer('priority').notNullable().defaultTo(5);
    t.integer('concurrency_limit').notNullable().defaultTo(10);
    t.enum('status', ['active', 'paused', 'draining']).notNullable().defaultTo('active');
    t.uuid('retry_policy_id').nullable()
      .references('id').inTable('retry_policies').onDelete('SET NULL');
    t.jsonb('tags').nullable().defaultTo('[]');
    t.bigInteger('total_processed').notNullable().defaultTo(0);
    t.bigInteger('total_failed').notNullable().defaultTo(0);
    t.integer('rate_limit_per_second').nullable();
    t.timestamps(true, true);
    t.unique(['project_id', 'slug']);
  });

  // ══════════════════════════════════════════════════════
  // 8. WORKERS
  // ══════════════════════════════════════════════════════
  await knex.schema.createTable('workers', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    t.string('hostname', 255).notNullable();
    t.integer('pid').notNullable();
    t.enum('status', ['online', 'idle', 'busy', 'offline', 'draining'])
      .notNullable().defaultTo('online');
    t.integer('concurrency').notNullable().defaultTo(5);
    t.integer('active_jobs').notNullable().defaultTo(0);
    t.jsonb('queues_subscribed').nullable().defaultTo('[]');
    t.timestamp('registered_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('last_heartbeat_at').notNullable().defaultTo(knex.fn.now());
  });

  // ══════════════════════════════════════════════════════
  // 9. JOBS — The core table
  // ══════════════════════════════════════════════════════
  await knex.schema.createTable('jobs', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    t.uuid('queue_id').notNullable()
      .references('id').inTable('queues').onDelete('CASCADE');
    t.string('type', 100).notNullable().defaultTo('default');
    t.enum('status', ['queued', 'scheduled', 'claimed', 'running', 'completed', 'failed', 'dead', 'cancelled'])
      .notNullable().defaultTo('queued');
    t.integer('priority').notNullable().defaultTo(5);
    t.jsonb('payload').nullable().defaultTo('{}');
    t.jsonb('result').nullable();
    t.integer('attempt_number').notNullable().defaultTo(0);
    t.integer('max_retries').notNullable().defaultTo(3);
    t.string('idempotency_key', 255).nullable();
    t.timestamp('scheduled_at').nullable();
    t.timestamp('started_at').nullable();
    t.timestamp('completed_at').nullable();
    t.timestamp('expires_at').nullable();
    t.uuid('locked_by').nullable()
      .references('id').inTable('workers').onDelete('SET NULL');
    t.timestamp('locked_at').nullable();
    t.uuid('batch_id').nullable();
    t.uuid('depends_on').nullable()
      .references('id').inTable('jobs').onDelete('SET NULL');
    t.timestamps(true, true);
  });

  // ── Jobs indexes (hot path optimization) ───────────────
  // Primary polling index: workers use this to find claimable jobs
  await knex.raw(`
    CREATE INDEX idx_jobs_claimable
    ON jobs (queue_id, status, priority DESC, created_at ASC)
    WHERE status = 'queued'
  `);

  // Stale job reaper: find running jobs with expired locks
  await knex.raw(`
    CREATE INDEX idx_jobs_stale
    ON jobs (status, locked_at)
    WHERE status IN ('claimed', 'running')
  `);

  // Scheduler: find scheduled jobs ready to be queued
  await knex.raw(`
    CREATE INDEX idx_jobs_scheduled
    ON jobs (scheduled_at)
    WHERE status = 'scheduled'
  `);

  // Idempotency: unique constraint on non-null keys
  await knex.raw(`
    CREATE UNIQUE INDEX idx_jobs_idempotency
    ON jobs (idempotency_key)
    WHERE idempotency_key IS NOT NULL
  `);

  // Batch lookup
  await knex.raw(`
    CREATE INDEX idx_jobs_batch
    ON jobs (batch_id)
    WHERE batch_id IS NOT NULL
  `);

  // Dependency lookup
  await knex.raw(`
    CREATE INDEX idx_jobs_depends_on
    ON jobs (depends_on)
    WHERE depends_on IS NOT NULL
  `);

  // ══════════════════════════════════════════════════════
  // 10. JOB_EXECUTIONS
  // ══════════════════════════════════════════════════════
  await knex.schema.createTable('job_executions', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    t.uuid('job_id').notNullable()
      .references('id').inTable('jobs').onDelete('CASCADE');
    t.uuid('worker_id').nullable()
      .references('id').inTable('workers').onDelete('SET NULL');
    t.integer('attempt_number').notNullable();
    t.enum('status', ['running', 'completed', 'failed']).notNullable().defaultTo('running');
    t.timestamp('started_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('finished_at').nullable();
    t.integer('duration_ms').nullable();
    t.jsonb('result').nullable();
    t.text('error_message').nullable();
    t.text('stack_trace').nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());

    t.index(['job_id', 'attempt_number']);
  });

  // ══════════════════════════════════════════════════════
  // 11. JOB_LOGS
  // ══════════════════════════════════════════════════════
  await knex.schema.createTable('job_logs', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    t.uuid('job_id').notNullable()
      .references('id').inTable('jobs').onDelete('CASCADE');
    t.enum('level', ['debug', 'info', 'warn', 'error']).notNullable().defaultTo('info');
    t.text('message').notNullable();
    t.jsonb('metadata').nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());

    t.index(['job_id', 'created_at']);
  });

  // ══════════════════════════════════════════════════════
  // 12. SCHEDULED_JOBS (recurring cron definitions)
  // ══════════════════════════════════════════════════════
  await knex.schema.createTable('scheduled_jobs', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    t.uuid('queue_id').notNullable()
      .references('id').inTable('queues').onDelete('CASCADE');
    t.string('name', 255).notNullable();
    t.string('cron_expression', 100).notNullable();
    t.jsonb('job_template').notNullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    t.timestamp('last_run_at').nullable();
    t.timestamp('next_run_at').nullable();
    t.integer('run_count').notNullable().defaultTo(0);
    t.timestamps(true, true);

    t.index(['is_active', 'next_run_at']);
  });

  // ══════════════════════════════════════════════════════
  // 13. DEAD_LETTER_ENTRIES
  // ══════════════════════════════════════════════════════
  await knex.schema.createTable('dead_letter_entries', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    t.uuid('original_job_id').notNullable()
      .references('id').inTable('jobs').onDelete('CASCADE');
    t.uuid('queue_id').notNullable()
      .references('id').inTable('queues').onDelete('CASCADE');
    t.jsonb('original_payload').nullable();
    t.text('failure_reason').nullable();
    t.integer('total_attempts').notNullable().defaultTo(0);
    t.jsonb('execution_history').nullable().defaultTo('[]');
    t.enum('resolution_status', ['pending', 'retried', 'discarded'])
      .notNullable().defaultTo('pending');
    t.timestamp('dead_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('resolved_at').nullable();

    t.index(['queue_id', 'resolution_status']);
  });

  // ══════════════════════════════════════════════════════
  // 14. WORKER_HEARTBEATS
  // ══════════════════════════════════════════════════════
  await knex.schema.createTable('worker_heartbeats', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('uuid_generate_v4()'));
    t.uuid('worker_id').notNullable()
      .references('id').inTable('workers').onDelete('CASCADE');
    t.integer('active_jobs').notNullable().defaultTo(0);
    t.float('cpu_usage').nullable();
    t.float('memory_usage').nullable();
    t.jsonb('current_job_ids').nullable().defaultTo('[]');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());

    t.index(['worker_id', 'created_at']);
  });

  // ══════════════════════════════════════════════════════
  // Trigger: auto-update updated_at timestamp
  // ══════════════════════════════════════════════════════
  await knex.raw(`
    CREATE OR REPLACE FUNCTION update_updated_at_column()
    RETURNS TRIGGER AS $$
    BEGIN
      NEW.updated_at = NOW();
      RETURN NEW;
    END;
    $$ language 'plpgsql';
  `);

  const tablesWithUpdatedAt = ['users', 'organizations', 'projects', 'retry_policies', 'queues', 'scheduled_jobs'];
  for (const table of tablesWithUpdatedAt) {
    await knex.raw(`
      CREATE TRIGGER trigger_${table}_updated_at
      BEFORE UPDATE ON ${table}
      FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
    `);
  }
}

/**
 * @param {import('knex').Knex} knex
 */
export async function down(knex) {
  const tables = [
    'worker_heartbeats',
    'dead_letter_entries',
    'scheduled_jobs',
    'job_logs',
    'job_executions',
    'jobs',
    'workers',
    'queues',
    'retry_policies',
    'project_members',
    'projects',
    'org_members',
    'organizations',
    'users',
  ];

  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }

  await knex.raw('DROP FUNCTION IF EXISTS update_updated_at_column() CASCADE');
}
