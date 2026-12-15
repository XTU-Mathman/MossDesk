import React, { useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Copy,
  History,
  Languages,
  Loader2,
  Settings,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { api } from '../api.js';

const SOURCE_LANGS = [
  { id: 'auto', label: '自动检测' },
  { id: 'zh-CN', label: '简体中文' },
  { id: 'en', label: '英语 English' },
  { id: 'de', label: '德语 Deutsch' },
  { id: 'zh-TW', label: '繁體中文' },
];

const TARGET_LANGS = [
  { id: 'en', label: '英语 English' },
  { id: 'zh-CN', label: '简体中文' },
  { id: 'de', label: '德语 Deutsch' },
  { id: 'zh-TW', label: '繁體中文' },
];

const POLISH_STYLES = [
  { id: 'academic', label: '🎓 学术 / 雅思高分' },
  { id: 'business', label: '💼 商务正式' },
  { id: 'natural', label: '💬 地道母语' },
  { id: 'concise', label: '⚡ 精炼简洁' },
];

const SPEECH_LANG_MAP = {
  'zh-CN': 'zh-CN',
  'zh-TW': 'zh-TW',
  en: 'en-US',
  de: 'de-DE',
};

const HISTORY_KEY = 'mossdesk_translator_history_v1';

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? arr.slice(0, 10) : [];
  } catch {
    return [];
  }
}

export default function FullTranslatorPanel({ onOpenAiSettings, onNotify }) {
  const [sourceLang, setSourceLang] = useState('auto');
  const [targetLang, setTargetLang] = useState('en');
  const [polishStyle, setPolishStyle] = useState('academic');
  const [sourceText, setSourceText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [polishNotes, setPolishNotes] = useState([]);
  const [engine, setEngine] = useState('');
  const [loadingMode, setLoadingMode] = useState(''); // '' | 'translate' | 'polish'
  const [errorMsg, setErrorMsg] = useState('');
  const [needsConfig, setNeedsConfig] = useState(false);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState(loadHistory);

  const pushHistory = (entry) => {
    setHistory((prev) => {
      const next = [entry, ...prev.filter((x) => x.source !== entry.source || x.targetLang !== entry.targetLang)].slice(0, 8);
      try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const runAction = async (isPolish = false) => {
    const cleaned = sourceText.trim();
    if (!cleaned || loadingMode) return;
    setLoadingMode(isPolish ? 'polish' : 'translate');
    setErrorMsg('');
    setNeedsConfig(false);
    setPolishNotes([]);
    try {
      const res = await api.translateText({
        text: cleaned,
        sourceLang,
        targetLang,
        polish: isPolish,
        polishStyle,
      });
      setTranslatedText(res.translated || '');
      setPolishNotes(Array.isArray(res.notes) ? res.notes : []);
      setEngine(res.engine || '');
      pushHistory({
        id: Date.now(),
        source: cleaned,
        translated: res.translated || '',
        sourceLang: res.sourceLang || sourceLang,
        targetLang: res.targetLang || targetLang,
        isPolish,
      });
    } catch (err) {
      setErrorMsg(err.message || '翻译失败');
      setNeedsConfig(Boolean(err.needsConfig));
    } finally {
      setLoadingMode('');
    }
  };

  const handleSwap = () => {
    const nextTarget = sourceLang === 'auto' ? (targetLang === 'zh-CN' ? 'en' : 'zh-CN') : sourceLang;
    setSourceLang(targetLang);
    setTargetLang(nextTarget);
    if (translatedText) {
      setSourceText(translatedText);
      setTranslatedText(sourceText);
      setPolishNotes([]);
    }
  };

  const speakText = (txt, langId) => {
    if (!txt || typeof window === 'undefined' || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(txt);
    u.lang = SPEECH_LANG_MAP[langId] || 'en-US';
    window.speechSynthesis.speak(u);
  };

  const handleCopy = () => {
    if (!translatedText) return;
    navigator.clipboard?.writeText(translatedText);
    setCopied(true);
    onNotify?.('📋 译文已复制到剪贴板');
    setTimeout(() => setCopied(false), 1500);
  };

  const langLabel = (id) => SOURCE_LANGS.find((l) => l.id === id)?.label || id;

  return (
    <div className="space-y-3">
      {/* Top Language & AI Polish Controls */}
      <div className="desk-card rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Languages className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
            <span className="font-semibold">语种互译</span>
          </div>
          <select
            value={sourceLang}
            onChange={(e) => setSourceLang(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border text-xs font-medium outline-none cursor-pointer"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
          >
            {SOURCE_LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>

          <button
            type="button"
            onClick={handleSwap}
            className="p-1.5 rounded-xl border cursor-pointer hover:opacity-80 transition"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-accent-strong)' }}
            title="互换源语言与目标语言"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
          </button>

          <select
            value={targetLang}
            onChange={(e) => setTargetLang(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border text-xs font-medium outline-none cursor-pointer"
            style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }}
          >
            {TARGET_LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </div>

        {/* AI Polish Style Selector */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>AI 润色风格：</span>
          {POLISH_STYLES.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setPolishStyle(st.id)}
              className="px-2.5 py-1 rounded-xl border text-[11px] font-medium cursor-pointer transition"
              style={
                polishStyle === st.id
                  ? { backgroundColor: 'var(--desk-accent)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                  : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }
              }
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split Translation Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Left: Source Input */}
        <div className="desk-card rounded-2xl p-3.5 flex flex-col gap-2.5 min-h-[300px]">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold" style={{ color: 'var(--desk-muted)' }}>
              原文（{langLabel(sourceLang)}）
            </span>
            <div className="flex items-center gap-1.5">
              {sourceText && (
                <>
                  <button
                    type="button"
                    onClick={() => speakText(sourceText, sourceLang === 'auto' ? 'en' : sourceLang)}
                    className="p-1 rounded-lg hover:opacity-80 cursor-pointer"
                    style={{ color: 'var(--desk-muted)' }}
                    title="朗读原文"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => { setSourceText(''); setTranslatedText(''); setPolishNotes([]); setErrorMsg(''); }}
                    className="p-1 rounded-lg hover:opacity-80 cursor-pointer"
                    style={{ color: 'var(--desk-muted)' }}
                    title="清空"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          <textarea
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                runAction(false);
              }
            }}
            placeholder="输入或粘贴简体中文、英文、德语或繁體中文文本…&#10;支持 Ctrl+Enter 快速翻译，或点击右侧「AI 深度润色」提升地道度与学术表达。"
            className="flex-1 min-h-[190px] w-full p-3 rounded-xl border text-sm leading-relaxed outline-none resize-none desk-scrollbar"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] tabular-nums" style={{ color: 'var(--desk-muted)' }}>
              {sourceText.length} / 6000 字符 · Ctrl+Enter 翻译
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!sourceText.trim() || Boolean(loadingMode)}
                onClick={() => runAction(false)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-45 transition hover:opacity-90"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                {loadingMode === 'translate' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Languages className="w-3.5 h-3.5" />}
                <span>{loadingMode === 'translate' ? '翻译中...' : '立即翻译'}</span>
              </button>
              <button
                type="button"
                disabled={!sourceText.trim() || Boolean(loadingMode)}
                onClick={() => runAction(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-45 transition hover:opacity-90"
                style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }}
                title="调用已配置的 AI 大模型按所选风格深度润色译文"
              >
                {loadingMode === 'polish' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>{loadingMode === 'polish' ? 'AI 润色中...' : 'AI 深度润色'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: Translation & AI Polish Result */}
        <div className="desk-card rounded-2xl p-3.5 flex flex-col gap-2.5 min-h-[300px]">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>
                译文（{langLabel(targetLang)}）
              </span>
              {engine && (
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                  style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                >
                  {engine === 'ai-polish' ? '✨ AI 深度润色' : engine === 'ai' ? '✨ AI 翻译' : engine === 'dict' ? '📚 本地词库' : '🌐 在线引擎'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {translatedText && (
                <>
                  <button
                    type="button"
                    onClick={() => speakText(translatedText, targetLang)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] cursor-pointer hover:opacity-80"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                    title="朗读译文"
                  >
                    <Volume2 className="w-3 h-3" /> 朗读
                  </button>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer hover:opacity-85"
                    style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                  >
                    {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copied ? '已复制' : '复制译文'}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <div
            className="flex-1 min-h-[190px] p-3 rounded-xl border text-sm leading-relaxed overflow-y-auto desk-scrollbar whitespace-pre-wrap select-text"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
          >
            {errorMsg ? (
              <div className="space-y-2.5 text-xs">
                <div style={{ color: 'var(--desk-danger-text)' }}>{errorMsg}</div>
                {needsConfig && onOpenAiSettings && (
                  <button
                    type="button"
                    onClick={onOpenAiSettings}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                  >
                    <Settings className="w-3.5 h-3.5" /> 前往配置 AI 接口
                  </button>
                )}
              </div>
            ) : translatedText ? (
              translatedText
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center text-xs gap-1.5 py-10" style={{ color: 'var(--desk-muted)' }}>
                <Languages className="w-6 h-6 opacity-40" />
                <div>支持 简体中文 · 英语 · 德语 · 繁體中文 四语互译</div>
                <div className="text-[11px]">点击「AI 深度润色」可自动消除翻译腔并附带修改要点</div>
              </div>
            )}
          </div>

          {polishNotes.length > 0 && (
            <div
              className="p-2.5 rounded-xl border text-xs space-y-1"
              style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)' }}
            >
              <div className="font-semibold text-[11px]" style={{ color: 'var(--desk-accent-strong)' }}>✨ AI 润色亮点</div>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px]" style={{ color: 'var(--desk-text)' }}>
                {polishNotes.map((n, i) => <li key={i}>{n}</li>)}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Recent Translation History */}
      {history.length > 0 && (
        <div className="desk-card rounded-2xl p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--desk-muted)' }}>
              <History className="w-3.5 h-3.5" /> 最近翻译记录 ({history.length})
            </span>
            <button
              type="button"
              onClick={() => { setHistory([]); try { localStorage.removeItem(HISTORY_KEY); } catch { /* ignore */ } }}
              className="inline-flex items-center gap-1 text-[11px] hover:text-red-500 cursor-pointer"
              style={{ color: 'var(--desk-muted)' }}
            >
              <Trash2 className="w-3 h-3" /> 清空记录
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2">
            {history.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => {
                  setSourceLang(h.sourceLang || 'auto');
                  setTargetLang(h.targetLang || 'en');
                  setSourceText(h.source);
                  setTranslatedText(h.translated);
                  setPolishNotes([]);
                }}
                className="text-left p-2 rounded-xl border cursor-pointer transition hover:opacity-85 space-y-0.5"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              >
                <div className="flex items-center justify-between text-[10px]" style={{ color: 'var(--desk-muted)' }}>
                  <span>{h.sourceLang} → {h.targetLang}</span>
                  {h.isPolish && <span style={{ color: 'var(--desk-accent-strong)' }}>✨ 润色</span>}
                </div>
                <div className="truncate font-medium text-[11px]">{h.source}</div>
                <div className="truncate text-[11px]" style={{ color: 'var(--desk-muted)' }}>{h.translated}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
