import fs from 'node:fs';
import path from 'node:path';

let logFilePath = '';
const MAX_LOG_BYTES = 2 * 1024 * 1024; // 2MB rotation

export function initLogger(dataDir) {
  try {
    const dir = path.join(dataDir, 'logs');
    fs.mkdirSync(dir, { recursive: true });
    logFilePath = path.join(dir, 'mossdesk.log');
  } catch {
    logFilePath = '';
  }
}

export function writeLog(level, message, extra = '') {
  const ts = new Date().toISOString();
  const line = `[${ts}] [${String(level).toUpperCase()}] ${message}${extra ? ` | ${extra}` : ''}\n`;
  if (!logFilePath) return;
  try {
    if (fs.existsSync(logFilePath) && fs.statSync(logFilePath).size > MAX_LOG_BYTES) {
      const backup = `${logFilePath}.prev`;
      try { fs.unlinkSync(backup); } catch { /* ignore */ }
      fs.renameSync(logFilePath, backup);
    }
    fs.appendFileSync(logFilePath, line, 'utf8');
  } catch {
    // ignore disk write errors
  }
}

export function readRecentLogs(maxBytes = 64 * 1024) {
  if (!logFilePath || !fs.existsSync(logFilePath)) {
    return '暂无错误或运行日志记录。\n';
  }
  try {
    const stat = fs.statSync(logFilePath);
    const start = Math.max(0, stat.size - maxBytes);
    const fd = fs.openSync(logFilePath, 'r');
    const buf = Buffer.alloc(stat.size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    fs.closeSync(fd);
    return buf.toString('utf8');
  } catch (err) {
    return `日志读取失败: ${err.message}\n`;
  }
}
