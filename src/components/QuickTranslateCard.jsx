import React, { useState } from 'react';
import { Languages, ArrowRightLeft, Copy, Check, X, Loader2 } from 'lucide-react';
import { api } from '../api.js';

const DIR_MODES = [
  { id: 'auto', label: '自动' },
  { id: 'en2zh', label: '英→中' },
  { id: 'zh2en', label: '中→英' },
];

export default function QuickTranslateCard() {
  const [text, setText] = useState('');
  const [direction, setDirection] = useState('auto');
  const [result, setResult] = useState('');
  const [meta, setMeta] = useState(null); // { detectedDir, engine }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const runTranslate = async () => {
    const cleaned = text.trim();
    if (!cleaned || loading) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.translateText(cleaned, direction);
      setResult(res.translated || '');
      setMeta({ detectedDir: res.detectedDir, engine: res.engine });
    } catch (err) {
      setError(err.message || '翻译失败');
    } finally {
      setLoading(false);
    }
  };

  const cycleDirection = () => {
    const idx = DIR_MODES.findIndex((m) => m.id === direction);
    setDirection(DIR_MODES[(idx + 1) % DIR_MODES.length].id);
  };

  const handleCopy = () => {
    if (!result) return;
    navigator.clipboard?.writeText(result);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const curDirLabel = DIR_MODES.find((m) => m.id === direction)?.label || '自动';

  return (
    <div className="desk-card rounded-2xl p-2.5 flex flex-col justify-between gap-1.5 h-full">
      <div className="flex items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Languages className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--desk-accent-strong)' }} />
          <span className="text-xs font-semibold truncate">中英互译</span>
          {meta?.engine && (
            <span
              className="px-1.5 py-0.2 rounded-full text-[9px] font-medium shrink-0"
              style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
            >
              {meta.engine === 'ai' ? 'AI' : meta.engine === 'dict' ? '词库' : '在线'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={cycleDirection}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg border text-[10px] font-medium cursor-pointer hover:opacity-85"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            title="点击切换翻译方向"
          >
            <ArrowRightLeft className="w-2.5 h-2.5" style={{ color: 'var(--desk-accent-strong)' }} />
            <span>{curDirLabel}</span>
          </button>
          {result && (
            <button
              type="button"
              onClick={handleCopy}
              className="p-1 rounded-lg hover:opacity-80 cursor-pointer"
              style={{ color: copied ? 'var(--desk-accent-strong)' : 'var(--desk-muted)' }}
              title="复制译文"
            >
              {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            </button>
          )}
          {(text || result) && (
            <button
              type="button"
              onClick={() => { setText(''); setResult(''); setError(''); setMeta(null); }}
              className="p-1 rounded-lg hover:opacity-80 cursor-pointer"
              style={{ color: 'var(--desk-muted)' }}
              title="清空"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Input Row */}
      <div className="flex items-center gap-1.5 shrink-0">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              runTranslate();
            }
          }}
          placeholder="输入中文或英文，回车即译..."
          className="flex-1 min-w-0 px-2.5 py-1 rounded-xl border text-[11px] outline-none"
          style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
        />
        <button
          type="button"
          disabled={!text.trim() || loading}
          onClick={runTranslate}
          className="px-2.5 py-1 rounded-xl text-[11px] font-semibold cursor-pointer shrink-0 disabled:opacity-45 inline-flex items-center gap-1"
          style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
        >
          {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : '翻译'}
        </button>
      </div>

      {/* Translation Output */}
      <div
        className="flex-1 min-h-[36px] rounded-xl px-2.5 py-1.5 border text-[11px] leading-snug overflow-y-auto desk-scrollbar"
        style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
      >
        {error ? (
          <span style={{ color: 'var(--desk-danger-text)' }}>{error}</span>
        ) : result ? (
          <span className="select-text whitespace-pre-wrap" style={{ color: 'var(--desk-text)' }}>{result}</span>
        ) : (
          <span className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>
            支持单词查词与整句中英互译（自动识别语言）
          </span>
        )}
      </div>
    </div>
  );
}
