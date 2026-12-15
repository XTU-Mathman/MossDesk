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

  console.log('[PASS] MossDesk Regression Test Suite: All 6 suites passed!');
} finally {
  await srv.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
