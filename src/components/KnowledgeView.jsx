import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Save, Eye, Edit3 } from 'lucide-react';
import { renderMarkdownWithLatex } from '../utils/renderMarkdown.js';

export default function KnowledgeView({
  notes,
  selectedFolder,
  onSelectFolder,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onOpenBookBacklink,
  onOpenCourseBacklink,
}) {
  const folders = useMemo(() => {
    const set = new Set(notes.map((n) => n.folder || '未分类'));
    return ['全部', ...Array.from(set)];
  }, [notes]);

  const filteredNotes = useMemo(() => {
    if (!selectedFolder || selectedFolder === '全部') return notes;
    return notes.filter((n) => n.folder === selectedFolder);
  }, [notes, selectedFolder]);

  const [activeId, setActiveId] = useState(notes[0]?.id || null);
  const [title, setTitle] = useState('');
  const [folder, setFolder] = useState('科研笔记');
  const [content, setContent] = useState('');
  const [mode, setMode] = useState('split'); // 'edit' | 'preview' | 'split'
  const [saving, setSaving] = useState(false);

  const activeNote = notes.find((n) => n.id === activeId) || filteredNotes[0] || null;

  useEffect(() => {
    if (activeNote) {
      setActiveId(activeNote.id);
      setTitle(activeNote.title);
      setFolder(activeNote.folder);
      setContent(activeNote.content);
    } else {
      setTitle('');
      setContent('');
    }
  }, [activeNote?.id]);

  const handleCreate = async () => {
    const defaultFolder = selectedFolder && selectedFolder !== '全部' ? selectedFolder : '科研笔记';
    const created = await onCreateNote({
      folder: defaultFolder,
      title: `新笔记 ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`,
      content: '## 要点记录\n\n- 在这里开始写下你的想法或公式笔记...\n',
    });
    if (created) setActiveId(created.id);
  };

  const handleSave = async () => {
    if (!activeNote || saving) return;
    setSaving(true);
    try {
      await onUpdateNote(activeNote.id, { title: title.trim() || '未命名笔记', folder: folder.trim() || '未分类', content });
    } finally {
      setSaving(false);
    }
  };

  const renderedHtml = useMemo(() => renderMarkdownWithLatex(content || '').html, [content]);

  return (
    <section className="desk-card rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[600px]">
      {/* Left: Folder & Note List */}
      <div className="lg:col-span-3 border-b lg:border-b-0 lg:border-r p-3 flex flex-col gap-3" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold">📘 我的知识库</span>
          <button
            type="button"
            onClick={handleCreate}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-medium cursor-pointer"
            style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
          >
            <Plus className="w-3.5 h-3.5" /> 新建
          </button>
        </div>

        <div className="flex flex-wrap gap-1">
          {folders.map((f) => {
            const active = (selectedFolder || '全部') === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => onSelectFolder(f)}
                className="px-2 py-0.5 rounded-lg text-xs cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--desk-accent-soft)' : 'var(--desk-card)',
                  color: active ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                }}
              >
                {f}
              </button>
            );
          })}
        </div>

        <div className="space-y-1.5 overflow-y-auto desk-scrollbar flex-1">
          {filteredNotes.length === 0 ? (
            <div className="py-8 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>暂无笔记</div>
          ) : (
            filteredNotes.map((n) => {
              const selected = activeNote?.id === n.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setActiveId(n.id)}
                  className="w-full text-left p-2.5 rounded-xl border transition cursor-pointer space-y-1"
                  style={{
                    backgroundColor: selected ? 'var(--desk-accent-soft)' : 'var(--desk-card)',
                    borderColor: selected ? 'var(--desk-border-strong)' : 'var(--desk-border)',
                  }}
                >
                  <div className="text-xs font-semibold truncate" style={{ color: selected ? 'var(--desk-accent-strong)' : 'var(--desk-text)' }}>
                    {n.title}
                  </div>
                  <div className="flex items-center justify-between text-xs" style={{ color: 'var(--desk-muted)' }}>
                    <span>{n.folder}</span>
                    <span>{n.updated_at.slice(0, 10)}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right: Markdown Editor & Preview */}
      <div className="lg:col-span-9 flex flex-col min-w-0">
        {!activeNote ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 p-8 text-xs" style={{ color: 'var(--desk-muted)' }}>
            <div>选择左侧笔记，或点击「新建」创建一篇本地 Markdown 笔记</div>
          </div>
        ) : (
          <>
            <div className="p-3 border-b flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--desk-border)' }}>
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <input
                  type="text"
                  value={folder}
                  onChange={(e) => setFolder(e.target.value)}
                  className="w-24 px-2 py-1 rounded-lg border text-xs outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
                  placeholder="文件夹"
                />
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="flex-1 px-2.5 py-1 rounded-lg border text-sm font-semibold outline-none min-w-0"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  placeholder="笔记标题"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <div className="inline-flex rounded-xl border p-0.5 text-xs" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
                  {[
                    { id: 'edit', label: '编辑', icon: Edit3 },
                    { id: 'split', label: '双栏', icon: null },
                    { id: 'preview', label: '预览', icon: Eye },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMode(m.id)}
                      className="px-2 py-1 rounded-lg cursor-pointer"
                      style={
                        mode === m.id
                          ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                          : { color: 'var(--desk-muted)' }
                      }
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? '保存中...' : '保存 .md'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteNote(activeNote.id)}
                  className="p-1.5 rounded-xl border cursor-pointer"
                  style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-danger-text)' }}
                  title="删除笔记"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="px-3 py-1.5 text-xs border-b flex items-center justify-between" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)' }}>
              <span>同步落盘路径：<code className="font-mono">{activeNote.rel_path || 'data/notes/...'}</code></span>
              <span>支持 Markdown 与 LaTeX 数学公式（$...$ / $$...$$）</span>
            </div>

            <div className={`flex-1 grid min-h-[460px] ${mode === 'split' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
              {(mode === 'edit' || mode === 'split') && (
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                      e.preventDefault();
                      handleSave();
                    }
                  }}
                  placeholder="使用 Markdown 写作... 按 Ctrl+S 即时保存至本地 .md 文件"
                  className="w-full h-full p-4 text-xs font-mono leading-relaxed outline-none resize-none border-b md:border-b-0 md:border-r"
                  style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                />
              )}
              {(mode === 'preview' || mode === 'split') && (
                <div
                  className="p-4 text-xs overflow-y-auto desk-scrollbar md-preview"
                  style={{ backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-text)' }}
                  onClick={(e) => {
                    const bookLink = e.target.closest?.('a[href^="mossdesk://book/"]');
                    if (bookLink) {
                      e.preventDefault();
                      try {
                        const href = bookLink.getAttribute('href') || '';
                        const m = href.match(/^mossdesk:\/\/book\/(\d+)(?:\?(.*))?$/);
                        if (m) {
                          const params = new URLSearchParams(m[2] || '');
                          onOpenBookBacklink?.({
                            bookId: Number(m[1]),
                            ratio: Number(params.get('ratio') || 0),
                            page: Number(params.get('page') || 0),
                            chapter: Number(params.get('chapter') || 0),
                          });
                        }
                      } catch { /* ignore */ }
                      return;
                    }
                    const courseLink = e.target.closest?.('a[href^="mossdesk://course/"]');
                    if (courseLink) {
                      e.preventDefault();
                      try {
                        const href = courseLink.getAttribute('href') || '';
                        const m = href.match(/^mossdesk:\/\/course\/(\d+)(?:\?(.*))?$/);
                        if (m) {
                          const params = new URLSearchParams(m[2] || '');
                          onOpenCourseBacklink?.({
                            courseId: Number(m[1]),
                            ep: Number(params.get('ep') || 1),
                            sec: Number(params.get('sec') || 0),
                          });
                        }
                      } catch { /* ignore */ }
                    }
                  }}
                  dangerouslySetInnerHTML={{ __html: renderedHtml }}
                />
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
