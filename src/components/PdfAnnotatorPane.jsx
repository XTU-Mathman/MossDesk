import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Edit3,
  Highlighter,
  PanelRightClose,
  PanelRightOpen,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api.js';
import PdfReaderView from './PdfReaderView.jsx';

const HIGHLIGHT_COLORS = [
  { id: 'amber', label: '高亮', dot: '#d4942a', bg: 'rgba(212, 148, 42, 0.16)' },
  { id: 'green', label: '重点', dot: '#5e8b49', bg: 'rgba(94, 139, 73, 0.16)' },
  { id: 'blue', label: '疑问', dot: '#4a85b5', bg: 'rgba(74, 133, 181, 0.16)' },
  { id: 'pink', label: '金句', dot: '#c96f84', bg: 'rgba(201, 111, 132, 0.16)' },
];

export default function PdfAnnotatorPane({
  file,
  initialPage = 1,
  onRefreshAll,
  onNotify,
  onJumpNote,
}) {
  const pdfRef = useRef(null);
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(true);
  const [annotations, setAnnotations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [colorFilter, setColorFilter] = useState('all');
  const [exporting, setExporting] = useState(false);

  // Floating Highlighter / Margin Note popover for text selection
  const [selDraft, setSelDraft] = useState(null); // { text, x, y, pageNum, rects, color, note }
  // Region snip draft
  const [snipDraft, setSnipDraft] = useState(null); // { dataUrl, pageNum, color, note }
  // Inline note editing in right rail
  const [editingId, setEditingId] = useState(null);
  const [editingNote, setEditingNote] = useState('');

  const palette = useMemo(() => ({
    bg: 'var(--desk-card)',
    panelBg: 'var(--desk-card-soft)',
    codeBg: 'var(--desk-accent-soft)',
    text: 'var(--desk-text)',
    muted: 'var(--desk-muted)',
    border: 'var(--desk-border)',
    accent: 'var(--desk-accent)',
  }), []);

  const loadAnnotations = async () => {
    if (!file?.id) return;
    setLoading(true);
    try {
      const res = await api.getFileAnnotations(file.id);
      setAnnotations(res.annotations || []);
    } catch {
      setAnnotations([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSelDraft(null);
    setSnipDraft(null);
    setEditingId(null);
    loadAnnotations();
  }, [file?.id]);

  // Adapt file_annotations rows into PdfReaderView's expected { page_num, anchor_json, color, quote, note } format
  const readerNotes = useMemo(() => {
    return annotations.map((a) => {
      let rects = [];
      try { rects = JSON.parse(a.rects_json || '[]'); } catch { rects = []; }
      return {
        ...a,
        anchor_json: JSON.stringify({ rects }),
      };
    });
  }, [annotations]);

  const filteredAnnotations = useMemo(() => {
    if (colorFilter === 'all') return annotations;
    return annotations.filter((a) => a.color === colorFilter);
  }, [annotations, colorFilter]);

  const handleSaveSelection = async (forcedColor) => {
    if (!selDraft || !file?.id) return;
    const color = forcedColor || selDraft.color || 'amber';
    try {
      const res = await api.createFileAnnotation(file.id, {
        page_num: selDraft.pageNum || 1,
        color,
        quote: selDraft.text,
        note: (selDraft.note || '').trim(),
        rects: selDraft.rects || [],
      });
      setAnnotations((prev) => [...prev, res.annotation].sort((a, b) => (a.page_num - b.page_num) || (a.id - b.id)));
      setSelDraft(null);
      window.getSelection?.()?.removeAllRanges();
      setRightOpen(true);
      onNotify?.(`🖍️ 已在第 ${res.annotation.page_num} 页添加高亮批注`);
    } catch (err) {
      onNotify?.(err.message || '保存高亮失败');
    }
  };

  const handleSaveSnip = async () => {
    if (!snipDraft || !file?.id) return;
    try {
      const res = await api.createFileAnnotation(file.id, {
        page_num: snipDraft.pageNum || 1,
        color: snipDraft.color || 'blue',
        quote: '',
        note: (snipDraft.note || '').trim() || `第 ${snipDraft.pageNum} 页截图摘录`,
        image_data: snipDraft.dataUrl,
        rects: [],
      });
      setAnnotations((prev) => [...prev, res.annotation].sort((a, b) => (a.page_num - b.page_num) || (a.id - b.id)));
      setSnipDraft(null);
      setRightOpen(true);
      onNotify?.(`📸 已保存第 ${res.annotation.page_num} 页截图批注`);
    } catch (err) {
      onNotify?.(err.message || '保存截图批注失败');
    }
  };

  const handleSaveEditNote = async (id) => {
    try {
      const res = await api.updateFileAnnotation(id, { note: editingNote.trim() });
      setAnnotations((prev) => prev.map((a) => (a.id === id ? res.annotation : a)));
      setEditingId(null);
      onNotify?.('✅ 批注已更新');
    } catch (err) {
      onNotify?.(err.message || '更新批注失败');
    }
  };

  const handleDeleteAnnotation = async (id) => {
    try {
      await api.deleteFileAnnotation(id);
      setAnnotations((prev) => prev.filter((a) => a.id !== id));
      onNotify?.('已删除该条 PDF 批注');
    } catch (err) {
      if (!err?.isCancelled) onNotify?.(err.message || '删除批注失败');
    }
  };

  const handleExportToKb = async () => {
    if (!annotations.length || exporting) return;
    setExporting(true);
    try {
      const res = await api.exportFileAnnotationsToNote(file.id);
      onRefreshAll?.();
      onNotify?.(`📝 已汇总导出 ${res.count} 条 PDF 批注至知识库「PDF批注」`);
      if (res.note && onJumpNote) onJumpNote(res.note);
    } catch (err) {
      onNotify?.(err.message || '导出批注失败');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex relative overflow-hidden">
      {/* Main Native PDF Canvas + TextLayer + Highlight Overlay */}
      <div className="flex-1 min-w-0 h-full relative overflow-hidden">
        <PdfReaderView
          ref={pdfRef}
          fileId={file.id}
          initialPage={initialPage}
          notes={readerNotes}
          palette={palette}
          leftPanelOpen={leftOpen}
          onToggleLeftPanel={() => setLeftOpen((v) => !v)}
          onTextSelected={(info) => {
            setSnipDraft(null);
            setSelDraft({
              ...info,
              color: 'amber',
              note: '',
            });
          }}
          onSnipCaptured={(info) => {
            setSelDraft(null);
            setSnipDraft({
              ...info,
              color: 'blue',
              note: '',
            });
          }}
          onClickHighlight={(hl) => {
            setRightOpen(true);
            setEditingId(hl.id);
            setEditingNote(hl.note || '');
          }}
          onBanner={(msg) => onNotify?.(msg)}
        />

        {/* Toggle Right Margin Annotations Rail Button */}
        <button
          type="button"
          onClick={() => setRightOpen((v) => !v)}
          className="absolute bottom-3 right-4 z-30 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border shadow-lg text-[11px] font-semibold cursor-pointer backdrop-blur-md"
          style={{
            backgroundColor: rightOpen ? 'var(--desk-accent)' : 'var(--desk-card)',
            borderColor: 'var(--desk-accent)',
            color: rightOpen ? 'var(--desk-accent-fg)' : 'var(--desk-accent-strong)',
          }}
          title={rightOpen ? '收起页边批注栏' : '展开页边批注栏'}
        >
          {rightOpen ? <PanelRightClose className="w-3.5 h-3.5" /> : <PanelRightOpen className="w-3.5 h-3.5" />}
          <span>批注 ({annotations.length})</span>
        </button>
      </div>

      {/* Floating 4-Color Highlighter + Quick Margin Note Bar */}
      {selDraft && (
        <div
          className="fixed z-[115] w-72 desk-card rounded-2xl p-3 shadow-2xl border text-xs space-y-2 view-enter"
          style={{
            left: `${Math.max(12, Math.min(window.innerWidth - 300, selDraft.x - 144))}px`,
            top: `${Math.max(12, Math.min(window.innerHeight - 190, selDraft.y - 10))}px`,
            borderColor: 'var(--desk-accent)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[11px] flex items-center gap-1">
              <Highlighter className="w-3.5 h-3.5" style={{ color: 'var(--desk-accent-strong)' }} />
              <span>荧光笔高亮 · 第 {selDraft.pageNum} 页</span>
            </span>
            <button type="button" onClick={() => setSelDraft(null)} className="opacity-60 hover:opacity-100 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelDraft((d) => (d ? { ...d, color: c.id } : null))}
                className="flex-1 py-1 rounded-lg border text-[10px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition"
                style={{
                  borderColor: selDraft.color === c.id ? c.dot : 'var(--desk-border)',
                  backgroundColor: selDraft.color === c.id ? c.bg : 'var(--desk-card-soft)',
                }}
              >
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.dot }} />
                <span>{c.label}</span>
              </button>
            ))}
          </div>
          <input
            value={selDraft.note}
            onChange={(e) => setSelDraft((d) => (d ? { ...d, note: e.target.value } : null))}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSaveSelection(); } }}
            placeholder="可选：写下页边批注，回车保存..."
            className="w-full px-2.5 py-1.5 rounded-xl border outline-none text-[11px]"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
          />
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(selDraft.text);
                onNotify?.('📋 已复制选中原文');
                setSelDraft(null);
              }}
              className="px-2.5 py-1 rounded-xl border cursor-pointer text-[11px]"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
            >
              仅复制
            </button>
            <button
              type="button"
              onClick={() => handleSaveSelection()}
              className="px-3 py-1 rounded-xl font-semibold cursor-pointer text-[11px]"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              保存高亮
            </button>
          </div>
        </div>
      )}

      {/* Region Snip Save Dialog */}
      {snipDraft && (
        <div
          className="fixed inset-0 z-[115] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={(e) => { if (e.target === e.currentTarget) setSnipDraft(null); }}
        >
          <div className="w-full max-w-md desk-card rounded-2xl p-4 shadow-2xl border text-xs space-y-3" style={{ borderColor: 'var(--desk-accent)' }}>
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm">📸 保存第 {snipDraft.pageNum} 页截图批注</span>
              <button type="button" onClick={() => setSnipDraft(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <img src={snipDraft.dataUrl} alt="PDF snip" className="w-full max-h-56 object-contain rounded-xl border bg-white" style={{ borderColor: 'var(--desk-border)' }} />
            <input
              autoFocus
              value={snipDraft.note}
              onChange={(e) => setSnipDraft((d) => (d ? { ...d, note: e.target.value } : null))}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSaveSnip(); } }}
              placeholder="输入对公式 / 图表的说明批注..."
              className="w-full px-3 py-1.5 rounded-xl border outline-none"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSnipDraft(null)} className="px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>取消</button>
              <button type="button" onClick={handleSaveSnip} className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>保存到批注</button>
            </div>
          </div>
        </div>
      )}

      {/* Right Collapsible Margin Annotations Summary Rail */}
      {rightOpen && (
        <aside
          className="w-64 shrink-0 border-l flex flex-col min-h-0 text-xs"
          style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
        >
          <div className="p-2.5 border-b space-y-2 shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
            <div className="flex items-center justify-between gap-1">
              <span className="font-bold text-[11px] flex items-center gap-1">
                <Highlighter className="w-3.5 h-3.5" style={{ color: 'var(--desk-accent-strong)' }} />
                <span>页边批注 ({annotations.length})</span>
              </span>
              <button
                type="button"
                disabled={!annotations.length || exporting}
                onClick={handleExportToKb}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold cursor-pointer disabled:opacity-45"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                title="一键将全部 PDF 高亮与批注汇总导出为知识库 Markdown 笔记"
              >
                <BookOpen className="w-3 h-3" /> {exporting ? '导出中...' : '导出笔记'}
              </button>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setColorFilter('all')}
                className="px-1.5 py-0.5 rounded text-[10px] border cursor-pointer"
                style={colorFilter === 'all' ? { borderColor: 'var(--desk-accent)', backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 } : { borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
              >
                全部
              </button>
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColorFilter(colorFilter === c.id ? 'all' : c.id)}
                  className="p-1 rounded border cursor-pointer"
                  style={{
                    borderColor: colorFilter === c.id ? c.dot : 'var(--desk-border)',
                    backgroundColor: colorFilter === c.id ? c.bg : 'transparent',
                  }}
                  title={`筛选「${c.label}」`}
                >
                  <span className="block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.dot }} />
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto doc-scrollbar p-2.5 space-y-2">
            {loading ? (
              <div className="py-10 text-center text-[11px]" style={{ color: 'var(--desk-muted)' }}>加载批注中...</div>
            ) : filteredAnnotations.length === 0 ? (
              <div className="py-10 px-2 text-center text-[11px] space-y-1.5" style={{ color: 'var(--desk-muted)' }}>
                <div className="text-2xl opacity-60">🖍️</div>
                <div>在 PDF 中鼠标划选文字即可弹出 4 色荧光笔与批注框</div>
                <div className="opacity-75">也可点击工具栏截图按钮圈选公式保存为批注</div>
              </div>
            ) : (
              filteredAnnotations.map((ann) => {
                const meta = HIGHLIGHT_COLORS.find((c) => c.id === ann.color) || HIGHLIGHT_COLORS[0];
                const isEditing = editingId === ann.id;
                return (
                  <div
                    key={ann.id}
                    className="rounded-xl border p-2 space-y-1.5 transition"
                    style={{
                      backgroundColor: 'var(--desk-card-soft)',
                      borderColor: 'var(--desk-border)',
                      borderLeftWidth: '3px',
                      borderLeftColor: meta.dot,
                    }}
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <button
                        type="button"
                        onClick={() => pdfRef.current?.jumpToPage(ann.page_num)}
                        className="font-bold cursor-pointer hover:underline tabular-nums"
                        style={{ color: 'var(--desk-accent-strong)' }}
                        title="跳转到该页"
                      >
                        第 {ann.page_num} 页 · {meta.label}
                      </button>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => { setEditingId(ann.id); setEditingNote(ann.note || ''); }}
                          className="p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
                          title="编辑批注"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAnnotation(ann.id)}
                          className="p-0.5 opacity-60 hover:opacity-100 hover:text-red-500 cursor-pointer"
                          title="删除批注"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {ann.quote && (
                      <blockquote
                        onClick={() => pdfRef.current?.jumpToPage(ann.page_num)}
                        className="text-[11px] leading-relaxed pl-2 border-l-2 opacity-90 cursor-pointer line-clamp-4"
                        style={{ borderColor: meta.dot }}
                      >
                        {ann.quote}
                      </blockquote>
                    )}

                    {ann.image_data && ann.image_data.startsWith('data:image/') && (
                      <img
                        src={ann.image_data}
                        alt="批注截图"
                        onClick={() => pdfRef.current?.jumpToPage(ann.page_num)}
                        className="w-full max-h-28 object-contain rounded border bg-white cursor-pointer"
                        style={{ borderColor: 'var(--desk-border)' }}
                      />
                    )}

                    {isEditing ? (
                      <div className="flex items-center gap-1 pt-0.5">
                        <input
                          autoFocus
                          value={editingNote}
                          onChange={(e) => setEditingNote(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveEditNote(ann.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          className="flex-1 min-w-0 px-2 py-1 rounded border bg-transparent text-[11px] outline-none"
                          style={{ borderColor: 'var(--desk-accent)' }}
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEditNote(ann.id)}
                          className="p-1 rounded cursor-pointer"
                          style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                        >
                          <Check className="w-3 h-3" />
                        </button>
                      </div>
                    ) : ann.note ? (
                      <div className="text-[11px] leading-relaxed font-medium" style={{ color: 'var(--desk-text)' }}>
                        {ann.note}
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
