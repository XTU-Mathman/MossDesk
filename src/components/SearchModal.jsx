import React, { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';

export default function SearchModal({ open, tasks, books = [], files, notes, onClose, onJumpTask, onJumpBook, onJumpFile, onJumpNote }) {
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  if (!open) return null;

  const kw = query.trim().toLowerCase();
  const matchedTasks = tasks.filter((t) => t.title.toLowerCase().includes(kw)).slice(0, 5);
  const matchedBooks = books.filter((b) => b.title.toLowerCase().includes(kw) || (b.author || '').toLowerCase().includes(kw)).slice(0, 5);
  const matchedFiles = files.filter((f) => f.original_name.toLowerCase().includes(kw) || (f.ai_summary || '').toLowerCase().includes(kw)).slice(0, 5);
  const matchedNotes = notes.filter((n) => n.title.toLowerCase().includes(kw) || n.content.toLowerCase().includes(kw)).slice(0, 5);

  const hasAny = matchedTasks.length + matchedBooks.length + matchedFiles.length + matchedNotes.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 px-4 bg-black/30 backdrop-blur-[1px]"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-xl desk-card rounded-2xl overflow-hidden shadow-2xl">
        <div className="p-3 border-b flex items-center gap-2" style={{ borderColor: 'var(--desk-border)' }}>
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--desk-muted)' }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索任务、上传的本地文件或 Markdown 笔记..."
            className="flex-1 bg-transparent text-xs outline-none"
            style={{ color: 'var(--desk-text)' }}
          />
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-0.5 rounded text-xs cursor-pointer"
            style={{ backgroundColor: 'var(--desk-neutral-bg)', color: 'var(--desk-muted)' }}
          >
            ESC
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto desk-scrollbar p-2 space-y-2 text-xs">
          {matchedTasks.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 font-semibold" style={{ color: 'var(--desk-muted)' }}>任务</div>
              {matchedTasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => { onClose(); onJumpTask(t); }}
                  className="w-full text-left px-3 py-2 rounded-xl flex items-center justify-between cursor-pointer hover:opacity-85"
                  style={{ backgroundColor: 'var(--desk-card-soft)' }}
                >
                  <span className="truncate">{t.done ? '✅' : '⬜'} {t.title}</span>
                  <span className="ml-2 shrink-0" style={{ color: 'var(--desk-muted)' }}>{t.due_date}</span>
                </button>
              ))}
            </div>
          )}

          {matchedBooks.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 font-semibold" style={{ color: 'var(--desk-muted)' }}>我的书库</div>
              {matchedBooks.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => { onClose(); onJumpBook?.(b); }}
                  className="w-full text-left px-3 py-2 rounded-xl flex items-center justify-between cursor-pointer hover:opacity-85"
                  style={{ backgroundColor: 'var(--desk-card-soft)' }}
                >
                  <span className="truncate">📚 《{b.title}》 {b.author ? `· ${b.author}` : ''}</span>
                  <span className="ml-2 shrink-0" style={{ color: 'var(--desk-accent-strong)' }}>{b.progress}%</span>
                </button>
              ))}
            </div>
          )}

          {matchedFiles.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 font-semibold" style={{ color: 'var(--desk-muted)' }}>本地文件</div>
              {matchedFiles.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => { onClose(); onJumpFile(f); }}
                  className="w-full text-left px-3 py-2 rounded-xl flex items-center justify-between cursor-pointer hover:opacity-85"
                  style={{ backgroundColor: 'var(--desk-card-soft)' }}
                >
                  <span className="truncate">📎 {f.original_name}</span>
                  <span className="ml-2 shrink-0" style={{ color: 'var(--desk-accent-strong)' }}>{f.module}</span>
                </button>
              ))}
            </div>
          )}

          {matchedNotes.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 font-semibold" style={{ color: 'var(--desk-muted)' }}>知识库笔记</div>
              {matchedNotes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => { onClose(); onJumpNote(n); }}
                  className="w-full text-left px-3 py-2 rounded-xl flex items-center justify-between cursor-pointer hover:opacity-85"
                  style={{ backgroundColor: 'var(--desk-card-soft)' }}
                >
                  <span className="truncate">📘 {n.title}</span>
                  <span className="ml-2 shrink-0" style={{ color: 'var(--desk-muted)' }}>{n.folder}</span>
                </button>
              ))}
            </div>
          )}

          {!hasAny && (
            <div className="py-8 text-center" style={{ color: 'var(--desk-muted)' }}>没有找到匹配项</div>
          )}
        </div>
      </div>
    </div>
  );
}
