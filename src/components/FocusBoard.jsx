import React from 'react';
import { Trash2, Paperclip, ChevronLeft, ChevronRight } from 'lucide-react';
import { MODULES } from '../constants.js';

export default function FocusBoard({
  tasks,
  modules = MODULES,
  focusDate,
  today,
  highlightModule,
  onShiftDay,
  onToggleTask,
  onDeleteTask,
  onPreviewFileId,
}) {
  const shortDate = focusDate.slice(5).replace('-', '/');
  const isToday = focusDate === today;

  return (
    <section className="desk-card rounded-2xl p-3 sm:p-4">
      <div className="flex flex-col md:flex-row gap-3">
        {/* Left vertical date control strip */}
        <div
          className="flex md:flex-col items-center justify-between md:w-20 shrink-0 rounded-xl px-3 py-2.5 gap-2"
          style={{ backgroundColor: 'var(--desk-accent-soft)' }}
        >
          <div className="flex md:flex-col items-center gap-1.5 text-center">
            <span className="text-sm font-bold tracking-wider md:leading-snug" style={{ color: 'var(--desk-accent-strong)' }}>
              {isToday ? '今日焦点' : '当日焦点'}
            </span>
            <span className="text-xs font-medium tabular-nums" style={{ color: 'var(--desk-muted)' }}>
              {shortDate}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onShiftDay(-1)}
              className="w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer hover:opacity-80"
              style={{ backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
              title="前一天"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onShiftDay(0)}
              className="px-2 h-6 rounded-lg flex items-center justify-center text-xs font-semibold cursor-pointer hover:opacity-80"
              style={{ backgroundColor: 'var(--desk-card)', color: 'var(--desk-accent-strong)' }}
              title="回到今天"
            >
              今
            </button>
            <button
              type="button"
              onClick={() => onShiftDay(1)}
              className="w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer hover:opacity-80"
              style={{ backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
              title="后一天"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 5 Domain Columns */}
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2.5 min-w-0">
          {modules.map((mod) => {
            const items = tasks.filter((t) => t.module === mod.id && (t.due_date === focusDate || t.is_daily === 1));
            const doneCount = items.filter((i) => i.done === 1).length;
            const dimmed = highlightModule && highlightModule !== mod.id;

            return (
              <div
                key={mod.id}
                className={`rounded-xl border p-2.5 flex flex-col gap-2 min-w-0 transition ${dimmed ? 'opacity-40' : 'opacity-100'}`}
                style={{
                  backgroundColor: 'var(--desk-card-soft)',
                  borderColor: highlightModule === mod.id ? 'var(--desk-accent)' : 'var(--desk-border)',
                }}
              >
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold flex items-center gap-1.5 truncate">
                    <span>{mod.icon}</span>
                    <span className="truncate">{mod.name}</span>
                  </span>
                  <span className="text-xs tabular-nums shrink-0" style={{ color: 'var(--desk-muted)' }}>
                    {doneCount}/{items.length}
                  </span>
                </div>

                <div className="space-y-1.5 flex-1">
                  {items.length === 0 ? (
                    <div className="py-5 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>
                      暂无任务
                    </div>
                  ) : (
                    items.map((t) => (
                      <div
                        key={t.id}
                        className="group flex items-start gap-2 p-2 rounded-xl border transition"
                        style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                      >
                        <input
                          type="checkbox"
                          checked={t.done === 1}
                          onChange={() => onToggleTask(t)}
                          className="mt-0.5 w-4 h-4 rounded cursor-pointer shrink-0"
                          style={{ accentColor: 'var(--desk-accent)' }}
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div
                            className={`text-xs leading-snug break-words ${t.done ? 'line-through opacity-55' : 'font-medium'}`}
                            style={{ color: 'var(--desk-text)' }}
                          >
                            {t.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className="px-1.5 py-0.5 rounded text-xs font-medium"
                              style={
                                t.priority === 'P0'
                                  ? { backgroundColor: 'var(--desk-amber-bg)', color: 'var(--desk-amber-text)' }
                                  : { backgroundColor: 'var(--desk-neutral-bg)', color: 'var(--desk-muted)' }
                              }
                            >
                              {t.priority}
                            </span>
                            {t.is_daily === 1 && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[11px] font-medium"
                                style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                              >
                                🔁 每日
                              </span>
                            )}
                            {t.task_set_id > 0 && t.task_set_name && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[11px] border max-w-[120px] truncate"
                                style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
                              >
                                {t.task_set_icon || '📁'} {t.task_set_name}
                              </span>
                            )}
                            {t.file_id && t.file_name && (
                              <button
                                type="button"
                                onClick={() => onPreviewFileId(t.file_id)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs max-w-[125px] truncate cursor-pointer hover:opacity-80"
                                style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                                title={`预览关联文件：${t.file_name}`}
                              >
                                <Paperclip className="w-3 h-3 shrink-0" />
                                <span className="truncate">{t.file_name}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onDeleteTask(t.id)}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded-lg transition cursor-pointer shrink-0 hover:opacity-100"
                          style={{ color: 'var(--desk-muted)' }}
                          title="删除任务"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
