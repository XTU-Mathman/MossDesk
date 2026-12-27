import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { initDatabase } from '../server/db.js';
import { isSecretEncrypted, migratePlaintextSecrets, registerSecretBackend } from '../server/secrets.js';

test('legacy v1.0 SQLite migration preserves data, adds new tables/columns, stays idempotent & encrypts plaintext keys', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mossdesk-migration-'));
  const dbPath = path.join(tmpDir, 'mossdesk.db');
  const prevDataDir = process.env.MOSSDESK_DATA_DIR;
  process.env.MOSSDESK_DATA_DIR = tmpDir;

  try {
    // 1. Seed a legacy v0.x / v1.0 schema missing newer columns (deleted_at, tags_json, etc.) and tables
    const legacy = new DatabaseSync(dbPath);
    legacy.exec(`
      CREATE TABLE files (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        original_name TEXT NOT NULL,
        stored_name TEXT NOT NULL,
        rel_path TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'document',
        module TEXT NOT NULL DEFAULT '科研',
        mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
        size_bytes INTEGER NOT NULL DEFAULT 0,
        extracted_text TEXT DEFAULT '',
        ai_summary TEXT DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE TABLE tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        module TEXT NOT NULL DEFAULT 'temp',
        priority TEXT NOT NULL DEFAULT 'P1',
        due_date TEXT NOT NULL,
        done INTEGER NOT NULL DEFAULT 0,
        done_at TEXT,
        file_id INTEGER,
        notes TEXT DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE TABLE goals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        module TEXT UNIQUE NOT NULL,
        module_name TEXT NOT NULL,
        icon TEXT NOT NULL,
        week_goal TEXT NOT NULL,
        week_pct INTEGER NOT NULL DEFAULT 0,
        stage_goal TEXT NOT NULL,
        stage_pct INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE reading (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        author TEXT DEFAULT '',
        progress INTEGER NOT NULL DEFAULT 0,
        minutes INTEGER NOT NULL DEFAULT 0,
        excerpts INTEGER NOT NULL DEFAULT 0,
        file_id INTEGER,
        notes TEXT DEFAULT '',
        updated_at TEXT NOT NULL
      );
      CREATE TABLE courses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        instructor TEXT DEFAULT '',
        platform TEXT NOT NULL DEFAULT '本地视频',
        category TEXT NOT NULL DEFAULT '计算机与AI',
        source_type TEXT NOT NULL DEFAULT 'local',
        source_url TEXT DEFAULT '',
        bvid TEXT DEFAULT '',
        file_id INTEGER,
        cover_color TEXT NOT NULL DEFAULT 'matcha',
        cover_image TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'learning',
        progress INTEGER NOT NULL DEFAULT 0,
        total_minutes INTEGER NOT NULL DEFAULT 0,
        last_position_sec INTEGER NOT NULL DEFAULT 0,
        current_episode INTEGER NOT NULL DEFAULT 1,
        total_episodes INTEGER NOT NULL DEFAULT 1,
        notes TEXT DEFAULT '',
        is_pinned INTEGER NOT NULL DEFAULT 0,
        last_watched_at TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        folder TEXT NOT NULL DEFAULT '科研笔记',
        title TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        rel_path TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    const now = '2026-01-01T00:00:00.000Z';
    legacy.prepare("INSERT INTO files (original_name, stored_name, rel_path, created_at) VALUES (?, ?, ?, ?)").run('legacy_paper.pdf', 'legacy.pdf', 'files/legacy.pdf', now);
    legacy.prepare("INSERT INTO tasks (title, module, priority, due_date, done, created_at) VALUES (?, ?, ?, ?, 0, ?)").run('遗留测试任务', 'study', 'P0', '2026-01-01', now);
    legacy.prepare("INSERT INTO reading (title, author, progress, updated_at) VALUES (?, ?, 42, ?)").run('老版藏书', '张三', now);
    legacy.prepare("INSERT INTO notes (folder, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run('旧笔记', '历史笔记', '内容完整保留', now, now);
    legacy.prepare("INSERT INTO settings (key, value) VALUES ('ai_api_key', 'sk-legacy-plaintext-9999')").run();
    legacy.close();

    // 2. Run modern initDatabase() + secret migration
    const { db } = initDatabase();
    registerSecretBackend({
      label: 'migration-mock',
      isAvailable: () => true,
      encrypt: (p) => Buffer.from(`M:${p}`, 'utf8').toString('base64'),
      decrypt: (b) => Buffer.from(b, 'base64').toString('utf8').replace(/^M:/, ''),
    });
    const migrated = migratePlaintextSecrets(db);
    assert.equal(migrated, 1, 'Legacy plaintext ai_api_key should be migrated once');

    // Assert zero data loss
    assert.equal(db.prepare('SELECT original_name FROM files WHERE id = 1').get().original_name, 'legacy_paper.pdf');
    assert.equal(db.prepare('SELECT title FROM tasks WHERE id = 1').get().title, '遗留测试任务');
    assert.equal(db.prepare('SELECT title FROM reading WHERE id = 1').get().title, '老版藏书');
    assert.equal(db.prepare('SELECT content FROM notes WHERE id = 1').get().content, '内容完整保留');

    // Assert new columns & tables exist
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
    for (const reqTable of ['timetable_entries', 'file_annotations', 'literature_items', 'smart_mistakes', 'trash_items', 'rag_embeddings']) {
      assert.ok(tables.has(reqTable), `Expected migrated table "${reqTable}" to exist`);
    }
    const fileCols = new Set(db.prepare('PRAGMA table_info(files)').all().map((c) => c.name));
    assert.ok(fileCols.has('deleted_at'), 'files.deleted_at should be added by migration');
    assert.ok(fileCols.has('tags_json'), 'files.tags_json should be added by migration');

    const storedKey = db.prepare("SELECT value FROM settings WHERE key = 'ai_api_key'").get().value;
    assert.ok(isSecretEncrypted(storedKey), 'ai_api_key must be encrypted after migration');
    assert.ok(!String(storedKey).includes('sk-legacy-plaintext-9999'));
    const countAfterFirst = db.prepare('SELECT COUNT(*) AS c FROM tasks').get().c;
    db.close();

    // 3. Re-run initDatabase() to verify strict idempotency
    const second = initDatabase();
    assert.equal(second.db.prepare('SELECT COUNT(*) AS c FROM tasks').get().c, countAfterFirst);
    assert.equal(migratePlaintextSecrets(second.db), 0, 'Second migration run must migrate 0 rows');
    second.db.close();
  } finally {
    registerSecretBackend(null);
    if (prevDataDir === undefined) delete process.env.MOSSDESK_DATA_DIR;
    else process.env.MOSSDESK_DATA_DIR = prevDataDir;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore Windows handle release */ }
  }
});
