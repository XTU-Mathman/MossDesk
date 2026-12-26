import fs from 'node:fs';
import path from 'node:path';
import { decodeTextBuffer } from './ebook.js';

const TEXT_EXTENSIONS = new Set([
  '.md', '.markdown', '.mdx', '.txt', '.csv', '.json', '.tex', '.py', '.js', '.jsx', '.ts', '.tsx',
  '.html', '.css', '.log', '.yml', '.yaml', '.xml', '.sql', '.ini', '.conf',
]);

export function ensureDataDirs(dataDir) {
  for (const sub of ['', 'files', 'notes', 'backups', 'cache']) {
    const p = sub ? path.join(dataDir, sub) : dataDir;
    if (!fs.existsSync(p)) {
      fs.mkdirSync(p, { recursive: true });
    }
  }
}

export function sanitizeSegment(name, fallback = 'untitled') {
  const cleaned = String(name || '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\.\.+/g, '.')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '');
  return cleaned || fallback;
}

export function detectFileCategory(filename, mimeType = '') {
  const ext = path.extname(filename).toLowerCase();
  const mime = String(mimeType || '').toLowerCase();
  if (ext === '.pdf' || mime === 'application/pdf') return 'pdf';
  if (['.epub', '.mobi', '.azw3', '.djvu'].includes(ext)) return 'ebook';
  if (mime.startsWith('video/') || ['.mp4', '.webm', '.mkv', '.mov', '.m4v', '.ogv', '.avi'].includes(ext)) {
    return 'video';
  }
  if (mime.startsWith('image/') || ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg'].includes(ext)) {
    return 'image';
  }
  if (TEXT_EXTENSIONS.has(ext) || mime.startsWith('text/')) return 'text';
  return 'document';
}

export function guessMimeType(filename) {
  const ext = path.extname(filename).toLowerCase();
  const map = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.md': 'text/markdown; charset=utf-8',
    '.markdown': 'text/markdown; charset=utf-8',
    '.mdx': 'text/markdown; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.csv': 'text/csv; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.ttf': 'font/ttf',
    '.py': 'text/plain; charset=utf-8',
    '.tex': 'text/plain; charset=utf-8',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.epub': 'application/epub+zip',
    '.mp4': 'video/mp4',
    '.m4v': 'video/mp4',
    '.webm': 'video/webm',
    '.mkv': 'video/x-matroska',
    '.mov': 'video/quicktime',
    '.ogv': 'video/ogg',
    '.avi': 'video/x-msvideo',
  };
  return map[ext] || 'application/octet-stream';
}

export function saveUploadedFile({ dataDir, buffer, originalName, mimeType, category }) {
  ensureDataDirs(dataDir);
  const safeOriginal = sanitizeSegment(originalName, 'file.bin');
  const detectedCategory = category && category !== 'auto'
    ? sanitizeSegment(category, 'document')
    : detectFileCategory(safeOriginal, mimeType);
  const resolvedMime = mimeType && mimeType !== 'application/octet-stream'
    ? mimeType
    : guessMimeType(safeOriginal);

  const catDir = path.join(dataDir, 'files', detectedCategory);
  fs.mkdirSync(catDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const storedName = `${stamp}_${safeOriginal}`;
  const absPath = path.join(catDir, storedName);
  fs.writeFileSync(absPath, buffer);

  let extractedText = '';
  const ext = path.extname(safeOriginal).toLowerCase();
  if (TEXT_EXTENSIONS.has(ext) || resolvedMime.startsWith('text/') || resolvedMime.includes('json')) {
    try {
      extractedText = decodeTextBuffer(buffer).text.slice(0, 24000);
    } catch {
      extractedText = '';
    }
  }

  return {
    originalName: safeOriginal,
    storedName,
    relPath: path.posix.join('files', detectedCategory, storedName),
    category: detectedCategory,
    mimeType: resolvedMime,
    sizeBytes: buffer.length,
    extractedText,
  };
}

export function resolveSafeDataPath(dataDir, relPath) {
  const resolved = path.resolve(dataDir, relPath);
  const base = path.resolve(dataDir);
  if (!resolved.startsWith(base + path.sep) && resolved !== base) {
    throw new Error('非法文件路径');
  }
  return resolved;
}

export function deleteStoredFile(dataDir, relPath) {
  if (!relPath) return;
  try {
    const abs = resolveSafeDataPath(dataDir, relPath);
    if (fs.existsSync(abs)) fs.unlinkSync(abs);
  } catch {
    // ignore cleanup errors
  }
}

export function syncNoteToDisk(dataDir, folder, title, content, oldRelPath = '') {
  ensureDataDirs(dataDir);
  const safeFolder = sanitizeSegment(folder, '未分类');
  const safeTitle = sanitizeSegment(title, '未命名笔记');
  const folderDir = path.join(dataDir, 'notes', safeFolder);
  fs.mkdirSync(folderDir, { recursive: true });

  const relPath = path.posix.join('notes', safeFolder, `${safeTitle}.md`);
  const absPath = path.join(folderDir, `${safeTitle}.md`);

  if (oldRelPath && oldRelPath !== relPath) {
    deleteStoredFile(dataDir, oldRelPath);
  }

  const md = `# ${title}\n\n${content || ''}\n`;
  fs.writeFileSync(absPath, md, 'utf8');
  return relPath;
}

function getDirectorySize(dirPath) {
  if (!fs.existsSync(dirPath)) return { bytes: 0, count: 0 };
  let bytes = 0;
  let count = 0;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const sub = getDirectorySize(full);
      bytes += sub.bytes;
      count += sub.count;
    } else if (entry.isFile()) {
      const st = fs.statSync(full);
      bytes += st.size;
      count += 1;
    }
  }
  return { bytes, count };
}

export function listSnapshots(dataDir) {
  const backupsDir = path.join(dataDir, 'backups');
  if (!fs.existsSync(backupsDir)) return [];
  const entries = fs.readdirSync(backupsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name.startsWith('snapshot_'))
    .map((e) => {
      const full = path.join(backupsDir, e.name);
      const st = fs.statSync(full);
      const { bytes } = getDirectorySize(full);
      return {
        name: e.name,
        path: full,
        createdAt: st.mtime.toISOString(),
        sizeBytes: bytes,
      };
    })
    .sort((a, b) => b.name.localeCompare(a.name));
  return entries.slice(0, 10);
}

export function getStorageStats(dataDir) {
  ensureDataDirs(dataDir);
  const total = getDirectorySize(dataDir);
  const filesInfo = getDirectorySize(path.join(dataDir, 'files'));
  const notesInfo = getDirectorySize(path.join(dataDir, 'notes'));
  return {
    dataDir,
    totalBytes: total.bytes,
    filesBytes: filesInfo.bytes,
    filesCount: filesInfo.count,
    notesCount: notesInfo.count,
    snapshots: listSnapshots(dataDir),
  };
}

import { redactSettingsRows } from './secrets.js';

export function buildExportBundle(db) {
  return {
    exportedAt: new Date().toISOString(),
    app: 'MossDesk',
    version: '0.4.0',
    goals: db.prepare('SELECT * FROM goals ORDER BY id ASC').all(),
    tasks: db.prepare('SELECT * FROM tasks ORDER BY due_date DESC, id DESC').all(),
    reading: db.prepare('SELECT * FROM reading ORDER BY id ASC').all(),
    book_bookmarks: db.prepare('SELECT * FROM book_bookmarks ORDER BY id DESC').all(),
    book_notes: db.prepare('SELECT * FROM book_notes ORDER BY id DESC').all(),
    book_ai_messages: db.prepare('SELECT * FROM book_ai_messages ORDER BY id ASC').all(),
    courses: db.prepare('SELECT * FROM courses ORDER BY id ASC').all(),
    course_episodes: db.prepare('SELECT * FROM course_episodes ORDER BY id ASC').all(),
    course_notes: db.prepare('SELECT * FROM course_notes ORDER BY id DESC').all(),
    course_subtitles: db.prepare('SELECT * FROM course_subtitles ORDER BY id ASC').all(),
    course_mistakes: db.prepare('SELECT * FROM course_mistakes ORDER BY id DESC').all(),
    course_ai_messages: db.prepare('SELECT * FROM course_ai_messages ORDER BY id ASC').all(),
    course_study_logs: db.prepare('SELECT * FROM course_study_logs ORDER BY study_date DESC').all(),
    english_vocab: db.prepare('SELECT * FROM english_vocab ORDER BY id ASC').all(),
    english_essays: db.prepare('SELECT * FROM english_essays ORDER BY id DESC').all(),
    english_corpus: db.prepare('SELECT * FROM english_corpus ORDER BY id DESC').all(),
    english_study_logs: db.prepare('SELECT * FROM english_study_logs ORDER BY study_date DESC').all(),
    focus_collections: db.prepare('SELECT * FROM focus_collections ORDER BY id ASC').all(),
    focus_todos: db.prepare('SELECT * FROM focus_todos ORDER BY id DESC').all(),
    focus_sessions: db.prepare('SELECT * FROM focus_sessions ORDER BY id DESC').all(),
    files: db.prepare('SELECT * FROM files ORDER BY id DESC').all(),
    notes: db.prepare('SELECT * FROM notes ORDER BY updated_at DESC').all(),
    ai_reviews: db.prepare('SELECT * FROM ai_reviews ORDER BY id DESC').all(),
    settings: redactSettingsRows(db.prepare('SELECT key, value FROM settings').all()),
  };
}

export function createBackupSnapshot(db, dbPath, dataDir, customBackupDir = '') {
  ensureDataDirs(dataDir);
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '_',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');

  const snapName = `snapshot_${stamp}`;
  const snapDir = path.join(dataDir, 'backups', snapName);
  fs.mkdirSync(snapDir, { recursive: true });

  const snapDbPath = path.join(snapDir, 'mossdesk.db');
  try {
    const escaped = snapDbPath.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escaped}'`);
  } catch {
    fs.copyFileSync(dbPath, snapDbPath);
  }

  const bundle = buildExportBundle(db);
  fs.writeFileSync(path.join(snapDir, 'export.json'), JSON.stringify(bundle, null, 2), 'utf8');

  const mdLines = [
    `# MossDesk 个人工作台备份摘要`,
    ``,
    `- 备份时间：${bundle.exportedAt}`,
    `- 任务总数：${bundle.tasks.length}（已完成 ${bundle.tasks.filter((t) => t.done).length}）`,
    `- 上传文件：${bundle.files.length} 份`,
    `- 知识库笔记：${bundle.notes.length} 篇`,
    ``,
    `## 方向目标`,
    ...bundle.goals.map((g) => `- **${g.module_name}**：本周「${g.week_goal}」(${g.week_pct}%) ｜ 阶段「${g.stage_goal}」(${g.stage_pct}%)`),
    ``,
    `## 最近任务`,
    ...bundle.tasks.slice(0, 30).map((t) => `- [${t.done ? 'x' : ' '}] (${t.priority} · ${t.due_date}) ${t.title}`),
  ];
  fs.writeFileSync(path.join(snapDir, 'summary.md'), mdLines.join('\n'), 'utf8');

  let mirroredTo = '';
  let mirrorError = '';
  if (customBackupDir && customBackupDir.trim()) {
    try {
      const targetRoot = path.join(path.resolve(customBackupDir.trim()), 'MossDesk_Backup');
      fs.mkdirSync(targetRoot, { recursive: true });
      fs.cpSync(snapDir, path.join(targetRoot, snapName), { recursive: true, force: true });
      fs.cpSync(path.join(dataDir, 'files'), path.join(targetRoot, 'files'), { recursive: true, force: true });
      fs.cpSync(path.join(dataDir, 'notes'), path.join(targetRoot, 'notes'), { recursive: true, force: true });
      mirroredTo = targetRoot;
    } catch (err) {
      mirrorError = `外部同步目录写入失败：${err.message}`;
    }
  }

  return {
    snapName,
    snapDir,
    createdAt: now.toISOString(),
    mirroredTo,
    mirrorError,
  };
}
