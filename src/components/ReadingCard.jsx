import React, { useState } from 'react';
import { BookOpen, Pencil, Check, FolderOpen } from 'lucide-react';

export default function ReadingCard({ reading, files, onUpdateReading, onOpenFile, onGoBookshelf }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    title: reading?.title || '',
    author: reading?.author || '',
    progress: reading?.progress || 0,
    minutes: reading?.minutes || 0,
    excerpts: reading?.excerpts || 0,
    file_id: reading?.file_id || '',
  });

  if (!reading) return null;

  const openEdit = () => {
    setForm({
      title: reading.title || '',
      author: reading.author || '',
      progress: reading.progress || 0,
      minutes: reading.minutes || 0,
      excerpts: reading.excerpts || 0,
      file_id: reading.file_id || '',
    });
    setEditing(true);
  };

  const saveEdit = async () => {
    await onUpdateReading(reading.id, {
      title: form.title.trim() || reading.title,
      author: form.author.trim(),
      progress: Number(form.progress),
      minutes: Number(form.minutes),
      excerpts: Number(form.excerpts),
      file_id: form.file_id ? Number(form.file_id) : null,
    });
    setEditing(false);
  };

  const quickBump = () => {
    onUpdateReading(reading.id, {
      progress: Math.min(100, (reading.progress || 0) + 5),
      minutes: (reading.minutes || 0) + 25,
    });
  };

  return (
    <div className="desk-card rounded-2xl p-3 flex flex-col justify-between gap-2 h-full">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold flex items-center gap-1.5">
          <span>📚</span>
          <span>当前阅读</span>
        </h2>
        <button
          type="button"
          onClick={() => (editing ? saveEdit() : openEdit())}
          className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer hover:opacity-80"
          style={{ color: 'var(--desk-accent-strong)' }}
        >
          {editing ? <><Check className="w-3 h-3" /> 保存</> : <><Pencil className="w-3 h-3" /> 编辑书目</>}
        </button>
      </div>

      {editing ? (
        <div className="space-y-1.5 text-xs">
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="书名"
              className="px-2 py-1 rounded-xl border outline-none"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            />
            <input
              type="text"
              value={form.author}
              onChange={(e) => setForm({ ...form, author: e.target.value })}
              placeholder="作者"
              className="px-2 py-1 rounded-xl border outline-none"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <input
              type="number"
              min="0"
              max="100"
              value={form.progress}
              onChange={(e) => setForm({ ...form, progress: e.target.value })}
              title="进度 %"
              className="w-full px-2 py-1 rounded-lg border outline-none"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            />
            <input
              type="number"
              min="0"
              value={form.minutes}
              onChange={(e) => setForm({ ...form, minutes: e.target.value })}
              title="累计分钟"
              className="w-full px-2 py-1 rounded-lg border outline-none"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            />
            <input
              type="number"
              min="0"
              value={form.excerpts}
              onChange={(e) => setForm({ ...form, excerpts: e.target.value })}
              title="摘录条数"
              className="w-full px-2 py-1 rounded-lg border outline-none"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            />
          </div>
          <select
            value={form.file_id}
            onChange={(e) => setForm({ ...form, file_id: e.target.value })}
            className="w-full px-2 py-1 rounded-xl border outline-none cursor-pointer"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
          >
            <option value="">关联本地电子书 / PDF（可选）</option>
            {files.map((f) => (
              <option key={f.id} value={f.id}>{f.original_name}</option>
            ))}
          </select>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          {/* #14 Real Book Cover Thumbnail or 3D Book-Spine Mini Cover */}
          <div
            onClick={() => (reading.file_id ? onOpenFile(reading.file_id) : onGoBookshelf?.())}
            className="w-14 h-[72px] rounded-lg shrink-0 overflow-hidden relative cursor-pointer transition-transform hover:-translate-y-0.5 hover:scale-[1.03]"
            style={{
              boxShadow: '3px 4px 10px -2px rgba(15, 23, 42, 0.22), inset 3px 0 0 rgba(255,255,255,0.22)',
              background: reading.cover_image
                ? 'var(--desk-card-soft)'
                : 'linear-gradient(145deg, var(--desk-accent) 0%, var(--desk-accent-strong) 100%)',
            }}
            title={reading.file_id ? '点击打开阅读器' : '前往我的书库'}
          >
            {reading.cover_image ? (
              <img
                src={reading.cover_image}
                alt={reading.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full p-1.5 pl-2 flex flex-col justify-between text-left" style={{ color: 'var(--desk-accent-fg)' }}>
                <span className="text-[9px] font-bold leading-tight line-clamp-3 opacity-95">
                  {reading.title}
                </span>
                <span className="text-[8px] opacity-75 uppercase font-mono">
                  {reading.file_id ? 'PDF' : 'BOOK'}
                </span>
              </div>
            )}
            {/* Subtle 3D book spine crease */}
            <div
              className="absolute inset-y-0 left-0 w-[5px] pointer-events-none"
              style={{ background: 'linear-gradient(to right, rgba(0,0,0,0.28), rgba(255,255,255,0.18), transparent)' }}
            />
          </div>

          <div className="flex-1 min-w-0 space-y-1">
            <div className="font-semibold text-sm truncate" title={reading.title}>《{reading.title}》</div>
            <div className="text-xs truncate" style={{ color: 'var(--desk-muted)' }}>
              {reading.author ? `作者：${reading.author}` : '点击右上角“编辑书目”自定义'}
            </div>
            <div className="flex items-center justify-between text-xs pt-0.5">
              <span style={{ color: 'var(--desk-muted)' }}>阅读进度</span>
              <span className="font-bold tabular-nums" style={{ color: 'var(--desk-accent-strong)' }}>{reading.progress}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--desk-neutral-bg)' }}>
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${reading.progress}%`, backgroundColor: 'var(--desk-accent)' }}
              />
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-1.5 border-t text-xs" style={{ borderColor: 'var(--desk-border)' }}>
        <span className="truncate" style={{ color: 'var(--desk-muted)' }}>
          累计 {reading.minutes} 分钟 · 摘录 {reading.excerpts} 条
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={quickBump}
            className="px-2 py-1 rounded-lg font-medium cursor-pointer transition hover:opacity-85"
            style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
            title="进度 +5%，阅读时长 +25 分钟"
          >
            +5% 打卡
          </button>
          <button
            type="button"
            onClick={() => (reading.file_id ? onOpenFile(reading.file_id) : onGoBookshelf?.())}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border font-medium cursor-pointer hover:opacity-80"
            style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
          >
            <FolderOpen className="w-3 h-3" />
            <span>{reading.file_id ? '读原书' : '我的书库'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
