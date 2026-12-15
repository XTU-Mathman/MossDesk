import React, { useMemo, useRef, useState } from 'react';
import {
  Upload,
  FileText,
  Image as ImageIcon,
  BookOpen,
  File as FileIcon,
  Eye,
  Download,
  Trash2,
  Sparkles,
  Link2,
  X,
  Save,
} from 'lucide-react';
import { formatBytes } from '../constants.js';
import { looksLikeMarkdownOrLatex, renderMarkdownWithLatex } from '../utils/renderMarkdown.js';

const CATEGORIES = [
  { id: 'all', label: '全部' },
  { id: 'pdf', label: '论文 PDF' },
  { id: 'ebook', label: '电子书' },
  { id: 'image', label: '图片与账单' },
  { id: 'text', label: '文本与代码' },
  { id: 'document', label: '其他文档' },
];

export default function FileVaultView({
  files,
  dataDir,
  uploading,
  summarizingId,
  previewFile,
  onSetPreviewFile,
  onUploadFiles,
  onUpdateFile,
  onDeleteFile,
  onSummarizeFile,
  onAttachToTask,
}) {
  const [catFilter, setCatFilter] = useState('all');
  const [uploadModule, setUploadModule] = useState('科研');
  const [dragging, setDragging] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [renderRichText, setRenderRichText] = useState(true);
  const inputRef = useRef(null);

  const filtered = catFilter === 'all' ? files : files.filter((f) => f.category === catFilter);

  const openPreview = (file) => {
    setNotesDraft(file.extracted_text || '');
    setRenderRichText(looksLikeMarkdownOrLatex(file.original_name, file.extracted_text));
    onSetPreviewFile(file);
  };

  const previewRenderedHtml = useMemo(() => {
    if (!previewFile || previewFile.category !== 'text' || !renderRichText) return '';
    return renderMarkdownWithLatex(previewFile.extracted_text || '').html;
  }, [previewFile, renderRichText]);

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer?.files?.length) {
      onUploadFiles(e.dataTransfer.files, uploadModule);
    }
  };

  const saveExtractedText = async () => {
    if (!previewFile) return;
    setSavingNotes(true);
    try {
      const updated = await onUpdateFile(previewFile.id, { extracted_text: notesDraft });
      if (updated) onSetPreviewFile(updated);
    } finally {
      setSavingNotes(false);
    }
  };

  const renderCategoryIcon = (cat) => {
    if (cat === 'pdf') return <FileText className="w-5 h-5" style={{ color: 'var(--desk-accent-strong)' }} />;
    if (cat === 'ebook') return <BookOpen className="w-5 h-5" style={{ color: 'var(--desk-accent-strong)' }} />;
    if (cat === 'image') return <ImageIcon className="w-5 h-5" style={{ color: 'var(--desk-accent-strong)' }} />;
    return <FileIcon className="w-5 h-5" style={{ color: 'var(--desk-accent-strong)' }} />;
  };

  return (
    <section className="space-y-4">
      <div className="desk-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <span>📂</span>
              <span>本地文件资料库（原文件直存 + 预览 + AI 摘要）</span>
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--desk-muted)' }}>
              所有上传文件原样保存在本地目录 <code className="font-mono">{dataDir ? `${dataDir}\\files` : 'data/files'}</code>，不限云盘容量、永不锁死格式。
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs" style={{ color: 'var(--desk-muted)' }}>归属模块：</span>
            <select
              value={uploadModule}
              onChange={(e) => setUploadModule(e.target.value)}
              className="px-2.5 py-1 rounded-xl border text-xs outline-none cursor-pointer"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            >
              {['学习', '语言', '工作', '其他事项', '临时任务'].map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Drag & Drop Upload Box */}
        <div
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className="rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition"
          style={{
            backgroundColor: dragging ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
            borderColor: dragging ? 'var(--desk-accent)' : 'var(--desk-border-strong)',
          }}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) onUploadFiles(e.target.files, uploadModule);
              e.target.value = '';
            }}
          />
          <Upload className="w-7 h-7 mx-auto mb-2" style={{ color: 'var(--desk-accent-strong)' }} />
          <div className="text-sm font-semibold">
            {uploading ? '正在安全写入本地硬盘...' : '点击选择本地文件，或将 PDF / 图片 / 文档直接拖放到此处'}
          </div>
          <div className="text-xs mt-1" style={{ color: 'var(--desk-muted)' }}>
            支持单文件最大 100MB · Markdown/文本/代码自动抽取正文供 AI 理解 · PDF 与图片支持内置预览
          </div>
        </div>

        {/* Category Filters */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {CATEGORIES.map((c) => {
            const active = catFilter === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCatFilter(c.id)}
                className="px-3 py-1 rounded-xl text-xs font-medium border cursor-pointer transition"
                style={{
                  backgroundColor: active ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                  borderColor: active ? 'var(--desk-border-strong)' : 'var(--desk-border)',
                  color: active ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                }}
              >
                {c.label}
              </button>
            );
          })}
        </div>

        {/* File Cards */}
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs rounded-2xl border" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>
            当前分类下暂无本地文件，拖入一个 PDF、图片或笔记试试吧
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {filtered.map((f) => (
              <div
                key={f.id}
                className="rounded-2xl border p-3.5 flex flex-col justify-between gap-3"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="shrink-0">{renderCategoryIcon(f.category)}</span>
                      <button
                        type="button"
                        onClick={() => openPreview(f)}
                        className="text-sm font-semibold truncate text-left hover:underline cursor-pointer"
                        title={f.original_name}
                      >
                        {f.original_name}
                      </button>
                    </div>
                    <span
                      className="px-2 py-0.5 rounded-full text-xs shrink-0"
                      style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                    >
                      {f.module}
                    </span>
                  </div>

                  <div className="text-xs font-mono truncate" style={{ color: 'var(--desk-muted)' }} title={f.rel_path}>
                    {f.rel_path}
                  </div>
                  <div className="text-xs" style={{ color: 'var(--desk-muted)' }}>
                    大小：{formatBytes(f.size_bytes)} · 入库：{f.created_at.slice(0, 10)}
                  </div>

                  {f.ai_summary && (
                    <div
                      className="rounded-xl p-2 text-xs leading-relaxed line-clamp-3 border"
                      style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    >
                      <span className="font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>AI 摘要：</span>
                      {f.ai_summary}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-1.5 pt-2 border-t flex-wrap" style={{ borderColor: 'var(--desk-border)' }}>
                  <button
                    type="button"
                    onClick={() => onSummarizeFile(f.id)}
                    disabled={summarizingId === f.id}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition hover:opacity-85 disabled:opacity-50"
                    style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{summarizingId === f.id ? '提炼中...' : 'AI 摘要'}</span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openPreview(f)}
                      className="p-1.5 rounded-lg border cursor-pointer hover:opacity-80"
                      style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
                      title="内置预览与笔记"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onAttachToTask(f.id)}
                      className="p-1.5 rounded-lg border cursor-pointer hover:opacity-80"
                      style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
                      title="关联到新任务"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                    </button>
                    <a
                      href={`/api/files/${f.id}/content?download=1`}
                      className="p-1.5 rounded-lg border cursor-pointer hover:opacity-80 inline-flex items-center"
                      style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
                      title="下载原文件"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                    {window.mossDesktop?.isDesktop && (
                      <button
                        type="button"
                        onClick={() => window.mossDesktop.revealInFolder(f.rel_path)}
                        className="p-1.5 rounded-lg border cursor-pointer hover:opacity-80"
                        style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
                        title="在 Windows 资源管理器中定位原文件"
                      >
                        📂
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteFile(f.id)}
                      className="p-1.5 rounded-lg border cursor-pointer hover:opacity-80"
                      style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-danger-text)' }}
                      title="删除文件"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Inline Preview & Notes Modal */}
      {previewFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px]"
          onClick={(e) => e.target === e.currentTarget && onSetPreviewFile(null)}
        >
          <div
            className="w-full max-w-5xl max-h-[88vh] desk-card rounded-2xl overflow-hidden flex flex-col shadow-2xl"
          >
            <div className="px-4 py-3 border-b flex items-center justify-between gap-3 shrink-0" style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}>
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{previewFile.original_name}</div>
                <div className="text-xs font-mono truncate" style={{ color: 'var(--desk-muted)' }}>
                  {previewFile.rel_path} · {formatBytes(previewFile.size_bytes)}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`/api/files/${previewFile.id}/content?download=1`}
                  className="px-2.5 py-1 rounded-xl border text-xs inline-flex items-center gap-1"
                  style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
                >
                  <Download className="w-3.5 h-3.5" /> 下载原文件
                </a>
                <button
                  type="button"
                  onClick={() => onSetPreviewFile(null)}
                  className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer"
                  style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-hidden">
              {/* Left: Native Preview */}
              <div className="lg:col-span-7 border-b lg:border-b-0 lg:border-r p-3 overflow-auto flex items-center justify-center min-h-[300px]" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-bg)' }}>
                {previewFile.category === 'pdf' ? (
                  <iframe
                    src={`/api/files/${previewFile.id}/content`}
                    title={previewFile.original_name}
                    className="w-full h-[65vh] rounded-xl border"
                    style={{ borderColor: 'var(--desk-border)' }}
                  />
                ) : previewFile.category === 'image' ? (
                  <img
                    src={`/api/files/${previewFile.id}/content`}
                    alt={previewFile.original_name}
                    className="max-w-full max-h-[65vh] rounded-xl object-contain"
                  />
                ) : previewFile.category === 'text' ? (
                  <div className="w-full h-[65vh] flex flex-col rounded-xl border overflow-hidden" style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}>
                    <div className="px-3 py-1.5 border-b flex items-center justify-between text-xs shrink-0" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                      <span style={{ color: 'var(--desk-muted)' }}>文档预览</span>
                      <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
                        <button
                          type="button"
                          onClick={() => setRenderRichText(true)}
                          className="px-2 py-0.5 rounded cursor-pointer"
                          style={{
                            backgroundColor: renderRichText ? 'var(--desk-accent-soft)' : 'transparent',
                            color: renderRichText ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                          }}
                        >
                          MD + LaTeX
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenderRichText(false)}
                          className="px-2 py-0.5 rounded cursor-pointer"
                          style={{
                            backgroundColor: !renderRichText ? 'var(--desk-accent-soft)' : 'transparent',
                            color: !renderRichText ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                          }}
                        >
                          源码
                        </button>
                      </div>
                    </div>
                    {renderRichText ? (
                      <div
                        className="flex-1 overflow-auto desk-scrollbar p-4 text-sm md-reader-prose"
                        dangerouslySetInnerHTML={{ __html: previewRenderedHtml || '<p>（空文本文件）</p>' }}
                      />
                    ) : (
                      <pre className="flex-1 overflow-auto desk-scrollbar p-3 text-xs font-mono whitespace-pre-wrap">
                        {previewFile.extracted_text || '（空文本文件）'}
                      </pre>
                    )}
                  </div>
                ) : (
                  <div className="text-center space-y-2 p-6 text-xs" style={{ color: 'var(--desk-muted)' }}>
                    <FileIcon className="w-10 h-10 mx-auto" />
                    <div>该文件格式暂不支持网页直览，可点击右上角下载或直接打开本地目录查看。</div>
                  </div>
                )}
              </div>

              {/* Right: AI Summary & Editable Extracted Text/Notes */}
              <div className="lg:col-span-5 p-4 flex flex-col gap-3 overflow-y-auto desk-scrollbar">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">AI 摘要与摘录文本</span>
                  <button
                    type="button"
                    onClick={async () => {
                      const updated = await onSummarizeFile(previewFile.id);
                      if (updated) onSetPreviewFile(updated);
                    }}
                    disabled={summarizingId === previewFile.id}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-medium cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{summarizingId === previewFile.id ? '生成中...' : '生成 AI 摘要'}</span>
                  </button>
                </div>

                {previewFile.ai_summary && (
                  <div className="rounded-xl p-3 border text-xs leading-relaxed whitespace-pre-line" style={{ backgroundColor: 'var(--desk-green-bg)', borderColor: 'var(--desk-green-border)', color: 'var(--desk-text)' }}>
                    {previewFile.ai_summary}
                  </div>
                )}

                <div className="flex-1 flex flex-col gap-1.5 min-h-[200px]">
                  <label className="text-xs" style={{ color: 'var(--desk-muted)' }}>
                    文本摘录 / 重点段落（PDF 等二进制文件可在此粘贴关键段落，供 AI 提炼与问答）
                  </label>
                  <textarea
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="粘贴论文摘要、关键公式或你的阅读笔记..."
                    className="flex-1 w-full p-3 rounded-xl border text-xs leading-relaxed outline-none resize-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  />
                  <button
                    type="button"
                    onClick={saveExtractedText}
                    disabled={savingNotes}
                    className="self-end inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingNotes ? '保存中...' : '保存摘录'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
