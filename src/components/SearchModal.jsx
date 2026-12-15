import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Command, CornerDownLeft, Search, Sparkles } from 'lucide-react';
import { THEMES } from '../constants.js';

export default function SearchModal({
  open,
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
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 35);
    }
  }, [open]);

  const flatItems = useMemo(() => {
    if (!open) return [];
    const kw = query.trim().toLowerCase();

    const quickCommands = [
      { id: 'cmd-focus', group: '快捷指令', icon: '🍅', title: '打开专注自习室（番茄ToDo）', hint: '板块', keywords: 'focus tomato 专注 番茄 自习', run: () => onRunCommand?.('tab:focus') },
      { id: 'cmd-tasks', group: '快捷指令', icon: '🎯', title: '打开任务与目标中枢 (OKR)', hint: '板块', keywords: 'tasks okr goal 任务 目标', run: () => onRunCommand?.('tab:tasks') },
      { id: 'cmd-english', group: '快捷指令', icon: '🌐', title: '打开英语学习 / 四语翻译器', hint: '板块', keywords: 'english translate 英语 翻译 雅思', run: () => onRunCommand?.('tab:english') },
      { id: 'cmd-files', group: '快捷指令', icon: '📂', title: '打开资料与知识库', hint: '板块', keywords: 'files notes vault 资料 知识库 笔记', run: () => onRunCommand?.('tab:files') },
      { id: 'cmd-appearance', group: '快捷指令', icon: '🎨', title: '打开视觉外观设置（壁纸 / 字体 / 强调色）', hint: '设置', keywords: 'theme wallpaper font color 外观 壁纸 字体 皮肤 颜色', run: () => onRunCommand?.('settings:appearance') },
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
      .slice(0, kw ? 5 : 6);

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
  }, [open, query, tasks, books, files, notes, onJumpTask, onJumpBook, onJumpFile, onJumpNote, onRunCommand]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!open) return null;

  const executeItem = (item) => {
    if (!item) return;
    onClose();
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

  // Group items while preserving flat index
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
      className="fixed inset-0 z-[70] flex items-start justify-center pt-[12vh] px-4 bg-black/35 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="w-full max-w-xl desk-card rounded-2xl overflow-hidden shadow-2xl border view-enter"
        style={{ borderColor: 'var(--desk-border-strong)' }}
      >
        {/* Raycast-style Command Input */}
        <div className="px-4 py-3 border-b flex items-center gap-2.5" style={{ borderColor: 'var(--desk-border)' }}>
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--desk-accent-strong)' }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入关键词搜索任务 / 书籍 / 文件 / 笔记，或输入指令（如：皮肤、专注、壁纸）..."
            className="flex-1 bg-transparent text-sm outline-none"
            style={{ color: 'var(--desk-text)' }}
          />
          <kbd
            className="px-1.5 py-0.5 rounded-md text-[10px] font-mono border shrink-0"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
          >
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div className="max-h-[55vh] overflow-y-auto desk-scrollbar p-2 space-y-2 text-xs">
          {grouped.length === 0 ? (
            <div className="py-10 text-center space-y-1" style={{ color: 'var(--desk-muted)' }}>
              <Sparkles className="w-5 h-5 mx-auto opacity-45" />
              <div>没有找到与「{query}」匹配的条目或指令</div>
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

        {/* Command Palette Footer */}
        <div
          className="px-3.5 py-2 border-t flex items-center justify-between text-[10px]"
          style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)' }}
        >
          <span className="inline-flex items-center gap-1">
            <Command className="w-3 h-3" /> MossDesk 快捷命令面板
          </span>
          <span className="flex items-center gap-2.5">
            <span>↑↓ 选择</span>
            <span>Enter 执行</span>
            <span>ESC 关闭</span>
          </span>
        </div>
      </div>
    </div>
  );
}
