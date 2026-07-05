// ============================================
// ChronoQ — Seed Data
// ============================================

import db from '../config/database.js';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';

async function seed() {
  try {
    console.log('🌱 Seeding database...');

    // 1. Create default admin user
    const adminId = uuidv4();
    const passwordHash = await bcrypt.hash('admin123', 12);

    await db('users').insert({
      id: adminId,
      email: 'admin@chronoq.dev',
      password_hash: passwordHash,
      name: 'Admin User',
      role: 'admin',
    }).onConflict('email').ignore();

    // 2. Create default organization
    const orgId = uuidv4();
    await db('organizations').insert({
      id: orgId,
      name: 'ChronoQ Default',
      slug: 'chronoq-default',
    }).onConflict('slug').ignore();

    // Add admin as org owner
    await db('org_members').insert({
      org_id: orgId,
      user_id: adminId,
      role: 'owner',
    }).onConflict(['org_id', 'user_id']).ignore();

    // 3. Create default project
    const projectId = uuidv4();
    await db('projects').insert({
      id: projectId,
      org_id: orgId,
      name: 'Default Project',
      slug: 'default-project',
      description: 'Default project for job scheduling',
    }).onConflict(['org_id', 'slug']).ignore();

    // Add admin as project owner
    await db('project_members').insert({
      project_id: projectId,
      user_id: adminId,
      role: 'owner',
    }).onConflict(['project_id', 'user_id']).ignore();

    // 4. Create default retry policies
    const policies = [
      { name: 'Fixed 5s', strategy: 'fixed', max_retries: 3, base_delay_ms: 5000, multiplier: 1, max_delay_ms: 5000, jitter_enabled: false },
      { name: 'Linear Backoff', strategy: 'linear', max_retries: 5, base_delay_ms: 2000, multiplier: 1, max_delay_ms: 60000, jitter_enabled: true },
      { name: 'Exponential Backoff', strategy: 'exponential', max_retries: 5, base_delay_ms: 1000, multiplier: 2, max_delay_ms: 300000, jitter_enabled: true },
    ];

    for (const policy of policies) {
      await db('retry_policies').insert({ id: uuidv4(), ...policy }).onConflict().ignore();
    }

    // 5. Get the exponential policy id for default queues
    const expPolicy = await db('retry_policies').where({ name: 'Exponential Backoff' }).first();

    // 6. Create sample queues
    const queues = [
      { name: 'Email Notifications', slug: 'email-notifications', priority: 7, concurrency_limit: 10 },
      { name: 'Data Processing', slug: 'data-processing', priority: 5, concurrency_limit: 5 },
      { name: 'Report Generation', slug: 'report-generation', priority: 3, concurrency_limit: 3 },
      { name: 'Webhooks', slug: 'webhooks', priority: 8, concurrency_limit: 20 },
    ];

    for (const q of queues) {
      await db('queues').insert({
        id: uuidv4(),
        project_id: projectId,
        retry_policy_id: expPolicy?.id || null,
        ...q,
      }).onConflict(['project_id', 'slug']).ignore();
    }

    console.log('✅ Seeding complete!');
    console.log('   📧 Admin: admin@chronoq.dev / admin123');
  } catch (err) {
    console.error('❌ Seeding failed:', err.message);
    process.exit(1);
  } finally {
    await db.destroy();
  }
}

seed();
