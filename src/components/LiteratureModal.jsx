import React, { useEffect, useState } from 'react';
import { BookMarked, Copy, Download, ExternalLink, FileText, Loader2, Plus, Search, Trash2, X } from 'lucide-react';
import { api } from '../api.js';

function formatApa(item) {
  const authors = item.authors || 'Unknown';
  const year = item.year ? `(${item.year}).` : '(n.d.).';
  const title = item.title ? `${item.title}.` : '';
  const venue = item.venue ? ` *${item.venue}*${item.volume ? `, ${item.volume}` : ''}${item.pages ? `, ${item.pages}` : ''}.` : '';
  const doi = item.doi ? ` https://doi.org/${item.doi}` : (item.url ? ` ${item.url}` : '');
  return `${authors} ${year} ${title}${venue}${doi}`.trim();
}

function formatGbt(item) {
  const authors = item.authors || '佚名';
  const typeTag = item.arxiv_id && !item.venue ? '[EB/OL]' : '[J]';
  const venue = item.venue ? `${item.venue}, ` : '';
  const yr = item.year || '无日期';
  const vol = item.volume ? `, ${item.volume}` : '';
  const pages = item.pages ? `: ${item.pages}` : '';
  const doi = item.doi ? ` DOI:${item.doi}.` : '';
  return `${authors}. ${item.title}${typeTag}. ${venue}${yr}${vol}${pages}.${doi}`.trim();
}

const EMPTY_FORM = {
  doi: '', arxiv_id: '', title: '', authors: '', year: '', venue: '',
  volume: '', pages: '', url: '', abstract: '', bibtex: '', tags: '',
  file_id: '', status: 'unread', notes: '',
};

export default function LiteratureModal({ open, files = [], onClose, onJumpFileId, onNotify }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQ, setSearchQ] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [fetching, setFetching] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [citeItem, setCiteItem] = useState(null);

  const loadList = async (status = statusFilter, q = searchQ) => {
    setLoading(true);
    try {
      const res = await api.getLiterature({ status, q });
      setItems(res.items || []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    loadList(statusFilter, searchQ);
  }, [open, statusFilter]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const pdfFiles = (files || []).filter((f) => f.category === 'pdf' || /\.pdf$/i.test(f.original_name || ''));

  const handleFetchMeta = async () => {
    if (!identifier.trim()) return;
    setFetching(true);
    try {
      const res = await api.fetchLiteratureMeta(identifier.trim());
      if (res?.meta) {
        setForm({ ...EMPTY_FORM, ...res.meta, tags: res.source === 'arxiv' ? 'arXiv' : '期刊论文' });
        setShowForm(true);
        onNotify?.(`✅ 已从 ${res.source.toUpperCase()} 自动拉取文献元数据`);
      }
    } catch (err) {
      onNotify?.(err.message || '拉取失败，请检查网络或手动录入');
    } finally {
      setFetching(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      await api.createLiterature(form);
      setForm(EMPTY_FORM);
      setIdentifier('');
      setShowForm(false);
      await loadList();
      onNotify?.('🎓 已添加文献到 Mini Zotero');
    } catch (err) {
      onNotify?.(err.message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleCycleStatus = async (item) => {
    const next = item.status === 'unread' ? 'reading' : item.status === 'reading' ? 'done' : 'unread';
    try {
      await api.updateLiterature(item.id, { status: next });
      await loadList();
    } catch (err) {
      onNotify?.(err.message || '更新失败');
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.deleteLiterature(id);
      await loadList();
      onNotify?.('已移入 30 天回收站');
    } catch (err) {
      if (!err.isCancelled) onNotify?.(err.message || '删除失败');
    }
  };

  const copyText = async (txt, label) => {
    try {
      await navigator.clipboard.writeText(txt);
      onNotify?.(`已复制 ${label} 引用格式`);
    } catch {
      onNotify?.('复制失败');
    }
  };

  const statusBadge = {
    unread: { label: '未读', bg: 'rgba(100,116,139,0.12)', color: '#64748b' },
    reading: { label: '精读中', bg: 'rgba(245,158,11,0.14)', color: '#d97706' },
    done: { label: '已读完', bg: 'rgba(16,185,129,0.14)', color: '#059669' },
  };

  return (
    <div
      className="fixed inset-0 z-[72] bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div
        className="w-full max-w-5xl max-h-[88vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl flex items-center justify-center" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
              <BookMarked className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold">Mini Zotero · 学术文献管理</h2>
              <p className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>
                输入 DOI / arXiv ID 自动拉取题录、一键生成 APA / GB/T 7714 / BibTeX 引用并关联本地 PDF
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="/api/literature/export-bib"
              download="mossdesk-library.bib"
              className="px-2.5 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1 hover:opacity-85"
              style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            >
              <Download className="w-3.5 h-3.5" />
              导出 .bib
            </a>
            <button
              type="button"
              onClick={() => { setForm(EMPTY_FORM); setShowForm((v) => !v); }}
              className="px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer hover:opacity-90"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              手动录入
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer hover:opacity-80"
              style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Auto-fetch bar */}
        <div className="px-5 py-2.5 border-b flex flex-wrap items-center gap-2 shrink-0" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}>
          <input
            type="text"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleFetchMeta(); }}
            placeholder="粘贴 DOI（如 10.1038/s41586-021-03819-2）或 arXiv ID（如 2303.08774）..."
            className="flex-1 min-w-[220px] px-3 py-1.5 rounded-xl border text-xs bg-transparent"
            style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
          />
          <button
            type="button"
            disabled={fetching}
            onClick={handleFetchMeta}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
            style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
          >
            {fetching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            自动识别拉取
          </button>

          <div className="flex items-center gap-1 ml-auto">
            {[
              { id: 'all', label: '全部' },
              { id: 'unread', label: '未读' },
              { id: 'reading', label: '精读中' },
              { id: 'done', label: '已读完' },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStatusFilter(s.id)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                style={statusFilter === s.id
                  ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                  : { color: 'var(--desk-muted)' }}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto doc-scrollbar p-5 space-y-4">
          {showForm && (
            <form onSubmit={handleSave} className="rounded-2xl border p-4 space-y-2.5" style={{ borderColor: 'var(--desk-accent)', backgroundColor: 'var(--desk-rail)' }}>
              <div className="text-xs font-bold">录入文献题录</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="论文标题 *" className="px-3 py-1.5 rounded-xl border text-xs bg-transparent sm:col-span-2" style={{ borderColor: 'var(--desk-border)' }} />
                <input value={form.authors} onChange={(e) => setForm({ ...form, authors: e.target.value })} placeholder="作者（逗号分隔）" className="px-3 py-1.5 rounded-xl border text-xs bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                <input value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} placeholder="期刊 / 会议 / arXiv" className="px-3 py-1.5 rounded-xl border text-xs bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                <input value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} placeholder="年份（如 2024）" className="px-3 py-1.5 rounded-xl border text-xs bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                <input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="标签（逗号分隔，如 LLM,PDE）" className="px-3 py-1.5 rounded-xl border text-xs bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                <input value={form.doi} onChange={(e) => setForm({ ...form, doi: e.target.value })} placeholder="DOI（可选）" className="px-3 py-1.5 rounded-xl border text-xs bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                <select value={form.file_id} onChange={(e) => setForm({ ...form, file_id: e.target.value })} className="px-3 py-1.5 rounded-xl border text-xs bg-transparent" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}>
                  <option value="">关联本地 PDF（可选）</option>
                  {pdfFiles.map((f) => <option key={f.id} value={f.id}>{f.original_name}</option>)}
                </select>
              </div>
              <textarea value={form.abstract} onChange={(e) => setForm({ ...form, abstract: e.target.value })} placeholder="摘要或阅读备注（可选）" rows={2} className="w-full px-3 py-1.5 rounded-xl border text-xs bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowForm(false)} className="px-3 py-1.5 rounded-xl border text-xs cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>取消</button>
                <button type="submit" disabled={saving} className="px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                  {saving ? '保存中...' : '保存文献'}
                </button>
              </div>
            </form>
          )}

          {/* Filter input */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') loadList(statusFilter, searchQ); }}
              placeholder="搜索标题、作者、DOI、期刊或标签..."
              className="flex-1 px-3 py-1.5 rounded-xl border text-xs bg-transparent"
              style={{ borderColor: 'var(--desk-border)' }}
            />
            <button type="button" onClick={() => loadList(statusFilter, searchQ)} className="px-3 py-1.5 rounded-xl border text-xs cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>检索</button>
          </div>

          {loading ? (
            <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--desk-muted)' }} /></div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>
              文献库为空，在上方粘贴 DOI / arXiv ID 自动拉取，或点击「手动录入」开始管理。
            </div>
          ) : (
            <div className="space-y-2.5">
              {items.map((item) => {
                const sb = statusBadge[item.status] || statusBadge.unread;
                return (
                  <div key={item.id} className="rounded-2xl border p-3.5 space-y-2" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCycleStatus(item)}
                            className="text-[10px] font-bold px-2 py-0.5 rounded-full cursor-pointer"
                            style={{ backgroundColor: sb.bg, color: sb.color }}
                            title="点击切换阅读状态"
                          >
                            {sb.label}
                          </button>
                          <span className="text-xs font-bold leading-snug">{item.title}</span>
                        </div>
                        <div className="text-[11px] mt-1" style={{ color: 'var(--desk-muted)' }}>
                          {[item.authors, item.venue, item.year].filter(Boolean).join(' · ')}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button type="button" onClick={() => setCiteItem(item)} className="px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer inline-flex items-center gap-1" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
                          <Copy className="w-3 h-3" /> 引用
                        </button>
                        {item.file_id && (
                          <button type="button" onClick={() => { onClose?.(); onJumpFileId?.(item.file_id); }} className="px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer inline-flex items-center gap-1" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
                            <FileText className="w-3 h-3" /> PDF
                          </button>
                        )}
                        {item.url && (
                          <a href={item.url} target="_blank" rel="noreferrer" className="w-7 h-7 rounded-lg border flex items-center justify-center" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        <button type="button" onClick={() => handleDelete(item.id)} className="w-7 h-7 rounded-lg border flex items-center justify-center text-rose-500 cursor-pointer hover:bg-rose-500/10" style={{ borderColor: 'var(--desk-border)' }}>
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {item.abstract && (
                      <p className="text-[11px] line-clamp-2 leading-relaxed" style={{ color: 'var(--desk-muted)' }}>{item.abstract}</p>
                    )}

                    {(item.tags || []).length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {item.tags.map((t) => (
                          <span key={t} className="text-[10px] px-2 py-0.5 rounded-full" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>#{t}</span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Citation Sub-Modal */}
        {citeItem && (
          <div className="fixed inset-0 z-[80] bg-black/45 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setCiteItem(null); }}>
            <div className="w-full max-w-xl rounded-2xl border p-4 space-y-3 shadow-2xl" style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}>
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold">引用格式导出 · {citeItem.title.slice(0, 32)}</h3>
                <button type="button" onClick={() => setCiteItem(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              {[
                { label: 'GB/T 7714', text: formatGbt(citeItem) },
                { label: 'APA 7th', text: formatApa(citeItem) },
                { label: 'BibTeX', text: citeItem.bibtex || '' },
              ].map((c) => (
                <div key={c.label} className="rounded-xl border p-2.5 space-y-1.5" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold">{c.label}</span>
                    <button type="button" onClick={() => copyText(c.text, c.label)} className="text-[11px] font-semibold cursor-pointer" style={{ color: 'var(--desk-accent-strong)' }}>复制</button>
                  </div>
                  <pre className="text-[11px] whitespace-pre-wrap font-mono m-0" style={{ color: 'var(--desk-muted)' }}>{c.text}</pre>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
