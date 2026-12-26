import { getTodayStr } from '../db.js';
import { recordTrashItem } from './healthTrash.js';

/**
 * Tasks, Task Sets, Templates, Goal Snapshots, and Goals routes extracted from server/index.js (#4.2).
 */
export async function handleTaskGoalRoutes({ req, res, pathname, method, db, sendJson, readJsonBody, computeTaskStreak }) {
  // --- Task Sets CRUD (Sub-collections per module) ---
  if (method === 'POST' && pathname === '/api/task-sets') {
    const body = await readJsonBody(req);
    const name = String(body.name || '').trim().slice(0, 32);
    if (!name) return sendJson(res, 400, { error: '任务集名称不能为空' }), true;
    const moduleId = String(body.module || 'research').trim();
    const icon = String(body.icon || '📁').trim().slice(0, 4) || '📁';
    const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? String(body.color) : '#5e8b49';
    const info = db.prepare('INSERT INTO task_sets (module, name, icon, color, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(moduleId, name, icon, color, new Date().toISOString());
    return sendJson(res, 201, { taskSet: db.prepare('SELECT * FROM task_sets WHERE id = ?').get(info.lastInsertRowid) }), true;
  }

  const taskSetMatch = pathname.match(/^\/api\/task-sets\/(\d+)$/);
  if (taskSetMatch) {
    const sid = Number(taskSetMatch[1]);
    const existing = db.prepare('SELECT * FROM task_sets WHERE id = ?').get(sid);
    if (!existing) return sendJson(res, 404, { error: '任务集不存在' }), true;
    if (method === 'PATCH') {
      const body = await readJsonBody(req);
      db.prepare('UPDATE task_sets SET module = ?, name = ?, icon = ?, color = ?, is_archived = ? WHERE id = ?').run(
        body.module !== undefined ? String(body.module) : existing.module,
        body.name !== undefined ? String(body.name).trim().slice(0, 32) || existing.name : existing.name,
        body.icon !== undefined ? String(body.icon).trim().slice(0, 4) || existing.icon : existing.icon,
        /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? String(body.color) : existing.color,
        body.is_archived !== undefined ? (body.is_archived ? 1 : 0) : (existing.is_archived || 0),
        sid,
      );
      return sendJson(res, 200, { taskSet: db.prepare('SELECT * FROM task_sets WHERE id = ?').get(sid) }), true;
    }
    if (method === 'DELETE') {
      db.prepare('UPDATE tasks SET task_set_id = 0 WHERE task_set_id = ?').run(sid);
      db.prepare('DELETE FROM task_sets WHERE id = ?').run(sid);
      return sendJson(res, 200, { ok: true }), true;
    }
  }

  // Save task set as reusable template
  const saveTplMatch = pathname.match(/^\/api\/task-sets\/(\d+)\/save-template$/);
  if (saveTplMatch && method === 'POST') {
    const sid = Number(saveTplMatch[1]);
    const ts = db.prepare('SELECT * FROM task_sets WHERE id = ?').get(sid);
    if (!ts) return sendJson(res, 404, { error: '任务集不存在' }), true;
    const setTasks = db.prepare('SELECT title, priority, notes, subtasks_json, recurrence_type, recurrence_days FROM tasks WHERE task_set_id = ? ORDER BY sort_order ASC, id ASC').all(sid);
    const info = db.prepare('INSERT INTO task_set_templates (module, name, icon, color, tasks_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(ts.module, ts.name, ts.icon, ts.color, JSON.stringify(setTasks), new Date().toISOString());
    return sendJson(res, 201, { template: db.prepare('SELECT * FROM task_set_templates WHERE id = ?').get(info.lastInsertRowid) }), true;
  }

  const applyTplMatch = pathname.match(/^\/api\/task-set-templates\/(\d+)\/apply$/);
  if (applyTplMatch && method === 'POST') {
    const tid = Number(applyTplMatch[1]);
    const tpl = db.prepare('SELECT * FROM task_set_templates WHERE id = ?').get(tid);
    if (!tpl) return sendJson(res, 404, { error: '模板不存在' }), true;
    const body = await readJsonBody(req);
    const nowIso = new Date().toISOString();
    const today = getTodayStr();
    const setName = String(body.name || tpl.name).trim().slice(0, 32) || tpl.name;
    const setInfo = db.prepare('INSERT INTO task_sets (module, name, icon, color, is_archived, created_at) VALUES (?, ?, ?, ?, 0, ?)')
      .run(tpl.module, setName, tpl.icon, tpl.color, nowIso);
    const newSetId = Number(setInfo.lastInsertRowid);
    let tplTasks = [];
    try { tplTasks = JSON.parse(tpl.tasks_json || '[]'); } catch { tplTasks = []; }
    const insTask = db.prepare(`
      INSERT INTO tasks (title, module, priority, due_date, done, file_id, notes, is_daily, last_done_date, task_set_id, subtasks_json, sort_order, remind_time, recurrence_type, recurrence_days, done_dates_json, streak, skipped_date, created_at)
      VALUES (?, ?, ?, ?, 0, NULL, ?, ?, '', ?, ?, ?, '', ?, ?, '[]', 0, '', ?)
    `);
    tplTasks.forEach((item, idx) => {
      const rec = item.recurrence_type && item.recurrence_type !== 'none' ? item.recurrence_type : 'none';
      insTask.run(
        String(item.title || '').trim() || '模板任务',
        tpl.module,
        item.priority || 'P1',
        today,
        item.notes || '',
        rec !== 'none' ? 1 : 0,
        newSetId,
        item.subtasks_json || '[]',
        idx + 1,
        rec,
        item.recurrence_days || '',
        nowIso,
      );
    });
    return sendJson(res, 201, { taskSet: db.prepare('SELECT * FROM task_sets WHERE id = ?').get(newSetId), count: tplTasks.length }), true;
  }

  const delTplMatch = pathname.match(/^\/api\/task-set-templates\/(\d+)$/);
  if (delTplMatch && method === 'DELETE') {
    db.prepare('DELETE FROM task_set_templates WHERE id = ?').run(Number(delTplMatch[1]));
    return sendJson(res, 200, { ok: true }), true;
  }

  // Goal Weekly Snapshots
  if (pathname === '/api/goal-snapshots' && method === 'POST') {
    const body = await readJsonBody(req);
    const nowDt = new Date();
    const dow = (nowDt.getDay() + 6) % 7;
    const startDt = new Date(nowDt.getFullYear(), nowDt.getMonth(), nowDt.getDate() - dow);
    const endDt = new Date(startDt.getFullYear(), startDt.getMonth(), startDt.getDate() + 6);
    const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const weekStart = String(body.week_start || fmt(startDt));
    const weekEnd = String(body.week_end || fmt(endDt));
    const weekLabel = String(body.week_label || `${weekStart.slice(5)} ~ ${weekEnd.slice(5)}`);
    const goalsRows = db.prepare('SELECT module, module_name, icon, week_goal, stage_goal FROM goals ORDER BY id ASC').all();
    const doneTasks = db.prepare('SELECT title, module, priority, due_date FROM tasks WHERE done = 1 AND due_date >= ? AND due_date <= ? ORDER BY id DESC')
      .all(weekStart, weekEnd);
    const info = db.prepare('INSERT INTO goal_snapshots (week_label, week_start, week_end, goals_json, completed_tasks_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(weekLabel, weekStart, weekEnd, JSON.stringify(goalsRows), JSON.stringify(doneTasks), new Date().toISOString());
    return sendJson(res, 201, { snapshot: db.prepare('SELECT * FROM goal_snapshots WHERE id = ?').get(info.lastInsertRowid) }), true;
  }

  const delSnapMatch = pathname.match(/^\/api\/goal-snapshots\/(\d+)$/);
  if (delSnapMatch && method === 'DELETE') {
    db.prepare('DELETE FROM goal_snapshots WHERE id = ?').run(Number(delSnapMatch[1]));
    return sendJson(res, 200, { ok: true }), true;
  }

  // --- Tasks CRUD ---
  if (method === 'POST' && pathname === '/api/tasks') {
    const body = await readJsonBody(req);
    const title = String(body.title || '').trim();
    if (!title) return sendJson(res, 400, { error: '任务内容不能为空' }), true;

    const nowIso = new Date().toISOString();
    const recType = ['none', 'daily', 'weekdays', 'weekly', 'monthly'].includes(String(body.recurrence_type || ''))
      ? String(body.recurrence_type)
      : (body.is_daily ? 'daily' : 'none');
    const isDaily = recType !== 'none' ? 1 : 0;
    const recDays = String(body.recurrence_days || '').trim().slice(0, 32);
    const taskSetId = Number(body.task_set_id || 0);
    const remindTime = /^\d{2}:\d{2}$/.test(String(body.remind_time || '')) ? String(body.remind_time) : '';
    const subtasksJson = typeof body.subtasks_json === 'string'
      ? body.subtasks_json
      : JSON.stringify(Array.isArray(body.subtasks) ? body.subtasks : []);
    const info = db.prepare(`
      INSERT INTO tasks (title, module, priority, due_date, done, file_id, notes, is_daily, last_done_date, task_set_id, subtasks_json, sort_order, remind_time, recurrence_type, recurrence_days, done_dates_json, streak, skipped_date, created_at)
      VALUES (?, ?, ?, ?, 0, ?, ?, ?, '', ?, ?, 0, ?, ?, ?, '[]', 0, '', ?)
    `).run(
      title,
      body.module || 'temp',
      body.priority || 'P1',
      body.due_date || getTodayStr(),
      body.file_id ? Number(body.file_id) : null,
      body.notes || '',
      isDaily,
      taskSetId,
      subtasksJson,
      remindTime,
      recType,
      recDays,
      nowIso,
    );
    const task = db.prepare(`
      SELECT t.*, f.original_name AS file_name, ts.name AS task_set_name, ts.icon AS task_set_icon
      FROM tasks t
      LEFT JOIN files f ON t.file_id = f.id
      LEFT JOIN task_sets ts ON t.task_set_id = ts.id
      WHERE t.id = ?
    `).get(info.lastInsertRowid);
    return sendJson(res, 201, { task }), true;
  }

  if (method === 'POST' && pathname === '/api/tasks/batch') {
    const body = await readJsonBody(req);
    const items = Array.isArray(body.tasks) ? body.tasks : [];
    if (!items.length) return sendJson(res, 400, { error: '没有可导入的任务' }), true;

    const nowIso = new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO tasks (title, module, priority, due_date, done, file_id, notes, created_at)
      VALUES (?, ?, ?, ?, 0, ?, ?, ?)
    `);
    const created = [];
    for (const item of items) {
      const title = String(item.title || '').trim();
      if (!title) continue;
      const info = stmt.run(
        title,
        item.module || 'research',
        item.priority || 'P1',
        item.due_date || getTodayStr(),
        item.file_id ? Number(item.file_id) : null,
        item.notes || '',
        nowIso,
      );
      created.push(db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid));
    }
    return sendJson(res, 201, { tasks: created }), true;
  }

  if (method === 'POST' && pathname === '/api/tasks/reorder') {
    const body = await readJsonBody(req);
    const orderedIds = Array.isArray(body.orderedIds) ? body.orderedIds.map(Number).filter(Boolean) : [];
    const stmt = db.prepare('UPDATE tasks SET sort_order = ? WHERE id = ?');
    orderedIds.forEach((tid, idx) => stmt.run(idx + 1, tid));
    return sendJson(res, 200, { ok: true }), true;
  }

  if (method === 'POST' && pathname === '/api/tasks/batch-action') {
    const body = await readJsonBody(req);
    const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Boolean) : [];
    const action = String(body.action || '');
    if (!ids.length) return sendJson(res, 400, { error: '未选择任务' }), true;
    const today = getTodayStr();
    const tmrDt = new Date(Date.now() + 86400000);
    const tomorrow = `${tmrDt.getFullYear()}-${String(tmrDt.getMonth() + 1).padStart(2, '0')}-${String(tmrDt.getDate()).padStart(2, '0')}`;
    const nowIso = new Date().toISOString();

    for (const tid of ids) {
      if (action === 'done') {
        db.prepare('UPDATE tasks SET done = 1, done_at = ? WHERE id = ?').run(nowIso, tid);
      } else if (action === 'tomorrow') {
        db.prepare('UPDATE tasks SET due_date = ? WHERE id = ?').run(tomorrow, tid);
      } else if (action === 'today') {
        db.prepare('UPDATE tasks SET due_date = ? WHERE id = ?').run(today, tid);
      } else if (action === 'move_set') {
        db.prepare('UPDATE tasks SET task_set_id = ? WHERE id = ?').run(Number(body.task_set_id || 0), tid);
      } else if (action === 'move_module') {
        db.prepare('UPDATE tasks SET module = ?, task_set_id = 0 WHERE id = ?').run(String(body.module || 'temp'), tid);
      } else if (action === 'delete') {
        const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(tid);
        if (existing) recordTrashItem(db, { itemType: 'task', originalId: existing.id, title: existing.title, payload: existing });
        db.prepare('DELETE FROM tasks WHERE id = ?').run(tid);
      }
    }
    return sendJson(res, 200, { ok: true, count: ids.length }), true;
  }

  const taskMatch = pathname.match(/^\/api\/tasks\/(\d+)$/);
  if (taskMatch) {
    const id = Number(taskMatch[1]);
    if (method === 'PATCH') {
      const body = await readJsonBody(req);
      const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
      if (!existing) return sendJson(res, 404, { error: '任务不存在' }), true;

      const today = getTodayStr();
      const doneVal = body.done !== undefined ? (body.done ? 1 : 0) : existing.done;
      let recTypeVal = existing.recurrence_type || (existing.is_daily ? 'daily' : 'none');
      if (body.recurrence_type !== undefined && ['none', 'daily', 'weekdays', 'weekly', 'monthly'].includes(String(body.recurrence_type))) {
        recTypeVal = String(body.recurrence_type);
      } else if (body.is_daily !== undefined) {
        recTypeVal = body.is_daily ? (recTypeVal === 'none' ? 'daily' : recTypeVal) : 'none';
      }
      const isDailyVal = recTypeVal !== 'none' ? 1 : 0;
      const recDaysVal = body.recurrence_days !== undefined ? String(body.recurrence_days).trim().slice(0, 32) : (existing.recurrence_days || '');
      const taskSetIdVal = body.task_set_id !== undefined ? Number(body.task_set_id || 0) : (existing.task_set_id || 0);
      const subtasksJsonVal = body.subtasks_json !== undefined
        ? String(body.subtasks_json)
        : (Array.isArray(body.subtasks) ? JSON.stringify(body.subtasks) : (existing.subtasks_json || '[]'));
      const remindTimeVal = body.remind_time !== undefined
        ? (/^\d{2}:\d{2}$/.test(String(body.remind_time)) ? String(body.remind_time) : '')
        : (existing.remind_time || '');
      const skippedDateVal = body.skipped_date !== undefined ? String(body.skipped_date).slice(0, 10) : (existing.skipped_date || '');
      const sortOrderVal = body.sort_order !== undefined ? Number(body.sort_order || 0) : (existing.sort_order || 0);

      const doneAt = doneVal === 1 ? new Date().toISOString() : null;
      const lastDoneDate = isDailyVal === 1
        ? (doneVal === 1 ? today : '')
        : (existing.last_done_date || '');
      const nextDueDate = body.due_date !== undefined
        ? body.due_date
        : (isDailyVal === 1 && doneVal === 1 ? today : existing.due_date);

      let doneDatesArr = [];
      try {
        doneDatesArr = JSON.parse(existing.done_dates_json || '[]');
        if (!Array.isArray(doneDatesArr)) doneDatesArr = [];
      } catch { doneDatesArr = []; }
      if (isDailyVal === 1 && body.done !== undefined) {
        const set = new Set(doneDatesArr);
        if (doneVal === 1) set.add(today);
        else set.delete(today);
        doneDatesArr = Array.from(set).sort().slice(-60);
      }
      const nextStreak = isDailyVal === 1 ? computeTaskStreak(doneDatesArr, today) : (existing.streak || 0);

      db.prepare(`
        UPDATE tasks
        SET title = ?, module = ?, priority = ?, due_date = ?, done = ?, done_at = ?, file_id = ?, notes = ?,
            is_daily = ?, last_done_date = ?, task_set_id = ?, subtasks_json = ?, sort_order = ?,
            remind_time = ?, recurrence_type = ?, recurrence_days = ?, done_dates_json = ?, streak = ?, skipped_date = ?
        WHERE id = ?
      `).run(
        body.title !== undefined ? String(body.title).trim() : existing.title,
        body.module !== undefined ? body.module : existing.module,
        body.priority !== undefined ? body.priority : existing.priority,
        nextDueDate,
        doneVal,
        doneAt,
        body.file_id !== undefined ? (body.file_id ? Number(body.file_id) : null) : existing.file_id,
        body.notes !== undefined ? String(body.notes) : existing.notes,
        isDailyVal,
        lastDoneDate,
        taskSetIdVal,
        subtasksJsonVal,
        sortOrderVal,
        remindTimeVal,
        recTypeVal,
        recDaysVal,
        JSON.stringify(doneDatesArr),
        nextStreak,
        skippedDateVal,
        id,
      );
      const task = db.prepare(`
        SELECT t.*, f.original_name AS file_name, ts.name AS task_set_name, ts.icon AS task_set_icon
        FROM tasks t
        LEFT JOIN files f ON t.file_id = f.id
        LEFT JOIN task_sets ts ON t.task_set_id = ts.id
        WHERE t.id = ?
      `).get(id);
      return sendJson(res, 200, { task }), true;
    }
    if (method === 'DELETE') {
      const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
      if (existing) recordTrashItem(db, { itemType: 'task', originalId: existing.id, title: existing.title, payload: existing });
      db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
      return sendJson(res, 200, { ok: true }), true;
    }
  }

  // --- Goals ---
  const goalMatch = pathname.match(/^\/api\/goals\/(\d+)$/);
  if (goalMatch && method === 'PATCH') {
    const id = Number(goalMatch[1]);
    const existing = db.prepare('SELECT * FROM goals WHERE id = ?').get(id);
    if (!existing) return sendJson(res, 404, { error: '目标不存在' }), true;
    const body = await readJsonBody(req);
    const clamp = (n) => Math.max(0, Math.min(100, Number(n)));

    db.prepare(`
      UPDATE goals
      SET week_goal = ?, week_pct = ?, stage_goal = ?, stage_pct = ?, updated_at = ?
      WHERE id = ?
    `).run(
      body.week_goal !== undefined ? String(body.week_goal) : existing.week_goal,
      body.week_pct !== undefined ? clamp(body.week_pct) : existing.week_pct,
      body.stage_goal !== undefined ? String(body.stage_goal) : existing.stage_goal,
      body.stage_pct !== undefined ? clamp(body.stage_pct) : existing.stage_pct,
      new Date().toISOString(),
      id,
    );
    return sendJson(res, 200, { goal: db.prepare('SELECT * FROM goals WHERE id = ?').get(id) }), true;
  }

  return false;
}
