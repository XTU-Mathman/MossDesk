import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import JSZip from 'jszip';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mossdesk-ci-'));
process.env.MOSSDESK_DATA_DIR = tmpDir;
process.env.MOSSDESK_DISABLE_AUTO_NEWS = '1';

const { startServer } = await import('../server/index.js');
const srv = await startServer(0);
const base = `http://127.0.0.1:${srv.port}`;

async function req(p, opts = {}) {
  const r = await fetch(`${base}${p}`, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-json */ }
  return { status: r.status, json, text };
}

try {
  // 1. Bootstrap + Weekly Study Trend & Breakdown
  const boot = await req('/api/bootstrap');
  assert.equal(boot.status, 200);
  assert.equal(boot.json.weeklyStudyTrend.length, 7);
  assert.ok(Array.isArray(boot.json.weeklyStudyBreakdown));

  // 2. Tasks CRUD
  const tCreate = await req('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({ title: 'CI 回归测试任务', module: 'research', priority: 'P0', due_date: boot.json.today }),
  });
  assert.equal(tCreate.status, 201);
  const tid = tCreate.json.task.id;
  const tUpd = await req(`/api/tasks/${tid}`, { method: 'PATCH', body: JSON.stringify({ done: 1 }) });
  assert.equal(tUpd.status, 200);
  assert.equal(tUpd.json.task.done, 1);

  // 3. Focus Session
  const fSess = await req('/api/focus/sessions', {
    method: 'POST',
    body: JSON.stringify({ title: 'CI 专注', tag: '科研', duration_min: 25, mode: 'countdown', status: 'done' }),
  });
  assert.equal(fSess.status, 201);

  // 4. File Vault Upload + ZIP Preview + AI Chat + Auto-Classify + Extract to KB Note
  const zip = new JSZip();
  zip.file('hello.txt', 'MossDesk ZIP Preview Test');
  zip.file('nested/readme.md', '# Nested');
  const zipBuf = await zip.generateAsync({ type: 'nodebuffer' });

  const upZip = await fetch(`${base}/api/files`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/zip', 'x-filename': encodeURIComponent('archive.zip'), 'x-module': encodeURIComponent('常用资料') },
    body: zipBuf,
  });
  assert.equal(upZip.status, 201);
  const zipFile = (await upZip.json()).file;
  const zipPrev = await req(`/api/files/${zipFile.id}/zip-preview`);
  assert.equal(zipPrev.status, 200);
  assert.equal(zipPrev.json.preview.totalFiles, 2);

  const upMd = await fetch(`${base}/api/files`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/markdown', 'x-filename': encodeURIComponent('paper_notes.md'), 'x-module': encodeURIComponent('未分组') },
    body: '# 深度学习论文笔记\nTransformer 注意力机制是现代大模型的基础。',
  });
  assert.equal(upMd.status, 201);
  const mdFile = (await upMd.json()).file;

  const chatRes = await req(`/api/files/${mdFile.id}/ai-chat`, { method: 'POST', body: JSON.stringify({ message: 'Transformer 是什么？' }) });
  assert.equal(chatRes.status, 200);
  const clsRes = await req(`/api/files/${mdFile.id}/ai-classify`, { method: 'POST', body: JSON.stringify({ apply: true }) });
  assert.equal(clsRes.status, 200);
  const noteRes = await req(`/api/files/${mdFile.id}/ai-to-note`, { method: 'POST', body: '{}' });
  assert.equal(noteRes.status, 200);
  assert.equal(noteRes.json.note.folder, '资料提炼');

  // 5. Settings, Wallpaper & Visual Polish
  const stRes = await req('/api/settings', {
    method: 'PATCH',
    body: JSON.stringify({ font_family: 'kai', custom_accent: '#6366f1', onboarding_completed: '1' }),
  });
  assert.equal(stRes.status, 200);
  assert.equal(stRes.json.settings.custom_accent, '#6366f1');

  // 6. System Diagnostic Logs & Snapshot
  const snapRes = await req('/api/backup/snapshot', { method: 'POST', body: '{}' });
  assert.equal(snapRes.status, 200);
  const logRes = await req('/api/system/logs');
  assert.equal(logRes.status, 200);
  assert.ok(logRes.text.includes('MossDesk Diagnostic Report'));

  // 7. University Timetable CRUD & Local Automation Presets
  const ttCreate = await req('/api/timetable', {
    method: 'POST',
    body: JSON.stringify({
      title: '数学物理方程',
      teacher: '张教授',
      location: '逸夫楼 302',
      day_of_week: 2,
      start_period: 1,
      end_period: 2,
      start_week: 1,
      end_week: 16,
      week_type: 'all',
      kind: 'course',
    }),
  });
  assert.equal(ttCreate.status, 201);
  const ttId = ttCreate.json.entry.id;
  const ttList = await req('/api/timetable');
  assert.equal(ttList.status, 200);
  assert.ok(ttList.json.entries.some((e) => e.id === ttId));
  const ttDel = await req(`/api/timetable/${ttId}`, { method: 'DELETE' });
  assert.equal(ttDel.status, 200);

  const autoList = await req('/api/automations');
  assert.equal(autoList.status, 200);
  assert.ok(Array.isArray(autoList.json.rules));

  // 8. Daily Timeline Aggregation & AI Review Fallback + Save to KB
  const today = boot.json.today;
  const tlRes = await req(`/api/timeline?date=${today}`);
  assert.equal(tlRes.status, 200);
  assert.ok(tlRes.json.summary.focusMinutes >= 25);
  assert.ok(tlRes.json.summary.tasksDone >= 1);
  const tlRev = await req('/api/timeline/ai-review', {
    method: 'POST',
    body: JSON.stringify({ date: today, saveToKb: true }),
  });
  assert.equal(tlRev.status, 200);
  assert.ok(typeof tlRev.json.reviewMd === 'string' && tlRev.json.reviewMd.length > 0);
  assert.ok(tlRev.json.note && tlRev.json.note.id > 0);

  // 9. PDF Annotations CRUD & Export + Web Clipper SSRF Guard + Semantic Search & RAG
  const upPdf = await fetch(`${base}/api/files`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/pdf',
      'x-filename': encodeURIComponent('ci-sample.pdf'),
      'x-module': encodeURIComponent('科研'),
      'x-category': 'pdf',
    },
    body: Buffer.from('%PDF-1.4\n%%EOF'),
  });
  assert.equal(upPdf.status, 201);
  const pdfFile = (await upPdf.json()).file;
  const annCreate = await req(`/api/files/${pdfFile.id}/annotations`, {
    method: 'POST',
    body: JSON.stringify({
      page_num: 3,
      color: 'amber',
      quote: 'Transformer uses self-attention mechanism',
      note: 'CI 批注验证',
      rects: [{ x: 0.1, y: 0.2, w: 0.4, h: 0.03 }],
    }),
  });
  assert.equal(annCreate.status, 201);
  const annId = annCreate.json.annotation.id;
  const annExp = await req(`/api/files/${pdfFile.id}/annotations/export-note`, { method: 'POST', body: '{}' });
  assert.equal(annExp.status, 201);
  assert.ok(annExp.json.note.content.includes('第 3 页'));
  const annDel = await req(`/api/file-annotations/${annId}`, { method: 'DELETE' });
  assert.equal(annDel.status, 200);

  const ssrfRes = await req('/api/clip-url', {
    method: 'POST',
    body: JSON.stringify({ url: 'http://127.0.0.1:9999/private' }),
  });
  assert.equal(ssrfRes.status, 400);

  const semRes = await req('/api/search/semantic', {
    method: 'POST',
    body: JSON.stringify({ query: 'Transformer 注意力机制', scope: 'all', withAiAnswer: true }),
  });
  assert.equal(semRes.status, 200);
  assert.ok(Array.isArray(semRes.json.results) && semRes.json.results.length >= 1);

  // 10. Achievements & Monthly/Yearly Visual Report API
  const achYear = await req(`/api/achievements/report?scope=year&year=${today.slice(0, 4)}`);
  assert.equal(achYear.status, 200);
  assert.equal(achYear.json.badges.length, 16);
  assert.equal(achYear.json.hourlyMinutes.length, 24);
  assert.equal(achYear.json.trend.length, 12);
  assert.ok(achYear.json.summary.focusMinutes >= 25);
  assert.ok(achYear.json.summary.longestStreak >= 1);
  assert.ok(achYear.json.badges.some((b) => b.id === 'focus_first' && b.unlocked));

  const achMonth = await req(`/api/achievements/report?scope=month&year=${today.slice(0, 4)}&month=${Number(today.slice(5, 7))}`);
  assert.equal(achMonth.status, 200);
  assert.ok(achMonth.json.trend.length >= 28 && achMonth.json.trend.length <= 31);

  const achAll = await req('/api/achievements/report?scope=all');
  assert.equal(achAll.status, 200);
  assert.equal(achAll.json.periodLabel, '全部累计');

  // 11. Global Tags (#3), Mini Zotero Literature (#6), AI Mistake Hub (#7), Health & Unified 30-Day Trash (#15)
  const litCreate = await req('/api/literature', {
    method: 'POST',
    body: JSON.stringify({
      title: 'Attention Is All You Need',
      authors: 'Ashish Vaswani, Noam Shazeer',
      year: '2017',
      venue: 'NeurIPS',
      doi: '10.48550/arXiv.1706.03762',
      tags: ['Transformer', '深度学习'],
    }),
  });
  assert.equal(litCreate.status, 201);
  const litId = litCreate.json.item.id;
  const bibRes = await req('/api/literature/export-bib');
  assert.equal(bibRes.status, 200);
  assert.ok(bibRes.text.includes('Attention Is All You Need'));

  const mCreate = await req('/api/mistakes', {
    method: 'POST',
    body: JSON.stringify({
      subject: '深度学习',
      tags: ['Transformer', '矩阵维度'],
      question: '缩放点积注意力中为什么要除以 sqrt(d_k)？',
      user_answer: '加速计算',
      correct_answer: '防止点积方差过大导致 softmax 梯度消失',
      explanation: '假设 q,k 分量独立且方差为 1，点积方差为 d_k。',
    }),
  });
  assert.equal(mCreate.status, 201);
  const mId = mCreate.json.item.id;
  const mRev = await req(`/api/mistakes/${mId}/review`, { method: 'POST', body: JSON.stringify({ rating: 3 }) });
  assert.equal(mRev.status, 200);
  assert.equal(mRev.json.item.reps, 1);
  const mVar = await req(`/api/mistakes/${mId}/ai-variation`, { method: 'POST', body: '{}' });
  assert.equal(mVar.status, 200);
  assert.ok(mVar.json.ai_variation.length > 10);

  const tagsRes = await req('/api/tags');
  assert.equal(tagsRes.status, 200);
  assert.ok(tagsRes.json.tags.some((t) => t.tag === 'Transformer'));
  const tagItems = await req(`/api/tags/items?tag=${encodeURIComponent('Transformer')}`);
  assert.equal(tagItems.status, 200);
  assert.ok(tagItems.json.grouped.literature.length >= 1);
  assert.ok(tagItems.json.grouped.mistakes.length >= 1);

  // Soft delete -> Unified Trash -> Restore
  const litDel = await req(`/api/literature/${litId}`, { method: 'DELETE' });
  assert.equal(litDel.status, 200);
  const trashList = await req('/api/trash');
  assert.equal(trashList.status, 200);
  const trashedLit = trashList.json.items.find((x) => x.item_type === 'literature' && x.title === 'Attention Is All You Need');
  assert.ok(trashedLit, 'Deleted literature item should appear in unified trash');
  const restoreRes = await req('/api/trash/restore', {
    method: 'POST',
    body: JSON.stringify({ kind: trashedLit.kind, id: trashedLit.id }),
  });
  assert.equal(restoreRes.status, 200);

  const healthRes = await req('/api/health/check');
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.json.integrity, 'ok');
  assert.ok(healthRes.json.score >= 0 && healthRes.json.score <= 100);
  const repairRes = await req('/api/health/repair', { method: 'POST', body: JSON.stringify({ action: 'all' }) });
  assert.equal(repairRes.status, 200);
  assert.equal(repairRes.json.summary.vacuumed, true);

  // 12. Security Hardening (#5.1 Electron isolation, #5.2 safeStorage & secret redaction, #5.3 CSP)
  const mainMjs = fs.readFileSync(path.join(process.cwd(), 'electron', 'main.mjs'), 'utf8');
  assert.ok(!/nodeIntegration\s*:\s*true/i.test(mainMjs), 'electron/main.mjs must not enable nodeIntegration');
  assert.ok(!/contextIsolation\s*:\s*false/i.test(mainMjs), 'electron/main.mjs must not disable contextIsolation');
  assert.ok(fs.existsSync(path.join(process.cwd(), 'electron', 'mini-preload.cjs')), 'mini-preload.cjs must exist');

  const secretsMod = await import('../server/secrets.js');
  const mockKey = 'sk-test-secret-1234567890';
  secretsMod.registerSecretBackend({
    label: 'mock-dpapi',
    isAvailable: () => true,
    encrypt: (p) => Buffer.from(`MOCK:${p}`, 'utf8').toString('base64'),
    decrypt: (c) => Buffer.from(c, 'base64').toString('utf8').replace(/^MOCK:/, ''),
  });
  const saveKeyRes = await req('/api/settings', {
    method: 'PATCH',
    body: JSON.stringify({ ai_api_key: mockKey }),
  });
  assert.equal(saveKeyRes.status, 200);
  assert.equal(saveKeyRes.json.settings.ai_api_key, '', 'PATCH /api/settings must never echo raw API key');
  assert.equal(saveKeyRes.json.settings.ai_api_key_set, true);
  assert.equal(saveKeyRes.json.settings.ai_api_key_encrypted, true);
  assert.equal(saveKeyRes.json.aiConfigured, true);

  // Confirm DB stores encrypted envelope, not plaintext
  const dbCheck = await import('node:sqlite');
  const rawDb = new dbCheck.DatabaseSync(path.join(tmpDir, 'mossdesk.db'));
  const storedRow = rawDb.prepare("SELECT value FROM settings WHERE key = 'ai_api_key'").get();
  rawDb.close();
  assert.ok(storedRow && secretsMod.isSecretEncrypted(storedRow.value), 'ai_api_key must be encrypted in SQLite');
  assert.ok(!String(storedRow.value).includes(mockKey), 'SQLite must not contain plaintext API key');

  // Empty/omitted ai_api_key preserves existing encrypted key
  const keepKeyRes = await req('/api/settings', {
    method: 'PATCH',
    body: JSON.stringify({ ai_api_key: '', ai_model: 'deepseek-reasoner' }),
  });
  assert.equal(keepKeyRes.status, 200);
  assert.equal(keepKeyRes.json.settings.ai_api_key_set, true);

  // Bootstrap and export redact raw key
  const bootAfterKey = await req('/api/bootstrap');
  assert.equal(bootAfterKey.json.settings.ai_api_key, '');
  assert.equal(bootAfterKey.json.settings.ai_api_key_set, true);
  const expRes = await req('/api/backup/export-json');
  assert.equal(expRes.status, 200);
  const expKeyRow = expRes.json.settings.find((r) => r.key === 'ai_api_key');
  assert.equal(expKeyRow ? expKeyRow.value : '', '', 'JSON export must redact ai_api_key');

  // Explicit clear removes the key
  const clearKeyRes = await req('/api/settings', {
    method: 'PATCH',
    body: JSON.stringify({ clear_ai_api_key: true }),
  });
  assert.equal(clearKeyRes.status, 200);
  assert.equal(clearKeyRes.json.settings.ai_api_key_set, false);
  secretsMod.registerSecretBackend(null);

  // CSP & security headers on served HTML
  const rootRes = await fetch(base);
  assert.equal(rootRes.headers.get('x-content-type-options'), 'nosniff');
  if (String(rootRes.headers.get('content-type') || '').startsWith('text/html')) {
    const csp = rootRes.headers.get('content-security-policy') || '';
    assert.ok(csp.includes("script-src 'self'"), 'HTML responses must include strict script-src CSP');
    assert.ok(csp.includes("object-src 'none'"), 'HTML responses must forbid object-src');
    assert.equal(rootRes.headers.get('x-frame-options'), 'SAMEORIGIN');
  }

  // 13. Hybrid Vector RAG (#6.1), Streaming SSE (#6.3), Agent Tools (#6.4) & LAN Mobile PWA (#7.3)
  const embMod = await import('../server/ai/embeddings.js');
  const simSame = embMod.cosineSimilarity([1, 0, 1], [1, 0, 1]);
  const simOrtho = embMod.cosineSimilarity([1, 0], [0, 1]);
  assert.ok(Math.abs(simSame - 1) < 1e-6, 'Identical vectors cosine similarity must be 1');
  assert.ok(Math.abs(simOrtho) < 1e-6, 'Orthogonal vectors cosine similarity must be 0');
  const fused = embMod.reciprocalRankFusion(
    [{ key: 'a', item: 'a', score: 3 }, { key: 'b', item: 'b', score: 1 }],
    [{ key: 'b', item: 'b', score: 0.9 }, { key: 'c', item: 'c', score: 0.7 }],
  );
  assert.equal(fused[0].matchSource, 'hybrid', 'Top RRF item appearing in both lists must be marked hybrid');

  const ragStats = await req('/api/search/semantic/stats');
  assert.equal(ragStats.status, 200);
  assert.ok(typeof ragStats.json.totalChunks === 'number');
  const ragIdx = await req('/api/search/semantic/index', { method: 'POST', body: '{}' });
  assert.equal(ragIdx.status, 200);

  // Agent tools catalog & safe executor
  const toolsRes = await req('/api/ai/agent/tools');
  assert.equal(toolsRes.status, 200);
  assert.ok(toolsRes.json.tools.length >= 6);
  const agentMod = await import('../server/ai/agent.js');
  const createdByAgent = await agentMod.executeAgentTool(
    'create_task',
    { title: 'Agent 自动创建测试任务', module: 'study', priority: 'P1' },
    { db: srv.db, dataDir: tmpDir },
  );
  assert.equal(createdByAgent.ok, true);
  assert.equal(createdByAgent.mutating, true);
  const listedByAgent = await agentMod.executeAgentTool(
    'list_tasks',
    { scope: 'today' },
    { db: srv.db, dataDir: tmpDir },
  );
  assert.ok(listedByAgent.data.tasks.some((t) => t.title === 'Agent 自动创建测试任务'));
  const focusByAgent = await agentMod.executeAgentTool('get_focus_stats', {}, { db: srv.db, dataDir: tmpDir });
  assert.equal(focusByAgent.ok, true);
  const timelineByAgent = await agentMod.executeAgentTool('get_today_timeline', {}, { db: srv.db, dataDir: tmpDir });
  assert.equal(timelineByAgent.ok, true);

  // Unified SSE streaming endpoint (offline local fallback cleanly emits sources + token + done)
  const sseRes = await fetch(`${base}/api/ai/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'rag', query: '测试' }),
  });
  assert.equal(sseRes.status, 200);
  assert.ok(String(sseRes.headers.get('content-type') || '').includes('text/event-stream'));
  const sseText = await sseRes.text();
  assert.ok(sseText.includes('event: sources'), 'RAG stream must emit sources event');
  assert.ok(sseText.includes('event: done'), 'RAG stream must emit done event');

  // LAN Mobile Companion PWA (#7.3): default OFF, toggle ON on ephemeral port, pair PIN, create note & task, toggle OFF
  const lanStatus0 = await req('/api/mobile-lan/status');
  assert.equal(lanStatus0.status, 200);
  assert.equal(lanStatus0.json.running, false, 'LAN server must be OFF by default');
  assert.ok(lanStatus0.json.qrSvg.includes('<svg'), 'LAN status must include inline QR SVG');

  const lanOn = await req('/api/mobile-lan/toggle', { method: 'POST', body: JSON.stringify({ enabled: true, port: 43848 }) });
  assert.equal(lanOn.status, 200);
  assert.equal(lanOn.json.running, true);
  const lanBase = `http://127.0.0.1:${lanOn.json.port}`;
  const lanPage = await fetch(`${lanBase}/mobile`);
  assert.equal(lanPage.status, 200);
  assert.ok((await lanPage.text()).includes('MossDesk 随身端'));

  // Reject unauthenticated access
  const lanUnauth = await fetch(`${lanBase}/api/mobile/overview`);
  assert.equal(lanUnauth.status, 401);

  // Reject wrong PIN
  const lanBadPin = await fetch(`${lanBase}/api/mobile/pair`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: '000000' }),
  });
  if (lanOn.json.pin !== '000000') assert.equal(lanBadPin.status, 401);

  // Pair with real PIN
  const lanPair = await fetch(`${lanBase}/api/mobile/pair`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: lanOn.json.pin }),
  });
  assert.equal(lanPair.status, 200);
  const { token: lanToken } = await lanPair.json();
  assert.ok(lanToken);

  const lanOver = await fetch(`${lanBase}/api/mobile/overview`, { headers: { Authorization: `Bearer ${lanToken}` } });
  assert.equal(lanOver.status, 200);

  const lanNote = await fetch(`${lanBase}/api/mobile/notes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${lanToken}` },
    body: JSON.stringify({ title: '手机端测试闪念', content: '来自局域网 PWA 的测试内容' }),
  });
  assert.equal(lanNote.status, 201);

  // Regenerate revokes old token
  const lanRegen = await req('/api/mobile-lan/regenerate', { method: 'POST' });
  assert.equal(lanRegen.status, 200);
  const lanRevoked = await fetch(`${lanBase}/api/mobile/overview`, { headers: { Authorization: `Bearer ${lanToken}` } });
  assert.equal(lanRevoked.status, 401, 'Regenerating PIN must revoke previous bearer tokens');

  // Shut LAN listener down
  const lanOff = await req('/api/mobile-lan/toggle', { method: 'POST', body: JSON.stringify({ enabled: false }) });
  assert.equal(lanOff.json.running, false);

  console.log('[PASS] MossDesk Regression Test Suite: All 13 suites passed!');
} finally {
  await srv.close();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch { /* ignore Windows SQLite handle release race */ }
}
