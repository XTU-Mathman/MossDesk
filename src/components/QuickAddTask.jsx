import React, { useEffect, useState } from 'react';
import { Sparkles, Plus, Paperclip } from 'lucide-react';
import { MODULES } from '../constants.js';

export default function QuickAddTask({
  defaultDate,
  files,
  preselectedFileId,
  onClearPreselectedFile,
  onCreateTask,
  onOpenAiBreakdown,
  onGoFiles,
}) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState('P1');
  const [moduleId, setModuleId] = useState('research');
  const [dueDate, setDueDate] = useState(defaultDate);
  const [fileId, setFileId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setDueDate(defaultDate);
  }, [defaultDate]);

  useEffect(() => {
    if (preselectedFileId) {
      setFileId(String(preselectedFileId));
      onClearPreselectedFile?.();
    }
  }, [preselectedFileId, onClearPreselectedFile]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleaned = title.trim();
    if (!cleaned || submitting) return;
    setSubmitting(true);
    try {
      await onCreateTask({
        title: cleaned,
        priority,
        module: moduleId,
        due_date: dueDate || defaultDate,
        file_id: fileId ? Number(fileId) : null,
      });
      setTitle('');
      setFileId('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="desk-card rounded-2xl p-3 flex flex-col justify-between gap-2 h-full">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold flex items-center gap-1.5">
            <span>⚡</span>
            <span>快速添加任务</span>
          </h2>
          <button
            type="button"
            onClick={onOpenAiBreakdown}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium cursor-pointer transition hover:opacity-85"
            style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
          >
            <Sparkles className="w-3 h-3" />
            <span>AI 拆解</span>
          </button>
        </div>

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="输入任务内容，回车直接创建..."
          className="w-full px-2.5 py-1.5 rounded-xl border text-xs outline-none transition"
          style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
        />

        <div className="grid grid-cols-3 gap-1.5">
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            className="px-2 py-1 rounded-xl border text-xs outline-none cursor-pointer"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
          >
            <option value="P0">P0 紧急</option>
            <option value="P1">P1 重要</option>
            <option value="P2">P2 常规</option>
          </select>

          <select
            value={moduleId}
            onChange={(e) => setModuleId(e.target.value)}
            className="px-2 py-1 rounded-xl border text-xs outline-none cursor-pointer"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
          >
            {MODULES.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>

          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="px-1.5 py-1 rounded-xl border text-xs outline-none"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
          />
        </div>

        <div
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs"
          style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
        >
          <Paperclip className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--desk-muted)' }} />
          <select
            value={fileId}
            onChange={(e) => setFileId(e.target.value)}
            className="flex-1 bg-transparent text-xs outline-none cursor-pointer min-w-0"
            style={{ color: fileId ? 'var(--desk-accent-strong)' : 'var(--desk-muted)' }}
          >
            <option value="">不关联本地文件</option>
            {files.map((f) => (
              <option key={f.id} value={f.id}>{f.original_name}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button
          type="submit"
          disabled={submitting || !title.trim()}
          className="col-span-2 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition hover:opacity-90 disabled:opacity-50"
          style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{submitting ? '保存中...' : '创建任务'}</span>
        </button>
        <button
          type="button"
          onClick={onGoFiles}
          className="py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition hover:opacity-80"
          style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
        >
          上传资料
        </button>
      </div>
    </form>
  );
}
