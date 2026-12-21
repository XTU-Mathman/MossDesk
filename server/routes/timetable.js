export const DEFAULT_TIMETABLE_PERIODS = [
  { p: 1, start: '08:00', end: '08:45', slot: '上午' },
  { p: 2, start: '08:55', end: '09:40', slot: '上午' },
  { p: 3, start: '10:00', end: '10:45', slot: '上午' },
  { p: 4, start: '10:55', end: '11:40', slot: '上午' },
  { p: 5, start: '14:00', end: '14:45', slot: '下午' },
  { p: 6, start: '14:55', end: '15:40', slot: '下午' },
  { p: 7, start: '16:00', end: '16:45', slot: '下午' },
  { p: 8, start: '16:55', end: '17:40', slot: '下午' },
  { p: 9, start: '19:00', end: '19:45', slot: '晚上' },
  { p: 10, start: '19:55', end: '20:40', slot: '晚上' },
  { p: 11, start: '20:50', end: '21:35', slot: '晚上' },
  { p: 12, start: '21:45', end: '22:30', slot: '晚上' },
];

export async function handleTimetableRoutes({ req, res, pathname, method, db, sendJson, readJsonBody }) {
  if (method === 'GET' && pathname === '/api/timetable') {
    const entries = db.prepare('SELECT * FROM timetable_entries ORDER BY day_of_week ASC, start_period ASC, id ASC').all();
    return sendJson(res, 200, { entries, defaultPeriods: DEFAULT_TIMETABLE_PERIODS }), true;
  }

  if (method === 'POST' && pathname === '/api/timetable') {
    const body = await readJsonBody(req);
    const title = String(body.title || '').trim().slice(0, 80);
    if (!title) return sendJson(res, 400, { error: '请输入课程或日程名称' }), true;
    const day = Math.max(1, Math.min(7, Number(body.day_of_week) || 1));
    const startP = Math.max(1, Math.min(12, Number(body.start_period) || 1));
    const endP = Math.max(startP, Math.min(12, Number(body.end_period) || startP));
    const startW = Math.max(1, Math.min(30, Number(body.start_week) || 1));
    const endW = Math.max(startW, Math.min(30, Number(body.end_week) || 16));
    const weekType = ['all', 'odd', 'even'].includes(body.week_type) ? body.week_type : 'all';
    const kind = ['course', 'meeting', 'study', 'other'].includes(body.kind) ? body.kind : 'course';
    const now = new Date().toISOString();
    const info = db.prepare(`
      INSERT INTO timetable_entries
        (title, teacher, location, day_of_week, start_period, end_period, start_week, end_week, week_type, color, kind, exam_date, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      title,
      String(body.teacher || '').trim().slice(0, 40),
      String(body.location || '').trim().slice(0, 60),
      day,
      startP,
      endP,
      startW,
      endW,
      weekType,
      String(body.color || '#5e8b49').slice(0, 20),
      kind,
      String(body.exam_date || '').trim().slice(0, 20),
      String(body.notes || '').trim().slice(0, 500),
      now,
    );
    const entry = db.prepare('SELECT * FROM timetable_entries WHERE id = ?').get(info.lastInsertRowid);
    return sendJson(res, 201, { entry }), true;
  }

  if (method === 'POST' && pathname === '/api/timetable/import') {
    const body = await readJsonBody(req);
    const list = Array.isArray(body.entries) ? body.entries : [];
    if (!list.length) return sendJson(res, 400, { error: '没有可导入的课表数据' }), true;
    const now = new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO timetable_entries
        (title, teacher, location, day_of_week, start_period, end_period, start_week, end_week, week_type, color, kind, exam_date, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let count = 0;
    for (const item of list.slice(0, 200)) {
      const title = String(item.title || '').trim().slice(0, 80);
      if (!title) continue;
      const day = Math.max(1, Math.min(7, Number(item.day_of_week) || 1));
      const startP = Math.max(1, Math.min(12, Number(item.start_period) || 1));
      const endP = Math.max(startP, Math.min(12, Number(item.end_period) || startP));
      const startW = Math.max(1, Math.min(30, Number(item.start_week) || 1));
      const endW = Math.max(startW, Math.min(30, Number(item.end_week) || 16));
      const weekType = ['all', 'odd', 'even'].includes(item.week_type) ? item.week_type : 'all';
      stmt.run(
        title,
        String(item.teacher || '').trim().slice(0, 40),
        String(item.location || '').trim().slice(0, 60),
        day,
        startP,
        endP,
        startW,
        endW,
        weekType,
        String(item.color || '#5e8b49').slice(0, 20),
        ['course', 'meeting', 'study', 'other'].includes(item.kind) ? item.kind : 'course',
        String(item.exam_date || '').trim().slice(0, 20),
        String(item.notes || '').trim().slice(0, 500),
        now,
      );
      count += 1;
    }
    const entries = db.prepare('SELECT * FROM timetable_entries ORDER BY day_of_week ASC, start_period ASC, id ASC').all();
    return sendJson(res, 200, { imported: count, entries }), true;
  }

  const entryMatch = pathname.match(/^\/api\/timetable\/(\d+)$/);
  if (entryMatch) {
    const id = Number(entryMatch[1]);
    const existing = db.prepare('SELECT * FROM timetable_entries WHERE id = ?').get(id);
    if (!existing) return sendJson(res, 404, { error: '课表项不存在' }), true;

    if (method === 'PATCH') {
      const body = await readJsonBody(req);
      const startP = body.start_period !== undefined ? Math.max(1, Math.min(12, Number(body.start_period) || 1)) : existing.start_period;
      const endP = body.end_period !== undefined ? Math.max(startP, Math.min(12, Number(body.end_period) || startP)) : Math.max(startP, existing.end_period);
      const startW = body.start_week !== undefined ? Math.max(1, Math.min(30, Number(body.start_week) || 1)) : existing.start_week;
      const endW = body.end_week !== undefined ? Math.max(startW, Math.min(30, Number(body.end_week) || 16)) : Math.max(startW, existing.end_week);
      db.prepare(`
        UPDATE timetable_entries
        SET title = ?, teacher = ?, location = ?, day_of_week = ?, start_period = ?, end_period = ?,
            start_week = ?, end_week = ?, week_type = ?, color = ?, kind = ?, exam_date = ?, notes = ?
        WHERE id = ?
      `).run(
        body.title !== undefined ? String(body.title).trim().slice(0, 80) || existing.title : existing.title,
        body.teacher !== undefined ? String(body.teacher).trim().slice(0, 40) : existing.teacher,
        body.location !== undefined ? String(body.location).trim().slice(0, 60) : existing.location,
        body.day_of_week !== undefined ? Math.max(1, Math.min(7, Number(body.day_of_week) || 1)) : existing.day_of_week,
        startP,
        endP,
        startW,
        endW,
        body.week_type !== undefined && ['all', 'odd', 'even'].includes(body.week_type) ? body.week_type : existing.week_type,
        body.color !== undefined ? String(body.color).slice(0, 20) : existing.color,
        body.kind !== undefined && ['course', 'meeting', 'study', 'other'].includes(body.kind) ? body.kind : existing.kind,
        body.exam_date !== undefined ? String(body.exam_date).trim().slice(0, 20) : existing.exam_date,
        body.notes !== undefined ? String(body.notes).trim().slice(0, 500) : existing.notes,
        id,
      );
      const entry = db.prepare('SELECT * FROM timetable_entries WHERE id = ?').get(id);
      return sendJson(res, 200, { entry }), true;
    }

    if (method === 'DELETE') {
      db.prepare('DELETE FROM timetable_entries WHERE id = ?').run(id);
      return sendJson(res, 200, { ok: true }), true;
    }
  }

  return false;
}
