import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// DB path for SQLite fallback in data directory
const DATA_DIR = path.resolve(__dirname, '../../../data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
const DB_FILE = path.join(DATA_DIR, 'vocab_mountain.db');

export class Database {
  constructor(dbPath = DB_FILE) {
    this.dbPath = dbPath;
    this.mode = 'uninitialized'; // 'postgres' | 'sqlite'
    this.sqlite = null;
    this.pgPool = null;
    this.initPromise = null;
  }

  async init() {
    if (this.initPromise) return this.initPromise;
    this.initPromise = this._doInit();
    return this.initPromise;
  }

  async _doInit() {
    const postgresUrl = process.env.DATABASE_URL || 'postgresql://vocab_user:vocab_password@localhost:5432/vocab_mountain';

    // 1. Attempt connection to Dockerized PostgreSQL
    try {
      const pool = new pg.Pool({
        connectionString: postgresUrl,
        connectionTimeoutMillis: 3000,
      });

      const client = await pool.connect();
      client.release();

      this.pgPool = pool;
      this.mode = 'postgres';
      console.log(`🐘 Connected to Dockerized PostgreSQL: ${postgresUrl.replace(/:[^:@]+@/, ':****@')}`);
      await this.initPostgresSchema();
      return;
    } catch (err) {
      console.warn(`⚠️ PostgreSQL unavailable (${err.message}). Using persistent local SQLite database.`);
    }

    // 2. Fallback to native persistent SQLite
    this.mode = 'sqlite';
    this.sqlite = new DatabaseSync(this.dbPath);
    this.initSqliteSchema();
    console.log(`📁 Connected to local SQLite database: ${this.dbPath}`);
  }

  async ensureInit() {
    if (this.mode === 'uninitialized') {
      await this.init();
    }
  }

  get isPostgres() {
    return this.mode === 'postgres';
  }

  formatSqlForPostgres(sql) {
    let paramIndex = 0;
    return sql.replace(/\?/g, () => `$${++paramIndex}`);
  }

  async initPostgresSchema() {
    await this.pgPool.query(`
      CREATE TABLE IF NOT EXISTS groups (
        id SERIAL PRIMARY KEY,
        group_number INTEGER NOT NULL UNIQUE,
        title VARCHAR(255) NOT NULL,
        slug VARCHAR(255) NOT NULL,
        test_url TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS words (
        id SERIAL PRIMARY KEY,
        group_id INTEGER REFERENCES groups(id) ON DELETE CASCADE,
        group_number INTEGER NOT NULL,
        title VARCHAR(255) NOT NULL,
        slug VARCHAR(255) NOT NULL,
        pronunciation_url TEXT,
        tooltip TEXT,
        description_html TEXT NOT NULL,
        order_index INTEGER NOT NULL,
        notes TEXT DEFAULT '',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS word_reviews (
        id SERIAL PRIMARY KEY,
        word_id INTEGER REFERENCES words(id) ON DELETE CASCADE,
        day_number INTEGER NOT NULL,
        status VARCHAR(10) NOT NULL DEFAULT 'W',
        bookmarked BOOLEAN NOT NULL DEFAULT FALSE,
        review_count INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT unique_word_day UNIQUE (word_id, day_number)
      );

      CREATE TABLE IF NOT EXISTS user_settings (
        id SERIAL PRIMARY KEY,
        current_day INTEGER NOT NULL DEFAULT 34,
        filter_show VARCHAR(50) NOT NULL DEFAULT 'all',
        filter_order VARCHAR(50) NOT NULL DEFAULT 'default',
        close_def_on_nav BOOLEAN NOT NULL DEFAULT FALSE,
        center_def BOOLEAN NOT NULL DEFAULT TRUE,
        show_prev_color BOOLEAN NOT NULL DEFAULT TRUE,
        auto_advance BOOLEAN NOT NULL DEFAULT TRUE,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_words_group ON words(group_number);
      CREATE INDEX IF NOT EXISTS idx_reviews_word_day ON word_reviews(word_id, day_number);
      CREATE INDEX IF NOT EXISTS idx_reviews_day_status ON word_reviews(day_number, status);

      INSERT INTO user_settings (id, current_day, filter_show, filter_order, close_def_on_nav, center_def, show_prev_color, auto_advance)
      VALUES (1, 34, 'all', 'default', false, true, true, true)
      ON CONFLICT (id) DO NOTHING;
    `);

    // Ensure notes column exists
    try {
      await this.pgPool.query(`
        ALTER TABLE words ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT '';
      `);
    } catch (e) {
      // Ignore if already exists
    }
  }

  initSqliteSchema() {
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS groups (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        group_number INTEGER NOT NULL UNIQUE,
        title TEXT NOT NULL,
        slug TEXT NOT NULL,
        test_url TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS words (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        group_id INTEGER REFERENCES groups(id) ON DELETE CASCADE,
        group_number INTEGER NOT NULL,
        title TEXT NOT NULL,
        slug TEXT NOT NULL,
        pronunciation_url TEXT,
        tooltip TEXT,
        description_html TEXT NOT NULL,
        order_index INTEGER NOT NULL,
        notes TEXT DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS word_reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        word_id INTEGER NOT NULL REFERENCES words(id) ON DELETE CASCADE,
        day_number INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'W',
        bookmarked INTEGER NOT NULL DEFAULT 0,
        review_count INTEGER NOT NULL DEFAULT 0,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(word_id, day_number)
      );

      CREATE TABLE IF NOT EXISTS user_settings (
        id INTEGER PRIMARY KEY,
        current_day INTEGER NOT NULL DEFAULT 34,
        filter_show TEXT NOT NULL DEFAULT 'all',
        filter_order TEXT NOT NULL DEFAULT 'default',
        close_def_on_nav INTEGER NOT NULL DEFAULT 0,
        center_def INTEGER NOT NULL DEFAULT 1,
        show_prev_color INTEGER NOT NULL DEFAULT 1,
        auto_advance INTEGER NOT NULL DEFAULT 1,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE INDEX IF NOT EXISTS idx_words_group ON words(group_number);
      CREATE INDEX IF NOT EXISTS idx_reviews_word_day ON word_reviews(word_id, day_number);
      CREATE INDEX IF NOT EXISTS idx_reviews_day_status ON word_reviews(day_number, status);

      INSERT OR IGNORE INTO user_settings (id, current_day, filter_show, filter_order, close_def_on_nav, center_def, show_prev_color, auto_advance)
      VALUES (1, 34, 'all', 'default', 0, 1, 1, 1);
    `);

    try {
      const tableInfo = this.sqlite.prepare('PRAGMA table_info(words)').all();
      const hasNotes = tableInfo.some(col => col.name === 'notes');
      if (!hasNotes) {
        this.sqlite.exec("ALTER TABLE words ADD COLUMN notes TEXT DEFAULT ''");
      }
    } catch (e) {
      console.error('Error ensuring notes column:', e);
    }
  }

  formatSqliteParams(params) {
    if (!Array.isArray(params)) return params;
    return params.map(p => (typeof p === 'boolean' ? (p ? 1 : 0) : p));
  }

  async query(sql, params = []) {
    await this.ensureInit();
    if (this.mode === 'postgres') {
      const pgSql = this.formatSqlForPostgres(sql);
      const res = await this.pgPool.query(pgSql, params);
      return res.rows;
    } else {
      const sqliteParams = this.formatSqliteParams(params);
      const stmt = this.sqlite.prepare(sql);
      return stmt.all(...sqliteParams);
    }
  }

  async get(sql, params = []) {
    await this.ensureInit();
    if (this.mode === 'postgres') {
      const pgSql = this.formatSqlForPostgres(sql);
      const res = await this.pgPool.query(pgSql, params);
      return res.rows.length > 0 ? res.rows[0] : null;
    } else {
      const sqliteParams = this.formatSqliteParams(params);
      const stmt = this.sqlite.prepare(sql);
      const rows = stmt.all(...sqliteParams);
      return rows.length > 0 ? rows[0] : null;
    }
  }

  async run(sql, params = []) {
    await this.ensureInit();
    if (this.mode === 'postgres') {
      if (sql.includes('sqlite_sequence')) {
        return { changes: 0, lastInsertRowid: null };
      }
      const pgSql = this.formatSqlForPostgres(sql);
      const res = await this.pgPool.query(pgSql, params);
      return {
        changes: res.rowCount,
        lastInsertRowid: res.rows?.[0]?.id || null,
      };
    } else {
      const sqliteParams = this.formatSqliteParams(params);
      const stmt = this.sqlite.prepare(sql);
      return stmt.run(...sqliteParams);
    }
  }

  async exec(sql) {
    await this.ensureInit();
    if (this.mode === 'postgres') {
      if (sql.includes('sqlite_sequence')) {
        sql = sql.replace(/DELETE FROM sqlite_sequence[^;]*;/gi, '');
      }
      return await this.pgPool.query(sql);
    } else {
      return this.sqlite.exec(sql);
    }
  }

  async close() {
    if (this.pgPool) {
      await this.pgPool.end();
    }
  }
}

export const db = new Database();
export default db;
