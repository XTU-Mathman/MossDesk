import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Clock,
  FileOutput,
  Headphones,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  RotateCw,
  Send,
  Sparkles,
  Upload,
  Volume2,
} from 'lucide-react';
import { api } from '../api.js';
import { renderMarkdownWithLatex } from '../utils/renderMarkdown.js';
import { SpeechStats, useDictation } from './EnglishSpeakingPro.jsx';
import { TASK1_CHARTS, chartToPromptText, CET_TRANSLATION_BANK } from '../englishWritingBank.js';
import {
  CorpusSidebar,
  EssayDiffView,
  HandwritingOcrButton,
  ScoreTrend,
  SyntaxPanel,
  Task1Chart,
  WpmTimer,
  extractUpgradedText,
} from './EnglishWritingPro.jsx';

export function speakEnglish(text, accent = 'en-GB', rate = 1.0, onEnd) {
  if (typeof window === 'undefined' || !window.speechSynthesis || !text) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(String(text));
    utter.lang = accent;
    utter.rate = rate;
    const voices = window.speechSynthesis.getVoices() || [];
    const matched = voices.find((v) => v.lang.toLowerCase().startsWith(accent.toLowerCase()))
      || voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (matched) utter.voice = matched;
    if (onEnd) utter.onend = onEnd;
    window.speechSynthesis.speak(utter);
  } catch { /* ignore */ }
}

// --- 1. Intensive Listening & Dictation Panel ---
export function EnglishListeningPanel({ materials = [], targetExam, onLogged, onNotify }) {
  const [selectedId, setSelectedId] = useState(materials[0]?.id || '');
  const [accent, setAccent] = useState(targetExam === 'IELTS' ? 'en-GB' : 'en-US');
  const [rate, setRate] = useState(1.0);
  const [showScript, setShowScript] = useState(false);
  const [showCn, setShowCn] = useState(false);
  const [activeSentIdx, setActiveSentIdx] = useState(-1);
  const [blankInputs, setBlankInputs] = useState({});
  const [checked, setChecked] = useState(false);
  const [localAudioUrl, setLocalAudioUrl] = useState('');
  const [localAudioName, setLocalAudioName] = useState('');
  const audioInputRef = useRef(null);

  const current = materials.find((m) => m.id === selectedId) || materials[0];

  useEffect(() => {
    setBlankInputs({});
    setChecked(false);
    setActiveSentIdx(-1);
    if (current?.accent) setAccent(current.accent);
  }, [selectedId, current?.accent]);

  const playFullPassage = () => {
    if (!current?.sentences?.length) return;
    let idx = 0;
    const next = () => {
      if (idx >= current.sentences.length) {
        setActiveSentIdx(-1);
        return;
      }
      setActiveSentIdx(idx);
      const curIdx = idx;
      idx += 1;
      speakEnglish(current.sentences[curIdx].en, accent, rate, () => setTimeout(next, 350));
    };
    next();
  };

  const handleCheckDictation = async () => {
    setChecked(true);
    let total = 0;
    let right = 0;
    (current?.sentences || []).forEach((s, si) => {
      (s.blanks || []).forEach((b, bi) => {
        total += 1;
        const val = (blankInputs[`${si}-${bi}`] || '').trim().toLowerCase();
        if (val === b.toLowerCase()) right += 1;
      });
    });
    try {
      await api.logEnglishStudy({ minutes: 8, listening: true });
      onLogged?.();
    } catch { /* ignore */ }
    onNotify?.(`听写核对完成：正确 ${right} / ${total} 处（已计入今日热力图打卡）`);
  };

  const renderSentenceWithBlanks = (sent, si) => {
    const words = sent.en.split(/(\s+)/);
    const blanks = sent.blanks || [];
    let blankUsed = new Set();
    return words.map((tok, ti) => {
      const clean = tok.replace(/[^a-zA-Z-]/g, '').toLowerCase();
      const bIdx = blanks.findIndex((b, idx) => !blankUsed.has(idx) && b.toLowerCase() === clean);
      if (bIdx >= 0 && !showScript) {
        blankUsed.add(bIdx);
        const key = `${si}-${bIdx}`;
        const val = blankInputs[key] || '';
        const isRight = checked && val.trim().toLowerCase() === blanks[bIdx].toLowerCase();
        const isWrong = checked && !isRight;
        const suffix = tok.slice(tok.toLowerCase().indexOf(clean) + clean.length);
        return (
          <span key={ti} className="inline-flex items-center mx-0.5">
            <input
              type="text"
              value={val}
              onChange={(e) => setBlankInputs((prev) => ({ ...prev, [key]: e.target.value }))}
              placeholder={`填空(${blanks[bIdx].length}字母)`}
              className="w-28 px-2 py-0.5 rounded-md border text-xs font-mono outline-none text-center"
              style={{
                borderColor: isRight ? '#4b7339' : isWrong ? '#c55b5b' : 'var(--desk-accent)',
                backgroundColor: isRight ? '#e7f4e4' : isWrong ? '#fdecec' : 'var(--desk-card)',
                color: 'var(--desk-text)',
              }}
            />
            {isWrong && <span className="ml-1 text-[11px] font-semibold text-emerald-700">({blanks[bIdx]})</span>}
            {suffix}
          </span>
        );
      }
      return <span key={ti}>{tok}</span>;
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left Material Selector + Local MP3 Upload */}
      <div className="lg:col-span-4 space-y-3">
        <div className="desk-card rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">🎧 精选精听题库</span>
            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.ogg"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (localAudioUrl) URL.revokeObjectURL(localAudioUrl);
                setLocalAudioUrl(URL.createObjectURL(f));
                setLocalAudioName(f.name);
                onNotify?.(`已载入本地听力音频：${f.name}`);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => audioInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs cursor-pointer hover:opacity-85"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
            >
              <Upload className="w-3 h-3" /> 载入本地 MP3
            </button>
          </div>
          <div className="space-y-1.5">
            {materials.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedId(m.id)}
                className="w-full text-left p-2.5 rounded-xl border cursor-pointer transition"
                style={{
                  borderColor: current?.id === m.id ? 'var(--desk-accent)' : 'var(--desk-border)',
                  backgroundColor: current?.id === m.id ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
                }}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span className="truncate">{m.title}</span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] shrink-0" style={{ backgroundColor: 'var(--desk-card)', color: 'var(--desk-accent-strong)' }}>
                    {m.exam}
                  </span>
                </div>
                <div className="text-[11px] mt-1 line-clamp-2" style={{ color: 'var(--desk-muted)' }}>{m.summary}</div>
              </button>
            ))}
          </div>
        </div>

        {localAudioUrl && (
          <div className="desk-card rounded-2xl p-4 space-y-2">
            <div className="text-xs font-semibold truncate">🎵 本地真题音频：{localAudioName}</div>
            <audio src={localAudioUrl} controls className="w-full h-9" />
          </div>
        )}
      </div>

      {/* Right Interactive Dictation Theater */}
      <div className="lg:col-span-8 desk-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--desk-border)' }}>
          <div>
            <h3 className="text-base font-bold">{current?.title}</h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--desk-muted)' }}>
              专治雅思听力填空与四六级漏听：盲听 → 填出核心高频词 → 逐句复读核对
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <select
              value={accent}
              onChange={(e) => setAccent(e.target.value)}
              className="px-2 py-1 rounded-xl border outline-none"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
            >
              <option value="en-GB">🇬🇧 雅思英音</option>
              <option value="en-US">🇺🇸 四六级美音</option>
            </select>
            {[0.75, 1.0, 1.25].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRate(r)}
                className="px-2 py-1 rounded-lg border cursor-pointer tabular-nums"
                style={rate === r ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', borderColor: 'var(--desk-accent)' } : { borderColor: 'var(--desk-border)' }}
              >
                {r}x
              </button>
            ))}
            <button
              type="button"
              onClick={playFullPassage}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-xl font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              <Play className="w-3.5 h-3.5 fill-current" /> 全文连播
            </button>
            <button
              type="button"
              onClick={() => { window.speechSynthesis?.cancel(); setActiveSentIdx(-1); }}
              className="px-2.5 py-1 rounded-xl border cursor-pointer"
              style={{ borderColor: 'var(--desk-border)' }}
            >
              <Pause className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {(current?.sentences || []).map((s, si) => (
            <div
              key={si}
              className="p-3.5 rounded-xl border space-y-2 transition"
              style={{
                borderColor: activeSentIdx === si ? 'var(--desk-accent)' : 'var(--desk-border)',
                backgroundColor: activeSentIdx === si ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)',
              }}
            >
              <div className="flex items-start gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveSentIdx(si);
                    speakEnglish(s.en, accent, rate, () => setActiveSentIdx(-1));
                  }}
                  className="mt-0.5 p-1.5 rounded-lg border shrink-0 cursor-pointer hover:opacity-85"
                  style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-accent-strong)' }}
                  title="单句复读"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
                <div className="flex-1 text-sm leading-7">
                  {renderSentenceWithBlanks(s, si)}
                </div>
              </div>
              {showCn && (
                <div className="pl-9 text-xs" style={{ color: 'var(--desk-muted)' }}>{s.cn}</div>
              )}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs" style={{ borderColor: 'var(--desk-border)' }}>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowScript((v) => !v)}
              className="px-3 py-1.5 rounded-xl border cursor-pointer"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
            >
              {showScript ? '切回听写填空' : '显示完整原文'}
            </button>
            <button
              type="button"
              onClick={() => setShowCn((v) => !v)}
              className="px-3 py-1.5 rounded-xl border cursor-pointer"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
            >
              {showCn ? '隐藏译文' : '对照中文译文'}
            </button>
          </div>
          <button
            type="button"
            onClick={handleCheckDictation}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
          >
            <Check className="w-3.5 h-3.5" /> 核对拼写并打卡
          </button>
        </div>
      </div>
    </div>
  );
}

// --- 2. Reading & Paraphrasing Trainer ---
export function EnglishReadingPanel({ materials = [], vocabList = [], onVocabAdded, onNotify, onOpenAiSettings }) {
  const [selectedId, setSelectedId] = useState(materials[0]?.id || '');
  const [customPassage, setCustomPassage] = useState('');
  const [useCustom, setUseCustom] = useState(false);
  const [lookupCard, setLookupCard] = useState(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState('');
  const [, setCorpusKey] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [scanning, setScanning] = useState(false);
  const passageRef = useRef(null);

  const current = materials.find((m) => m.id === selectedId) || materials[0];
  const passageText = useCustom ? customPassage : (current?.passage || '');
  const passageWords = passageText.trim() ? passageText.trim().split(/\s+/).length : 0;

  const readSelection = () => {
    const sel = window.getSelection?.();
    const txt = sel ? sel.toString().replace(/\s+/g, ' ').trim() : '';
    if (txt.length >= 8 && passageRef.current && sel.anchorNode && passageRef.current.contains(sel.anchorNode)) return txt;
    return '';
  };
  const getSelectedOrLongest = () => {
    const picked = readSelection();
    if (picked) return picked;
    const sentences = passageText.replace(/\n+/g, ' ').split(/(?<=[.!?])\s+/).filter((s) => s.split(' ').length > 5);
    return sentences.sort((a, b) => b.length - a.length)[0] || '';
  };
  const handleSaveCorpus = async () => {
    const picked = readSelection();
    if (!picked) {
      onNotify?.('请先在文章里选中一句想收藏的地道表达（至少 8 个字符）');
      return;
    }
    const res = await api.addEnglishCorpus({ text: picked, source: useCustom ? '自选文章' : (current?.title || '').slice(0, 60) });
    setCorpusKey((k) => k + 1);
    onNotify?.(res.duplicate ? '这句已在写作语料库中' : '已收藏到「写作语料库」，写作时右侧可一键插入');
  };

  const handleClickWord = async (rawWord) => {
    const clean = rawWord.replace(/[^a-zA-Z-]/g, '').toLowerCase();
    if (!clean || clean.length < 2) return;
    speakEnglish(clean, 'en-GB', 0.95);
    const localHit = vocabList.find((v) => v.word.toLowerCase() === clean);
    if (localHit) {
      setLookupCard({ ...localHit, inVault: true });
      return;
    }
    setLookupCard({ word: clean, meaning: '正在查询释义...', loading: true });
    setLookupLoading(true);
    try {
      const res = await api.runEnglishAi({ mode: 'lookup_word', word: clean, context: passageText.slice(0, 400) });
      setLookupCard({ ...res.entry, inVault: false });
    } catch (err) {
      setLookupCard({ word: clean, meaning: err.needsConfig ? '本地词库未收录该词，配置 AI Key 后可即时查词并一键收生词本' : err.message, isError: true, needsConfig: err.needsConfig });
    } finally {
      setLookupLoading(false);
    }
  };

  const handleScanVocab = async () => {
    if (!passageText.trim() || scanning) return;
    setScanning(true);
    try {
      const words = passageText.match(/[a-zA-Z]{3,}/g) || [];
      const res = await api.scanEnglishVocab(words);
      setScanResult(res);
      onNotify?.(`扫描完成：生词率 ${res.unknownRatePct}%（需重点关注 ${res.unmasteredCount + res.unknownCount} 词）`);
    } catch (err) {
      onNotify?.(err.message);
    } finally {
      setScanning(false);
    }
  };

  const handleAnalyzePassage = async () => {
    if (!passageText.trim() || analyzing) return;
    setAnalyzing(true);
    try {
      const res = await api.runEnglishAi({ mode: 'analyze_reading', passage: passageText });
      setAiAnalysis(res.markdown || '');
    } catch (err) {
      onNotify?.(err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-7 desk-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {materials.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => { setUseCustom(false); setSelectedId(m.id); setAiAnalysis(''); setScanResult(null); }}
                className="px-2.5 py-1 rounded-xl border text-xs cursor-pointer"
                style={!useCustom && current?.id === m.id ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', borderColor: 'var(--desk-accent)' } : { borderColor: 'var(--desk-border)' }}
              >
                [{m.exam}] {m.title.slice(0, 22)}...
              </button>
            ))}
            <button
              type="button"
              onClick={() => setUseCustom(true)}
              className="px-2.5 py-1 rounded-xl border border-dashed text-xs cursor-pointer"
              style={useCustom ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', borderColor: 'var(--desk-accent)' } : { borderColor: 'var(--desk-border-strong)' }}
            >
              + 粘贴真题文章
            </button>
          </div>
          <button
            type="button"
            disabled={scanning || !passageText.trim()}
            onClick={handleScanVocab}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-45"
            style={{ borderColor: 'var(--desk-border)' }}
          >
            🔍 {scanning ? '扫描中...' : '扫描生词率'}
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleSaveCorpus}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer"
            style={{ borderColor: 'var(--desk-border)' }}
          >
            ⭐ 收藏选中好句
          </button>
          <button
            type="button"
            disabled={analyzing || !passageText.trim()}
            onClick={handleAnalyzePassage}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-45"
            style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{analyzing ? 'AI 拆解中...' : 'AI 拆解长难句 & 同义替换'}</span>
          </button>
        </div>

        {scanResult && (
          <div className="p-3 rounded-xl border space-y-2 text-xs" style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold" style={{ color: 'var(--desk-accent-strong)' }}>
                📊 本文生词率：{scanResult.unknownRatePct}%（去重 {scanResult.totalUnique} 词 · 已掌握 {scanResult.knownCount} · 待复习 {scanResult.unmasteredCount} · 词库外 {scanResult.unknownCount}）
              </span>
              <button type="button" onClick={() => setScanResult(null)} className="text-[11px] opacity-70 hover:opacity-100 cursor-pointer">收起</button>
            </div>
            {scanResult.unmasteredList?.length > 0 && (
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto desk-scrollbar">
                {scanResult.unmasteredList.slice(0, 24).map((w) => (
                  <button
                    key={w.word}
                    type="button"
                    onClick={() => handleClickWord(w.word)}
                    title={w.meaning}
                    className="px-2 py-0.5 rounded-lg border text-[11px] cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                  >
                    {w.word}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {useCustom ? (
          <textarea
            rows={10}
            value={customPassage}
            onChange={(e) => setCustomPassage(e.target.value)}
            placeholder="在此粘贴任意雅思/四六级阅读真题段落，点击右上角「AI 拆解长难句 & 同义替换」..."
            className="w-full p-3.5 rounded-xl border outline-none text-sm leading-relaxed"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
          />
        ) : (
          <div className="space-y-3">
            <div>
              <h3 className="text-base font-bold">{current?.title}</h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--desk-muted)' }}>
                💡 点击文中任意英文单词，即可发音查词并一键收入你的艾宾浩斯生词本
              </p>
            </div>
            <div ref={passageRef} className="p-4 rounded-xl border space-y-3 text-[15px] leading-8" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
              {passageText.split('\n\n').map((para, pi) => (
                <p key={pi}>
                  {para.split(/(\s+)/).map((tok, ti) =>
                    /[a-zA-Z]/.test(tok) ? (() => {
                      const clean = tok.toLowerCase().replace(/[^a-z-]/g, '');
                      const hit = scanResult?.wordMap?.[clean];
                      const highlight = scanResult && clean.length >= 3 && (!hit || (hit.status !== 'mastered' && hit.reps < 2));
                      return (
                        <span
                          key={ti}
                          onClick={() => handleClickWord(tok)}
                          className={`cursor-pointer rounded px-0.5 hover:bg-emerald-500/20 transition ${highlight ? 'border-b-2 border-dashed border-amber-500/80 bg-amber-500/10' : ''}`}
                        >
                          {tok}
                        </span>
                      );
                    })() : (
                      <span key={ti}>{tok}</span>
                    ),
                  )}
                </p>
              ))}
            </div>
          </div>
        )}

        {aiAnalysis && (
          <div className="p-4 rounded-xl border space-y-2" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
            <div className="text-xs font-bold" style={{ color: 'var(--desk-accent-strong)' }}>✨ AI 长难句与同义替换精析</div>
            <div className="md-preview text-xs leading-relaxed" dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(aiAnalysis).html }} />
          </div>
        )}
      </div>

      {/* Right Word Lookup Card + IELTS Paraphrasing Table */}
      <div className="lg:col-span-5 space-y-4">
        <WpmTimer wordCount={passageWords} title={useCustom ? '自选文章' : current?.title} onNotify={onNotify} />
        <SyntaxPanel getSelectedOrLongest={getSelectedOrLongest} onNotify={onNotify} />
        {lookupCard && (
          <div className="desk-card rounded-2xl p-4 space-y-2.5 border-2" style={{ borderColor: 'var(--desk-accent)' }}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-base font-bold">{lookupCard.word}</span>
                {lookupCard.phonetic && <span className="text-xs font-mono" style={{ color: 'var(--desk-muted)' }}>{lookupCard.phonetic}</span>}
                <button type="button" onClick={() => speakEnglish(lookupCard.word)} className="p-1 rounded-lg cursor-pointer hover:opacity-80">
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
              </div>
              {!lookupCard.inVault && !lookupCard.loading && !lookupCard.isError && (
                <button
                  type="button"
                  onClick={async () => {
                    await api.addEnglishVocab({ ...lookupCard, exam: 'CUSTOM', topic: '精读生词' });
                    setLookupCard((c) => ({ ...c, inVault: true }));
                    onVocabAdded?.();
                    onNotify?.(`已将 ${lookupCard.word} 加入生词本`);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  <Plus className="w-3 h-3" /> 收进生词本
                </button>
              )}
              {lookupCard.inVault && (
                <span className="text-[11px] px-2 py-0.5 rounded-full" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                  已在词库中
                </span>
              )}
            </div>
            <div className="text-xs leading-relaxed">
              {lookupCard.pos && <span className="font-semibold mr-1">{lookupCard.pos}</span>}
              {lookupLoading ? 'AI 查词中...' : lookupCard.meaning}
            </div>
            {lookupCard.synonyms && (
              <div className="text-[11px]" style={{ color: 'var(--desk-accent-strong)' }}>同义替换：{lookupCard.synonyms}</div>
            )}
            {lookupCard.example && (
              <div className="text-[11px] p-2 rounded-lg" style={{ backgroundColor: 'var(--desk-card-soft)' }}>
                <div>{lookupCard.example}</div>
                {lookupCard.example_cn && <div style={{ color: 'var(--desk-muted)' }}>{lookupCard.example_cn}</div>}
              </div>
            )}
            {lookupCard.needsConfig && (
              <button type="button" onClick={onOpenAiSettings} className="text-xs underline cursor-pointer" style={{ color: 'var(--desk-accent-strong)' }}>
                去配置 AI Key 解锁无限划词翻译 →
              </button>
            )}
          </div>
        )}

        <div className="desk-card rounded-2xl p-4 space-y-3">
          <div className="text-sm font-bold flex items-center justify-between">
            <span>🔁 核心同义替换表（Paraphrasing）</span>
            <span className="text-[11px] font-normal" style={{ color: 'var(--desk-muted)' }}>雅思阅读提分核心</span>
          </div>
          <div className="space-y-2 text-xs">
            {(current?.paraphrases || []).map((p, idx) => (
              <div key={idx} className="p-2.5 rounded-xl border space-y-1" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <div className="font-semibold">{p.orig}</div>
                <div style={{ color: 'var(--desk-accent-strong)' }}>≈ {p.para}</div>
                <div className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>{p.cn}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// --- 3. AI Writing Grader & Band 7.5+ Upgrader ---
export function EnglishWritingPanel({ prompts = [], essays = [], injectedPrompt = null, onEssaySaved, onNotify }) {
  const writingHistory = essays.filter((e) => e.kind === 'writing');
  const [selectedPromptId, setSelectedPromptId] = useState(prompts[0]?.id || '');
  const [customExam, setCustomExam] = useState(prompts[0]?.exam || 'IELTS Task 2');
  const [customPrompt, setCustomPrompt] = useState(prompts[0]?.prompt || '');
  const [customTitle, setCustomTitle] = useState(prompts[0]?.title || '');
  const [userText, setUserText] = useState('');
  const [grading, setGrading] = useState(false);
  const [activeResult, setActiveResult] = useState(writingHistory[0] || null);
  const [secondsLeft, setSecondsLeft] = useState((prompts[0]?.minutes || 40) * 60);
  const [timerOn, setTimerOn] = useState(false);
  const [chartId, setChartId] = useState('');
  const [transRef, setTransRef] = useState('');
  const [parentId, setParentId] = useState(0);
  const [resultView, setResultView] = useState('report');
  const [corpusKey] = useState(0);
  const userRef = useRef(null);
  const activeChart = TASK1_CHARTS.find((c) => c.id === chartId) || null;

  const insertAtCursor = (snippet) => {
    const el = userRef.current;
    if (!el) { setUserText((t) => `${t}${t && !/\s$/.test(t) ? ' ' : ''}${snippet}`); return; }
    const s = el.selectionStart ?? userText.length;
    const e = el.selectionEnd ?? s;
    const pre = userText.slice(0, s);
    const glue = pre && !/\s$/.test(pre) ? ' ' : '';
    const next = `${pre}${glue}${snippet}${userText.slice(e)}`;
    setUserText(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = (pre + glue + snippet).length;
      el.setSelectionRange(pos, pos);
    });
  };

  const pickChart = (c) => {
    setChartId(c.id);
    setTransRef('');
    setSelectedPromptId('');
    setCustomExam('IELTS Task 1');
    setCustomTitle(`Task 1: ${c.title}`);
    setCustomPrompt(chartToPromptText(c));
    setSecondsLeft(20 * 60);
    setTimerOn(false);
    setParentId(0);
  };

  const drawTranslation = () => {
    const t = CET_TRANSLATION_BANK[Math.floor(Math.random() * CET_TRANSLATION_BANK.length)];
    setChartId('');
    setSelectedPromptId('');
    setCustomExam('CET-6 翻译');
    setCustomTitle(`热词翻译：${t.topic}`);
    setCustomPrompt(`请将下面的段落翻译成英文（限时 30 分钟）：\n${t.zh}`);
    setTransRef(t.ref);
    setSecondsLeft(30 * 60);
    setTimerOn(false);
    setParentId(0);
  };

  const startSecondDraft = (r) => {
    setChartId('');
    setSelectedPromptId('');
    setCustomExam(r.exam);
    setCustomTitle(r.prompt_title);
    setCustomPrompt(r.prompt_text || '');
    setUserText(r.user_text);
    setParentId(r.id);
    setResultView('report');
    onNotify?.(`已载入原稿，对照批改意见修改后再次提交（将记录为第 ${(r.draft_no || 1) + 1} 稿）`);
  };

  useEffect(() => {
    if (!injectedPrompt?.ts) return;
    setSelectedPromptId('');
    setCustomExam(injectedPrompt.exam || 'IELTS Task 2');
    setCustomPrompt(injectedPrompt.prompt || '');
    setCustomTitle(injectedPrompt.title || '');
    setSecondsLeft((injectedPrompt.minutes || 30) * 60);
    setTimerOn(false);
  }, [injectedPrompt]);

  const curPrompt = prompts.find((p) => p.id === selectedPromptId);
  const wordCount = userText.trim() ? userText.trim().split(/\s+/).filter(Boolean).length : 0;

  useEffect(() => {
    if (!timerOn || secondsLeft <= 0) return undefined;
    const iv = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(iv);
  }, [timerOn, secondsLeft]);

  const handleSelectPrompt = (p) => {
    setSelectedPromptId(p.id);
    setChartId('');
    setTransRef('');
    setParentId(0);
    setCustomTitle(p.title);
    setCustomExam(p.exam);
    setCustomPrompt(p.prompt);
    setSecondsLeft((p.minutes || 30) * 60);
    setTimerOn(false);
  };

  const handleGrade = async () => {
    if (!userText.trim() || grading) return;
    setGrading(true);
    try {
      const res = await api.runEnglishAi({
        mode: 'grade_writing',
        exam: customExam,
        prompt_title: curPrompt?.title || customTitle || `${customExam} 写作练习`,
        prompt_text: customPrompt,
        user_text: userText,
        parent_id: parentId || undefined,
      });
      setActiveResult(res.essay);
      setParentId(0);
      setResultView('report');
      onEssaySaved?.();
      onNotify?.(`AI 考官精批完成：${res.essay.score_label}`);
    } catch (err) {
      onNotify?.(err.message);
    } finally {
      setGrading(false);
    }
  };

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-6 desk-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-bold">✍️ 雅思 / 四六级作文与翻译精批</span>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="px-2 py-0.5 rounded-lg font-mono tabular-nums" style={{ backgroundColor: 'var(--desk-card-soft)' }}>
              <Clock className="w-3 h-3 inline mr-1" />{mm}:{ss}
            </span>
            <button
              type="button"
              onClick={() => setTimerOn((v) => !v)}
              className="px-2.5 py-1 rounded-lg border cursor-pointer"
              style={{ borderColor: 'var(--desk-border)' }}
            >
              {timerOn ? '暂停计时' : '开始计时'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {prompts.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handleSelectPrompt(p)}
              className="px-2 py-1 rounded-lg border text-[11px] cursor-pointer"
              style={selectedPromptId === p.id ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', fontWeight: 600 } : { borderColor: 'var(--desk-border)' }}
            >
              [{p.exam}] {p.title}
            </button>
          ))}
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>小作文图表题：</span>
            {TASK1_CHARTS.map((c) => (
              <button key={c.id} type="button" onClick={() => pickChart(c)} className="px-2 py-0.5 rounded-lg border text-[11px] cursor-pointer"
                style={chartId === c.id ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', fontWeight: 600 } : { borderColor: 'var(--desk-border)' }}>
                {{ line: '折线', bar: '柱状', pie: '饼图', table: '表格' }[c.type]} · {c.title}
              </button>
            ))}
            <button type="button" onClick={drawTranslation} className="px-2 py-0.5 rounded-lg border border-dashed text-[11px] cursor-pointer" style={{ borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }}>
              🎲 四六级热词翻译抽题
            </button>
          </div>
          {activeChart && (
            <div className="p-3 rounded-xl border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
              <div className="text-[11px] font-semibold mb-1">{activeChart.title}（{activeChart.unit}）</div>
              <Task1Chart chart={activeChart} />
              <div className="text-[10px] mt-1" style={{ color: 'var(--desk-muted)' }}>图表为考试风格模拟数据，提交时原始数据会一并发给 AI 核对你写的数字是否准确。</div>
            </div>
          )}
          {transRef && (
            <details className="p-2 rounded-xl border" style={{ borderColor: 'var(--desk-border)' }}>
              <summary className="cursor-pointer text-[11px] font-semibold">查看参考译文（先自己写再看）</summary>
              <div className="text-[12px] leading-6 mt-1">{transRef}</div>
            </details>
          )}
          {parentId > 0 && <div className="text-[11px] px-2 py-1 rounded-lg" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>✏️ 正在修改上一稿，提交后将计入同题成长轨迹</div>}
          <div className="flex items-center gap-2">
            <select
              value={customExam}
              onChange={(e) => setCustomExam(e.target.value)}
              className="px-2.5 py-1 rounded-lg border outline-none"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
            >
              <option value="IELTS Task 2">IELTS Task 2 (大作文)</option>
              <option value="IELTS Task 1">IELTS Task 1 (小作文)</option>
              <option value="CET-6 作文">CET-6 作文</option>
              <option value="CET-4 作文">CET-4 作文</option>
              <option value="CET-6 翻译">CET-6 汉译英翻译</option>
            </select>
            <span style={{ color: 'var(--desk-muted)' }}>目标字数 ≥ {curPrompt?.minWords || 150} 词</span>
          </div>
          <textarea
            rows={3}
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            placeholder="题目要求（可自由修改为任意真题）"
            className="w-full p-2.5 rounded-xl border outline-none resize-none"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
          />
          <textarea
            ref={userRef}
            rows={11}
            value={userText}
            onChange={(e) => setUserText(e.target.value)}
            placeholder="在此撰写你的英文作文或翻译译文..."
            className="w-full p-3 rounded-xl border outline-none text-sm leading-relaxed"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
          />
          <div className="flex items-center justify-between pt-1">
            <span className="tabular-nums font-medium" style={{ color: wordCount >= (curPrompt?.minWords || 120) ? 'var(--desk-accent-strong)' : 'var(--desk-muted)' }}>
              当前词数：{wordCount} words
            </span>
            <HandwritingOcrButton onText={(t) => setUserText((cur) => (cur ? `${cur}\n${t}` : t))} onNotify={onNotify} />
            <button
              type="button"
              disabled={grading || !userText.trim()}
              onClick={handleGrade}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl font-semibold cursor-pointer disabled:opacity-45"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{grading ? '考官批改中...' : '提交 AI 考官精批 & 生成升格范文'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Right AI Feedback & History */}
      <div className="lg:col-span-6 desk-card rounded-2xl p-4 flex flex-col gap-3 max-h-[680px]">
        <div className="flex items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--desk-border)' }}>
          <div>
            <div className="text-sm font-bold">📋 考官批改报告与 7.5+ 升格范文</div>
            {activeResult && (
              <div className="text-xs mt-0.5" style={{ color: 'var(--desk-accent-strong)' }}>
                {activeResult.exam} · {activeResult.score_label} · {activeResult.word_count} 词
              </div>
            )}
          </div>
          {activeResult && (
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => setResultView((v) => (v === 'report' ? 'diff' : 'report'))} className="px-2.5 py-1 rounded-xl border text-xs cursor-pointer" style={{ borderColor: 'var(--desk-border)', backgroundColor: resultView === 'diff' ? 'var(--desk-accent-soft)' : 'var(--desk-card-soft)' }}>
                {resultView === 'diff' ? '返回报告' : '🔴🟢 原稿对比'}
              </button>
              <button type="button" onClick={() => startSecondDraft(activeResult)} className="px-2.5 py-1 rounded-xl border text-xs cursor-pointer" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
                ✏️ 二稿重写
              </button>
            <button
              type="button"
              onClick={async () => {
                const res = await api.exportEnglishEssayToKb(activeResult.id);
                onNotify?.(`已导出至「03 我的知识库 / 英语备考」：${res.note.rel_path}`);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs cursor-pointer"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
            >
              <FileOutput className="w-3.5 h-3.5" /> 存入知识库
            </button>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto desk-scrollbar space-y-3">
          {activeResult ? (
            <>
              <ScoreTrend essays={essays} promptTitle={activeResult.prompt_title} />
              {resultView === 'diff' ? (
                <EssayDiffView original={activeResult.user_text} upgraded={extractUpgradedText(activeResult.feedback_md)} />
              ) : (
                <div className="md-preview text-xs leading-relaxed" dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(activeResult.feedback_md || '').html }} />
              )}
            </>
          ) : (
            <div className="py-16 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>
              提交作文后，AI 考官将按雅思官方四维（TR / CC / LR / GRA）或四六级 15 分制为你估分、逐句纠错并生成高分升格范文。
            </div>
          )}
        </div>

        {writingHistory.length > 0 && (
          <div className="pt-2 border-t flex items-center gap-1.5 overflow-x-auto text-[11px]" style={{ borderColor: 'var(--desk-border)' }}>
            <span className="shrink-0 opacity-70">历史精批：</span>
            {writingHistory.slice(0, 6).map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => setActiveResult(h)}
                className="px-2 py-0.5 rounded-lg border shrink-0 cursor-pointer"
                style={activeResult?.id === h.id ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)' } : { borderColor: 'var(--desk-border)' }}
              >
                {h.score_label} · {h.prompt_title.slice(0, 10)}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="lg:col-span-12">
        <CorpusSidebar onInsert={insertAtCursor} refreshKey={corpusKey} onNotify={onNotify} />
      </div>
    </div>
  );
}

// --- 4. IELTS Speaking Mock Examiner ---
export function EnglishSpeakingPanel({ cards = [], essays = [], onSaved, onNotify }) {
  const speakingHistory = essays.filter((e) => e.kind === 'speaking');
  const [selectedId, setSelectedId] = useState(cards[0]?.id || '');
  const [answerText, setAnswerText] = useState('');
  const [timerSec, setTimerSec] = useState(cards[0]?.prepSec || 60);
  const [phase, setPhase] = useState('idle'); // 'idle' | 'prep' | 'speak'
  const [grading, setGrading] = useState(false);
  const [result, setResult] = useState(speakingHistory[0] || null);

  const cur = cards.find((c) => c.id === selectedId) || cards[0];

  useEffect(() => {
    if (phase === 'idle' || timerSec <= 0) return undefined;
    const iv = setInterval(() => {
      setTimerSec((s) => {
        if (s <= 1) {
          if (phase === 'prep') {
            setPhase('speak');
            return cur?.speakSec || 120;
          }
          setPhase('idle');
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(iv);
  }, [phase, timerSec, cur]);

  const dict = useDictation((txt) => setAnswerText((prev) => (prev ? prev + " " : "") + txt));
  const listeningMic = dict.listening;
  const toggleVoiceInput = () => dict.toggle(() => onNotify?.('当前环境暂不支持语音转文字，可直接打字作答并用考官朗读跟读'));

  const handleSubmitSpeaking = async () => {
    if (!answerText.trim() || grading) return;
    setGrading(true);
    try {
      const res = await api.runEnglishAi({
        mode: 'grade_speaking',
        prompt_title: `${cur.part} · ${cur.title}`,
        prompt_text: (cur.questions || []).join('\n'),
        user_text: answerText,
      });
      setResult(res.essay);
      onSaved?.();
      onNotify?.(`口语考官点评完成：${res.essay.score_label}`);
    } catch (err) {
      onNotify?.(err.message);
    } finally {
      setGrading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-6 desk-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-bold">🎙️ 雅思口语模考题卡（Part 1 / 2 / 3）</span>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="px-2 py-0.5 rounded-lg font-mono" style={{ backgroundColor: phase === 'speak' ? '#fdecec' : 'var(--desk-card-soft)', color: phase === 'speak' ? '#a83838' : 'var(--desk-text)' }}>
              {phase === 'prep' ? '准备' : phase === 'speak' ? '作答' : '计时'} {timerSec}s
            </span>
            <button
              type="button"
              onClick={() => {
                setPhase('prep');
                setTimerSec(cur?.prepSec || 60);
                speakEnglish(`${cur?.title}. ${(cur?.questions || []).join('. ')}`, 'en-GB', 0.95);
              }}
              className="px-2.5 py-1 rounded-lg font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
            >
              考官念题并计时
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {cards.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => { setSelectedId(c.id); setPhase('idle'); setTimerSec(c.prepSec); }}
              className="px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer"
              style={cur?.id === c.id ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', borderColor: 'var(--desk-accent)' } : { borderColor: 'var(--desk-border)' }}
            >
              {c.part} · {c.title.slice(0, 18)}
            </button>
          ))}
        </div>

        <div className="p-3.5 rounded-xl border space-y-2 text-xs" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
          <div className="font-bold text-sm">{cur?.title}</div>
          <ul className="list-disc pl-5 space-y-1 leading-relaxed">
            {(cur?.questions || []).map((q, i) => <li key={i}>{q}</li>)}
          </ul>
        </div>

        <textarea
          rows={7}
          value={answerText}
          onChange={(e) => setAnswerText(e.target.value)}
          placeholder="点击下方麦克风口述转文字，或直接输入你的英文口语回答..."
          className="w-full p-3 rounded-xl border outline-none text-sm leading-relaxed"
          style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
        />
        <SpeechStats text={answerText} seconds={dict.seconds} />

        <div className="flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={toggleVoiceInput}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border cursor-pointer"
            style={{
              borderColor: listeningMic ? '#c55b5b' : 'var(--desk-border)',
              backgroundColor: listeningMic ? '#fdecec' : 'var(--desk-card-soft)',
              color: listeningMic ? '#a83838' : 'var(--desk-text)',
            }}
          >
            {listeningMic ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            <span>{listeningMic ? '停止语音听写 ' + dict.seconds + 's' : '开启语音听写'}</span>
          </button>

          <button
            type="button"
            disabled={grading || !answerText.trim()}
            onClick={handleSubmitSpeaking}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl font-semibold cursor-pointer disabled:opacity-45"
            style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
          >
            <Send className="w-3.5 h-3.5" />
            <span>{grading ? '考官点评中...' : '提交 AI 考官点评 & 7.5+ 地道改写'}</span>
          </button>
        </div>
      </div>

      <div className="lg:col-span-6 desk-card rounded-2xl p-4 flex flex-col gap-3 max-h-[640px]">
        <div className="flex items-center justify-between pb-2 border-b" style={{ borderColor: 'var(--desk-border)' }}>
          <div className="text-sm font-bold">🗣️ 考官打分与母语者地道范例</div>
          {result && <span className="text-xs font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>{result.score_label}</span>}
        </div>
        <div className="flex-1 overflow-y-auto desk-scrollbar">
          {result ? (
            <div className="md-preview text-xs leading-relaxed" dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(result.feedback_md || '').html }} />
          ) : (
            <div className="py-16 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>
              完成口语作答后，AI 考官将给出流利度/地道度估分，并把你的中式表达升级为母语者 Band 7.5+ 地道范例。
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
