import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  Command,
  CornerDownLeft,
  Loader2,
  Search,
  Sparkles,
} from 'lucide-react';
import { api } from '../api.js';
import { THEMES } from '../constants.js';
import { renderMarkdownWithLatex } from '../utils/renderMarkdown.js';
import { streamAiSse } from '../utils/aiStream.js';

export default function SearchModal({
  open,
  initialMode = 'quick', // 'quick' | 'semantic'
  tasks = [],
  books = [],
  files = [],
  notes = [],
  onClose,
  onJumpTask,
  onJumpBook,
  onJumpFile,
  onJumpNote,
  onRunCommand,
}) {
  const [mode, setMode] = useState(initialMode || 'quick');
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef(null);

  // #10 Local Semantic Vector Search & AI RAG states
  const [semQuery, setSemQuery] = useState('');
  const [semScope, setSemScope] = useState('all'); // 'all' | 'files' | 'notes'
  const [semWithAi, setSemWithAi] = useState(true);
  const [semLoading, setSemLoading] = useState(false);
  const [semData, setSemData] = useState(null);
  const [semError, setSemError] = useState('');
  const [ragStats, setRagStats] = useState(null);
  const [indexingVec, setIndexingVec] = useState(false);
  const [indexMsg, setIndexMsg] = useState('');
  const semInputRef = useRef(null);
  const semAbortRef = useRef(null);

  useEffect(() => {
    if (open && mode === 'semantic') {
      fetch('/api/search/semantic/stats')
        .then((r) => r.json())
        .then((d) => setRagStats(d))
        .catch(() => {});
    }
    if (!open) semAbortRef.current?.abort();
  }, [open, mode]);

  useEffect(() => {
    if (open) {
      setMode(initialMode || 'quick');
      setQuery('');
      setActiveIdx(0);
      setSemError('');
      setTimeout(() => {
        if (initialMode === 'semantic') semInputRef.current?.focus();
        else inputRef.current?.focus();
      }, 35);
    }
  }, [open, initialMode]);

  const flatItems = useMemo(() => {
    if (!open || mode !== 'quick') return [];
    const kw = query.trim().toLowerCase();

    const quickCommands = [
      { id: 'cmd-semantic', group: '快捷指令', icon: '🧠', title: '跨库语义搜索 & AI 问答 (RAG)', hint: 'AI', keywords: 'semantic rag vector 语义 搜索 问答 知识库', run: () => { setMode('semantic'); setTimeout(() => semInputRef.current?.focus(), 30); } },
      { id: 'cmd-tags', group: '快捷指令', icon: '🏷️', title: '全局标签 & 跨模块关系面板', hint: '标签', keywords: 'tag relation hub 标签 关系 汇聚', run: () => onRunCommand?.('modal:tags') },
      { id: 'cmd-literature', group: '快捷指令', icon: '🎓', title: 'Mini Zotero 学术文献管理 (DOI/arXiv)', hint: '文献', keywords: 'zotero doi arxiv bibtex paper 文献 论文 引用', run: () => onRunCommand?.('modal:literature') },
      { id: 'cmd-mistakes', group: '快捷指令', icon: '🧠', title: 'AI 错题本与薄弱点复盘中心', hint: '错题', keywords: 'mistake wrong review ai 错题 薄弱点 变式题', run: () => onRunCommand?.('modal:mistakes') },
      { id: 'cmd-health', group: '快捷指令', icon: '🩺', title: '数据健康体检 & 全局 30 天回收站', hint: '体检', keywords: 'health trash recycle vacuum 健康 体检 回收站 恢复', run: () => onRunCommand?.('modal:health') },
      { id: 'cmd-achievements', group: '快捷指令', icon: '🏆', title: '查看学习成就勋章 & 月度/年度长图报告', hint: '报告', keywords: 'achievement badge report poster 成就 勋章 报告 长图 年度 月度', run: () => onRunCommand?.('modal:achievements') },
      { id: 'cmd-timeline', group: '快捷指令', icon: '🕒', title: '打开今日时间轴全景复盘', hint: '复盘', keywords: 'timeline daily review 时间轴 足迹 日复盘', run: () => onRunCommand?.('modal:timeline') },
      { id: 'cmd-clipper', group: '快捷指令', icon: '🌐', title: '网页一键剪藏 (Web Clipper)', hint: '剪藏', keywords: 'clip web url clipper 网页 剪藏 文章', run: () => onRunCommand?.('modal:clipper') },
      { id: 'cmd-timetable', group: '快捷指令', icon: '📅', title: '打开大学课表 / 固定日程周视图', hint: '板块', keywords: 'timetable schedule 课表 课程表 日程', run: () => onRunCommand?.('tab:timetable') },
      { id: 'cmd-auto', group: '快捷指令', icon: '⚡', title: '打开定时自动化工作流', hint: '自动化', keywords: 'automation rule workflow 自动化 定时 规则', run: () => onRunCommand?.('modal:automation') },
      { id: 'cmd-focus', group: '快捷指令', icon: '🍅', title: '打开专注自习室（番茄ToDo）', hint: '板块', keywords: 'focus tomato 专注 番茄 自习', run: () => onRunCommand?.('tab:focus') },
      { id: 'cmd-tasks', group: '快捷指令', icon: '🎯', title: '打开任务与目标中枢 (OKR)', hint: '板块', keywords: 'tasks okr goal 任务 目标', run: () => onRunCommand?.('tab:tasks') },
      { id: 'cmd-english', group: '快捷指令', icon: '🔤', title: '打开英语学习 / 四语翻译器', hint: '板块', keywords: 'english translate 英语 翻译 雅思', run: () => onRunCommand?.('tab:english') },
      { id: 'cmd-files', group: '快捷指令', icon: '📂', title: '打开资料与知识库', hint: '板块', keywords: 'files notes vault 资料 知识库 笔记', run: () => onRunCommand?.('tab:files') },
      { id: 'cmd-appearance', group: '快捷指令', icon: '🎨', title: '打开视觉外观设置（壁纸 / 字体 / 强调色）', hint: '设置', keywords: 'theme wallpaper font color 外观 壁纸 字体 皮肤 颜色', run: () => onRunCommand?.('settings:appearance') },
      { id: 'cmd-mobile-lan', group: '快捷指令', icon: '📱', title: '打开手机随身同步（LAN PWA 扫码配对）', hint: '同步', keywords: 'mobile lan pwa phone qr 手机 扫码 局域网 同步', run: () => onRunCommand?.('settings:mobile') },
      { id: 'cmd-ai', group: '快捷指令', icon: '✨', title: '唤醒 AI 助手对话', hint: 'AI', keywords: 'ai chat assistant 助手 对话', run: () => onRunCommand?.('ai:chat') },
      { id: 'cmd-backup', group: '快捷指令', icon: '🛡️', title: '立即创建本地安全快照', hint: '备份', keywords: 'backup snapshot 备份 快照', run: () => onRunCommand?.('backup:now') },
      ...THEMES.map((t) => ({
        id: `cmd-theme-${t.id}`,
        group: '切换皮肤',
        icon: '🎭',
        title: `切换皮肤：${t.label}`,
        hint: t.desc,
        keywords: `skin theme 皮肤 切换 ${t.label} ${t.id} ${t.desc}`,
        run: () => onRunCommand?.(`theme:${t.id}`),
      })),
    ];

    const matchedCmds = quickCommands
      .filter((c) => !kw || c.title.toLowerCase().includes(kw) || c.keywords.toLowerCase().includes(kw))
      .slice(0, kw ? 6 : 7);

    const matchedTasks = tasks
      .filter((t) => !kw || t.title.toLowerCase().includes(kw))
      .slice(0, kw ? 5 : 3)
      .map((t) => ({
        id: `task-${t.id}`,
        group: '任务',
        icon: t.done ? '✅' : '⬜',
        title: t.title,
        hint: t.due_date,
        run: () => onJumpTask?.(t),
      }));

    const matchedBooks = books
      .filter((b) => !kw || b.title.toLowerCase().includes(kw) || (b.author || '').toLowerCase().includes(kw))
      .slice(0, kw ? 4 : 2)
      .map((b) => ({
        id: `book-${b.id}`,
        group: '我的书库',
        icon: '📚',
        title: `《${b.title}》${b.author ? ` · ${b.author}` : ''}`,
        hint: `${b.progress}%`,
        run: () => onJumpBook?.(b),
      }));

    const matchedFiles = files
      .filter((f) => !kw || f.original_name.toLowerCase().includes(kw) || (f.ai_summary || '').toLowerCase().includes(kw))
      .slice(0, kw ? 4 : 2)
      .map((f) => ({
        id: `file-${f.id}`,
        group: '本地资料',
        icon: '📎',
        title: f.original_name,
        hint: f.module || '未分组',
        run: () => onJumpFile?.(f),
      }));

    const matchedNotes = notes
      .filter((n) => !kw || n.title.toLowerCase().includes(kw) || (n.content || '').toLowerCase().includes(kw))
      .slice(0, kw ? 4 : 2)
      .map((n) => ({
        id: `note-${n.id}`,
        group: '知识库笔记',
        icon: '📘',
        title: n.title,
        hint: n.folder || '未分类',
        run: () => onJumpNote?.(n),
      }));

    return [...matchedCmds, ...matchedTasks, ...matchedBooks, ...matchedFiles, ...matchedNotes];
  }, [open, mode, query, tasks, books, files, notes, onJumpTask, onJumpBook, onJumpFile, onJumpNote, onRunCommand]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  const renderedAiAnswer = useMemo(
    () => (semData?.aiAnswer ? renderMarkdownWithLatex(semData.aiAnswer).html : ''),
    [semData?.aiAnswer],
  );

  if (!open) return null;

  const executeItem = (item) => {
    if (!item) return;
    if (item.id !== 'cmd-semantic') onClose();
    item.run?.();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => (flatItems.length ? (i + 1) % flatItems.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => (flatItems.length ? (i - 1 + flatItems.length) % flatItems.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeItem(flatItems[activeIdx]);
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  const handleBuildVectorIndex = async () => {
    if (indexingVec) return;
    setIndexingVec(true);
    setIndexMsg('');
    try {
      const r = await fetch('/api/search/semantic/index', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const data = await r.json();
      setIndexMsg(data.message || '索引同步完成');
      const sr = await fetch('/api/search/semantic/stats');
      setRagStats(await sr.json());
    } catch (err) {
      setIndexMsg(`同步失败：${err.message}`);
    } finally {
      setIndexingVec(false);
    }
  };

  const runSemanticSearch = async (e) => {
    e?.preventDefault?.();
    const q = semQuery.trim();
    if (!q || semLoading) return;
    semAbortRef.current?.abort();
    const ac = new AbortController();
    semAbortRef.current = ac;
    setSemLoading(true);
    setSemError('');
    setSemData(null);
    try {
      if (semWithAi) {
        await streamAiSse(
          '/api/ai/stream',
          { mode: 'rag', query: q, scope: semScope, topK: 12 },
          {
            signal: ac.signal,
            onEvent: (event, payload) => {
              if (event === 'sources') {
                setSemData({ ...payload, aiAnswer: '', aiMode: 'ai' });
              } else if (event === 'meta') {
                setSemData((prev) => (prev ? { ...prev, aiMode: payload?.aiMode || prev.aiMode } : prev));
              } else if (event === 'token') {
                const delta = payload?.delta || '';
                if (delta) {
                  setSemData((prev) => (prev ? { ...prev, aiAnswer: (prev.aiAnswer || '') + delta } : prev));
                }
              } else if (event === 'error') {
                setSemError(payload?.error || '流式问答失败');
              }
            },
          },
        );
      } else {
        const res = await api.semanticSearch({
          query: q,
          scope: semScope,
          topK: 12,
          withAiAnswer: false,
        });
        setSemData(res);
      }
    } catch (err) {
      if (err?.name !== 'AbortError') setSemError(err.message || '语义检索失败');
    } finally {
      setSemLoading(false);
      semAbortRef.current = null;
    }
  };

  const handleJumpSemanticResult = (r) => {
    onClose();
    if (r.sourceType === 'file' || r.sourceType === 'annotation') {
      const target = files.find((f) => f.id === (r.fileId || r.sourceId));
      if (target) onJumpFile?.(target, r.pageNum || 1);
      else onRunCommand?.('tab:files');
    } else if (r.sourceType === 'note') {
      const target = notes.find((n) => n.id === r.sourceId);
      if (target) onJumpNote?.(target);
      else onRunCommand?.('tab:files');
    } else if (r.sourceType === 'book_note') {
      onRunCommand?.('tab:bookshelf');
    } else if (r.sourceType === 'course_note') {
      onRunCommand?.('tab:courses');
    }
  };

  const sourceIcon = (t) => {
    if (t === 'file') return '📎';
    if (t === 'annotation') return '🖍️';
    if (t === 'note') return '📘';
    if (t === 'book_note') return '📚';
    if (t === 'course_note') return '🎬';
    return '📄';
  };

  // Group quick items while preserving flat index
  const grouped = [];
  let currentGroup = null;
  flatItems.forEach((item, idx) => {
    if (!currentGroup || currentGroup.name !== item.group) {
      currentGroup = { name: item.group, items: [] };
      grouped.push(currentGroup);
    }
    currentGroup.items.push({ ...item, flatIndex: idx });
  });

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center pt-[10vh] px-4 bg-black/35 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className={`w-full ${mode === 'semantic' ? 'max-w-2xl' : 'max-w-xl'} desk-card rounded-2xl overflow-hidden shadow-2xl border view-enter transition-all`}
        style={{ borderColor: 'var(--desk-border-strong)' }}
      >
        {/* 2-Mode Switcher Strip */}
        <div
          className="px-3 py-2 border-b flex items-center justify-between gap-2 text-xs"
          style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
        >
          <div className="inline-flex p-0.5 rounded-xl border gap-0.5" style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}>
            <button
              type="button"
              onClick={() => { setMode('quick'); setTimeout(() => inputRef.current?.focus(), 20); }}
              className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer inline-flex items-center gap-1 transition"
              style={mode === 'quick' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { color: 'var(--desk-muted)' }}
            >
              <Command className="w-3 h-3" /> 极速检索 & 指令
            </button>
            <button
              type="button"
              onClick={() => { setMode('semantic'); setTimeout(() => semInputRef.current?.focus(), 20); }}
              className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer inline-flex items-center gap-1 transition"
              style={mode === 'semantic' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { color: 'var(--desk-muted)' }}
            >
              <Brain className="w-3 h-3" /> 跨库语义搜索 & AI 问答
            </button>
          </div>
          <kbd
            className="px-1.5 py-0.5 rounded-md text-[10px] font-mono border shrink-0"
            style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
          >
            ESC
          </kbd>
        </div>

        {mode === 'quick' ? (
          <>
            {/* Raycast-style Command Input */}
            <div className="px-4 py-3 border-b flex items-center gap-2.5" style={{ borderColor: 'var(--desk-border)' }}>
              <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--desk-accent-strong)' }} />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="输入关键词搜索任务 / 书籍 / 文件 / 笔记，或输入指令（如：语义、剪藏、时间轴、课表）..."
                className="flex-1 bg-transparent text-sm outline-none"
                style={{ color: 'var(--desk-text)' }}
              />
            </div>

            {/* Results */}
            <div className="max-h-[55vh] overflow-y-auto desk-scrollbar p-2 space-y-2 text-xs">
              {grouped.length === 0 ? (
                <div className="py-10 text-center space-y-2" style={{ color: 'var(--desk-muted)' }}>
                  <Sparkles className="w-5 h-5 mx-auto opacity-45" />
                  <div>没有找到与「{query}」匹配的条目或指令</div>
                  {query.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setSemQuery(query.trim());
                        setMode('semantic');
                        setTimeout(() => semInputRef.current?.focus(), 30);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-xl font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                    >
                      <Brain className="w-3.5 h-3.5" /> 尝试用跨库语义搜索查找「{query.trim()}」
                    </button>
                  )}
                </div>
              ) : (
                grouped.map((g) => (
                  <div key={g.name} className="space-y-0.5">
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--desk-muted)' }}>
                      {g.name}
                    </div>
                    {g.items.map((item) => {
                      const selected = item.flatIndex === activeIdx;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onMouseEnter={() => setActiveIdx(item.flatIndex)}
                          onClick={() => executeItem(item)}
                          className="w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 cursor-pointer transition"
                          style={
                            selected
                              ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                              : { backgroundColor: 'transparent', color: 'var(--desk-text)' }
                          }
                        >
                          <span className="flex items-center gap-2 truncate min-w-0">
                            <span className="shrink-0">{item.icon}</span>
                            <span className="truncate font-medium">{item.title}</span>
                          </span>
                          <span className="flex items-center gap-1.5 shrink-0 text-[10px] opacity-75">
                            <span>{item.hint}</span>
                            {selected && <CornerDownLeft className="w-3 h-3" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          </>
        ) : (
          /* #10 Cross-Vault Semantic Search & Grounded AI RAG */
          <div className="flex flex-col max-h-[68vh]">
            <form onSubmit={runSemanticSearch} className="p-3.5 border-b space-y-2.5 shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
              <div className="flex items-center gap-2">
                <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-accent)' }}>
                  <Brain className="w-4 h-4 shrink-0" style={{ color: 'var(--desk-accent-strong)' }} />
                  <input
                    ref={semInputRef}
                    type="text"
                    value={semQuery}
                    onChange={(e) => setSemQuery(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
                    placeholder="用自然语言提问，例如：我之前记过的关于格林函数边界条件的笔记在哪？"
                    className="flex-1 bg-transparent text-xs outline-none"
                    style={{ color: 'var(--desk-text)' }}
                  />
                </div>
                <button
                  type="submit"
                  disabled={semLoading || !semQuery.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  {semLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{semLoading ? '检索中' : '语义检索'}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1">
                  <span style={{ color: 'var(--desk-muted)' }}>范围:</span>
                  {[
                    { id: 'all', label: '全库（资料/批注/笔记/书摘）' },
                    { id: 'files', label: '仅本地资料' },
                    { id: 'notes', label: '仅知识笔记' },
                  ].map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => setSemScope(sc.id)}
                      className="px-2 py-0.5 rounded-lg border cursor-pointer"
                      style={
                        semScope === sc.id
                          ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                          : { borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }
                      }
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none" style={{ color: 'var(--desk-text)' }}>
                  <input
                    type="checkbox"
                    checked={semWithAi}
                    onChange={(e) => setSemWithAi(e.target.checked)}
                    style={{ accentColor: 'var(--desk-accent)' }}
                  />
                  <span>同时流式生成 AI 溯源回答</span>
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] pt-1 border-t" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>
                <span>
                  索引引擎：
                  <strong style={{ color: 'var(--desk-accent-strong)' }}>
                    {ragStats?.mode === 'hybrid-rrf' ? `混合向量 RRF (${ragStats.indexedVectors} 段 · ${ragStats.indexedModel || ragStats.embeddingModel})` : 'BM25 + 学术同义词（可启用向量混合）'}
                  </strong>
                </span>
                <button
                  type="button"
                  disabled={indexingVec}
                  onClick={handleBuildVectorIndex}
                  className="px-2 py-0.5 rounded-lg border font-medium cursor-pointer disabled:opacity-50"
                  style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
                >
                  {indexingVec ? '构建向量中...' : '同步向量索引'}
                </button>
              </div>
              {indexMsg && (
                <div className="text-[10px] px-2 py-1 rounded-lg" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                  {indexMsg}
                </div>
              )}
            </form>

            <div className="flex-1 min-h-0 overflow-y-auto doc-scrollbar p-3.5 space-y-3 text-xs">
              {semError && (
                <div className="p-2.5 rounded-xl border text-[11px]" style={{ backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)', borderColor: 'var(--desk-danger-text)' }}>
                  {semError}
                </div>
              )}

              {!semData && !semLoading && (
                <div className="py-10 text-center space-y-2" style={{ color: 'var(--desk-muted)' }}>
                  <div className="text-3xl opacity-75">🧠</div>
                  <div className="font-semibold text-sm" style={{ color: 'var(--desk-text)' }}>本地双语语义向量检索 & RAG 溯源问答</div>
                  <div className="text-[11px] max-w-md mx-auto leading-relaxed">
                    基于中英双语分词、学术同义词扩展与 TF-IDF/BM25 混合排序，毫秒级定位资料、PDF 批注、知识库笔记、书摘与课程笔记中的相关段落。
                  </div>
                </div>
              )}

              {semData && (
                <>
                  {semData.aiAnswer && (
                    <div
                      className="p-3 rounded-2xl border space-y-1.5"
                      style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)' }}
                    >
                      <div className="flex items-center justify-between text-[11px] font-bold" style={{ color: 'var(--desk-accent-strong)' }}>
                        <span className="inline-flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5" />
                          {semData.aiMode === 'ai' ? 'AI 流式溯源回答' : '离线智能摘要汇总'}
                          {semData.retrievalMode === 'hybrid-rrf' && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-mono border" style={{ borderColor: 'var(--desk-accent)' }}>RRF</span>
                          )}
                        </span>
                        <span className="font-normal opacity-75 tabular-nums">已扫描 {semData.totalChunks} 段 · {semData.tookMs} ms</span>
                      </div>
                      <div
                        className="md-preview prose prose-xs max-w-none leading-relaxed"
                        style={{ color: 'var(--desk-text)' }}
                        dangerouslySetInnerHTML={{ __html: renderedAiAnswer }}
                      />
                    </div>
                  )}

                  {semData.results?.length === 0 ? (
                    <div className="py-8 text-center" style={{ color: 'var(--desk-muted)' }}>
                      未在当前范围内找到相关段落，可尝试换个同义词或扩大检索范围。
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="text-[10px] font-bold px-1 flex items-center justify-between" style={{ color: 'var(--desk-muted)' }}>
                        <span>匹配段落出处（点击直接跳转打开）</span>
                        <span className="tabular-nums">共 {semData.results.length} 条</span>
                      </div>
                      {semData.results.map((r) => (
                        <button
                          key={`${r.sourceType}-${r.sourceId}-${r.rank}`}
                          type="button"
                          onClick={() => handleJumpSemanticResult(r)}
                          className="w-full text-left p-3 rounded-xl border cursor-pointer transition hover:opacity-90 space-y-1"
                          style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold truncate flex items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono" style={{ backgroundColor: 'var(--desk-card)', color: 'var(--desk-accent-strong)' }}>[{r.rank}]</span>
                              <span>{sourceIcon(r.sourceType)}</span>
                              <span className="truncate">{r.title}</span>
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0 text-[10px]">
                              <span className="px-1.5 py-0.5 rounded border" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>{r.location}</span>
                              {r.matchSource === 'hybrid' && (
                                <span className="px-1.5 py-0.5 rounded font-semibold" style={{ backgroundColor: 'var(--desk-green-bg)', color: 'var(--desk-green-text)' }}>混合</span>
                              )}
                              {r.matchSource === 'vector' && (
                                <span className="px-1.5 py-0.5 rounded font-semibold" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>向量</span>
                              )}
                              <span className="px-1.5 py-0.5 rounded font-bold tabular-nums" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                                {r.relevance}%
                              </span>
                            </div>
                          </div>
                          <div className="text-[11px] leading-relaxed line-clamp-3" style={{ color: 'var(--desk-muted)' }}>
                            {r.excerpt}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* Command Palette Footer */}
        <div
          className="px-3.5 py-2 border-t flex items-center justify-between text-[10px]"
          style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)' }}
        >
          <span className="inline-flex items-center gap-1">
            {mode === 'quick' ? <Command className="w-3 h-3" /> : <Brain className="w-3 h-3" />}
            {mode === 'quick' ? 'MossDesk 快捷命令面板' : 'MossDesk 本地语义向量索引 · 数据不出本机'}
          </span>
          <span className="flex items-center gap-2.5">
            {mode === 'quick' ? <span>↑↓ 选择</span> : <span>Enter 检索</span>}
            <span>Enter 执行</span>
            <span>ESC 关闭</span>
          </span>
        </div>
      </div>
    </div>
  );
}
