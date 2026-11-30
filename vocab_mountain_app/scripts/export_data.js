#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportData } from '../apps/server/src/backup.js';
import db from '../apps/server/src/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Default output locations:
// 1. In vocab_mountain_app/data/vocab_mountain_backup.json
// 2. In project root vocab_mountain_backup.json
const ROOT_DIR = path.resolve(__dirname, '../../');
const DATA_DIR = path.resolve(__dirname, '../data');

const customArg = process.argv[2];
const outputPath = customArg 
  ? path.resolve(process.cwd(), customArg)
  : path.join(DATA_DIR, 'vocab_mountain_backup.json');

const rootBackupPath = path.join(ROOT_DIR, 'vocab_mountain_backup.json');

async function main() {
  console.log('=================================================');
  console.log('🏔️  Vocab Mountain - Database Exporter');
  console.log('=================================================');

  try {
    const data = await exportData();
    const jsonString = JSON.stringify(data, null, 2);

    // Ensure target directory exists
    const dir = path.dirname(outputPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(outputPath, jsonString, 'utf-8');
    console.log(`✅ Data exported to: ${outputPath}`);

    // If writing to default data directory, also write a root copy for easy transfer
    if (!customArg) {
      try {
        fs.writeFileSync(rootBackupPath, jsonString, 'utf-8');
        console.log(`✅ Root copy created: ${rootBackupPath}`);
      } catch (e) {
        // Ignore if permission issue
      }
    }

    const fileSizeKb = (Buffer.byteLength(jsonString) / 1024).toFixed(1);

    console.log('\n📊 Export Summary:');
    console.log(`  • Database Source: ${data.sourceEngine}`);
    console.log(`  • Current Day:     Day ${data.summary.currentDay}`);
    console.log(`  • Word Notes:      ${data.summary.totalNotes} words`);
    console.log(`  • Review Records:  ${data.summary.totalReviews} entries`);
    console.log(`  • Backup Size:     ${fileSizeKb} KB`);
    console.log('\n💡 To restore this on another laptop:');
    console.log('   1. Copy vocab_mountain_backup.json to the other laptop.');
    console.log('   2. Run: ./import_data.sh (or: npm run db:import)');
    console.log('=================================================\n');
  } catch (err) {
    console.error('❌ Export failed:', err.message);
    process.exit(1);
  } finally {
    await db.close();
  }
}

main();
