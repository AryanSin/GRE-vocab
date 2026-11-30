import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import db from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SQLITE_DB_PATH = path.resolve(__dirname, '../../../data/vocab_mountain.db');
const INITIAL_NOTES_CSV = path.resolve(__dirname, '../../../data/initial_notes.csv');

/**
 * Export all user progress, notes, reviews, and settings from the database.
 * @returns {Promise<Object>} The portable backup payload.
 */
export async function exportData() {
  await db.ensureInit();

  // 1. Fetch user settings
  const settingsRow = await db.get(`
    SELECT current_day, filter_show, filter_order, close_def_on_nav, center_def, show_prev_color, auto_advance
    FROM user_settings
    WHERE id = 1
  `);

  const settings = settingsRow ? {
    current_day: Number(settingsRow.current_day) || 34,
    filter_show: settingsRow.filter_show || 'all',
    filter_order: settingsRow.filter_order || 'default',
    close_def_on_nav: Boolean(settingsRow.close_def_on_nav),
    center_def: Boolean(settingsRow.center_def),
    show_prev_color: Boolean(settingsRow.show_prev_color),
    auto_advance: Boolean(settingsRow.auto_advance),
  } : {
    current_day: 34,
    filter_show: 'all',
    filter_order: 'default',
    close_def_on_nav: false,
    center_def: true,
    show_prev_color: true,
    auto_advance: true,
  };

  // 2. Fetch words with non-empty notes
  const notesRows = await db.query(`
    SELECT slug, title, group_number as "groupNumber", notes
    FROM words
    WHERE notes IS NOT NULL AND TRIM(notes) != ''
    ORDER BY group_number, order_index
  `);

  const notes = notesRows.map(n => ({
    slug: n.slug,
    title: n.title,
    groupNumber: n.groupNumber,
    notes: n.notes,
  }));

  // 3. Fetch all reviews with word slug and title for universal portability
  const reviewRows = await db.query(`
    SELECT 
      w.slug as "wordSlug", 
      w.title as "wordTitle", 
      w.group_number as "groupNumber", 
      r.day_number as "dayNumber", 
      r.status, 
      r.bookmarked, 
      r.review_count as "reviewCount", 
      r.updated_at as "updatedAt"
    FROM word_reviews r
    JOIN words w ON r.word_id = w.id
    ORDER BY r.day_number, w.group_number, w.order_index
  `);

  const reviews = reviewRows.map(r => ({
    wordSlug: r.wordSlug,
    wordTitle: r.wordTitle,
    groupNumber: r.groupNumber,
    dayNumber: Number(r.dayNumber),
    status: r.status,
    bookmarked: Boolean(r.bookmarked),
    reviewCount: Number(r.reviewCount || 0),
    updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString(),
  }));

  return {
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    sourceEngine: db.mode,
    summary: {
      totalNotes: notes.length,
      totalReviews: reviews.length,
      currentDay: settings.current_day,
    },
    settings,
    notes,
    reviews,
  };
}

/**
 * Import and restore backup data into the active database (and mirror to SQLite).
 * @param {Object} data The backup payload.
 * @returns {Promise<Object>} Statistics on restored records.
 */
export async function importData(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid backup data format: expected an object.');
  }

  await db.ensureInit();

  // Load all words to map slug/title -> ID
  const allWords = await db.query('SELECT id, slug, title FROM words');
  const wordMap = new Map();
  for (const w of allWords) {
    wordMap.set(w.slug.toLowerCase(), w.id);
    wordMap.set(w.title.toLowerCase(), w.id);
  }

  let restoredNotesCount = 0;
  let restoredReviewsCount = 0;
  let restoredSettings = false;

  // 1. Restore User Settings
  if (data.settings) {
    const s = data.settings;
    await db.run(`
      UPDATE user_settings
      SET current_day = COALESCE(?, current_day),
          filter_show = COALESCE(?, filter_show),
          filter_order = COALESCE(?, filter_order),
          close_def_on_nav = COALESCE(?, close_def_on_nav),
          center_def = COALESCE(?, center_def),
          show_prev_color = COALESCE(?, show_prev_color),
          auto_advance = COALESCE(?, auto_advance),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = 1
    `, [
      s.current_day !== undefined ? s.current_day : null,
      s.filter_show !== undefined ? s.filter_show : null,
      s.filter_order !== undefined ? s.filter_order : null,
      s.close_def_on_nav !== undefined ? (s.close_def_on_nav ? 1 : 0) : null,
      s.center_def !== undefined ? (s.center_def ? 1 : 0) : null,
      s.show_prev_color !== undefined ? (s.show_prev_color ? 1 : 0) : null,
      s.auto_advance !== undefined ? (s.auto_advance ? 1 : 0) : null,
    ]);
    restoredSettings = true;
  }

  // 2. Restore Notes
  if (Array.isArray(data.notes)) {
    for (const item of data.notes) {
      const note = typeof item.notes === 'string' ? item.notes.trim() : '';
      if (!note) continue;

      const slug = item.slug ? item.slug.toLowerCase() : '';
      const title = item.title ? item.title.toLowerCase() : '';
      const wordId = wordMap.get(slug) || wordMap.get(title);

      if (wordId) {
        await db.run('UPDATE words SET notes = ? WHERE id = ?', [note, wordId]);
        restoredNotesCount++;
      }
    }
  }

  // 3. Restore Word Reviews (upsert by word_id + day_number)
  if (Array.isArray(data.reviews)) {
    for (const r of data.reviews) {
      const slug = r.wordSlug ? r.wordSlug.toLowerCase() : '';
      const title = r.wordTitle ? r.wordTitle.toLowerCase() : '';
      const wordId = wordMap.get(slug) || wordMap.get(title);

      if (!wordId || !r.dayNumber || !r.status) continue;

      const status = ['G', 'R', 'W'].includes(r.status) ? r.status : 'W';
      const bookmarked = Boolean(r.bookmarked);
      const reviewCount = Number(r.reviewCount || 1);
      const updatedAt = r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString();

      await db.run(`
        INSERT INTO word_reviews (word_id, day_number, status, bookmarked, review_count, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (word_id, day_number) DO UPDATE
        SET status = EXCLUDED.status,
            bookmarked = EXCLUDED.bookmarked,
            review_count = EXCLUDED.review_count,
            updated_at = EXCLUDED.updated_at
      `, [wordId, r.dayNumber, status, bookmarked, reviewCount, updatedAt]);

      restoredReviewsCount++;
    }
  }

  // 4. If primary engine is PostgreSQL, mirror data to SQLite for zero-config fallback
  if (db.mode === 'postgres' && fs.existsSync(SQLITE_DB_PATH)) {
    try {
      syncToSqlite(data);
    } catch (err) {
      console.warn('⚠️ Warning: Could not mirror imported data to SQLite:', err.message);
    }
  }

  // 5. Update initial_notes.csv so any fresh re-seeding includes the latest notes
  try {
    updateInitialNotesCsv();
  } catch (err) {
    console.warn('⚠️ Warning: Could not sync initial_notes.csv:', err.message);
  }

  return {
    success: true,
    engine: db.mode,
    restoredSettings,
    restoredNotesCount,
    restoredReviewsCount,
  };
}

/**
 * Helper to mirror data into the local SQLite database file.
 */
function syncToSqlite(data) {
  const sqlite = new DatabaseSync(SQLITE_DB_PATH);

  // Settings
  if (data.settings) {
    const s = data.settings;
    sqlite.prepare(`
      UPDATE user_settings
      SET current_day = COALESCE(?, current_day),
          filter_show = COALESCE(?, filter_show),
          filter_order = COALESCE(?, filter_order),
          close_def_on_nav = COALESCE(?, close_def_on_nav),
          center_def = COALESCE(?, center_def),
          show_prev_color = COALESCE(?, show_prev_color),
          auto_advance = COALESCE(?, auto_advance),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = 1
    `).run(
      s.current_day !== undefined ? s.current_day : null,
      s.filter_show !== undefined ? s.filter_show : null,
      s.filter_order !== undefined ? s.filter_order : null,
      s.close_def_on_nav !== undefined ? (s.close_def_on_nav ? 1 : 0) : null,
      s.center_def !== undefined ? (s.center_def ? 1 : 0) : null,
      s.show_prev_color !== undefined ? (s.show_prev_color ? 1 : 0) : null,
      s.auto_advance !== undefined ? (s.auto_advance ? 1 : 0) : null
    );
  }

  // Notes
  if (Array.isArray(data.notes)) {
    for (const item of data.notes) {
      if (!item.notes || !item.notes.trim()) continue;
      sqlite.prepare(`
        UPDATE words SET notes = ? 
        WHERE LOWER(slug) = ? OR LOWER(title) = ?
      `).run(
        item.notes.trim(),
        (item.slug || '').toLowerCase(),
        (item.title || '').toLowerCase()
      );
    }
  }

  // Reviews
  if (Array.isArray(data.reviews)) {
    const words = sqlite.prepare('SELECT id, slug, title FROM words').all();
    const map = new Map();
    for (const w of words) {
      map.set(w.slug.toLowerCase(), w.id);
      map.set(w.title.toLowerCase(), w.id);
    }

    const stmt = sqlite.prepare(`
      INSERT INTO word_reviews (word_id, day_number, status, bookmarked, review_count, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (word_id, day_number) DO UPDATE
      SET status = EXCLUDED.status,
          bookmarked = EXCLUDED.bookmarked,
          review_count = EXCLUDED.review_count,
          updated_at = EXCLUDED.updated_at
    `);

    for (const r of data.reviews) {
      const slug = (r.wordSlug || '').toLowerCase();
      const title = (r.wordTitle || '').toLowerCase();
      const wordId = map.get(slug) || map.get(title);
      if (!wordId || !r.dayNumber || !r.status) continue;

      const status = ['G', 'R', 'W'].includes(r.status) ? r.status : 'W';
      const bookmarked = r.bookmarked ? 1 : 0;
      const count = Number(r.reviewCount || 1);
      const updated = r.updatedAt ? r.updatedAt.replace('T', ' ').replace('Z', '') : null;

      stmt.run(wordId, r.dayNumber, status, bookmarked, count, updated);
    }
  }
}

/**
 * Helper to sync initial_notes.csv with all active notes.
 */
async function updateInitialNotesCsv() {
  const wordsWithNotes = await db.query(`
    SELECT title, notes 
    FROM words 
    WHERE notes IS NOT NULL AND TRIM(notes) != ''
    ORDER BY group_number, order_index
  `);

  if (!wordsWithNotes || wordsWithNotes.length === 0) return;

  const lines = ['"Name","Notes"'];
  for (const w of wordsWithNotes) {
    const escaped = w.notes.replace(/"/g, '""');
    lines.push(`"${w.title}","${escaped}"`);
  }

  fs.writeFileSync(INITIAL_NOTES_CSV, lines.join('\n') + '\n', 'utf-8');
}
