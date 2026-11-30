import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_FILE = path.resolve(__dirname, '../../../data/mountain.json');

export async function seedDatabase(force = false) {
  await db.ensureInit();

  const wordCount = await db.get('SELECT COUNT(*) as count FROM words');
  if (wordCount && Number(wordCount.count) > 0 && !force) {
    console.log(`Database already seeded with ${wordCount.count} words. Skipping.`);
    return;
  }

  if (!fs.existsSync(DATA_FILE)) {
    console.error(`Data file not found at: ${DATA_FILE}`);
    return;
  }

  console.log(`Seeding database from ${DATA_FILE}...`);
  const rawData = fs.readFileSync(DATA_FILE, 'utf-8');
  const groupsData = JSON.parse(rawData);

  // Clear existing if force
  if (force) {
    await db.exec(`
      DELETE FROM word_reviews; 
      DELETE FROM words; 
      DELETE FROM groups;
    `);
  }

  let totalWordsInserted = 0;

  for (let gIdx = 0; gIdx < groupsData.length; gIdx++) {
    const group = groupsData[gIdx];
    const groupNum = gIdx + 1;
    const title = group.title || `Group ${groupNum}`;
    const slug = group.slug || `group-${groupNum}`;

    // Extract test URL if present
    let testUrl = null;
    if (group.description) {
      const match = group.description.match(/href="([^"]+)"/);
      if (match) testUrl = match[1];
    }

    let groupId;
    if (db.isPostgres) {
      const groupRows = await db.query(
        'INSERT INTO groups (group_number, title, slug, test_url) VALUES (?, ?, ?, ?) RETURNING id',
        [groupNum, title, slug, testUrl]
      );
      groupId = groupRows[0].id;
    } else {
      const groupResult = await db.run(
        'INSERT INTO groups (group_number, title, slug, test_url) VALUES (?, ?, ?, ?)',
        [groupNum, title, slug, testUrl]
      );
      groupId = Number(groupResult.lastInsertRowid);
    }

    const contents = group.mountain_contents || [];
    for (let wIdx = 0; wIdx < contents.length; wIdx++) {
      const item = contents[wIdx];
      const wordTitle = item.title || item.slug;
      const wordSlug = item.slug || wordTitle.toLowerCase().replace(/[^a-z0-9]/g, '-');
      const pronUrl = item.pronunciation || null;
      const tooltip = item.tooltip || null;
      const descHtml = item.description || `<p><strong>${wordTitle}</strong></p>`;
      const orderIdx = wIdx + 1;

      await db.run(
        `INSERT INTO words (group_id, group_number, title, slug, pronunciation_url, tooltip, description_html, order_index)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [groupId, groupNum, wordTitle, wordSlug, pronUrl, tooltip, descHtml, orderIdx]
      );
      totalWordsInserted++;
    }
  }

  console.log(`Successfully seeded ${groupsData.length} groups and ${totalWordsInserted} words.`);
  await seedNotesFromCsv();
}

function parseCsvRecords(text) {
  const rows = [];
  let row = [];
  let inQuotes = false;
  let field = '';

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (c === '"') {
        if (next === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else {
      if (c === '"') {
        inQuotes = true;
      } else if (c === ',') {
        row.push(field);
        field = '';
      } else if (c === '\r') {
        if (next === '\n') i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else if (c === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += c;
      }
    }
  }
  if (field || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export async function seedNotesFromCsv() {
  await db.ensureInit();

  const NOTES_FILE = path.resolve(__dirname, '../../../data/initial_notes.csv');
  if (!fs.existsSync(NOTES_FILE)) {
    console.log('Notes CSV file not found at:', NOTES_FILE);
    return;
  }

  const content = fs.readFileSync(NOTES_FILE, 'utf-8');
  const rows = parseCsvRecords(content);
  if (rows.length <= 1) return;

  let updatedCount = 0;
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length < 2) continue;

    const name = r[0].trim().toLowerCase();
    const note = r[1].trim();

    if (note && name) {
      // Only set initial note if empty, never overwrite user changes on restart
      const res = await db.run(`
        UPDATE words 
        SET notes = ? 
        WHERE (LOWER(title) = ? OR LOWER(slug) = ?)
          AND (notes IS NULL OR TRIM(notes) = '')
      `, [note, name, name]);

      if (res && res.changes > 0) {
        updatedCount++;
      }
    }
  }

  if (updatedCount > 0) {
    console.log(`Successfully imported notes for ${updatedCount} words from initial_notes.csv.`);
  }
}

// Run if called directly
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await seedDatabase(true);
  await db.close();
}
