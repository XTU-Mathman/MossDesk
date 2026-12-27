import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureDataDirs, syncNoteToDisk } from './storage.js';
import { SEED_VOCAB } from './englishSeed.js';
import { SECRET_SETTING_KEYS, decryptSecret, encryptSecret } from './secrets.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '..');

export function getDataDir() {
  return process.env.MOSSDESK_DATA_DIR
    ? path.resolve(process.env.MOSSDESK_DATA_DIR)
    : path.join(PROJECT_ROOT, 'data');
}

export function getTodayStr(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getWeekBounds(refDateStr = getTodayStr()) {
  const [y, m, d] = refDateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const jsDay = date.getDay(); // 0=Sun..6=Sat
  const diffToMon = jsDay === 0 ? -6 : 1 - jsDay;
  const mon = new Date(date);
  mon.setDate(date.getDate() + diffToMon);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);

  const fmt = (dt) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;

  return { start: fmt(mon), end: fmt(sun) };
}

export function initDatabase() {
  const dataDir = getDataDir();
  ensureDataDirs(dataDir);

  const dbPath = path.join(dataDir, 'mossdesk.db');
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA temp_store = MEMORY;
    PRAGMA cache_size = -16000;
    PRAGMA mmap_size = 67108864;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS files (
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

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      module TEXT NOT NULL DEFAULT 'temp',
      priority TEXT NOT NULL DEFAULT 'P1',
      due_date TEXT NOT NULL,
      done INTEGER NOT NULL DEFAULT 0,
      done_at TEXT,
      file_id INTEGER REFERENCES files(id) ON DELETE SET NULL,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS goals (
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

    CREATE TABLE IF NOT EXISTS reading (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      author TEXT DEFAULT '',
      progress INTEGER NOT NULL DEFAULT 0,
      minutes INTEGER NOT NULL DEFAULT 0,
      excerpts INTEGER NOT NULL DEFAULT 0,
      file_id INTEGER REFERENCES files(id) ON DELETE SET NULL,
      notes TEXT DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      folder TEXT NOT NULL DEFAULT '科研笔记',
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      rel_path TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      week_label TEXT NOT NULL,
      model TEXT NOT NULL,
      highlight TEXT NOT NULL,
      issue TEXT NOT NULL,
      advice TEXT NOT NULL,
      is_ai INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS daily_news (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      news_date TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT DEFAULT '',
      source TEXT NOT NULL,
      url TEXT NOT NULL,
      published_at TEXT DEFAULT '',
      ai_curated INTEGER NOT NULL DEFAULT 0,
      rank_order INTEGER NOT NULL DEFAULT 0,
      fetched_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_daily_news_date_cat ON daily_news(news_date, category);

    CREATE TABLE IF NOT EXISTS book_bookmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL REFERENCES reading(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      heading_title TEXT DEFAULT '',
      excerpt TEXT DEFAULT '',
      scroll_ratio REAL NOT NULL DEFAULT 0,
      progress INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS book_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL REFERENCES reading(id) ON DELETE CASCADE,
      quote TEXT DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT 'green',
      heading_title TEXT DEFAULT '',
      scroll_ratio REAL NOT NULL DEFAULT 0,
      progress INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_book_bookmarks_book ON book_bookmarks(book_id);
    CREATE INDEX IF NOT EXISTS idx_book_notes_book ON book_notes(book_id);

    CREATE TABLE IF NOT EXISTS book_ai_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL REFERENCES reading(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      quote TEXT DEFAULT '',
      progress INTEGER NOT NULL DEFAULT 0,
      model TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_book_ai_messages_book ON book_ai_messages(book_id);

    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      instructor TEXT DEFAULT '',
      platform TEXT NOT NULL DEFAULT '本地视频',
      category TEXT NOT NULL DEFAULT '计算机与AI',
      source_type TEXT NOT NULL DEFAULT 'local',
      source_url TEXT DEFAULT '',
      bvid TEXT DEFAULT '',
      file_id INTEGER REFERENCES files(id) ON DELETE SET NULL,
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

    CREATE TABLE IF NOT EXISTS course_episodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      ep_index INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'local',
      source_url TEXT DEFAULT '',
      file_id INTEGER REFERENCES files(id) ON DELETE SET NULL,
      duration_sec INTEGER NOT NULL DEFAULT 0,
      last_position_sec INTEGER NOT NULL DEFAULT 0,
      done INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS course_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      episode_id INTEGER DEFAULT 0,
      ep_index INTEGER NOT NULL DEFAULT 1,
      timestamp_sec INTEGER NOT NULL DEFAULT 0,
      timestamp_label TEXT DEFAULT '00:00',
      content TEXT NOT NULL,
      tag TEXT DEFAULT '#重点',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS course_subtitles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      ep_index INTEGER NOT NULL DEFAULT 1,
      lang TEXT DEFAULT 'zh',
      cues_json TEXT NOT NULL DEFAULT '[]',
      raw_text TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS course_mistakes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      ep_index INTEGER NOT NULL DEFAULT 1,
      question TEXT NOT NULL,
      options_json TEXT DEFAULT '[]',
      answer TEXT DEFAULT '',
      user_answer TEXT DEFAULT '',
      explanation TEXT DEFAULT '',
      mastered INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS course_ai_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      image_data TEXT DEFAULT '',
      ep_index INTEGER NOT NULL DEFAULT 1,
      timestamp_label TEXT DEFAULT '',
      model TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS course_study_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      study_date TEXT NOT NULL,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      minutes INTEGER NOT NULL DEFAULT 0,
      UNIQUE(study_date, course_id)
    );

    CREATE TABLE IF NOT EXISTS english_vocab (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      word TEXT NOT NULL UNIQUE,
      phonetic TEXT DEFAULT '',
      pos TEXT DEFAULT '',
      meaning TEXT NOT NULL,
      exam TEXT NOT NULL DEFAULT 'IELTS',
      topic TEXT DEFAULT '核心高频',
      example TEXT DEFAULT '',
      example_cn TEXT DEFAULT '',
      synonyms TEXT DEFAULT '',
      mnemonic TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'new',
      reps INTEGER NOT NULL DEFAULT 0,
      interval_days INTEGER NOT NULL DEFAULT 0,
      ease_factor REAL NOT NULL DEFAULT 2.5,
      next_review_date TEXT NOT NULL DEFAULT '',
      lapses INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS english_essays (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL DEFAULT 'writing',
      exam TEXT NOT NULL DEFAULT 'IELTS Task 2',
      prompt_title TEXT NOT NULL,
      prompt_text TEXT DEFAULT '',
      user_text TEXT NOT NULL,
      word_count INTEGER NOT NULL DEFAULT 0,
      score_label TEXT DEFAULT '',
      feedback_md TEXT DEFAULT '',
      model TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS english_corpus (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      text TEXT NOT NULL,
      source TEXT DEFAULT '',
      tag TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS english_study_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      study_date TEXT NOT NULL UNIQUE,
      words_reviewed INTEGER NOT NULL DEFAULT 0,
      minutes INTEGER NOT NULL DEFAULT 0,
      listening_done INTEGER NOT NULL DEFAULT 0,
      writing_done INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS file_folders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      icon TEXT DEFAULT '📁',
      color TEXT DEFAULT '#5e8b49',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS task_sets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      module TEXT NOT NULL,
      name TEXT NOT NULL,
      icon TEXT DEFAULT '📁',
      color TEXT DEFAULT '#5e8b49',
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS task_set_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      module TEXT NOT NULL,
      name TEXT NOT NULL,
      icon TEXT DEFAULT '📁',
      color TEXT DEFAULT '#5e8b49',
      tasks_json TEXT DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS goal_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      week_label TEXT NOT NULL,
      week_start TEXT NOT NULL,
      week_end TEXT NOT NULL,
      goals_json TEXT DEFAULT '[]',
      completed_tasks_json TEXT DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS focus_collections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '📁',
      color TEXT NOT NULL DEFAULT '#5e8b49',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS timetable_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      teacher TEXT DEFAULT '',
      location TEXT DEFAULT '',
      day_of_week INTEGER NOT NULL DEFAULT 1,
      start_period INTEGER NOT NULL DEFAULT 1,
      end_period INTEGER NOT NULL DEFAULT 2,
      start_week INTEGER NOT NULL DEFAULT 1,
      end_week INTEGER NOT NULL DEFAULT 16,
      week_type TEXT NOT NULL DEFAULT 'all',
      color TEXT DEFAULT '#5e8b49',
      kind TEXT NOT NULL DEFAULT 'course',
      exam_date TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS automation_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      trigger_type TEXT NOT NULL DEFAULT 'daily',
      trigger_time TEXT NOT NULL DEFAULT '21:00',
      trigger_day TEXT DEFAULT '',
      action_type TEXT NOT NULL DEFAULT 'notify',
      action_config_json TEXT NOT NULL DEFAULT '{}',
      enabled INTEGER NOT NULL DEFAULT 1,
      last_run_at TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS automation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rule_id INTEGER DEFAULT 0,
      rule_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ok',
      summary TEXT DEFAULT '',
      ran_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS focus_todos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      collection_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      tag TEXT NOT NULL DEFAULT '学习',
      duration_min INTEGER NOT NULL DEFAULT 25,
      mode TEXT NOT NULL DEFAULT 'countdown',
      target_count INTEGER NOT NULL DEFAULT 1,
      completed_count INTEGER NOT NULL DEFAULT 0,
      total_minutes INTEGER NOT NULL DEFAULT 0,
      is_habit INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS focus_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      todo_id INTEGER DEFAULT 0,
      title TEXT NOT NULL,
      tag TEXT NOT NULL DEFAULT '学习',
      mode TEXT NOT NULL DEFAULT 'countdown',
      started_at TEXT NOT NULL,
      ended_at TEXT NOT NULL,
      duration_min INTEGER NOT NULL DEFAULT 0,
      note TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'done',
      focus_date TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS file_ai_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS file_annotations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
      page_num INTEGER NOT NULL DEFAULT 1,
      color TEXT NOT NULL DEFAULT 'amber',
      quote TEXT DEFAULT '',
      note TEXT DEFAULT '',
      rects_json TEXT DEFAULT '[]',
      image_data TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_file_annotations_file ON file_annotations(file_id);

    CREATE TABLE IF NOT EXISTS literature_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      doi TEXT DEFAULT '',
      arxiv_id TEXT DEFAULT '',
      title TEXT NOT NULL,
      authors TEXT DEFAULT '',
      year TEXT DEFAULT '',
      venue TEXT DEFAULT '',
      volume TEXT DEFAULT '',
      pages TEXT DEFAULT '',
      url TEXT DEFAULT '',
      abstract TEXT DEFAULT '',
      bibtex TEXT DEFAULT '',
      tags_json TEXT DEFAULT '[]',
      file_id INTEGER REFERENCES files(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'unread',
      notes TEXT DEFAULT '',
      rating INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS smart_mistakes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_type TEXT NOT NULL DEFAULT 'manual',
      source_ref_id INTEGER NOT NULL DEFAULT 0,
      subject TEXT NOT NULL DEFAULT '综合',
      tags_json TEXT DEFAULT '[]',
      question TEXT NOT NULL,
      options_json TEXT DEFAULT '[]',
      user_answer TEXT DEFAULT '',
      correct_answer TEXT DEFAULT '',
      explanation TEXT DEFAULT '',
      ai_variation TEXT DEFAULT '',
      reps INTEGER NOT NULL DEFAULT 0,
      interval_days INTEGER NOT NULL DEFAULT 0,
      ease_factor REAL NOT NULL DEFAULT 2.5,
      next_review_date TEXT NOT NULL DEFAULT '',
      lapses INTEGER NOT NULL DEFAULT 0,
      mastered INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trash_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_type TEXT NOT NULL,
      original_id INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      deleted_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rag_embeddings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chunk_key TEXT UNIQUE NOT NULL,
      source_type TEXT NOT NULL,
      source_id INTEGER NOT NULL,
      content_hash TEXT NOT NULL,
      model TEXT NOT NULL DEFAULT '',
      dims INTEGER NOT NULL DEFAULT 0,
      vector_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_rag_embeddings_source ON rag_embeddings(source_type, source_id);

    CREATE INDEX IF NOT EXISTS idx_literature_status ON literature_items(status);
    CREATE INDEX IF NOT EXISTS idx_smart_mistakes_review ON smart_mistakes(mastered, next_review_date);
    CREATE INDEX IF NOT EXISTS idx_trash_items_type ON trash_items(item_type, deleted_at);

    CREATE INDEX IF NOT EXISTS idx_course_episodes_course ON course_episodes(course_id);
    CREATE INDEX IF NOT EXISTS idx_course_notes_course ON course_notes(course_id);
    CREATE INDEX IF NOT EXISTS idx_course_subtitles_course ON course_subtitles(course_id, ep_index);
    CREATE INDEX IF NOT EXISTS idx_course_mistakes_course ON course_mistakes(course_id);
    CREATE INDEX IF NOT EXISTS idx_course_ai_messages_course ON course_ai_messages(course_id);
    CREATE INDEX IF NOT EXISTS idx_course_study_logs_date ON course_study_logs(study_date);
    CREATE INDEX IF NOT EXISTS idx_english_vocab_exam_review ON english_vocab(exam, next_review_date);
    CREATE INDEX IF NOT EXISTS idx_focus_sessions_date ON focus_sessions(focus_date);
    CREATE INDEX IF NOT EXISTS idx_file_ai_messages_file ON file_ai_messages(file_id);
  `);

  migrateBookshelfColumns(db);
  seedFreshDatabase(db, dataDir);
  seedEnglishVocabIfEmpty(db);
  if (db.prepare('SELECT COUNT(*) AS c FROM focus_todos').get().c === 0) {
    const nowIso = new Date().toISOString();
    const insFocus = db.prepare(`
      INSERT INTO focus_todos (title, tag, duration_min, mode, target_count, completed_count, total_minutes, is_habit, created_at)
      VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)
    `);
    insFocus.run('雅思 / 四六级核心背词与精听', '英语', 25, 'countdown', 2, 0, nowIso);
    insFocus.run('论文精读与核心实验推进', '科研', 45, 'countdown', 2, 0, nowIso);
    insFocus.run('深度阅读《深度学习的数学》', '阅读', 30, 'countdown', 1, 1, nowIso);
    insFocus.run('自由正计时自习（无固定时长）', '自习', 0, 'countup', 1, 0, nowIso);
  }
  return { db, dbPath, dataDir };
}

function seedEnglishVocabIfEmpty(db) {
  const dictVerRow = db.prepare("SELECT value FROM settings WHERE key = 'english_dict_version'").get();
  if (dictVerRow && dictVerRow.value === 'qwerty-v2-enriched') return;

  const today = getTodayStr();
  const nowIso = new Date().toISOString();
  const ins = db.prepare(`
    INSERT OR IGNORE INTO english_vocab
      (word, phonetic, us_phonetic, pos, meaning, exam, exam_tags, topic, example, example_cn, synonyms, mnemonic, status, reps, interval_days, ease_factor, next_review_date, lapses, is_starred, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 0, 0, 2.5, ?, 0, 0, ?)
  `);
  const appendTag = db.prepare(`
    UPDATE english_vocab
    SET exam_tags = CASE
      WHEN instr(exam_tags, ?) = 0 THEN exam_tags || ?
      ELSE exam_tags
    END,
    phonetic = CASE WHEN phonetic = '' THEN ? ELSE phonetic END,
    us_phonetic = CASE WHEN us_phonetic = '' THEN ? ELSE us_phonetic END,
    example = CASE WHEN example = '' THEN ? ELSE example END,
    example_cn = CASE WHEN example_cn = '' THEN ? ELSE example_cn END,
    synonyms = CASE WHEN synonyms = '' THEN ? ELSE synonyms END,
    mnemonic = CASE WHEN mnemonic = '' THEN ? ELSE mnemonic END
    WHERE word = ?
  `);

  db.exec('BEGIN');
  try {
    // Backfill exam_tags for any existing rows
    db.exec("UPDATE english_vocab SET exam_tags = ',' || exam || ',' WHERE exam_tags = '' OR exam_tags IS NULL");

    // 1. Curated high-frequency words with full examples, synonyms & mnemonics
    for (const v of SEED_VOCAB) {
      const w = String(v.word || '').trim().toLowerCase();
      if (!w) continue;
      const tag = `,${v.exam},`;
      const r = ins.run(w, v.phonetic || '', v.phonetic || '', v.pos || '', v.meaning, v.exam, tag, v.topic || '核心精讲', v.example || '', v.example_cn || '', v.synonyms || '', v.mnemonic || '', today, nowIso);
      if (r.changes === 0) {
        appendTag.run(tag, `${v.exam},`, v.phonetic || '', v.phonetic || '', v.example || '', v.example_cn || '', v.synonyms || '', v.mnemonic || '', w);
      }
    }

    // 2. Full open-source CET-4 (2607), CET-6 (2345), IELTS (3575) authoritative dictionaries
    const dictSpecs = [
      { exam: 'IELTS', file: 'ielts.json', topic: '雅思核心大纲' },
      { exam: 'CET6', file: 'cet6.json', topic: '六级考纲词库' },
      { exam: 'CET4', file: 'cet4.json', topic: '四级考纲词库' },
    ];
    for (const spec of dictSpecs) {
      const fp = path.join(PROJECT_ROOT, 'server', 'dicts', spec.file);
      if (!fs.existsSync(fp)) continue;
      let list = [];
      try { list = JSON.parse(fs.readFileSync(fp, 'utf8')); } catch { list = []; }
      const tag = `,${spec.exam},`;
      for (const item of list) {
        const w = String(item.w || '').trim().toLowerCase();
        if (!w || !item.m) continue;
        const r = ins.run(w, item.uk || item.us || '', item.us || item.uk || '', '', item.m, spec.exam, tag, spec.topic, item.example || '', item.example_cn || '', item.synonyms || '', item.mnemonic || '', today, nowIso);
        if (r.changes === 0) {
          appendTag.run(tag, `${spec.exam},`, item.uk || '', item.us || '', item.example || '', item.example_cn || '', item.synonyms || '', item.mnemonic || '', w);
        }
      }
    }

    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('english_dict_version', 'qwerty-v2-enriched')").run();
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.warn('English dict seed warning:', err.message);
  }
}

function migrateBookshelfColumns(db) {
  const cols = new Set(db.prepare('PRAGMA table_info(reading)').all().map((c) => c.name));
  const additions = [
    ['category', "TEXT NOT NULL DEFAULT '专业技术'"],
    ['status', "TEXT NOT NULL DEFAULT 'reading'"],
    ['cover_color', "TEXT NOT NULL DEFAULT 'matcha'"],
    ['rating', 'INTEGER NOT NULL DEFAULT 0'],
    ['is_current', 'INTEGER NOT NULL DEFAULT 0'],
    ['created_at', "TEXT DEFAULT ''"],
    ['last_scroll_top', 'INTEGER NOT NULL DEFAULT 0'],
    ['last_scroll_ratio', 'REAL NOT NULL DEFAULT 0'],
    ['last_heading_id', "TEXT DEFAULT ''"],
    ['last_read_at', "TEXT DEFAULT ''"],
    ['last_page', 'INTEGER NOT NULL DEFAULT 1'],
    ['last_chapter_index', 'INTEGER NOT NULL DEFAULT 0'],
    ['cover_image', "TEXT NOT NULL DEFAULT ''"],
    ['shelf_group', "TEXT NOT NULL DEFAULT ''"],
    ['is_pinned', 'INTEGER NOT NULL DEFAULT 0'],
  ];
  for (const [name, ddl] of additions) {
    if (!cols.has(name)) {
      db.exec(`ALTER TABLE reading ADD COLUMN ${name} ${ddl}`);
    }
  }

  // Reader v2 migrations for PDF highlights, chapter anchors & multimodal AI images
  const noteCols = new Set(db.prepare('PRAGMA table_info(book_notes)').all().map((c) => c.name));
  for (const [name, ddl] of [
    ['page_num', 'INTEGER NOT NULL DEFAULT 0'],
    ['chapter_index', 'INTEGER NOT NULL DEFAULT 0'],
    ['anchor_json', "TEXT DEFAULT ''"],
    ['tags', "TEXT DEFAULT ''"],
  ]) {
    if (!noteCols.has(name)) {
      db.exec(`ALTER TABLE book_notes ADD COLUMN ${name} ${ddl}`);
    }
  }

  const bmCols = new Set(db.prepare('PRAGMA table_info(book_bookmarks)').all().map((c) => c.name));
  for (const [name, ddl] of [
    ['page_num', 'INTEGER NOT NULL DEFAULT 0'],
    ['chapter_index', 'INTEGER NOT NULL DEFAULT 0'],
  ]) {
    if (!bmCols.has(name)) {
      db.exec(`ALTER TABLE book_bookmarks ADD COLUMN ${name} ${ddl}`);
    }
  }

  const aiCols = new Set(db.prepare('PRAGMA table_info(book_ai_messages)').all().map((c) => c.name));
  if (!aiCols.has('image_data')) {
    db.exec("ALTER TABLE book_ai_messages ADD COLUMN image_data TEXT DEFAULT ''");
  }
  if (!aiCols.has('citations_json')) {
    db.exec("ALTER TABLE book_ai_messages ADD COLUMN citations_json TEXT DEFAULT ''");
  }

  // Courses v0.3.1 migrations (skip intro/outro, auto-next, timeline segments)
  const courseCols = new Set(db.prepare('PRAGMA table_info(courses)').all().map((c) => c.name));
  for (const [name, ddl] of [
    ['skip_intro_sec', 'INTEGER NOT NULL DEFAULT 0'],
    ['skip_outro_sec', 'INTEGER NOT NULL DEFAULT 0'],
    ['auto_next', 'INTEGER NOT NULL DEFAULT 1'],
  ]) {
    if (!courseCols.has(name)) {
      db.exec(`ALTER TABLE courses ADD COLUMN ${name} ${ddl}`);
    }
  }
  const epCols = new Set(db.prepare('PRAGMA table_info(course_episodes)').all().map((c) => c.name));
  if (!epCols.has('segments_json')) {
    db.exec("ALTER TABLE course_episodes ADD COLUMN segments_json TEXT DEFAULT ''");
  }
  if (!epCols.has('external_path')) {
    db.exec("ALTER TABLE course_episodes ADD COLUMN external_path TEXT DEFAULT ''");
  }
  const cNoteCols = new Set(db.prepare('PRAGMA table_info(course_notes)').all().map((c) => c.name));
  if (!cNoteCols.has('image_data')) {
    db.exec("ALTER TABLE course_notes ADD COLUMN image_data TEXT DEFAULT ''");
  }
  const evCols = new Set(db.prepare('PRAGMA table_info(english_vocab)').all().map((c) => c.name));
  if (!evCols.has('is_starred')) {
    db.exec('ALTER TABLE english_vocab ADD COLUMN is_starred INTEGER NOT NULL DEFAULT 0');
  }
  if (!evCols.has('exam_tags')) {
    db.exec("ALTER TABLE english_vocab ADD COLUMN exam_tags TEXT NOT NULL DEFAULT ''");
  }
  if (!evCols.has('us_phonetic')) {
    db.exec("ALTER TABLE english_vocab ADD COLUMN us_phonetic TEXT DEFAULT ''");
  }

  const elCols = new Set(db.prepare('PRAGMA table_info(english_study_logs)').all().map((c) => c.name));
  if (!elCols.has('reading_done')) db.exec('ALTER TABLE english_study_logs ADD COLUMN reading_done INTEGER NOT NULL DEFAULT 0');
  const eeCols = new Set(db.prepare('PRAGMA table_info(english_essays)').all().map((c) => c.name));
  if (!eeCols.has('draft_no')) db.exec('ALTER TABLE english_essays ADD COLUMN draft_no INTEGER NOT NULL DEFAULT 1');
  if (!eeCols.has('parent_id')) db.exec('ALTER TABLE english_essays ADD COLUMN parent_id INTEGER NOT NULL DEFAULT 0');
  const ftCols = new Set(db.prepare('PRAGMA table_info(focus_todos)').all().map((c) => c.name));
  if (!ftCols.has('collection_id')) db.exec('ALTER TABLE focus_todos ADD COLUMN collection_id INTEGER NOT NULL DEFAULT 0');
  if (!ftCols.has('is_pinned')) db.exec('ALTER TABLE focus_todos ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0');
  if (!ftCols.has('sort_order')) db.exec('ALTER TABLE focus_todos ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0');
  if (!ftCols.has('streak')) db.exec('ALTER TABLE focus_todos ADD COLUMN streak INTEGER NOT NULL DEFAULT 0');
  if (!ftCols.has('last_checkin_date')) db.exec("ALTER TABLE focus_todos ADD COLUMN last_checkin_date TEXT DEFAULT ''");
  const fsCols = new Set(db.prepare('PRAGMA table_info(focus_sessions)').all().map((c) => c.name));
  if (!fsCols.has('interrupt_reason')) db.exec("ALTER TABLE focus_sessions ADD COLUMN interrupt_reason TEXT DEFAULT ''");

  const tCols = new Set(db.prepare('PRAGMA table_info(tasks)').all().map((c) => c.name));
  if (!tCols.has('is_daily')) db.exec('ALTER TABLE tasks ADD COLUMN is_daily INTEGER NOT NULL DEFAULT 0');
  const tsCols = new Set(db.prepare('PRAGMA table_info(task_sets)').all().map((c) => c.name));
  if (!tsCols.has('is_archived')) db.exec('ALTER TABLE task_sets ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0');
  const fCols = new Set(db.prepare('PRAGMA table_info(files)').all().map((c) => c.name));
  if (!fCols.has('folder_id')) db.exec('ALTER TABLE files ADD COLUMN folder_id INTEGER NOT NULL DEFAULT 0');
  if (!fCols.has('tags_json')) db.exec("ALTER TABLE files ADD COLUMN tags_json TEXT DEFAULT '[]'");
  if (!fCols.has('is_starred')) db.exec('ALTER TABLE files ADD COLUMN is_starred INTEGER NOT NULL DEFAULT 0');
  if (!fCols.has('notes')) db.exec("ALTER TABLE files ADD COLUMN notes TEXT DEFAULT ''");
  if (!fCols.has('deleted_at')) db.exec("ALTER TABLE files ADD COLUMN deleted_at TEXT DEFAULT ''");
  if (!fCols.has('sha256')) db.exec("ALTER TABLE files ADD COLUMN sha256 TEXT DEFAULT ''");
  if (!fCols.has('last_opened_at')) db.exec("ALTER TABLE files ADD COLUMN last_opened_at TEXT DEFAULT ''");
  if (!tCols.has('last_done_date')) db.exec("ALTER TABLE tasks ADD COLUMN last_done_date TEXT DEFAULT ''");
  if (!tCols.has('task_set_id')) db.exec('ALTER TABLE tasks ADD COLUMN task_set_id INTEGER NOT NULL DEFAULT 0');
  if (!tCols.has('subtasks_json')) db.exec("ALTER TABLE tasks ADD COLUMN subtasks_json TEXT DEFAULT '[]'");
  if (!tCols.has('sort_order')) db.exec('ALTER TABLE tasks ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0');
  if (!tCols.has('remind_time')) db.exec("ALTER TABLE tasks ADD COLUMN remind_time TEXT DEFAULT ''");
  if (!tCols.has('recurrence_type')) db.exec("ALTER TABLE tasks ADD COLUMN recurrence_type TEXT DEFAULT 'none'");
  if (!tCols.has('recurrence_days')) db.exec("ALTER TABLE tasks ADD COLUMN recurrence_days TEXT DEFAULT ''");
  if (!tCols.has('done_dates_json')) db.exec("ALTER TABLE tasks ADD COLUMN done_dates_json TEXT DEFAULT '[]'");
  if (!tCols.has('streak')) db.exec('ALTER TABLE tasks ADD COLUMN streak INTEGER NOT NULL DEFAULT 0');
  if (!tCols.has('skipped_date')) db.exec("ALTER TABLE tasks ADD COLUMN skipped_date TEXT DEFAULT ''");
  // Backfill recurrence_type for legacy is_daily=1 rows
  db.exec("UPDATE tasks SET recurrence_type = 'daily' WHERE is_daily = 1 AND (recurrence_type IS NULL OR recurrence_type = '' OR recurrence_type = 'none')");

  // Migrate 4 core module names & icons: 科研/阅读/健身/理财 -> 学习/语言/工作/其他事项
  const modMig = db.prepare("SELECT value FROM settings WHERE key = 'modules_v2_migrated'").get();
  if (!modMig || modMig.value !== '1') {
    const renameGoals = [
      ['research', '学习', '📚'],
      ['reading', '语言', '🌐'],
      ['fitness', '工作', '💼'],
      ['finance', '其他事项', '📦'],
    ];
    const updGoal = db.prepare('UPDATE goals SET module_name = ?, icon = ? WHERE module = ?');
    for (const [mod, name, icon] of renameGoals) {
      updGoal.run(name, icon, mod);
    }
    db.prepare("UPDATE files SET module = '学习' WHERE module = '科研'").run();
    db.prepare("UPDATE files SET module = '语言' WHERE module = '阅读'").run();
    db.prepare("UPDATE files SET module = '工作' WHERE module = '健身'").run();
    db.prepare("UPDATE files SET module = '其他事项' WHERE module = '理财'").run();
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('modules_v2_migrated', '1')").run();
  }

  // Ensure at least one book is marked current if books exist
  const hasCurrent = db.prepare('SELECT COUNT(*) AS cnt FROM reading WHERE is_current = 1').get().cnt;
  if (hasCurrent === 0) {
    const first = db.prepare('SELECT id FROM reading ORDER BY id ASC LIMIT 1').get();
    if (first) {
      db.prepare('UPDATE reading SET is_current = 1 WHERE id = ?').run(first.id);
    }
  }
}

function seedFreshDatabase(db, dataDir) {
  const goalCount = db.prepare('SELECT COUNT(*) AS cnt FROM goals').get().cnt;
  if (goalCount > 0) return;

  const nowIso = new Date().toISOString();
  const today = getTodayStr(0);
  const yesterday = getTodayStr(-1);

  const insertGoal = db.prepare(`
    INSERT INTO goals (module, module_name, icon, week_goal, week_pct, stage_goal, stage_pct, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const starterGoals = [
    ['research', '学习', '📚', '梳理本周核心课程与重点知识笔记', 50, '建立扎实系统的专业知识体系', 60],
    ['reading', '语言', '🌐', '完成每日词汇复习与 2 篇听力/阅读训练', 40, '稳步提升语言听说读写综合能力', 30],
    ['fitness', '工作', '💼', '推进本周核心项目里程碑与文档沉淀', 30, '形成高效稳定的工作节奏与产出闭环', 50],
    ['finance', '其他事项', '📦', '清理本周生活杂项、账单与待办清单', 70, '保持日常事务井然有序、零积压', 50],
  ];
  for (const g of starterGoals) {
    insertGoal.run(...g, nowIso);
  }

  const insertBook = db.prepare(`
    INSERT INTO reading (title, author, progress, minutes, excerpts, notes, category, status, cover_color, rating, is_current, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const starterBooks = [
    ['深度学习的数学', '涌井良幸', 35, 90, 4, '已整理第 1-2 章微积分与梯度直观理解。', '专业技术', 'reading', 'matcha', 5, 1],
    ['三体 · 黑暗森林', '刘慈欣', 62, 240, 9, '面壁计划与宇宙社会学两条公理非常震撼。', '小说文学', 'reading', 'indigo', 5, 0],
    ['置身事内', '兰小欢', 100, 380, 14, '理解中国地方政府与经济发展的极佳入门书。', '社科人文', 'finished', 'amber', 5, 0],
    ['活着', '余华', 0, 0, 0, '准备周末一口气读完的经典中篇。', '小说文学', 'want', 'terracotta', 0, 0],
  ];
  for (const b of starterBooks) {
    insertBook.run(...b, nowIso, nowIso);
  }

  const insertTask = db.prepare(`
    INSERT INTO tasks (title, module, priority, due_date, done, done_at, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const starterTasks = [
    ['梳理本周核心课程要点并列出复习清单', 'research', 'P0', today, 0, null, '可把 PDF 上传至资料库后让 AI 协助提炼要点'],
    ['整理昨日课堂笔记与错题复盘', 'research', 'P1', yesterday, 1, nowIso, ''],
    ['完成今日英语词汇打卡与 1 篇真题精听', 'reading', 'P1', today, 1, nowIso, ''],
    ['推进本周工作核心交付项并同步进度', 'fitness', 'P1', today, 0, null, ''],
    ['核对本周日程与生活待办事项', 'finance', 'P2', today, 1, nowIso, ''],
    ['在右上角设置中配置自己的 AI API Key（可选）', 'temp', 'P2', today, 0, null, ''],
  ];
  for (const t of starterTasks) {
    insertTask.run(...t, nowIso);
  }

  const starterNotes = [
    {
      folder: '数学',
      title: '梯度下降与链式法则速查',
      content: '## 核心直觉\n\n- 损失函数 $L(\\theta)$ 沿负梯度方向更新参数：$\\theta \\leftarrow \\theta - \\eta \\nabla L(\\theta)$。\n- 多层网络反向传播本质是复合函数链式求导。\n\n## 待补推导\n\n1. Adam 优化器的一阶/二阶矩偏差修正\n2. 余弦退火学习率调度对比',
    },
    {
      folder: '科研笔记',
      title: '周度研究问题与实验模板',
      content: '## 本周研究问题\n\n- 当前基线模型在长上下文场景下的瓶颈是什么？\n\n## 实验 Checklist\n\n- [ ] 固定随机种子并记录数据划分\n- [ ] 对比消融组验证集指标\n- [ ] 将论文 PDF 拖入「04 文件资料库」留档',
    },
  ];
  const insertNote = db.prepare(`
    INSERT INTO notes (folder, title, content, rel_path, updated_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const n of starterNotes) {
    const relPath = syncNoteToDisk(dataDir, n.folder, n.title, n.content);
    insertNote.run(n.folder, n.title, n.content, relPath, nowIso, nowIso);
  }

  const defaults = {
    theme: 'matcha',
    quote: '坚冰还盖着北海的时候，我看见了怒放的梅花',
    ai_base_url: 'https://api.deepseek.com/v1',
    ai_api_key: '',
    ai_model: 'deepseek-chat',
    backup_dir: '',
    last_backup_at: '',
    first_used_date: today,
  };
  const upsertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(defaults)) {
    upsertSetting.run(k, String(v));
  }
}

export function getSettingsMap(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = {};
  for (const r of rows) {
    map[r.key] = SECRET_SETTING_KEYS.has(r.key) ? decryptSecret(r.value) : r.value;
  }
  return map;
}

export function setSettingsMap(db, patch) {
  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    const raw = String(v);
    const toStore = SECRET_SETTING_KEYS.has(k) ? encryptSecret(raw) : raw;
    stmt.run(k, toStore);
  }
}

export function getMonthHeatmap(db, year, month) {
  const prefix = `${year}-${String(month).padStart(2, '0')}-`;
  const rows = db.prepare(`
    SELECT due_date,
           COUNT(*) AS total,
           SUM(CASE WHEN done = 1 THEN 1 ELSE 0 END) AS done
    FROM tasks
    WHERE due_date LIKE ?
    GROUP BY due_date
  `).all(`${prefix}%`);

  const result = {};
  for (const r of rows) {
    const day = Number(r.due_date.slice(8, 10));
    if (!Number.isNaN(day)) {
      result[day] = { total: Number(r.total), done: Number(r.done), courseMinutes: 0 };
    }
  }

  // Merge online course study minutes into monthly heatmap (#27)
  const studyRows = db.prepare(`
    SELECT study_date, SUM(minutes) AS mins
    FROM course_study_logs
    WHERE study_date LIKE ?
    GROUP BY study_date
  `).all(`${prefix}%`);
  for (const sr of studyRows) {
    const day = Number(sr.study_date.slice(8, 10));
    const mins = Number(sr.mins) || 0;
    if (!Number.isNaN(day) && mins > 0) {
      const units = Math.max(1, Math.min(4, Math.ceil(mins / 20)));
      if (!result[day]) {
        result[day] = { total: units, done: units, courseMinutes: mins };
      } else {
        result[day].total += units;
        result[day].done += units;
        result[day].courseMinutes = (result[day].courseMinutes || 0) + mins;
      }
    }
  }
  // Merge English study activity into monthly heatmap
  const engRows = db.prepare(`
    SELECT study_date, words_reviewed, minutes, listening_done, writing_done, reading_done
    FROM english_study_logs
    WHERE study_date LIKE ?
  `).all(`${prefix}%`);
  for (const er of engRows) {
    const day = Number(er.study_date.slice(8, 10));
    const score = (Number(er.words_reviewed) > 0 ? 1 : 0) + (Number(er.listening_done) > 0 ? 1 : 0) + (Number(er.writing_done) > 0 ? 1 : 0) + (Number(er.reading_done) > 0 ? 1 : 0);
    if (!Number.isNaN(day) && score > 0) {
      if (!result[day]) {
        result[day] = { total: score, done: score, courseMinutes: 0, englishWords: Number(er.words_reviewed) || 0 };
      } else {
        result[day].total += score;
        result[day].done += score;
        result[day].englishWords = (result[day].englishWords || 0) + (Number(er.words_reviewed) || 0);
      }
    }
  }
  // Merge Focus Studio sessions into monthly heatmap
  const focusRows = db.prepare(`
    SELECT focus_date, COUNT(*) AS cnt, SUM(duration_min) AS mins
    FROM focus_sessions
    WHERE focus_date LIKE ? AND duration_min > 0
    GROUP BY focus_date
  `).all(`${prefix}%`);
  for (const fr of focusRows) {
    const day = Number(fr.focus_date.slice(8, 10));
    const units = Math.max(1, Math.min(4, Number(fr.cnt) || 1));
    if (!Number.isNaN(day)) {
      if (!result[day]) {
        result[day] = { total: units, done: units, courseMinutes: 0, focusMinutes: Number(fr.mins) || 0 };
      } else {
        result[day].total += units;
        result[day].done += units;
        result[day].focusMinutes = (result[day].focusMinutes || 0) + (Number(fr.mins) || 0);
      }
    }
  }
  return result;
}

export function getRecordedDays(db) {
  const dates = new Set();
  const taskDates = db.prepare('SELECT DISTINCT due_date AS d FROM tasks').all();
  for (const r of taskDates) if (r.d) dates.add(r.d);
  const noteDates = db.prepare('SELECT DISTINCT substr(created_at, 1, 10) AS d FROM notes').all();
  for (const r of noteDates) if (r.d) dates.add(r.d);
  const fileDates = db.prepare('SELECT DISTINCT substr(created_at, 1, 10) AS d FROM files').all();
  for (const r of fileDates) if (r.d) dates.add(r.d);
  const studyDates = db.prepare('SELECT DISTINCT study_date AS d FROM course_study_logs WHERE minutes > 0').all();
  for (const r of studyDates) if (r.d) dates.add(r.d);
  const engDates = db.prepare('SELECT DISTINCT study_date AS d FROM english_study_logs WHERE words_reviewed > 0 OR listening_done > 0 OR writing_done > 0 OR reading_done > 0').all();
  for (const r of engDates) if (r.d) dates.add(r.d);
  const focusDates = db.prepare('SELECT DISTINCT focus_date AS d FROM focus_sessions WHERE duration_min > 0').all();
  for (const r of focusDates) if (r.d) dates.add(r.d);
  return Math.max(1, dates.size);
}
