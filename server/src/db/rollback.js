// ============================================
// ChronoQ — Migration Rollback
// ============================================

import db from '../config/database.js';

async function rollback() {
  try {
    console.log('🔄 Rolling back last migration batch...');
    const [batch, migrations] = await db.migrate.rollback();

    if (migrations.length === 0) {
      console.log('✅ Nothing to roll back.');
    } else {
      console.log(`✅ Rolled back ${migrations.length} migration(s) from batch ${batch}:`);
      migrations.forEach((m) => console.log(`   ← ${m}`));
    }
  } catch (err) {
    console.error('❌ Rollback failed:', err.message);
    process.exit(1);
  } finally {
    await db.destroy();
  }
}

rollback();
