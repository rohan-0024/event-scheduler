// ============================================
// ChronoQ — Migration Runner
// ============================================

import db from '../config/database.js';

async function migrate() {
  try {
    console.log('🔄 Running migrations...');
    const [batch, migrations] = await db.migrate.latest();

    if (migrations.length === 0) {
      console.log('✅ Database already up to date.');
    } else {
      console.log(`✅ Ran ${migrations.length} migration(s) in batch ${batch}:`);
      migrations.forEach((m) => console.log(`   → ${m}`));
    }
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    process.exit(1);
  } finally {
    await db.destroy();
  }
}

migrate();
