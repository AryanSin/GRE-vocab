#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importData } from '../apps/server/src/backup.js';
import db from '../apps/server/src/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT_DIR = path.resolve(__dirname, '../../');
const DATA_DIR = path.resolve(__dirname, '../data');

// Search candidates for the backup file
const customArg = process.argv[2];
const candidates = customArg
  ? [path.resolve(process.cwd(), customArg)]
  : [
      path.join(ROOT_DIR, 'vocab_mountain_backup.json'),
      path.join(DATA_DIR, 'vocab_mountain_backup.json'),
      path.resolve(process.cwd(), 'vocab_mountain_backup.json'),
      path.resolve(process.cwd(), 'vocab_backup.json'),
    ];

let backupFilePath = null;
for (const p of candidates) {
  if (fs.existsSync(p)) {
    backupFilePath = p;
    break;
  }
}

async function main() {
  console.log('=================================================');
  console.log('🏔️  Vocab Mountain - Database Importer & Restorer');
  console.log('=================================================');

  if (!backupFilePath) {
    console.error('❌ Backup file not found!');
    console.error('Searched paths:');
    for (const c of candidates) console.error(`  - ${c}`);
    console.error('\nUsage: node scripts/import_data.js [path/to/vocab_mountain_backup.json]');
    process.exit(1);
  }

  console.log(`📁 Reading backup from: ${backupFilePath}`);

  try {
    const rawContent = fs.readFileSync(backupFilePath, 'utf-8');
    const data = JSON.parse(rawContent);

    console.log(`ℹ️ Backup Metadata:`);
    console.log(`  • Version:      ${data.version || '1.0.0'}`);
    console.log(`  • Exported At:  ${data.exportedAt || 'Unknown'}`);
    console.log(`  • Total Notes:  ${data.notes ? data.notes.length : 0}`);
    console.log(`  • Total Reviews:${data.reviews ? data.reviews.length : 0}`);
    console.log(`  • Target Day:   Day ${data.settings?.current_day || 34}`);

    console.log('\n⏳ Restoring into active database...');
    const result = await importData(data);

    console.log('\n🎉 Successfully restored data into database!');
    console.log(`  • Target Engine:    ${result.engine}`);
    console.log(`  • Notes Restored:   ${result.restoredNotesCount} words`);
    console.log(`  • Reviews Restored: ${result.restoredReviewsCount} entries`);
    console.log(`  • Settings:         ${result.restoredSettings ? 'Restored' : 'Skipped'}`);
    console.log('=================================================\n');
  } catch (err) {
    console.error('❌ Restore failed:', err.message);
    process.exit(1);
  } finally {
    await db.close();
  }
}

main();
