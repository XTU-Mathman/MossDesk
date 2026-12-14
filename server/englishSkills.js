// Skill radar + countdown sprint planner for the English module.

function scoreNorm(label = '') {
  const m = String(label).match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
  if (m && Number(m[2]) > 0) return Math.min(1, Number(m[1]) / Number(m[2]));
  const n = String(label).match(/(\d+(?:\.\d+)?)/);
  return n ? Math.min(1, Number(n[1]) / 9) : null;
}

function fmt(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function computeEnglishSkills(db) {
  const since = fmt(new Date(Date.now() - 29 * 86400000));
  const learned = db.prepare('SELECT COUNT(*) AS c FROM english_vocab WHERE reps > 0').get().c;
  const logs = db.prepare(`
    SELECT COALESCE(SUM(listening_done),0) AS l, COALESCE(SUM(reading_done),0) AS r
    FROM english_study_logs WHERE study_date >= ?
  `).get(since);

  const avgOf = (kind) => {
    const rows = db.prepare("SELECT score_label FROM english_essays WHERE kind = ? ORDER BY id DESC LIMIT 5").all(kind);
    const vals = rows.map((r) => scoreNorm(r.score_label)).filter((v) => v !== null);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };
  const writingAvg = avgOf('writing');
  const speakingAvg = avgOf('speaking');

  const dims = [
    { key: 'vocab', label: '词汇', norm: Math.min(1, learned / 1500), hasData: learned > 0, detail: `已学 ${learned} 词（目标 1500）` },
    { key: 'listening', label: '听力', norm: Math.min(1, logs.l / 20), hasData: logs.l > 0, detail: `近 30 天练习 ${logs.l} 次（目标 20）` },
    { key: 'reading', label: '阅读', norm: Math.min(1, logs.r / 20), hasData: logs.r > 0, detail: `近 30 天练习 ${logs.r} 次（目标 20）` },
    { key: 'writing', label: '写作', norm: writingAvg ?? 0, hasData: writingAvg !== null, detail: writingAvg !== null ? `最近 5 篇 AI 估分均值 ${(writingAvg * 100).toFixed(0)}%` : '暂无 AI 批改记录' },
    { key: 'speaking', label: '口语', norm: speakingAvg ?? 0, hasData: speakingAvg !== null, detail: speakingAvg !== null ? `最近 5 次 AI 估分均值 ${(speakingAvg * 100).toFixed(0)}%` : '暂无口语点评记录' },
  ];

  const trendRows = db.prepare(`
    SELECT kind, score_label, created_at FROM english_essays ORDER BY id DESC LIMIT 30
  `).all().reverse();
  const trend = trendRows
    .map((r) => ({ kind: r.kind, date: String(r.created_at).slice(0, 10), norm: scoreNorm(r.score_label), label: r.score_label }))
    .filter((r) => r.norm !== null);

  const weakest = [...dims].sort((a, b) => a.norm - b.norm)[0];
  return { dims, trend, weakest: { key: weakest.key, label: weakest.label } };
}

const IELTS_ROTATION = [
  '背词复习 + 精听 1 段（听写）',
  '真题精读 1 篇 + 长难句拆解',
  '大作文/小作文 1 篇并 AI 批改',
  '口语 Part 2 一题多用 + 追问模考',
  '听力真题 1 套（Section 1-4）',
  '阅读真题 1 篇（T/F/NG 专项）',
  '错题复盘 + 口语 Part 3 模考',
];
const CET_ROTATION = [
  '背词复习 + 精听 1 段',
  '仔细阅读 1 篇 + 长难句拆解',
  '作文 1 篇并 AI 批改',
  '汉译英热词翻译 1 段',
  '听力真题 1 套',
  '阅读真题（选词填空 + 匹配）',
  '错题复盘 + 作文句型积累',
];

export function buildSprintTasks({ examDate, today, exam = 'IELTS', weakest, dailyMinutes = 60 }) {
  const start = new Date(`${today}T00:00:00`);
  const end = new Date(`${examDate}T00:00:00`);
  const totalDays = Math.round((end - start) / 86400000);
  if (!(totalDays >= 1)) return [];
  const rotation = exam === 'IELTS' ? IELTS_ROTATION : CET_ROTATION;
  const span = Math.min(totalDays, 60);
  const tasks = [];
  for (let i = 0; i < span; i += 1) {
    const d = new Date(start.getTime() + i * 86400000);
    const left = totalDays - i;
    let phase = '基础期';
    let priority = 'P1';
    if (left <= 7) { phase = '冲刺期'; priority = 'P0'; } else if (left <= 21) phase = '强化期';
    let focus = rotation[i % rotation.length];
    if (left === 1) focus = '考前轻复习：过一遍错词与作文模板，早睡';
    else if (phase === '冲刺期' && i % 2 === 0 && weakest?.label) focus += `，加练${weakest.label}薄弱项`;
    const mins = left === 1 ? 30 : Math.max(20, Math.round(dailyMinutes));
    tasks.push({
      date: fmt(d),
      phase,
      priority,
      title: `🔤 ${exam} 倒数 ${left} 天｜${focus}（约 ${mins} 分钟）`,
    });
  }
  return tasks;
}
