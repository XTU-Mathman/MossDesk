import React, { useEffect, useState } from 'react';
import { BookOpen, ExternalLink, FileText, Globe, Loader2, X } from 'lucide-react';
import { api } from '../api.js';

export default function WebClipperModal({
  open,
  onClose,
  customGroups = [],
  noteFolders = [],
  onClipSuccess,
  onNotify,
}) {
  const [url, setUrl] = useState('');
  const [saveAs, setSaveAs] = useState('note'); // 'note' | 'file'
  const [folder, setFolder] = useState('网页剪藏');
  const [group, setGroup] = useState('网页剪藏');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!open) return;
    setError('');
    setResult(null);
    // Auto-hint URL from clipboard if available (non-blocking)
    if (!url && navigator.clipboard?.readText) {
      navigator.clipboard.readText().then((txt) => {
        const cleaned = String(txt || '').trim();
        if (/^https?:\/\/\S+$/i.test(cleaned)) {
          setUrl(cleaned);
        }
      }).catch(() => {});
    }
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleaned = url.trim();
    if (!cleaned || loading) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const res = await api.clipWebUrl({
        url: cleaned,
        saveAs,
        folder: folder.trim() || '网页剪藏',
        group: group.trim() || '网页剪藏',
      });
      setResult(res);
      onNotify?.(`🌐 剪藏成功：《${res.title}》（约 ${res.wordCount} 字）`);
    } catch (err) {
      setError(err.message || '网页剪藏失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[3px]"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div
        className="w-full max-w-lg desk-card rounded-2xl overflow-hidden shadow-2xl border text-xs view-enter"
        style={{ borderColor: 'var(--desk-border-strong)' }}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between"
          style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}
        >
          <span className="text-sm font-bold flex items-center gap-2">
            <Globe className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
            <span>网页一键剪藏器（Web Clipper）</span>
          </span>
          <button type="button" onClick={onClose} className="p-1 rounded-lg opacity-65 hover:opacity-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold">网页链接（支持技术博客 / 文档 / ArXiv / 新闻等公开网页）</label>
            <input
              autoFocus
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/article..."
              className="w-full px-3 py-2 rounded-xl border outline-none text-xs"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSaveAs('note')}
              className="p-2.5 rounded-xl border text-left cursor-pointer transition space-y-0.5"
              style={
                saveAs === 'note'
                  ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }
                  : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }
              }
            >
              <div className="font-bold flex items-center gap-1.5"><BookOpen className="w-3.5 h-3.5" /> 存为知识库笔记</div>
              <div className="text-[10px] opacity-80">自动同步为本地 .md 可双栏编辑</div>
            </button>
            <button
              type="button"
              onClick={() => setSaveAs('file')}
              className="p-2.5 rounded-xl border text-left cursor-pointer transition space-y-0.5"
              style={
                saveAs === 'file'
                  ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }
                  : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }
              }
            >
              <div className="font-bold flex items-center gap-1.5"><FileText className="w-3.5 h-3.5" /> 存为资料库文件</div>
              <div className="text-[10px] opacity-80">支持大纲、查找与单文件 AI 问答</div>
            </button>
          </div>

          {saveAs === 'note' ? (
            <div className="space-y-1">
              <label className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>目标笔记目录</label>
              <input
                list="clipper-note-folders"
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl border outline-none"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              />
              <datalist id="clipper-note-folders">
                {Array.from(new Set(['网页剪藏', ...noteFolders.filter((f) => f && f !== '全部')])).map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
            </div>
          ) : (
            <div className="space-y-1">
              <label className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>目标资料库分组</label>
              <input
                list="clipper-file-groups"
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl border outline-none"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              />
              <datalist id="clipper-file-groups">
                {Array.from(new Set(['网页剪藏', ...customGroups])).map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-xl text-[11px] border" style={{ backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)', borderColor: 'var(--desk-danger-text)' }}>
              {error}
            </div>
          )}

          {result && (
            <div className="p-3 rounded-xl border space-y-2" style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)' }}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold truncate" style={{ color: 'var(--desk-accent-strong)' }}>✅ 《{result.title}》</span>
                <span className="text-[10px] shrink-0 tabular-nums" style={{ color: 'var(--desk-muted)' }}>约 {result.wordCount} 字</span>
              </div>
              <div className="text-[11px] line-clamp-3 opacity-85 whitespace-pre-wrap leading-relaxed">{result.preview}</div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onClipSuccess?.(result);
                    onClose?.();
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-xl font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  <ExternalLink className="w-3 h-3" /> 立即打开阅读
                </button>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="px-3.5 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>
              关闭
            </button>
            <button
              type="submit"
              disabled={loading || !url.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl font-semibold cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{loading ? '正在抓取并转换...' : '✨ 一键抓取剪藏'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
