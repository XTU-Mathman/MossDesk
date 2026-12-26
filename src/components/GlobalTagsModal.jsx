import React, { useEffect, useMemo, useState } from 'react';
import { Hash, Loader2, Search, X, ArrowUpRight } from 'lucide-react';
import { api } from '../api.js';
import { Badge, EmptyState, ModalShell, SkeletonList, VirtualList } from './ui/index.jsx';

const MODULE_META = {
  tasks: { label: '任务与目标', icon: '✅', color: '#10b981' },
  files: { label: '资料文件', icon: '📎', color: '#3b82f6' },
  notes: { label: '知识库笔记', icon: '📝', color: '#8b5cf6' },
  books: { label: '我的书库', icon: '📚', color: '#f59e0b' },
  courses: { label: '在线课程', icon: '🎬', color: '#ec4899' },
  literature: { label: '学术文献', icon: '🎓', color: '#6366f1' },
  mistakes: { label: '错题本', icon: '🧠', color: '#ef4444' },
};

export default function GlobalTagsModal({
  open,
  initialTag = '',
  onClose,
  onJumpTask,
  onJumpFileId,
  onJumpNote,
  onJumpBook,
  onJumpCourse,
  onOpenLiterature,
  onOpenMistakes,
}) {
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [tags, setTags] = useState([]);
  const [filterText, setFilterText] = useState('');
  const [selectedTag, setSelectedTag] = useState('');
  const [detail, setDetail] = useState(null);

  const loadTags = async () => {
    setLoading(true);
    try {
      const res = await api.getGlobalTags();
      const list = res.tags || [];
      setTags(list);
      const target = initialTag && list.some((t) => t.tag === initialTag)
        ? initialTag
        : (selectedTag && list.some((t) => t.tag === selectedTag) ? selectedTag : list[0]?.tag || '');
      if (target) {
        setSelectedTag(target);
        loadTagDetail(target);
      } else {
        setDetail(null);
      }
    } catch {
      setTags([]);
    } finally {
      setLoading(false);
    }
  };

  const loadTagDetail = async (tag) => {
    if (!tag) return;
    setDetailLoading(true);
    try {
      const res = await api.getGlobalTagItems(tag);
      setDetail(res);
    } catch {
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    loadTags();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filteredTags = useMemo(() => {
    const kw = filterText.trim().toLowerCase();
    if (!kw) return tags;
    return tags.filter((t) => t.tag.toLowerCase().includes(kw));
  }, [tags, filterText]);

  if (!open) return null;

  const handleSelectTag = (tag) => {
    setSelectedTag(tag);
    loadTagDetail(tag);
  };

  const handleItemClick = (moduleKey, item) => {
    if (moduleKey === 'tasks') { onJumpTask?.(item); onClose?.(); }
    else if (moduleKey === 'files') { onJumpFileId?.(item.id); onClose?.(); }
    else if (moduleKey === 'notes') { onJumpNote?.(item); onClose?.(); }
    else if (moduleKey === 'books') { onJumpBook?.(item); onClose?.(); }
    else if (moduleKey === 'courses') { onJumpCourse?.(item); onClose?.(); }
    else if (moduleKey === 'literature') { onClose?.(); onOpenLiterature?.(); }
    else if (moduleKey === 'mistakes') { onClose?.(); onOpenMistakes?.(); }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      heightClass="h-[82vh]"
      icon={<Hash className="w-5 h-5" />}
      title="全局标签 & 跨模块关系面板"
      subtitle={`打通任务、资料、知识库笔记、书库、课程、文献与错题本中的 #标签（共 ${tags.length} 个标签）`}
    >

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Left Tag Cloud */}
          <div className="w-full md:w-72 border-b md:border-b-0 md:border-r p-3 flex flex-col gap-2.5 shrink-0" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--desk-muted)' }} />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="筛选标签..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border text-xs bg-transparent"
                style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
              />
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto doc-scrollbar pr-1" data-testid="global-tags-list">
              {loading ? (
                <SkeletonList rows={6} height={36} />
              ) : filteredTags.length === 0 ? (
                <EmptyState
                  icon="🏷️"
                  title="暂无匹配标签"
                  description="可在笔记或任务标题中输入 #标签，或给文件/文献添加标签后自动汇聚。"
                />
              ) : (
                <VirtualList
                  items={filteredTags}
                  rowHeight={38}
                  itemGap={4}
                  threshold={40}
                  getKey={(t) => t.tag}
                  renderItem={(t) => {
                    const active = t.tag === selectedTag;
                    return (
                      <button
                        type="button"
                        onClick={() => handleSelectTag(t.tag)}
                        className="w-full h-full px-2.5 py-2 rounded-xl text-left flex items-center justify-between gap-2 text-xs transition cursor-pointer"
                        style={active
                          ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 700 }
                          : { color: 'var(--desk-text)' }}
                      >
                        <span className="truncate">#{t.tag}</span>
                        <Badge tone="neutral">{t.count}</Badge>
                      </button>
                    );
                  }}
                />
              )}
            </div>
          </div>

          {/* Right Relation View */}
          <div className="flex-1 min-h-0 overflow-y-auto doc-scrollbar p-5">
            {detailLoading ? (
              <div className="h-48 flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--desk-muted)' }} /></div>
            ) : !detail || !selectedTag ? (
              <div className="h-48 flex items-center justify-center text-xs" style={{ color: 'var(--desk-muted)' }}>
                请在左侧选择任意一个标签，查看跨模块关联内容
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold">#{detail.tag}</h3>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--desk-muted)' }}>
                      共关联 {detail.count} 项内容
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(detail.modules || {}).map(([k, cnt]) => (
                      <span
                        key={k}
                        className="text-[11px] px-2 py-0.5 rounded-full border font-medium"
                        style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}
                      >
                        {MODULE_META[k]?.icon} {MODULE_META[k]?.label || k} ({cnt})
                      </span>
                    ))}
                  </div>
                </div>

                {Object.entries(MODULE_META).map(([moduleKey, meta]) => {
                  const list = detail.grouped?.[moduleKey] || [];
                  if (!list.length) return null;
                  return (
                    <div key={moduleKey} className="rounded-2xl border p-3.5" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}>
                      <div className="text-xs font-bold mb-2 flex items-center gap-1.5">
                        <span>{meta.icon}</span>
                        <span>{meta.label}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full" style={{ backgroundColor: 'var(--desk-card)', color: 'var(--desk-muted)' }}>{list.length}</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {list.map((item) => (
                          <button
                            key={`${moduleKey}-${item.id}`}
                            type="button"
                            onClick={() => handleItemClick(moduleKey, item)}
                            className="p-2.5 rounded-xl border text-left transition cursor-pointer hover:opacity-90 flex items-start justify-between gap-2"
                            style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">{item.title}</div>
                              {item.sub && (
                                <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--desk-muted)' }}>{item.sub}</div>
                              )}
                            </div>
                            <ArrowUpRight className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: 'var(--desk-muted)' }} />
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
    </ModalShell>
  );
}
