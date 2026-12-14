import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Clock,
  Eye,
  Headphones,
  Pause,
  PenTool,
  Play,
  Plus,
  RotateCw,
  ScrollText,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { api } from '../api.js';
import { speakEnglishTTS } from './EnglishListeningStudio.jsx';

export default function EnglishPastPaperTrainer({
  section = 'listening', // 'listening' | 'reading' | 'writing'
  pastPapers = [],
  initialPaper = null,
  onLogged,
  onNotify,
  onUseWritingPrompt,
  onClickWord,
  onVocabAdded,
  onOpenAiSettings,
}) {
  const [examFilter, setExamFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');

  const availableYears = useMemo(() => {
    const set = new Set();
    for (const p of pastPapers) {
      if (examFilter !== 'ALL' && p.exam !== examFilter) continue;
      const m = String(p.year || '').match(/20\d{2}/);
      if (m) set.add(m[0]);
      else if (p.year) set.add(p.year);
    }
    return ['ALL', ...Array.from(set).sort().reverse()];
  }, [pastPapers, examFilter]);

  const filteredPapers = useMemo(() => {
    return pastPapers.filter((p) => {
      if (examFilter !== 'ALL' && p.exam !== examFilter) return false;
      if (yearFilter !== 'ALL' && !String(p.year || '').includes(yearFilter)) return false;
      return true;
    });
  }, [pastPapers, examFilter, yearFilter]);

  const [selectedPaperId, setSelectedPaperId] = useState(pastPapers[0]?.id || '');
  const activeSummary = filteredPapers.find((p) => p.id === selectedPaperId) || filteredPapers[0] || pastPapers[0];

  const paperCacheRef = useRef({});
  if (initialPaper?.id && !paperCacheRef.current[initialPaper.id]) {
    paperCacheRef.current[initialPaper.id] = initialPaper;
  }
  const [loadedPaper, setLoadedPaper] = useState(() => (initialPaper?.id === activeSummary?.id ? initialPaper : null));
  const [loadingPaper, setLoadingPaper] = useState(false);

  useEffect(() => {
    const id = activeSummary?.id;
    if (!id) return undefined;
    if (paperCacheRef.current[id]) {
      setLoadedPaper(paperCacheRef.current[id]);
      return undefined;
    }
    let alive = true;
    setLoadingPaper(true);
    api.getEnglishPastPaper(id)
      .then((res) => {
        if (res?.paper) {
          paperCacheRef.current[id] = res.paper;
          if (alive) setLoadedPaper(res.paper);
        }
      })
      .catch((err) => onNotify?.(err.message))
      .finally(() => { if (alive) setLoadingPaper(false); });
    return () => { alive = false; };
  }, [activeSummary?.id, onNotify]);

  const paper = loadedPaper?.id === activeSummary?.id ? loadedPaper : (initialPaper?.id === activeSummary?.id ? initialPaper : null);

  const [answers, setAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [showScript, setShowScript] = useState(false);
  const [showRef, setShowRef] = useState(false);
  const [writingPart, setWritingPart] = useState('essay'); // 'essay' | 'translation'
  const [readingPart, setReadingPart] = useState('careful'); // 'careful' | 'cloze' | 'match'
  const [activeLineIdx, setActiveLineIdx] = useState(-1);
  const [rate, setRate] = useState(1.0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [timerActive, setTimerActive] = useState(false);
  const [lookupCard, setLookupCard] = useState(null);

  const handleWordLookup = async (rawTok) => {
    onClickWord?.(rawTok);
    const clean = String(rawTok || '').replace(/[^a-zA-Z-]/g, '').toLowerCase();
    if (!clean || clean.length < 2) return;
    try {
      const srch = await api.searchEnglishVocab({ exam: 'ALL', q: clean, page: 1, limit: 10 });
      const exact = (srch.items || []).find((v) => v.word.toLowerCase() === clean);
      if (exact) {
        setLookupCard({ ...exact, inVault: true });
        return;
      }
      setLookupCard({ word: clean, meaning: '正在 AI 查词...', loading: true });
      const res = await api.runEnglishAi({ mode: 'lookup_word', word: clean, context: (paper?.reading?.passage || '').slice(0, 350) });
      setLookupCard({ ...res.entry, inVault: false });
    } catch (err) {
      setLookupCard({ word: clean, meaning: err.needsConfig ? '本地 5,305 词库未收录该词，配置 AI Key 后可即时查词' : err.message, isError: true, needsConfig: err.needsConfig });
    }
  };

  useEffect(() => {
    setAnswers({});
    setSubmitted(false);
    setShowScript(false);
    setShowRef(false);
    setWritingPart('essay');
    setReadingPart('careful');
    setActiveLineIdx(-1);
    setElapsedSec(0);
    setTimerActive(false);
  }, [activeSummary?.id, section]);

  useEffect(() => {
    if (!timerActive) return undefined;
    const iv = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(iv);
  }, [timerActive]);

  if (!activeSummary) return null;

  const isCorrect = (q, picked) => {
    if (!picked) return false;
    if (q.type === 'fill' || q.type === 'summary' || q.type === 'heading') {
      return String(picked).trim().toLowerCase() === String(q.answer || '').trim().toLowerCase();
    }
    return picked === q.answer;
  };

  const playTranscript = () => {
    const lines = paper.listening?.transcript || [];
    if (!lines.length) return;
    setTimerActive(true);
    let idx = 0;
    const next = () => {
      if (idx >= lines.length) {
        setActiveLineIdx(-1);
        return;
      }
      setActiveLineIdx(idx);
      const cur = idx;
      idx += 1;
      speakEnglishTTS(lines[cur].en, paper.accent || 'en-GB', rate, () => setTimeout(next, 400));
    };
    next();
  };

  const handleGradeSection = async (questions, isListening) => {
    setSubmitted(true);
    setTimerActive(false);
    const right = questions.filter((q, i) => isCorrect(q, answers[i])).length;
    try {
      await api.logEnglishStudy({ minutes: isListening ? 10 : 12, listening: isListening, writing: section === 'writing', reading: section === 'reading' });
      onLogged?.();
    } catch { /* ignore */ }
    onNotify?.(`《${paper.label}》交卷完成：答对 ${right} / ${questions.length} 题（已同步今日热力图）`);
  };

  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const ss = String(elapsedSec % 60).padStart(2, '0');

  return (
    <div className="space-y-4">
      {/* Paper Picker Header */}
      <div className="desk-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ScrollText className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
            <span className="text-sm font-bold">
              📜 往年真题套卷库（{section === 'listening' ? '听力真题' : section === 'reading' ? '阅读真题' : '写作与翻译真题'} · 共 {filteredPapers.length} 套）
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            {['ALL', 'IELTS', 'CET6', 'CET4'].map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => { setExamFilter(ex); setYearFilter('ALL'); }}
                className="px-2.5 py-1 rounded-lg border cursor-pointer"
                style={examFilter === ex ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', borderColor: 'var(--desk-accent)' } : { borderColor: 'var(--desk-border)' }}
              >
                {ex === 'ALL' ? '全部试卷' : ex === 'IELTS' ? '剑桥/开源雅思' : ex}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {availableYears.map((yr) => (
            <button
              key={yr}
              type="button"
              onClick={() => setYearFilter(yr)}
              className="px-2 py-0.5 rounded-lg border cursor-pointer"
              style={yearFilter === yr ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', fontWeight: 600 } : { borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
            >
              {yr === 'ALL' ? '全部年份' : yr}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs max-h-36 overflow-y-auto desk-scrollbar pr-1">
          {filteredPapers.map((p) => {
            const active = p.id === activeSummary.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPaperId(p.id)}
                className="px-3 py-1.5 rounded-xl border cursor-pointer transition flex items-center gap-1.5"
                style={
                  active
                    ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                    : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }
                }
              >
                <span className="px-1.5 py-0.5 rounded text-[10px]" style={{ backgroundColor: 'var(--desk-card)' }}>{p.exam}</span>
                <span>{p.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {(!paper || loadingPaper) && (
        <div className="desk-card rounded-2xl p-10 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>
          正在加载真题套卷内容...
        </div>
      )}

      {/* Section 1: Past Paper Listening */}
      {paper && section === 'listening' && !paper.listening && (
        <div className="desk-card rounded-2xl p-10 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>
          本套早期试卷暂未收录听力题目，可切换至「阅读真题」或「写作与翻译真题」继续练习。
        </div>
      )}
      {paper && section === 'listening' && paper.listening && (
        <div className="desk-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--desk-border)' }}>
            <div>
              <div className="text-xs font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>{paper.label} · {paper.year}</div>
              <h3 className="text-base font-bold mt-0.5">{paper.listening.title}</h3>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="px-2 py-1 rounded-lg font-mono tabular-nums" style={{ backgroundColor: 'var(--desk-card-soft)' }}>
                <Clock className="w-3 h-3 inline mr-1" />{mm}:{ss}
              </span>
              {[0.85, 1.0, 1.15].map((r) => (
                <button key={r} type="button" onClick={() => setRate(r)} className="px-2 py-1 rounded-lg border cursor-pointer" style={rate === r ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', borderColor: 'var(--desk-accent)' } : { borderColor: 'var(--desk-border)' }}>
                  {r}x
                </button>
              ))}
              <button type="button" onClick={playTranscript} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                <Play className="w-3.5 h-3.5 fill-current" /> 播放本套听力真题
              </button>
              <button type="button" onClick={() => { window.speechSynthesis?.cancel(); setActiveLineIdx(-1); }} className="px-2.5 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>
                <Pause className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {paper.listening.questions.map((q, qi) => {
              const picked = answers[qi];
              return (
                <div key={qi} className="p-3.5 rounded-xl border space-y-2 text-xs" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                  <div className="font-semibold text-sm">{q.q}</div>
                  {q.type === 'fill' ? (
                    <input
                      type="text"
                      disabled={submitted}
                      value={picked || ''}
                      onChange={(e) => { setTimerActive(true); setAnswers((p) => ({ ...p, [qi]: e.target.value })); }}
                      placeholder="输入听到的英文单词或数字..."
                      className="w-full px-3 py-2 rounded-xl border outline-none text-xs"
                      style={{
                        backgroundColor: submitted ? (isCorrect(q, picked) ? '#e7f4e4' : '#fdecec') : 'var(--desk-card)',
                        borderColor: submitted ? (isCorrect(q, picked) ? '#4b7339' : '#c55b5b') : 'var(--desk-border)',
                      }}
                    />
                  ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.options.map((opt, oi) => {
                      const letter = String.fromCharCode(65 + oi);
                      const isPicked = picked === letter;
                      const isRight = letter === q.answer;
                      let bg = 'var(--desk-card)';
                      let bd = 'var(--desk-border)';
                      if (submitted) {
                        if (isRight) { bg = '#e7f4e4'; bd = '#4b7339'; }
                        else if (isPicked) { bg = '#fdecec'; bd = '#c55b5b'; }
                      } else if (isPicked) {
                        bg = 'var(--desk-accent-soft)';
                        bd = 'var(--desk-accent)';
                      }
                      return (
                        <button
                          key={oi}
                          type="button"
                          disabled={submitted}
                          onClick={() => { setTimerActive(true); setAnswers((p) => ({ ...p, [qi]: letter })); }}
                          className="text-left px-3 py-2 rounded-xl border cursor-pointer disabled:cursor-default"
                          style={{ backgroundColor: bg, borderColor: bd }}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  )}
                  {submitted && (
                    <div className="pt-2 border-t flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--desk-border)' }}>
                      <span style={{ color: isCorrect(q, picked) ? '#3d6b2e' : '#b84242' }}>
                        {isCorrect(q, picked) ? '✅ 正确' : `❌ 正解：${q.answer}`} · {q.explanation}
                      </span>
                      {paper.listening.transcript?.[q.evidenceIdx] && (
                        <button
                          type="button"
                          onClick={() => speakEnglishTTS(paper.listening.transcript[q.evidenceIdx].en, paper.accent || 'en-GB', rate)}
                          className="px-2 py-0.5 rounded-lg cursor-pointer"
                          style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                        >
                          🔊 重听证据句
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs" style={{ borderColor: 'var(--desk-border)' }}>
            <button type="button" onClick={() => setShowScript((v) => !v)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
              <Eye className="w-3.5 h-3.5" /> {showScript ? '隐藏听力原文' : '展开双语听力原文'}
            </button>
            <div className="flex items-center gap-2">
              {submitted && (
                <button type="button" onClick={() => { setAnswers({}); setSubmitted(false); }} className="px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>
                  重做本卷
                </button>
              )}
              <button type="button" disabled={submitted} onClick={() => handleGradeSection(paper.listening.questions, true)} className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer disabled:opacity-45" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                交卷判分
              </button>
            </div>
          </div>

          {showScript && (
            <div className="p-3.5 rounded-xl border space-y-2 text-xs" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
              {paper.listening.transcript.map((line, idx) => (
                <div key={idx} className="p-2 rounded-lg" style={{ backgroundColor: activeLineIdx === idx ? 'var(--desk-accent-soft)' : 'transparent' }}>
                  <div className="flex items-center gap-2">
                    <span className="font-bold" style={{ color: 'var(--desk-accent-strong)' }}>{line.speaker}:</span>
                    <button type="button" onClick={() => speakEnglishTTS(line.en, paper.accent || 'en-GB', rate)} className="cursor-pointer opacity-70 hover:opacity-100">
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-sm mt-0.5 leading-relaxed">{line.en}</div>
                  <div className="mt-0.5" style={{ color: 'var(--desk-muted)' }}>{line.cn}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Section 2: Past Paper Reading (IELTS T/F/NG & Heading/Summary + CET Cloze/Match/Careful) */}
      {paper && section === 'reading' && paper.reading && (() => {
        const hasCloze = Boolean(paper.reading.cloze);
        const hasMatch = Boolean(paper.reading.match);
        const activePart = (readingPart === 'cloze' && hasCloze) ? 'cloze' : (readingPart === 'match' && hasMatch) ? 'match' : 'careful';
        const activeQuestions = activePart === 'cloze'
          ? paper.reading.cloze.questions
          : activePart === 'match'
            ? paper.reading.match.questions
            : paper.reading.questions;

        return (
        <div className="space-y-3">
          {(hasCloze || hasMatch) && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => { setReadingPart('careful'); setAnswers({}); setSubmitted(false); }}
                className="px-3 py-1.5 rounded-xl border font-semibold cursor-pointer"
                style={activePart === 'careful' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', borderColor: 'var(--desk-accent)' } : { borderColor: 'var(--desk-border)' }}
              >
                📖 仔细阅读 (46–55)
              </button>
              {hasCloze && (
                <button
                  type="button"
                  onClick={() => { setReadingPart('cloze'); setAnswers({}); setSubmitted(false); }}
                  className="px-3 py-1.5 rounded-xl border font-semibold cursor-pointer"
                  style={activePart === 'cloze' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', borderColor: 'var(--desk-accent)' } : { borderColor: 'var(--desk-border)' }}
                >
                  🔤 选词填空 (26–35)
                </button>
              )}
              {hasMatch && (
                <button
                  type="button"
                  onClick={() => { setReadingPart('match'); setAnswers({}); setSubmitted(false); }}
                  className="px-3 py-1.5 rounded-xl border font-semibold cursor-pointer"
                  style={activePart === 'match' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', borderColor: 'var(--desk-accent)' } : { borderColor: 'var(--desk-border)' }}
                >
                  🔗 长篇信息匹配 (36–45)
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 desk-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--desk-border)' }}>
                <div>
                  <div className="text-xs font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>{paper.label} · {paper.year}</div>
                  <h3 className="text-base font-bold mt-0.5">
                    {activePart === 'cloze' ? '选词填空 · 十五选十 (26–35)' : activePart === 'match' ? (paper.reading.match.intro || '长篇信息匹配 (36–45)') : paper.reading.title}
                  </h3>
                </div>
                <span className="px-2 py-1 rounded-lg text-xs font-mono tabular-nums" style={{ backgroundColor: 'var(--desk-card-soft)' }}>
                  <Clock className="w-3 h-3 inline mr-1" />{mm}:{ss}
                </span>
              </div>

              {activePart === 'cloze' && (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl border flex flex-wrap gap-2 text-xs" style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)' }}>
                    {paper.reading.cloze.wordBank.map((w, i) => (
                      <span key={i} className="px-2 py-0.5 rounded bg-white/60 dark:bg-black/20 font-medium">{w}</span>
                    ))}
                  </div>
                  <div className="p-4 rounded-xl border text-[15px] leading-8 whitespace-pre-wrap" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                    {paper.reading.cloze.passage}
                  </div>
                </div>
              )}

              {activePart === 'match' && (
                <div className="p-4 rounded-xl border space-y-3 text-sm leading-7 max-h-[560px] overflow-y-auto desk-scrollbar" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                  {paper.reading.match.paragraphs.map((mp) => (
                    <div key={mp.label} className="space-y-1">
                      <span className="inline-block px-1.5 py-0.5 rounded text-xs font-bold mr-2" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                        [{mp.label}]
                      </span>
                      <span>{mp.text}</span>
                    </div>
                  ))}
                </div>
              )}

              {activePart === 'careful' && (
                <div className="p-4 rounded-xl border space-y-3 text-[15px] leading-8 max-h-[560px] overflow-y-auto desk-scrollbar" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                  {paper.reading.passage.split('\n\n').map((para, pi) => (
                    <p key={pi}>
                      {para.split(/(\s+)/).map((tok, ti) =>
                        /[a-zA-Z]/.test(tok) ? (
                          <span key={ti} onClick={() => handleWordLookup(tok)} className="cursor-pointer rounded px-0.5 hover:bg-emerald-500/20">
                            {tok}
                          </span>
                        ) : q.type === 'fill' ? (
                        <input
                          type="text"
                          disabled={submitted}
                          value={picked || ''}
                          onChange={(e) => { setTimerActive(true); setAnswers((p) => ({ ...p, [qi]: e.target.value })); }}
                          placeholder="输入英文单词或简短答案..."
                          className="w-full px-2.5 py-1.5 rounded-lg border outline-none text-xs"
                          style={{
                            backgroundColor: submitted ? (ok ? '#e7f4e4' : '#fdecec') : 'var(--desk-card)',
                            borderColor: submitted ? (ok ? '#4b7339' : '#c55b5b') : 'var(--desk-border)',
                          }}
                        />
                      ) : (
                          <span key={ti}>{tok}</span>
                        ),
                      )}
                    </p>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 space-y-3">
              {lookupCard && (
                <div className="desk-card rounded-2xl p-3.5 space-y-2 border-2 text-xs" style={{ borderColor: 'var(--desk-accent)' }}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold">{lookupCard.word}</span>
                      {lookupCard.phonetic && <span className="font-mono opacity-75">{lookupCard.phonetic}</span>}
                      <button type="button" onClick={() => onClickWord?.(lookupCard.word)} className="p-1 rounded cursor-pointer hover:opacity-80">
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {!lookupCard.inVault && !lookupCard.loading && !lookupCard.isError && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.addEnglishVocab({ ...lookupCard, exam: 'CUSTOM', topic: '真题生词' });
                            setLookupCard((c) => ({ ...c, inVault: true }));
                            onVocabAdded?.();
                            onNotify?.(`已将 ${lookupCard.word} 加入生词本`);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-semibold cursor-pointer"
                          style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                        >
                          <Plus className="w-3 h-3" /> 收生词本
                        </button>
                      )}
                      {lookupCard.inVault && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                          已在词库
                        </span>
                      )}
                      <button type="button" onClick={() => setLookupCard(null)} className="p-0.5 opacity-60 hover:opacity-100 cursor-pointer">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="leading-relaxed">{lookupCard.meaning}</div>
                  {lookupCard.example && (
                    <div className="text-[11px] p-2 rounded-lg" style={{ backgroundColor: 'var(--desk-card-soft)' }}>
                      <div>{lookupCard.example}</div>
                      {lookupCard.example_cn && <div style={{ color: 'var(--desk-muted)' }}>{lookupCard.example_cn}</div>}
                    </div>
                  )}
                  {lookupCard.needsConfig && (
                    <button type="button" onClick={onOpenAiSettings} className="underline cursor-pointer" style={{ color: 'var(--desk-accent-strong)' }}>
                      配置 AI Key 解锁词库外查词 →
                    </button>
                  )}
                </div>
              )}

              <div className="desk-card rounded-2xl p-4 space-y-3">
              <div className="text-sm font-bold flex items-center justify-between">
                <span>
                  📋 {activePart === 'cloze' ? '选词填空作答' : activePart === 'match' ? '信息匹配作答' : `本卷真题作答（${paper.exam === 'IELTS' ? 'T/F/NG + Heading + Summary' : '仔细阅读'}）`}
                </span>
                <span className="text-xs font-normal" style={{ color: 'var(--desk-muted)' }}>共 {activeQuestions.length} 题</span>
              </div>

              <div className="space-y-3 max-h-[520px] overflow-y-auto desk-scrollbar pr-1">
                {activePart === 'cloze' && activeQuestions.map((q, qi) => {
                  const picked = answers[qi] || '';
                  const ok = isCorrect(q, picked);
                  return (
                    <div key={qi} className="p-3 rounded-xl border space-y-2 text-xs" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">第 {q.qno} 空</span>
                        <select
                          disabled={submitted}
                          value={picked}
                          onChange={(e) => { setTimerActive(true); setAnswers((p) => ({ ...p, [qi]: e.target.value })); }}
                          className="px-2.5 py-1 rounded-lg border outline-none text-xs"
                          style={{
                            backgroundColor: submitted ? (ok ? '#e7f4e4' : '#fdecec') : 'var(--desk-card)',
                            borderColor: submitted ? (ok ? '#4b7339' : '#c55b5b') : 'var(--desk-border)',
                          }}
                        >
                          <option value="">请选择选项 (A–O)</option>
                          {paper.reading.cloze.wordBank.map((w, wi) => {
                            const letter = String.fromCharCode(65 + wi);
                            return <option key={letter} value={letter}>{w}</option>;
                          })}
                        </select>
                      </div>
                      {submitted && (
                        <div className="pt-1.5 border-t text-[11px]" style={{ borderColor: 'var(--desk-border)', color: ok ? '#3d6b2e' : '#b84242' }}>
                          {ok ? '✅ 正确' : `❌ 正解：${q.answer}`} · {q.explanation}
                        </div>
                      )}
                    </div>
                  );
                })}

                {activePart === 'match' && activeQuestions.map((q, qi) => {
                  const picked = answers[qi] || '';
                  const ok = isCorrect(q, picked);
                  return (
                    <div key={qi} className="p-3 rounded-xl border space-y-2 text-xs" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                      <div className="font-semibold leading-relaxed">{q.qno}. {q.stem}</div>
                      <select
                        disabled={submitted}
                        value={picked}
                        onChange={(e) => { setTimerActive(true); setAnswers((p) => ({ ...p, [qi]: e.target.value })); }}
                        className="w-full px-2.5 py-1.5 rounded-lg border outline-none text-xs"
                        style={{
                          backgroundColor: submitted ? (ok ? '#e7f4e4' : '#fdecec') : 'var(--desk-card)',
                          borderColor: submitted ? (ok ? '#4b7339' : '#c55b5b') : 'var(--desk-border)',
                        }}
                      >
                        <option value="">选择匹配段落...</option>
                        {paper.reading.match.paragraphs.map((mp) => (
                          <option key={mp.label} value={mp.label}>Paragraph {mp.label}</option>
                        ))}
                      </select>
                      {submitted && (
                        <div className="pt-1.5 border-t text-[11px]" style={{ borderColor: 'var(--desk-border)', color: ok ? '#3d6b2e' : '#b84242' }}>
                          {ok ? '✅ 正确' : `❌ 正解：${q.answer}`} · {q.explanation}
                        </div>
                      )}
                    </div>
                  );
                })}

                {activePart === 'careful' && activeQuestions.map((q, qi) => {
                  const picked = answers[qi];
                  const ok = isCorrect(q, picked);
                  return (
                    <div key={qi} className="p-3 rounded-xl border space-y-2 text-xs" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                      <div className="font-semibold leading-relaxed">{q.q}</div>
                      {q.context && (
                        <div className="p-2 rounded-lg text-[11px] leading-relaxed" style={{ backgroundColor: 'var(--desk-card)', color: 'var(--desk-muted)' }}>
                          {q.context}
                        </div>
                      )}
                      {q.type === 'heading' ? (
                        <select
                          disabled={submitted}
                          value={picked || ''}
                          onChange={(e) => { setTimerActive(true); setAnswers((p) => ({ ...p, [qi]: e.target.value })); }}
                          className="w-full px-2.5 py-1.5 rounded-lg border outline-none text-xs"
                          style={{
                            backgroundColor: submitted ? (ok ? '#e7f4e4' : '#fdecec') : 'var(--desk-card)',
                            borderColor: submitted ? (ok ? '#4b7339' : '#c55b5b') : 'var(--desk-border)',
                          }}
                        >
                          <option value="">选择匹配的 Heading...</option>
                          {q.options.map((opt, oi) => {
                            const roman = (opt.match(/^([ivx]+)\./i) || [])[1] || opt;
                            return <option key={oi} value={roman}>{opt}</option>;
                          })}
                        </select>
                      ) : q.type === 'summary' ? (
                        <select
                          disabled={submitted}
                          value={picked || ''}
                          onChange={(e) => { setTimerActive(true); setAnswers((p) => ({ ...p, [qi]: e.target.value })); }}
                          className="w-full px-2.5 py-1.5 rounded-lg border outline-none text-xs"
                          style={{
                            backgroundColor: submitted ? (ok ? '#e7f4e4' : '#fdecec') : 'var(--desk-card)',
                            borderColor: submitted ? (ok ? '#4b7339' : '#c55b5b') : 'var(--desk-border)',
                          }}
                        >
                          <option value="">从词库选择填空词...</option>
                          {q.options.map((opt, oi) => (
                            <option key={oi} value={opt}>{opt}</option>
                          ))}
                        </select>
                      ) : q.type === 'fill' ? (
                        <input
                          type="text"
                          disabled={submitted}
                          value={picked || ''}
                          onChange={(e) => { setTimerActive(true); setAnswers((p) => ({ ...p, [qi]: e.target.value })); }}
                          placeholder="输入英文单词或简短答案..."
                          className="w-full px-2.5 py-1.5 rounded-lg border outline-none text-xs"
                          style={{
                            backgroundColor: submitted ? (ok ? '#e7f4e4' : '#fdecec') : 'var(--desk-card)',
                            borderColor: submitted ? (ok ? '#4b7339' : '#c55b5b') : 'var(--desk-border)',
                          }}
                        />
                      ) : (
                        <div className={q.type === 'tfng' ? 'grid grid-cols-3 gap-1.5' : 'space-y-1.5'}>
                          {q.options.map((opt, oi) => {
                            const val = q.type === 'tfng' ? opt : String.fromCharCode(65 + oi);
                            const isPicked = picked === val;
                            const isRight = val === q.answer;
                            let bg = 'var(--desk-card)';
                            let bd = 'var(--desk-border)';
                            if (submitted) {
                              if (isRight) { bg = '#e7f4e4'; bd = '#4b7339'; }
                              else if (isPicked) { bg = '#fdecec'; bd = '#c55b5b'; }
                            } else if (isPicked) {
                              bg = 'var(--desk-accent-soft)';
                              bd = 'var(--desk-accent)';
                            }
                            return (
                              <button
                                key={oi}
                                type="button"
                                disabled={submitted}
                                onClick={() => { setTimerActive(true); setAnswers((p) => ({ ...p, [qi]: val })); }}
                                className={`w-full px-2.5 py-1.5 rounded-lg border cursor-pointer disabled:cursor-default ${q.type === 'tfng' ? 'text-center font-semibold' : 'text-left'}`}
                                style={{ backgroundColor: bg, borderColor: bd }}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {submitted && (
                        <div className="pt-1.5 border-t text-[11px]" style={{ borderColor: 'var(--desk-border)', color: ok ? '#3d6b2e' : '#b84242' }}>
                          {ok ? '✅ 正确' : `❌ 正解：${q.answer}`} · {q.explanation}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t text-xs" style={{ borderColor: 'var(--desk-border)' }}>
                {submitted && (
                  <button type="button" onClick={() => { setAnswers({}); setSubmitted(false); }} className="px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>
                    重做本卷
                  </button>
                )}
                <button type="button" disabled={submitted} onClick={() => handleGradeSection(activeQuestions, false)} className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer disabled:opacity-45" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                  交卷判分并打卡
                </button>
              </div>
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* Section 3: Past Paper Writing & Translation */}
      {paper && section === 'writing' && paper.writing && (() => {
        const hasTrans = Boolean(paper.writing.translation);
        const activeWriting = writingPart === 'translation' && hasTrans ? paper.writing.translation : paper.writing;
        return (
        <div className="desk-card rounded-2xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--desk-border)' }}>
            <div>
              <div className="font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>{paper.label} · {paper.year}</div>
              <h3 className="text-base font-bold mt-0.5">{activeWriting.title}</h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {hasTrans && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => { setWritingPart('essay'); setShowRef(false); }}
                    className="px-2.5 py-1.5 rounded-xl border cursor-pointer"
                    style={writingPart === 'essay' ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', fontWeight: 600 } : { borderColor: 'var(--desk-border)' }}
                  >
                    ✍️ 作文
                  </button>
                  <button
                    type="button"
                    onClick={() => { setWritingPart('translation'); setShowRef(false); }}
                    className="px-2.5 py-1.5 rounded-xl border cursor-pointer"
                    style={writingPart === 'translation' ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', fontWeight: 600 } : { borderColor: 'var(--desk-border)' }}
                  >
                    🈺 汉译英翻译
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => onUseWritingPrompt?.(activeWriting)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                <PenTool className="w-3.5 h-3.5" /> 载入此往年真题开始计时写作 & AI 精批 →
              </button>
            </div>
          </div>
          <div className="p-4 rounded-xl border whitespace-pre-wrap text-sm leading-7" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
            {activeWriting.prompt}
          </div>
          <div>
            <button type="button" onClick={() => setShowRef((v) => !v)} className="px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
              {showRef ? '隐藏高分范文 / 参考译文' : '查看高分范文 / 参考译文'}
            </button>
            {showRef && (
              <div className="mt-2.5 p-3.5 rounded-xl border whitespace-pre-wrap leading-relaxed" style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)' }}>
                {activeWriting.reference || '暂无参考范文'}
              </div>
            )}
          </div>
        </div>
        );
      })()}
    </div>
  );
}
