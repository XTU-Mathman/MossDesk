import { getSettingsMap, getTodayStr, setSettingsMap } from '../db.js';
import { createBackupSnapshot, syncNoteToDisk } from '../storage.js';

export const DEFAULT_AUTOMATION_RULES = [
  {
    name: '每日睡前学习复盘提醒',
    trigger_type: 'daily',
    trigger_time: '22:30',
    trigger_day: '',
    action_type: 'notify',
    action_config_json: JSON.stringify({
      title: '🌙 今日学习复盘时间到',
      body: '花 3 分钟回顾今日完成任务与番茄专注记录，为明天轻装上阵！',
    }),
    enabled: 0,
  },
  {
    name: '每周日自动生成周报并备份快照',
    trigger_type: 'weekly',
    trigger_time: '21:00',
    trigger_day: '0',
    action_type: 'weekly_report_backup',
    action_config_json: JSON.stringify({ folder: '工作周报' }),
    enabled: 0,
  },
  {
    name: '每日早间逾期任务自动顺延到今天',
    trigger_type: 'daily',
    trigger_time: '09:00',
    trigger_day: '',
    action_type: 'rollover_overdue',
    action_config_json: JSON.stringify({}),
    enabled: 0,
  },
  {
    name: '每日晚间英语生词复习提醒',
    trigger_type: 'daily',
    trigger_time: '20:00',
    trigger_day: '',
    action_type: 'check_english_due',
    action_config_json: JSON.stringify({}),
    enabled: 0,
  },
];

export function seedDefaultAutomations(db) {
  const cnt = db.prepare('SELECT COUNT(*) AS c FROM automation_rules').get()?.c || 0;
  if (cnt > 0) return;
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO automation_rules (name, trigger_type, trigger_time, trigger_day, action_type, action_config_json, enabled, last_run_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, '', ?)
  `);
  for (const r of DEFAULT_AUTOMATION_RULES) {
    stmt.run(r.name, r.trigger_type, r.trigger_time, r.trigger_day, r.action_type, r.action_config_json, r.enabled, now);
  }
}

export function executeAutomationRule({ db, dbPath, dataDir, rule }) {
  const today = getTodayStr();
  const now = new Date().toISOString();
  let cfg = {};
  try { cfg = JSON.parse(rule.action_config_json || '{}'); } catch { cfg = {}; }

  let summary = '';
  let notifyPayload = null;

  if (rule.action_type === 'notify') {
    const title = cfg.title || `⏰ ${rule.name}`;
    const body = cfg.body || '定时自动化提醒已触发';
    notifyPayload = { title, body };
    summary = `已发送提醒：${title}`;
  } else if (rule.action_type === 'create_task') {
    const title = String(cfg.title || rule.name).trim();
    const mod = String(cfg.module || 'research');
    const priority = ['P0', 'P1', 'P2'].includes(cfg.priority) ? cfg.priority : 'P1';
    db.prepare(`
      INSERT INTO tasks (title, module, priority, due_date, done, is_daily, recurrence_type, created_at)
      VALUES (?, ?, ?, ?, 0, 0, 'none', ?)
    `).run(title, mod, priority, today, now);
    summary = `已自动创建今日任务「${title}」（${priority}）`;
    notifyPayload = { title: '⚡ 自动化已创建任务', body: `「${title}」已加入今日待办` };
  } else if (rule.action_type === 'backup_snapshot') {
    const settings = getSettingsMap(db);
    const snap = createBackupSnapshot(db, dbPath, dataDir, settings.backup_dir || '');
    setSettingsMap(db, { last_backup_at: snap.createdAt });
    summary = `已自动创建本地快照备份（${snap.createdAt}）`;
    notifyPayload = { title: '🛡️ 自动快照备份完成', body: '本地数据库与数据保险箱已安全备份' };
  } else if (rule.action_type === 'weekly_report_backup') {
    const d0 = new Date(`${today}T00:00:00`);
    const weekAgo = new Date(d0.getTime() - 6 * 86400000);
    const startStr = `${weekAgo.getFullYear()}-${String(weekAgo.getMonth() + 1).padStart(2, '0')}-${String(weekAgo.getDate()).padStart(2, '0')}`;
    const doneTasks = db.prepare(`
      SELECT title, module, priority, due_date FROM tasks
      WHERE done = 1 AND due_date >= ? AND due_date <= ?
      ORDER BY due_date ASC
    `).all(startStr, today);
    const focusMins = db.prepare(`
      SELECT COALESCE(SUM(duration_min), 0) AS total FROM focus_sessions
      WHERE status = 'done' AND substr(started_at, 1, 10) >= ? AND substr(started_at, 1, 10) <= ?
    `).get(startStr, today)?.total || 0;
    const folder = cfg.folder || '工作周报';
    const noteTitle = `自动周报 ${startStr} ~ ${today}`;
    const lines = [
      `# 📝 ${noteTitle}`,
      '',
      `- 本周完成任务：**${doneTasks.length} 项**`,
      `- 本周专注总时长：**${focusMins} 分钟**（约 ${(focusMins / 60).toFixed(1)} 小时）`,
      '',
      '## ✅ 已完成任务清单',
      ...(doneTasks.length
        ? doneTasks.map((t) => `- [x] **${t.title}**（${t.priority} · ${t.due_date}）`)
        : ['- 本周暂无已勾选任务']),
    ];
    const content = lines.join('\n');
    const relPath = syncNoteToDisk(dataDir, folder, noteTitle, content);
    db.prepare(`
      INSERT INTO notes (folder, title, content, rel_path, updated_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(folder, noteTitle, content, relPath, now, now);

    const settings = getSettingsMap(db);
    const snap = createBackupSnapshot(db, dbPath, dataDir, settings.backup_dir || '');
    setSettingsMap(db, { last_backup_at: snap.createdAt });
    summary = `已生成周报《${noteTitle}》入知识库，并完成快照备份`;
    notifyPayload = { title: '📝 自动周报 & 备份已完成', body: `共汇总 ${doneTasks.length} 项任务 · 专注 ${focusMins} 分钟` };
  } else if (rule.action_type === 'rollover_overdue') {
    const info = db.prepare(`
      UPDATE tasks SET due_date = ?
      WHERE done = 0 AND is_daily = 0 AND COALESCE(recurrence_type, 'none') = 'none'
        AND due_date != '' AND due_date < ?
    `).run(today, today);
    const changed = Number(info.changes || 0);
    summary = changed > 0 ? `已将 ${changed} 条逾期任务自动顺延至今天` : '无逾期任务，保持清爽！';
    if (changed > 0) {
      notifyPayload = { title: '📅 逾期任务已自动顺延', body: `已将 ${changed} 条未完成逾期任务移至今日清单` };
    }
  } else if (rule.action_type === 'check_english_due') {
    const dueCnt = db.prepare(`
      SELECT COUNT(*) AS c FROM english_vocab
      WHERE status != 'mastered' AND (next_review_date = '' OR next_review_date <= ?)
    `).get(today)?.c || 0;
    summary = dueCnt > 0 ? `今日待复习词汇 ${dueCnt} 个，已发送提醒` : '今日英语词汇已全部复习完毕！';
    if (dueCnt > 0) {
      notifyPayload = { title: '🔤 英语复习提醒', body: `今天还有 ${dueCnt} 个待复习单词，趁热打铁刷一组吧！` };
    }
  }

  db.prepare('UPDATE automation_rules SET last_run_at = ? WHERE id = ?').run(now, rule.id);
  db.prepare(`
    INSERT INTO automation_logs (rule_id, rule_name, status, summary, ran_at)
    VALUES (?, ?, 'ok', ?, ?)
  `).run(rule.id, rule.name, summary, now);

  return { summary, notify: notifyPayload, ran_at: now };
}

export async function handleAutomationRoutes({ req, res, pathname, method, db, dbPath, dataDir, sendJson, readJsonBody }) {
  if (method === 'GET' && pathname === '/api/automations') {
    seedDefaultAutomations(db);
    const rules = db.prepare('SELECT * FROM automation_rules ORDER BY id ASC').all();
    const logs = db.prepare('SELECT * FROM automation_logs ORDER BY id DESC LIMIT 30').all();
    return sendJson(res, 200, { rules, logs }), true;
  }

  if (method === 'POST' && pathname === '/api/automations') {
    const body = await readJsonBody(req);
    const name = String(body.name || '').trim().slice(0, 80);
    if (!name) return sendJson(res, 400, { error: '请输入规则名称' }), true;
    const triggerType = ['daily', 'weekdays', 'weekly'].includes(body.trigger_type) ? body.trigger_type : 'daily';
    const triggerTime = /^\d{2}:\d{2}$/.test(String(body.trigger_time || '')) ? String(body.trigger_time) : '21:00';
    const triggerDay = String(body.trigger_day ?? '').slice(0, 10);
    const actionType = ['notify', 'create_task', 'backup_snapshot', 'weekly_report_backup', 'rollover_overdue', 'check_english_due'].includes(body.action_type)
      ? body.action_type
      : 'notify';
    const cfgJson = typeof body.action_config === 'object' && body.action_config !== null
      ? JSON.stringify(body.action_config)
      : String(body.action_config_json || '{}');
    const now = new Date().toISOString();
    const info = db.prepare(`
      INSERT INTO automation_rules (name, trigger_type, trigger_time, trigger_day, action_type, action_config_json, enabled, last_run_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, '', ?)
    `).run(name, triggerType, triggerTime, triggerDay, actionType, cfgJson, body.enabled === 0 ? 0 : 1, now);
    const rule = db.prepare('SELECT * FROM automation_rules WHERE id = ?').get(info.lastInsertRowid);
    return sendJson(res, 201, { rule }), true;
  }

  // Trigger check for due rules (called by frontend heartbeat every 60s)
  if (method === 'POST' && pathname === '/api/automations/tick') {
    seedDefaultAutomations(db);
    const now = new Date();
    const today = getTodayStr();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const dow = String(now.getDay()); // 0=Sun..6=Sat
    const rules = db.prepare('SELECT * FROM automation_rules WHERE enabled = 1').all();
    const triggered = [];
    for (const r of rules) {
      if (r.trigger_time !== hhmm) continue;
      if (String(r.last_run_at || '').slice(0, 10) === today) continue;
      if (r.trigger_type === 'weekdays' && (dow === '0' || dow === '6')) continue;
      if (r.trigger_type === 'weekly' && String(r.trigger_day || '0') !== dow) continue;
      const result = executeAutomationRule({ db, dbPath, dataDir, rule: r });
      triggered.push({ ruleId: r.id, ruleName: r.name, ...result });
    }
    return sendJson(res, 200, { triggered }), true;
  }

  const runMatch = pathname.match(/^\/api\/automations\/(\d+)\/run$/);
  if (runMatch && method === 'POST') {
    const id = Number(runMatch[1]);
    const rule = db.prepare('SELECT * FROM automation_rules WHERE id = ?').get(id);
    if (!rule) return sendJson(res, 404, { error: '规则不存在' }), true;
    const result = executeAutomationRule({ db, dbPath, dataDir, rule });
    return sendJson(res, 200, result), true;
  }

  const ruleMatch = pathname.match(/^\/api\/automations\/(\d+)$/);
  if (ruleMatch) {
    const id = Number(ruleMatch[1]);
    const existing = db.prepare('SELECT * FROM automation_rules WHERE id = ?').get(id);
    if (!existing) return sendJson(res, 404, { error: '规则不存在' }), true;

    if (method === 'PATCH') {
      const body = await readJsonBody(req);
      const cfgJson = body.action_config !== undefined
        ? JSON.stringify(body.action_config)
        : (body.action_config_json !== undefined ? String(body.action_config_json) : existing.action_config_json);
      db.prepare(`
        UPDATE automation_rules
        SET name = ?, trigger_type = ?, trigger_time = ?, trigger_day = ?, action_type = ?, action_config_json = ?, enabled = ?
        WHERE id = ?
      `).run(
        body.name !== undefined ? String(body.name).trim().slice(0, 80) || existing.name : existing.name,
        body.trigger_type !== undefined ? String(body.trigger_type) : existing.trigger_type,
        body.trigger_time !== undefined ? String(body.trigger_time) : existing.trigger_time,
        body.trigger_day !== undefined ? String(body.trigger_day) : existing.trigger_day,
        body.action_type !== undefined ? String(body.action_type) : existing.action_type,
        cfgJson,
        body.enabled !== undefined ? (body.enabled ? 1 : 0) : existing.enabled,
        id,
      );
      const rule = db.prepare('SELECT * FROM automation_rules WHERE id = ?').get(id);
      return sendJson(res, 200, { rule }), true;
    }

    if (method === 'DELETE') {
      db.prepare('DELETE FROM automation_rules WHERE id = ?').run(id);
      return sendJson(res, 200, { ok: true }), true;
    }
  }

  return false;
}
