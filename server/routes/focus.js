import { getSettingsMap, getTodayStr } from '../db.js';
import { chatWithAi, isAiConfigured } from '../ai.js';

/**
 * Focus Studio (Collections, Todos, Check-ins, Sessions & AI Coach) routes (#4.A).
 */
export async function handleFocusRoutes({ req, res, urlObj, pathname, method, db, dataDir, sendJson, readJsonBody }) {
      // --- Focus Studio (TomatoToDo Clone) ---
      if (pathname === '/api/focus/dashboard' && method === 'GET') {
        const today = getTodayStr();
        const dateParam = String(urlObj.searchParams.get('date') || today).slice(0, 10);
        const monthParam = String(urlObj.searchParams.get('month') || dateParam.slice(0, 7)).slice(0, 7);
        const settings = getSettingsMap(db);
        const collections = db.prepare('SELECT * FROM focus_collections ORDER BY id ASC').all();
        const todos = db.prepare('SELECT * FROM focus_todos ORDER BY is_pinned DESC, sort_order ASC, id DESC').all();
        const sessions = db.prepare('SELECT * FROM focus_sessions WHERE focus_date = ? ORDER BY id DESC').all(dateParam);
        const recentSessions = db.prepare('SELECT * FROM focus_sessions ORDER BY id DESC LIMIT 120').all();
        const allSessions = db.prepare('SELECT id, todo_id, title, tag, mode, started_at, ended_at, duration_min, note, interrupt_reason, status, focus_date FROM focus_sessions ORDER BY id DESC').all();

        const todayStats = db.prepare("SELECT COUNT(*) AS count, COALESCE(SUM(duration_min), 0) AS minutes FROM focus_sessions WHERE focus_date = ?").get(dateParam);
        const totalStats = db.prepare("SELECT COUNT(*) AS count, COALESCE(SUM(duration_min), 0) AS minutes, COUNT(DISTINCT focus_date) AS days FROM focus_sessions").get();

        // 7-day focus minutes trend
        const trend7 = [];
        for (let i = 6; i >= 0; i--) {
          const dt = new Date(Date.now() - i * 86400000);
          const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
          const row = db.prepare('SELECT COALESCE(SUM(duration_min), 0) AS mins, COUNT(*) AS cnt FROM focus_sessions WHERE focus_date = ?').get(ds);
          trend7.push({ date: ds, label: i === 0 ? '今天' : `${dt.getMonth() + 1}/${dt.getDate()}`, minutes: row.mins, count: row.cnt });
        }

        // Current week (Mon..Sun) goal progress (#24)
        const nowDt = new Date();
        const dayOfWeek = (nowDt.getDay() + 6) % 7; // Mon=0..Sun=6
        const weekStartDt = new Date(nowDt.getFullYear(), nowDt.getMonth(), nowDt.getDate() - dayOfWeek);
        const weekStartStr = `${weekStartDt.getFullYear()}-${String(weekStartDt.getMonth() + 1).padStart(2, '0')}-${String(weekStartDt.getDate()).padStart(2, '0')}`;
        const weekRow = db.prepare('SELECT COALESCE(SUM(duration_min), 0) AS mins, COUNT(*) AS cnt FROM focus_sessions WHERE focus_date >= ?').get(weekStartStr);
        const goalHours = Math.max(1, Math.min(120, Number(settings.focus_weekly_goal_hours || 25)));
        const goalMinutes = goalHours * 60;
        const weeklyGoal = {
          goalHours,
          goalMinutes,
          weekMinutes: weekRow.mins,
          weekCount: weekRow.cnt,
          pct: Math.min(100, Math.round((weekRow.mins / goalMinutes) * 100)),
          remainingMinutes: Math.max(0, goalMinutes - weekRow.mins),
        };

        // Tag distribution (last 30 days)
        const since30 = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
        const tagRows = db.prepare(`
          SELECT tag, COALESCE(SUM(duration_min), 0) AS minutes, COUNT(*) AS count
          FROM focus_sessions WHERE focus_date >= ?
          GROUP BY tag ORDER BY minutes DESC
        `).all(since30);

        const interruptStats = db.prepare(`
          SELECT interrupt_reason AS reason, COUNT(*) AS count
          FROM focus_sessions WHERE interrupt_reason != ''
          GROUP BY interrupt_reason ORDER BY count DESC
        `).all();

        // 24-hour Golden Time Heatmap (#20)
        const hourlyMap = Array.from({ length: 24 }, (_, h) => ({ hour: h, minutes: 0, count: 0, doneCount: 0 }));
        for (const s of allSessions) {
          if (!s.started_at) continue;
          const d = new Date(s.started_at);
          if (Number.isNaN(d.getTime())) continue;
          const hr = d.getHours();
          hourlyMap[hr].minutes += Number(s.duration_min || 0);
          hourlyMap[hr].count += 1;
          if (s.status !== 'stopped') hourlyMap[hr].doneCount += 1;
        }

        // Collection dimension comparison (#23)
        const todoColMap = new Map(todos.map((t) => [t.id, t.collection_id || 0]));
        const colLookup = new Map(collections.map((c) => [c.id, c]));
        const colAgg = new Map();
        for (const s of allSessions) {
          const cid = s.todo_id > 0 ? (todoColMap.get(s.todo_id) || 0) : 0;
          const col = colLookup.get(cid);
          const key = col ? `col-${col.id}` : 'col-0';
          if (!colAgg.has(key)) {
            colAgg.set(key, {
              id: col ? col.id : 0,
              name: col ? col.name : '自由 / 未归类',
              icon: col ? col.icon : '🍅',
              color: col ? col.color : '#8b9d83',
              minutes: 0,
              count: 0,
            });
          }
          const item = colAgg.get(key);
          item.minutes += Number(s.duration_min || 0);
          item.count += 1;
        }
        const collectionDist = Array.from(colAgg.values()).sort((a, b) => b.minutes - a.minutes);

        // Monthly Calendar Heatmap & Streak Stats (#29)
        const [mY, mM] = monthParam.split('-').map(Number);
        const safeY = Number.isFinite(mY) ? mY : nowDt.getFullYear();
        const safeM = Number.isFinite(mM) && mM >= 1 && mM <= 12 ? mM : (nowDt.getMonth() + 1);
        const normMonth = `${safeY}-${String(safeM).padStart(2, '0')}`;
        const daysInMonth = new Date(safeY, safeM, 0).getDate();
        const monthRows = db.prepare(`
          SELECT focus_date AS date, COALESCE(SUM(duration_min), 0) AS minutes, COUNT(*) AS count
          FROM focus_sessions WHERE focus_date LIKE ?
          GROUP BY focus_date
        `).all(`${normMonth}-%`);
        const monthMap = new Map(monthRows.map((r) => [r.date, r]));
        const monthCalendar = [];
        let mTotal = 0;
        let mActive = 0;
        let peakDate = '';
        let peakMinutes = 0;
        for (let d = 1; d <= daysInMonth; d++) {
          const ds = `${normMonth}-${String(d).padStart(2, '0')}`;
          const hit = monthMap.get(ds);
          const mins = hit ? Number(hit.minutes || 0) : 0;
          const cnt = hit ? Number(hit.count || 0) : 0;
          if (mins > 0) {
            mTotal += mins;
            mActive += 1;
            if (mins > peakMinutes) { peakMinutes = mins; peakDate = ds; }
          }
          monthCalendar.push({ date: ds, day: d, minutes: mins, count: cnt });
        }

        // Global streaks across all focus_dates with duration > 0
        const activeDates = db.prepare('SELECT DISTINCT focus_date AS d FROM focus_sessions WHERE duration_min > 0 ORDER BY focus_date ASC').all().map((r) => r.d);
        let longestStreak = 0;
        let run = 0;
        let prevTs = null;
        for (const ds of activeDates) {
          const ts = new Date(`${ds}T00:00:00`).getTime();
          if (prevTs !== null && Math.round((ts - prevTs) / 86400000) === 1) run += 1;
          else run = 1;
          if (run > longestStreak) longestStreak = run;
          prevTs = ts;
        }
        let currentStreak = 0;
        const activeSet = new Set(activeDates);
        for (let offset = 0; offset < 365; offset++) {
          const dt = new Date(Date.now() - offset * 86400000);
          const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
          if (activeSet.has(ds)) currentStreak += 1;
          else if (offset > 0) break;
        }

        // Diary wall (#22)
        const diaryEntries = db.prepare("SELECT * FROM focus_sessions WHERE note != '' ORDER BY id DESC LIMIT 60").all();

        // Milestones & Study Contract (#28)
        const totalHours = Number((totalStats.minutes / 60).toFixed(1));
        const milestoneTiers = [
          { hours: 1, title: '初露锋芒', icon: '🌱', desc: '累计专注满 1 小时' },
          { hours: 10, title: '渐入佳境', icon: '🌿', desc: '累计专注满 10 小时' },
          { hours: 25, title: '心流学者', icon: '🍃', desc: '累计专注满 25 小时' },
          { hours: 50, title: '自习室常驻', icon: '🌲', desc: '累计专注满 50 小时' },
          { hours: 100, title: '百小时大师', icon: '🏆', desc: '累计专注满 100 小时' },
          { hours: 250, title: '时间炼金术士', icon: '💎', desc: '累计专注满 250 小时' },
          { hours: 500, title: '传奇自律王', icon: '👑', desc: '累计专注满 500 小时' },
        ].map((m) => ({ ...m, unlocked: totalHours >= m.hours }));

        return sendJson(res, 200, {
          today,
          date: dateParam,
          month: normMonth,
          collections,
          todos,
          sessions,
          recentSessions,
          interruptStats,
          stats: {
            todayMinutes: todayStats.minutes,
            todayCount: todayStats.count,
            totalMinutes: totalStats.minutes,
            totalHours,
            totalCount: totalStats.count,
            activeDays: totalStats.days,
            avgDailyMinutes: totalStats.days > 0 ? Math.round(totalStats.minutes / totalStats.days) : 0,
            currentStreak,
            longestStreak,
          },
          weeklyGoal,
          trend7,
          tagDist: tagRows,
          hourlyHeatmap: hourlyMap,
          collectionDist,
          monthCalendar,
          monthStats: {
            month: normMonth,
            totalMinutes: mTotal,
            activeDays: mActive,
            avgDailyMinutes: mActive > 0 ? Math.round(mTotal / mActive) : 0,
            peakDate,
            peakMinutes,
          },
          diaryEntries,
          milestones: milestoneTiers,
          contract: {
            title: settings.focus_contract_title || '考前冲刺自习契约',
            targetHours: Math.max(1, Number(settings.focus_contract_target_hours || 100)),
            deadline: settings.focus_contract_deadline || '',
          },
        }), true;
      }

      if (pathname === '/api/focus/collections' && method === 'POST') {
        const body = await readJsonBody(req);
        const name = String(body.name || '').trim().slice(0, 24);
        if (!name) return sendJson(res, 400, { error: '待办集名称不能为空' }), true;
        const icon = String(body.icon || '📁').trim().slice(0, 4) || '📁';
        const color = /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? String(body.color) : '#5e8b49';
        const info = db.prepare('INSERT INTO focus_collections (name, icon, color, created_at) VALUES (?, ?, ?, ?)')
          .run(name, icon, color, new Date().toISOString());
        return sendJson(res, 201, { collection: db.prepare('SELECT * FROM focus_collections WHERE id = ?').get(info.lastInsertRowid) }), true;
      }

      const focusColMatch = pathname.match(/^\/api\/focus\/collections\/(\d+)$/);
      if (focusColMatch) {
        const cid = Number(focusColMatch[1]);
        const existing = db.prepare('SELECT * FROM focus_collections WHERE id = ?').get(cid);
        if (!existing) return sendJson(res, 404, { error: '待办集不存在' }), true;
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          db.prepare('UPDATE focus_collections SET name = ?, icon = ?, color = ? WHERE id = ?').run(
            body.name !== undefined ? String(body.name).trim().slice(0, 24) || existing.name : existing.name,
            body.icon !== undefined ? String(body.icon).trim().slice(0, 4) || existing.icon : existing.icon,
            /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? String(body.color) : existing.color,
            cid,
          );
          return sendJson(res, 200, { collection: db.prepare('SELECT * FROM focus_collections WHERE id = ?').get(cid) }), true;
        }
        if (method === 'DELETE') {
          db.prepare('UPDATE focus_todos SET collection_id = 0 WHERE collection_id = ?').run(cid);
          db.prepare('DELETE FROM focus_collections WHERE id = ?').run(cid);
          return sendJson(res, 200, { ok: true }), true;
        }
      }

      if (pathname === '/api/focus/todos' && method === 'POST') {
        const body = await readJsonBody(req);
        const title = String(body.title || '').trim();
        if (!title) return sendJson(res, 400, { error: '专注待办名称不能为空' }), true;
        const mode = body.mode === 'countup' ? 'countup' : 'countdown';
        const durationMin = mode === 'countup' ? 0 : Math.max(1, Math.min(180, Number(body.duration_min || 25)));
        const tag = String(body.tag || '学习').trim().slice(0, 16) || '学习';
        const collectionId = Math.max(0, Number(body.collection_id || 0));
        const targetCount = Math.max(1, Math.min(20, Number(body.target_count || 1)));
        const isHabit = body.is_habit ? 1 : 0;
        const nowIso = new Date().toISOString();
        const info = db.prepare(`
          INSERT INTO focus_todos (collection_id, title, tag, duration_min, mode, target_count, completed_count, total_minutes, is_habit, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
        `).run(collectionId, title, tag, durationMin, mode, targetCount, isHabit, nowIso);
        return sendJson(res, 201, { todo: db.prepare('SELECT * FROM focus_todos WHERE id = ?').get(info.lastInsertRowid) }), true;
      }

      if (pathname === '/api/focus/todos/reorder' && method === 'POST') {
        const body = await readJsonBody(req);
        const ids = Array.isArray(body.orderedIds) ? body.orderedIds.map(Number).filter(Boolean) : [];
        const stmt = db.prepare('UPDATE focus_todos SET sort_order = ? WHERE id = ?');
        ids.forEach((id, idx) => stmt.run(idx + 1, id));
        return sendJson(res, 200, { ok: true }), true;
      }

      const focusCheckinMatch = pathname.match(/^\/api\/focus\/todos\/(\d+)\/checkin$/);
      if (focusCheckinMatch && method === 'POST') {
        const id = Number(focusCheckinMatch[1]);
        const td = db.prepare('SELECT * FROM focus_todos WHERE id = ?').get(id);
        if (!td) return sendJson(res, 404, { error: '习惯不存在' }), true;
        const today = getTodayStr();
        if (td.last_checkin_date === today) {
          return sendJson(res, 200, { todo: td, alreadyChecked: true }), true;
        }
        const yest = new Date(Date.now() - 86400000);
        const yestStr = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;
        const nextStreak = td.last_checkin_date === yestStr ? (td.streak || 0) + 1 : 1;
        db.prepare('UPDATE focus_todos SET streak = ?, last_checkin_date = ?, completed_count = completed_count + 1 WHERE id = ?')
          .run(nextStreak, today, id);
        return sendJson(res, 200, { todo: db.prepare('SELECT * FROM focus_todos WHERE id = ?').get(id) }), true;
      }

      const focusTodoMatch = pathname.match(/^\/api\/focus\/todos\/(\d+)$/);
      if (focusTodoMatch) {
        const id = Number(focusTodoMatch[1]);
        const existing = db.prepare('SELECT * FROM focus_todos WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: '专注待办不存在' }), true;
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          db.prepare('UPDATE focus_todos SET title = ?, tag = ?, duration_min = ?, mode = ?, is_habit = ?, is_pinned = ? WHERE id = ?').run(
            body.title !== undefined ? String(body.title).trim() || existing.title : existing.title,
            body.tag !== undefined ? String(body.tag).trim() || existing.tag : existing.tag,
            body.duration_min !== undefined ? Number(body.duration_min) : existing.duration_min,
            body.mode !== undefined ? String(body.mode) : existing.mode,
            body.is_habit !== undefined ? (body.is_habit ? 1 : 0) : existing.is_habit,
            body.is_pinned !== undefined ? (body.is_pinned ? 1 : 0) : existing.is_pinned,
            id,
          );
          return sendJson(res, 200, { todo: db.prepare('SELECT * FROM focus_todos WHERE id = ?').get(id) }), true;
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM focus_todos WHERE id = ?').run(id);
          return sendJson(res, 200, { ok: true }), true;
        }
      }

      if (pathname === '/api/focus/sessions' && method === 'POST') {
        const body = await readJsonBody(req);
        const todoId = Number(body.todo_id || 0);
        const title = String(body.title || '专注时刻').trim();
        const tag = String(body.tag || '学习').trim().slice(0, 16) || '学习';
        const mode = body.mode === 'countup' ? 'countup' : 'countdown';
        const status = body.status === 'stopped' ? 'stopped' : 'done';
        const durationMin = status === 'stopped'
          ? Math.max(0, Math.min(360, Math.round(Number(body.duration_min || 0))))
          : Math.max(1, Math.min(360, Math.round(Number(body.duration_min || 1))));
        const nowIso = new Date().toISOString();
        const endedAt = String(body.ended_at || nowIso);
        const startedAt = String(body.started_at || new Date(Date.now() - durationMin * 60000).toISOString());
        const focusDate = String(body.focus_date || getTodayStr()).slice(0, 10);
        const note = String(body.note || '').trim().slice(0, 300);
        const interruptReason = String(body.interrupt_reason || '').trim().slice(0, 40);

        const info = db.prepare(`
          INSERT INTO focus_sessions (todo_id, title, tag, mode, started_at, ended_at, duration_min, note, interrupt_reason, status, focus_date)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(todoId, title, tag, mode, startedAt, endedAt, durationMin, note, interruptReason, status, focusDate);

        if (todoId > 0 && status === 'done') {
          db.prepare('UPDATE focus_todos SET completed_count = completed_count + 1, total_minutes = total_minutes + ? WHERE id = ?').run(durationMin, todoId);
        }
        return sendJson(res, 201, { session: db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(info.lastInsertRowid) }), true;
      }

      const focusSessMatch = pathname.match(/^\/api\/focus\/sessions\/(\d+)$/);
      if (focusSessMatch) {
        const sid = Number(focusSessMatch[1]);
        const existing = db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(sid);
        if (!existing) return sendJson(res, 404, { error: '专注记录不存在' }), true;
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const nextDuration = body.duration_min !== undefined
            ? Math.max(1, Math.min(360, Math.round(Number(body.duration_min))))
            : existing.duration_min;
          const nextTitle = body.title !== undefined ? String(body.title).trim().slice(0, 80) || existing.title : existing.title;
          const nextTag = body.tag !== undefined ? String(body.tag).trim().slice(0, 24) || existing.tag : existing.tag;
          const nextNote = body.note !== undefined ? String(body.note).trim().slice(0, 300) : existing.note;
          const nextDate = body.focus_date !== undefined ? String(body.focus_date).slice(0, 10) : existing.focus_date;
          const nextStarted = body.started_at !== undefined ? String(body.started_at) : existing.started_at;
          db.prepare('UPDATE focus_sessions SET title = ?, tag = ?, duration_min = ?, note = ?, focus_date = ?, started_at = ? WHERE id = ?')
            .run(nextTitle, nextTag, nextDuration, nextNote, nextDate, nextStarted, sid);
          if (existing.todo_id > 0 && existing.status === 'done' && nextDuration !== existing.duration_min) {
            db.prepare('UPDATE focus_todos SET total_minutes = MAX(0, total_minutes + ?) WHERE id = ?')
              .run(nextDuration - existing.duration_min, existing.todo_id);
          }
          return sendJson(res, 200, { session: db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(sid) }), true;
        }
        if (method === 'DELETE') {
          if (existing.todo_id > 0 && existing.status === 'done') {
            db.prepare('UPDATE focus_todos SET completed_count = MAX(0, completed_count - 1), total_minutes = MAX(0, total_minutes - ?) WHERE id = ?')
              .run(existing.duration_min, existing.todo_id);
          }
          db.prepare('DELETE FROM focus_sessions WHERE id = ?').run(sid);
          return sendJson(res, 200, { ok: true }), true;
        }
      }

      if (pathname === '/api/focus/ai-coach' && method === 'POST') {
        const settings = getSettingsMap(db);
        const since14 = new Date(Date.now() - 13 * 86400000).toISOString().slice(0, 10);
        const recent = db.prepare('SELECT * FROM focus_sessions WHERE focus_date >= ? ORDER BY id DESC').all(since14);
        const interrupts = db.prepare("SELECT interrupt_reason AS reason, COUNT(*) AS cnt FROM focus_sessions WHERE interrupt_reason != '' GROUP BY interrupt_reason ORDER BY cnt DESC").all();
        const totalMin14 = recent.reduce((acc, s) => acc + Number(s.duration_min || 0), 0);
        const byTag = {};
        const byHour = Array(24).fill(0);
        for (const s of recent) {
          byTag[s.tag || '专注'] = (byTag[s.tag || '专注'] || 0) + Number(s.duration_min || 0);
          const hr = new Date(s.started_at || Date.now()).getHours();
          if (Number.isFinite(hr)) byHour[hr] += Number(s.duration_min || 0);
        }
        const bestHour = byHour.indexOf(Math.max(...byHour));
        const topTags = Object.entries(byTag).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k}(${v}m)`).join('、') || '暂无';
        const topInt = interrupts.slice(0, 3).map((x) => `${x.reason}(${x.cnt}次)`).join('、') || '无中断记录';
        const recentNotes = recent.filter((s) => s.note).slice(0, 6).map((s) => `[${s.focus_date}] ${s.title}: ${s.note}`).join('\n') || '暂无心得';

        if (isAiConfigured(settings)) {
          try {
            const prompt = [
              '请作为用户的「专注复盘教练」，基于最近14天番茄ToDo专注数据进行诊断与下周排期建议（用中文，条理清晰，带可执行动作）：',
              `- 近14天总专注：${totalMin14} 分钟（共 ${recent.length} 条记录）`,
              `- 黄金高效时段：${String(bestHour).padStart(2, '0')}:00 附近`,
              `- 主要投入标签：${topTags}`,
              `- 主要中断原因：${topInt}`,
              `- 近期心得：\n${recentNotes}`,
            ].join('\n');
            const out = await chatWithAi(db, dataDir, prompt, []);
            return sendJson(res, 200, { coachReport: out.reply, aiMode: 'ai' }), true;
          } catch (err) {
            // fallback to local summary below
          }
        }
        const localReport = [
          `### 📊 近 14 天专注复盘诊断（本地智能分析）`,
          `- **累计投入**：近 14 天共专注 **${totalMin14} 分钟**（约 ${(totalMin14 / 60).toFixed(1)} 小时），完成 **${recent.length}** 次记录。`,
          `- **黄金心流时段**：你的专注峰值出现在 **${String(bestHour).padStart(2, '0')}:00 - ${String((bestHour + 1) % 24).padStart(2, '0')}:00**，建议把最难的核心任务排在这个时间窗口。`,
          `- **投入分布**：主力方向为 ${topTags}。`,
          `- **干扰源诊断**：${topInt === '无中断记录' ? '抗干扰表现优秀，保持全屏学霸模式与白噪音即可。' : `高频干扰为「${topInt}」，建议开启全屏学霸模式并提前静音手机。`}`,
          `- **下周排期建议**：每天保底安排 2 个 25m 番茄启动，再逐步拉长到 45m 深度块；结束时记得写一句复盘心得，便于周末回顾。`,
        ].join('\n');
        return sendJson(res, 200, { coachReport: localReport, aiMode: 'local' }), true;
      }

  return false;
}
