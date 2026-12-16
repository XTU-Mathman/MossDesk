import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  Check,
  Download,
  Headphones,
  Keyboard,
  Languages,
  Layers,
  BarChart3,
  Mic,
  PenTool,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { api } from '../api.js';
import {
  EnglishReadingPanel,
  EnglishWritingPanel,
  speakEnglish,
} from './EnglishLabPanels.jsx';
import {
  EnglishListeningPanel,
  playEnglishWord,
} from './EnglishListeningStudio.jsx';
import EnglishPastPaperTrainer from './EnglishPastPaperTrainer.jsx';
import { EnglishSpeakingHub } from './EnglishSpeakingHub.jsx';
import { EnglishInsights } from './EnglishInsights.jsx';
import FullTranslatorPanel from './FullTranslatorPanel.jsx';

export default function EnglishView({
  onRefreshAll,
  onNotify,
  onOpenAiSettings,
}) {
  const [loading, setLoading] = useState(true);
  const [dash, setDash] = useState(null);
  const [subTab, setSubTab] = useState('vocab'); // 'vocab' | 'listening' | 'reading' | 'writing' | 'speaking'

  // Target Exam Settings
  const [targetExam, setTargetExam] = useState('IELTS');
  const [targetScore, setTargetScore] = useState('7.0');
  const [examDate, setExamDate] = useState('');

  // Vocab Study State (#1, #3, #4, #5, #6)
  const [examFilter, setExamFilter] = useState('ALL'); // 'ALL' | 'IELTS' | 'CET6' | 'CET4' | 'CUSTOM' | 'HARD' | 'STARRED'
  const [vocabMode, setVocabMode] = useState('flashcard'); // 'flashcard' | 'spell' | 'confusable' | 'list'
  const [accent, setAccent] = useState('en-GB');
  const [humanAudioOn, setHumanAudioOn] = useState(true);
  const [dailyGoal, setDailyGoal] = useState(30);
  const [showBack, setShowBack] = useState(false);
  const [spellInput, setSpellInput] = useState('');
  const [spellResult, setSpellResult] = useState(null); // null | 'right' | 'wrong'
  const [searchKw, setSearchKw] = useState('');
  const [listPage, setListPage] = useState(1);
  const [searchListData, setSearchListData] = useState({ items: [], total: 0 });

  // Past Exam Paper Mode toggles for Listening / Reading / Writing
  const [listeningView, setListeningView] = useState('studio'); // 'studio' | 'past'
  const [readingView, setReadingView] = useState('intensive'); // 'intensive' | 'past'
  const [writingView, setWritingView] = useState('grader'); // 'grader' | 'past'
  const [injectedWritingPrompt, setInjectedWritingPrompt] = useState(null);

  // Add Word, Batch Import & AI Vocab Generator Modals
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importExam, setImportExam] = useState('IELTS');
  const [importingVocab, setImportingVocab] = useState(false);
  const [newWordForm, setNewWordForm] = useState({ word: '', phonetic: '', pos: 'v.', meaning: '', exam: 'IELTS', synonyms: '', example: '', mnemonic: '' });
  const [aiTopic, setAiTopic] = useState('');
  const [generatingVocab, setGeneratingVocab] = useState(false);

  const loadDashboard = useCallback(async (overrideExam) => {
    try {
      const res = await api.getEnglishDashboard(overrideExam ?? examFilter);
      setDash(res);
      setTargetExam(res.targetExam || 'IELTS');
      setTargetScore(res.targetScore || '7.0');
      setExamDate(res.examDate || '');
      if (res.dailyGoal) setDailyGoal(res.dailyGoal);
      if (res.targetExam && res.targetExam !== 'IELTS') setAccent('en-US');
    } catch (err) {
      onNotify?.(err.message);
    } finally {
      setLoading(false);
    }
  }, [examFilter, onNotify]);

  useEffect(() => {
    loadDashboard(examFilter);
  }, [loadDashboard, examFilter]);

  // Paginated full-dictionary search when in 'list' mode (handles 6,000+ CET4/CET6/IELTS words smoothly)
  useEffect(() => {
    if (vocabMode !== 'list') return undefined;
    let alive = true;
    const t = setTimeout(() => {
      api.searchEnglishVocab({ exam: examFilter, q: searchKw, page: listPage, limit: 50 })
        .then((res) => { if (alive) setSearchListData(res); })
        .catch(() => {});
    }, 120);
    return () => { alive = false; clearTimeout(t); };
  }, [vocabMode, examFilter, searchKw, listPage, dash?.stats?.total]);

  const handleSaveTarget = async (nextExam, nextScore, nextDate) => {
    setTargetExam(nextExam);
    setTargetScore(nextScore);
    setExamDate(nextDate);
    if (nextExam === 'IELTS') setAccent('en-GB');
    else setAccent('en-US');
    try {
      await api.updateSettings({
        english_target_exam: nextExam,
        english_target_score: nextScore,
        english_exam_date: nextDate,
      });
    } catch { /* ignore */ }
  };

  const daysUntilExam = useMemo(() => {
    if (!examDate) return null;
    const diff = Math.ceil((new Date(`${examDate}T00:00:00`).getTime() - Date.now()) / 86400000);
    return diff;
  }, [examDate]);

  const filteredVocab = useMemo(() => {
    return dash?.vocab || [];
  }, [dash?.vocab]);

  const today = dash?.today || '';
  const dueQueue = useMemo(() => {
    const due = filteredVocab.filter((v) => !v.next_review_date || v.next_review_date <= today);
    return due.length > 0 ? due : filteredVocab;
  }, [filteredVocab, today]);

  const activeWord = dueQueue[0] || null;

  const handleReviewWord = useCallback(async (quality) => {
    if (!activeWord) return;
    try {
      await api.reviewEnglishVocab(activeWord.id, quality);
      setShowBack(false);
      setSpellInput('');
      setSpellResult(null);
      await loadDashboard();
      onRefreshAll?.();
    } catch (err) {
      onNotify?.(err.message);
    }
  }, [activeWord, loadDashboard, onRefreshAll, onNotify]);

  const handleToggleStar = useCallback(async (wordObj) => {
    if (!wordObj) return;
    try {
      const next = wordObj.is_starred === 1 ? 0 : 1;
      await api.updateEnglishVocab(wordObj.id, { is_starred: next });
      await loadDashboard();
      onNotify?.(next ? `已将 ${wordObj.word} 标星为重点词` : `已取消 ${wordObj.word} 标星`);
    } catch (err) {
      onNotify?.(err.message);
    }
  }, [loadDashboard, onNotify]);

  // Feature 5: Keyboard-first ultra-fast flashcard shortcuts (Space, 1/2/3/4, R, S)
  useEffect(() => {
    if (subTab !== 'vocab' || vocabMode !== 'flashcard' || addModalOpen || importModalOpen) return undefined;
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!activeWord) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setShowBack((v) => !v);
        playEnglishWord(activeWord.word, accent, humanAudioOn);
      } else if (e.key === '1') {
        handleReviewWord(1);
      } else if (e.key === '2') {
        handleReviewWord(2);
      } else if (e.key === '3') {
        handleReviewWord(3);
      } else if (e.key === '4') {
        handleReviewWord(4);
      } else if (e.key.toLowerCase() === 'r') {
        playEnglishWord(activeWord.word, accent, humanAudioOn);
      } else if (e.key.toLowerCase() === 's') {
        handleToggleStar(activeWord);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [subTab, vocabMode, addModalOpen, importModalOpen, activeWord, accent, humanAudioOn, handleReviewWord, handleToggleStar]);

  const handleCheckSpell = (e) => {
    e.preventDefault();
    if (!activeWord || !spellInput.trim()) return;
    const ok = spellInput.trim().toLowerCase() === activeWord.word.toLowerCase();
    setSpellResult(ok ? 'right' : 'wrong');
    playEnglishWord(activeWord.word, accent, humanAudioOn);
  };

  const handleGenerateTopicVocab = async (e) => {
    e.preventDefault();
    if (!aiTopic.trim() || generatingVocab) return;
    setGeneratingVocab(true);
    try {
      const res = await api.runEnglishAi({
        mode: 'generate_vocab',
        topic: aiTopic.trim(),
        exam: targetExam,
      });
      setAiTopic('');
      await loadDashboard();
      onNotify?.(`AI 已为你生成并入库 ${res.added} 个「${targetExam}」高频核心词`);
    } catch (err) {
      onNotify?.(err.message);
    } finally {
      setGeneratingVocab(false);
    }
  };

  // #24 Instant Selection / Double-Click Word Lookup Popover (Reading / Listening / Past Papers)
  const [wordLookup, setWordLookup] = useState(null); // { word, x, y, loading, entry, added }

  const handleEnglishMouseUp = async (e) => {
    if (subTab === 'vocab') return;
    if (e.target.closest?.('input, textarea, button, select, [data-word-popover="1"]')) return;
    const raw = window.getSelection?.()?.toString().trim() || '';
    if (!/^[a-zA-Z][a-zA-Z'-]{1,28}$/.test(raw)) {
      if (wordLookup) setWordLookup(null);
      return;
    }
    const word = raw.toLowerCase();
    const x = Math.max(12, Math.min(window.innerWidth - 290, e.clientX + 8));
    const y = Math.max(12, Math.min(window.innerHeight - 190, e.clientY + 14));
    setWordLookup({ word, x, y, loading: true, entry: null, added: false });
    try {
      const res = await api.searchEnglishVocab({ exam: 'ALL', q: word, limit: 5 });
      const items = res?.items || res?.vocab || [];
      const exact = items.find((v) => String(v.word || '').toLowerCase() === word) || items[0] || null;
      setWordLookup((prev) => (prev && prev.word === word ? { ...prev, loading: false, entry: exact } : prev));
    } catch {
      setWordLookup((prev) => (prev && prev.word === word ? { ...prev, loading: false } : prev));
    }
  };

  if (loading || !dash) {
    return (
      <div className="desk-card rounded-2xl p-12 text-center text-sm" style={{ color: 'var(--desk-muted)' }}>
        正在加载雅思 / 四六级英语学习中心...
      </div>
    );
  }

  return (
    <section className="space-y-4" onMouseUp={handleEnglishMouseUp}>
      {/* Top Exam Prep Cockpit */}
      <div className="desk-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
                <span>🔤</span>
                <span>英语学习 · 雅思 & 四六级备考中心</span>
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                目标：{targetExam} {targetScore}
              </span>
              {daysUntilExam !== null && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-medium tabular-nums" style={{ backgroundColor: 'var(--desk-card-soft)', border: '1px solid var(--desk-border)', color: 'var(--desk-accent-strong)' }}>
                  {daysUntilExam > 0 ? `距考试 ${daysUntilExam} 天` : '考试日已到，加油！'}
                </span>
              )}
            </div>
            <p className="text-xs" style={{ color: 'var(--desk-muted)' }}>
              SM-2 艾宾浩斯记忆曲线背词 · 英美音精听填空 · 真题精读同义替换 · AI 考官作文精批与雅思口语模考 · 自动联动主页热力图
            </p>
          </div>

          {/* Target Exam Quick Controls */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={targetExam}
              onChange={(e) => {
                const ex = e.target.value;
                const defScore = ex === 'IELTS' ? '7.0' : ex === 'CET6' ? '550' : '550';
                handleSaveTarget(ex, defScore, examDate);
              }}
              className="px-2.5 py-1.5 rounded-xl border outline-none font-medium"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
            >
              <option value="IELTS">🎯 雅思 IELTS</option>
              <option value="CET6">🎯 六级 CET-6</option>
              <option value="CET4">🎯 四级 CET-4</option>
            </select>
            <input
              type="text"
              value={targetScore}
              onChange={(e) => handleSaveTarget(targetExam, e.target.value, examDate)}
              placeholder="目标分"
              className="w-16 px-2.5 py-1.5 rounded-xl border outline-none text-center tabular-nums"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              title="目标分数（如 7.0 或 550）"
            />
            <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
              <Calendar className="w-3.5 h-3.5 opacity-65" />
              <input
                type="date"
                value={examDate}
                onChange={(e) => handleSaveTarget(targetExam, targetScore, e.target.value)}
                className="bg-transparent outline-none text-xs"
                title="设置考试日期显示倒计时"
              />
            </div>
          </div>
        </div>

        {/* Metrics Strip + 5 Training Module Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t" style={{ borderColor: 'var(--desk-border)' }}>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {[
              { id: 'vocab', label: `背词 & 默写 (${dash.stats.dueToday} 待复习)`, icon: Layers },
              { id: 'listening', label: '精听 & 听写填空', icon: Headphones },
              { id: 'reading', label: '真题精读 & 同义替换', icon: BookOpen },
              { id: 'writing', label: 'AI 作文精批 & 范文', icon: PenTool },
              { id: 'speaking', label: '雅思口语模考', icon: Mic },
              { id: 'insights', label: '备考总览 & 冲刺计划', icon: BarChart3 },
              { id: 'translator', label: '完整翻译器 · AI润色', icon: Languages },
            ].map((t) => {
              const Icon = t.icon;
              const active = subTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-medium cursor-pointer transition"
                  style={
                    active
                      ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                      : { backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-text)', border: '1px solid var(--desk-border)' }
                  }
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs tabular-nums" style={{ color: 'var(--desk-muted)' }}>
            <span>今日已背 <strong style={{ color: 'var(--desk-accent-strong)' }}>{dash.todayLog.words_reviewed || 0}</strong> 词</span>
            <span>·</span>
            <span>已掌握 <strong style={{ color: 'var(--desk-accent-strong)' }}>{dash.stats.mastered}</strong>/{dash.stats.total}</span>
            <span>·</span>
            <span>精听/写作 <strong>{(dash.todayLog.listening_done || 0) + (dash.todayLog.writing_done || 0)}</strong> 次</span>
          </div>
        </div>
      </div>

      {/* Sub-module 1: SM-2 Vocab Flashcard, Spelling Dictation & Word Bank */}
      {subTab === 'vocab' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Flashcard / Spelling Trainer */}
          <div className="lg:col-span-8 desk-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b text-xs" style={{ borderColor: 'var(--desk-border)' }}>
              <div className="flex items-center gap-1 flex-wrap">
                {[
                  { id: 'ALL', label: '全部' },
                  { id: 'IELTS', label: 'IELTS' },
                  { id: 'CET6', label: 'CET6' },
                  { id: 'CET4', label: 'CET4' },
                  { id: 'CUSTOM', label: '生词本' },
                  { id: 'HARD', label: `🔥 顽固难词(${dash.stats.hardCount || 0})` },
                  { id: 'STARRED', label: `⭐ 标星(${dash.stats.starredCount || 0})` },
                ].map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => { setExamFilter(ex.id); setShowBack(false); setSpellResult(null); }}
                    className="px-2 py-1 rounded-lg border cursor-pointer"
                    style={examFilter === ex.id ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)', fontWeight: 600 } : { borderColor: 'var(--desk-border)' }}
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setAccent((a) => (a === 'en-GB' ? 'en-US' : 'en-GB'))}
                  className="px-2 py-1 rounded-lg border cursor-pointer"
                  style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
                >
                  {accent === 'en-GB' ? '🇬🇧 英音' : '🇺🇸 美音'}
                </button>
                <button
                  type="button"
                  onClick={() => setHumanAudioOn((v) => !v)}
                  className="px-2 py-1 rounded-lg border cursor-pointer"
                  style={humanAudioOn ? { borderColor: 'var(--desk-accent)', backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' } : { borderColor: 'var(--desk-border)' }}
                  title="开启后优先播放缓存的真人词典英美音 MP3，断网自动回退本地语音"
                >
                  {humanAudioOn ? '🎙️ 真人缓存' : '🔊 系统语音'}
                </button>
                {[
                  { id: 'flashcard', label: '闪卡', icon: Layers },
                  { id: 'spell', label: '默写', icon: Keyboard },
                  { id: 'confusable', label: '易混词', icon: Sparkles },
                  { id: 'list', label: '词表', icon: Search },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => { setVocabMode(m.id); setShowBack(false); setSpellResult(null); }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border cursor-pointer"
                      style={vocabMode === m.id ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', borderColor: 'var(--desk-accent)' } : { borderColor: 'var(--desk-border)' }}
                    >
                      <Icon className="w-3 h-3" /> {m.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {vocabMode === 'confusable' ? (
              /* Feature 4: Confusable Words Comparison Cards */
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs max-h-[500px] overflow-y-auto desk-scrollbar pr-1">
                {(dash.confusableGroups || []).map((grp) => (
                  <div key={grp.id} className="p-3.5 rounded-2xl border space-y-2" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                    <div className="font-bold text-sm" style={{ color: 'var(--desk-accent-strong)' }}>{grp.title}</div>
                    <div className="text-[11px] px-2 py-1 rounded-lg" style={{ backgroundColor: 'var(--desk-card)', color: 'var(--desk-muted)' }}>
                      💡 {grp.tip}
                    </div>
                    <div className="space-y-1.5">
                      {grp.items.map((it) => (
                        <div key={it.word} className="flex items-start justify-between gap-2 pt-1 border-t" style={{ borderColor: 'var(--desk-border)' }}>
                          <div>
                            <span className="font-bold">{it.word}</span> <span className="opacity-65">{it.pos}</span> {it.meaning}
                            <div className="text-[11px] opacity-70">{it.ex}</div>
                          </div>
                          <button type="button" onClick={() => playEnglishWord(it.word, accent, humanAudioOn)} className="p-1 cursor-pointer opacity-70 hover:opacity-100">
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : vocabMode === 'list' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                    <Search className="w-3.5 h-3.5 opacity-60" />
                    <input
                      type="text"
                      value={searchKw}
                      onChange={(e) => { setSearchKw(e.target.value); setListPage(1); }}
                      placeholder={`在 ${dash.stats.total} 个四六级/雅思大词库中检索单词或释义...`}
                      className="flex-1 bg-transparent outline-none"
                    />
                  </div>
                  <span className="text-xs tabular-nums shrink-0" style={{ color: 'var(--desk-muted)' }}>
                    匹配 {searchListData.total} 词
                  </span>
                </div>
                <div className="max-h-[430px] overflow-y-auto desk-scrollbar divide-y" style={{ borderColor: 'var(--desk-border)' }}>
                  {(searchListData.items || []).map((v) => (
                    <div key={v.id} className="py-2.5 flex items-start justify-between gap-3 text-xs" style={{ borderColor: 'var(--desk-border)' }}>
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm">{v.word}</span>
                          <span className="font-mono opacity-65">{accent === 'en-US' ? (v.us_phonetic || v.phonetic) : (v.phonetic || v.us_phonetic)}</span>
                          <button type="button" onClick={() => playEnglishWord(v.word, accent, humanAudioOn)} className="cursor-pointer opacity-70 hover:opacity-100" title="播放真人发音">
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-1.5 py-0.5 rounded text-[10px]" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                            {(v.exam_tags || v.exam).replace(/^,|,$/g, '').replace(/,/g, ' / ')}
                          </span>
                          {v.status === 'mastered' && <span className="text-[10px] text-emerald-700 font-semibold">✓ 已掌握</span>}
                        </div>
                        <div>{v.pos} {v.meaning}</div>
                        {v.synonyms && <div className="text-[11px]" style={{ color: 'var(--desk-accent-strong)' }}>同义替换：{v.synonyms}</div>}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteEnglishVocab(v.id);
                          loadDashboard();
                        }}
                        className="p-1 opacity-50 hover:opacity-100 cursor-pointer shrink-0"
                        title="删除单词"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                {searchListData.total > 50 && (
                  <div className="flex items-center justify-between pt-2 border-t text-xs" style={{ borderColor: 'var(--desk-border)' }}>
                    <button
                      type="button"
                      disabled={listPage <= 1}
                      onClick={() => setListPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1 rounded-lg border cursor-pointer disabled:opacity-40"
                      style={{ borderColor: 'var(--desk-border)' }}
                    >
                      上一页
                    </button>
                    <span className="tabular-nums" style={{ color: 'var(--desk-muted)' }}>
                      第 {listPage} / {Math.ceil(searchListData.total / 50)} 页
                    </span>
                    <button
                      type="button"
                      disabled={listPage >= Math.ceil(searchListData.total / 50)}
                      onClick={() => setListPage((p) => p + 1)}
                      className="px-3 py-1 rounded-lg border cursor-pointer disabled:opacity-40"
                      style={{ borderColor: 'var(--desk-border)' }}
                    >
                      下一页
                    </button>
                  </div>
                )}
              </div>
            ) : !activeWord ? (
              <div className="py-16 text-center text-sm" style={{ color: 'var(--desk-muted)' }}>
                当前筛选下暂无单词，可在右侧添加生词或用 AI 一键生成话题词表。
              </div>
            ) : vocabMode === 'spell' ? (
              /* Spelling Dictation Mode */
              <div className="py-6 px-4 max-w-xl mx-auto space-y-5 text-center">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                  <span>{activeWord.exam}</span>
                  <span>·</span>
                  <span>{activeWord.topic}</span>
                </div>
                <div className="space-y-2">
                  <div className="text-xl font-bold">{activeWord.pos} {activeWord.meaning}</div>
                  {activeWord.synonyms && <div className="text-xs" style={{ color: 'var(--desk-muted)' }}>提示同义词：{activeWord.synonyms}</div>}
                  <button
                    type="button"
                    onClick={() => speakEnglish(activeWord.word, accent, 0.9)}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border text-xs font-medium cursor-pointer hover:opacity-85"
                    style={{ borderColor: 'var(--desk-accent)', backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-accent-strong)' }}
                  >
                    <Volume2 className="w-4 h-4" /> 播放发音听写 ({activeWord.word.length} 个字母)
                  </button>
                </div>

                <form onSubmit={handleCheckSpell} className="space-y-3">
                  <input
                    type="text"
                    autoFocus
                    value={spellInput}
                    onChange={(e) => { setSpellInput(e.target.value); setSpellResult(null); }}
                    placeholder="输入英文单词拼写，回车核对..."
                    className="w-full px-4 py-3 rounded-2xl border text-center text-lg font-mono tracking-wider outline-none"
                    style={{
                      backgroundColor: 'var(--desk-card-soft)',
                      borderColor: spellResult === 'right' ? '#4b7339' : spellResult === 'wrong' ? '#c55b5b' : 'var(--desk-border-strong)',
                    }}
                  />
                  {spellResult && (
                    <div className="text-sm font-semibold" style={{ color: spellResult === 'right' ? '#3d6b2e' : '#b84242' }}>
                      {spellResult === 'right'
                        ? `✅ 拼写完全正确！${activeWord.word} ${activeWord.phonetic}`
                        : `❌ 正确拼写：${activeWord.word} ${activeWord.phonetic}`}
                    </div>
                  )}
                  <div className="flex justify-center gap-2 text-xs">
                    <button type="submit" className="px-4 py-2 rounded-xl font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                      核对拼写
                    </button>
                    <button type="button" onClick={() => handleReviewWord(spellResult === 'right' ? 3 : 1)} className="px-4 py-2 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>
                      下一个词 →
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              /* SM-2 Flashcard Mode */
              <div className="py-5 px-4 max-w-2xl mx-auto space-y-5">
                <div
                  className="p-6 rounded-2xl border text-center space-y-3"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                >
                  <div className="flex items-center justify-center gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded-full font-semibold" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                      {activeWord.exam}
                    </span>
                    <span style={{ color: 'var(--desk-muted)' }}>{activeWord.topic}</span>
                    <span style={{ color: 'var(--desk-muted)' }}>· 已复习 {activeWord.reps || 0} 次</span>
                  </div>

                  <div className="text-3xl sm:text-4xl font-bold tracking-tight pt-1">{activeWord.word}</div>

                  <div className="flex items-center justify-center gap-2 text-sm" style={{ color: 'var(--desk-muted)' }}>
                    <span className="font-mono">{activeWord.phonetic}</span>
                    <button
                      type="button"
                      onClick={() => playEnglishWord(activeWord.word, accent, humanAudioOn)}
                      className="p-1.5 rounded-full border cursor-pointer hover:opacity-80"
                      style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-accent-strong)' }}
                      title="朗读单词 (快捷键 R)"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleStar(activeWord)}
                      className="p-1.5 rounded-full border cursor-pointer hover:opacity-80"
                      style={{
                        borderColor: activeWord.is_starred === 1 ? '#d49a2a' : 'var(--desk-border)',
                        backgroundColor: activeWord.is_starred === 1 ? '#fef6e4' : 'var(--desk-card)',
                        color: activeWord.is_starred === 1 ? '#c48312' : 'var(--desk-muted)',
                      }}
                      title="标星重点词 (快捷键 S)"
                    >
                      <Star className={`w-4 h-4 ${activeWord.is_starred === 1 ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  {!showBack ? (
                    <div className="pt-4">
                      <button
                        type="button"
                        onClick={() => {
                          setShowBack(true);
                          speakEnglish(activeWord.word, accent, 0.92);
                        }}
                        className="px-6 py-2 rounded-xl text-xs font-semibold cursor-pointer shadow-sm"
                        style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                      >
                        显示释义、同义替换与真题例句
                      </button>
                    </div>
                  ) : (
                    <div className="pt-4 border-t text-left space-y-3 text-xs" style={{ borderColor: 'var(--desk-border)' }}>
                      <div className="text-base font-bold text-center">{activeWord.pos} {activeWord.meaning}</div>

                      {activeWord.synonyms && (
                        <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}>
                          <span className="font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>🔁 雅思/写作高频同义替换：</span>
                          <span>{activeWord.synonyms}</span>
                        </div>
                      )}

                      {activeWord.example && (
                        <div className="p-3 rounded-xl border space-y-1" style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}>
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-medium text-sm leading-relaxed">{activeWord.example}</span>
                            <button
                              type="button"
                              onClick={() => speakEnglish(activeWord.example, accent, 0.95)}
                              className="p-1 rounded-lg border shrink-0 cursor-pointer"
                              style={{ borderColor: 'var(--desk-border)' }}
                              title="朗读例句"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {activeWord.example_cn && <div style={{ color: 'var(--desk-muted)' }}>{activeWord.example_cn}</div>}
                        </div>
                      )}

                      {activeWord.mnemonic && (
                        <div className="text-[11px] px-1" style={{ color: 'var(--desk-muted)' }}>
                          💡 词根助记：{activeWord.mnemonic}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* SM-2 4-Level Recall Feedback */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {[
                    { q: 1, label: '1 · 不认识', sub: '今天重背', bg: '#fdecec', bd: '#e5a4a4', fg: '#a83838' },
                    { q: 2, label: '2 · 模糊', sub: '1 天后复习', bg: '#fef6e4', bd: '#e6c88a', fg: '#8f6216' },
                    { q: 3, label: '3 · 认识', sub: '按遗忘曲线推后', bg: 'var(--desk-accent-soft)', bd: 'var(--desk-accent)', fg: 'var(--desk-accent-strong)' },
                    { q: 4, label: '4 · 秒杀熟词', sub: '标为已掌握', bg: 'var(--desk-accent)', bd: 'var(--desk-accent)', fg: 'var(--desk-accent-fg)' },
                  ].map((b) => (
                    <button
                      key={b.q}
                      type="button"
                      onClick={() => handleReviewWord(b.q)}
                      className="p-2.5 rounded-xl border cursor-pointer transition hover:opacity-90 text-center"
                      style={{ backgroundColor: b.bg, borderColor: b.bd, color: b.fg }}
                    >
                      <div className="font-bold">{b.label}</div>
                      <div className="text-[10px] opacity-80 mt-0.5">{b.sub}</div>
                    </button>
                  ))}
                </div>
                <div className="text-center text-[11px]" style={{ color: 'var(--desk-muted)' }}>
                  ⌨️ 极速刷词快捷键：<kbd className="px-1 py-0.5 rounded border">Space</kbd> 翻面 · <kbd className="px-1 py-0.5 rounded border">1-4</kbd> 记忆反馈 · <kbd className="px-1 py-0.5 rounded border">R</kbd> 重听发音 · <kbd className="px-1 py-0.5 rounded border">S</kbd> 标星
                </div>
              </div>
            )}
          </div>

          {/* Right: Daily Goal Ring + 7-Day Forecast (#3) + AI Topic Vocab Generator + Batch Import (#1) */}
          <div className="lg:col-span-4 space-y-4">
            {/* Feature 3: Daily Goal Progress Ring & 7-Day Review Forecast */}
            <div className="desk-card rounded-2xl p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold">📈 每日目标与未来 7 天复习预测</span>
                <div className="flex items-center gap-1">
                  <span style={{ color: 'var(--desk-muted)' }}>日目标</span>
                  <input
                    type="number"
                    min="5"
                    max="200"
                    value={dailyGoal}
                    onChange={async (e) => {
                      const val = Math.max(5, Math.min(200, Number(e.target.value) || 30));
                      setDailyGoal(val);
                      await api.updateSettings({ english_daily_goal: String(val) }).catch(() => {});
                    }}
                    className="w-12 px-1.5 py-0.5 rounded-lg border text-center tabular-nums outline-none"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                  />
                </div>
              </div>

              <div className="flex items-center gap-4">
                {(() => {
                  const done = dash.todayLog.words_reviewed || 0;
                  const pct = Math.min(100, Math.round((done / Math.max(1, dailyGoal)) * 100));
                  const r = 24;
                  const c = 2 * Math.PI * r;
                  return (
                    <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
                      <svg className="w-16 h-16 -rotate-90" viewBox="0 0 60 60">
                        <circle cx="30" cy="30" r={r} fill="none" stroke="var(--desk-border)" strokeWidth="5" />
                        <circle cx="30" cy="30" r={r} fill="none" stroke="var(--desk-accent)" strokeWidth="5" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} strokeLinecap="round" />
                      </svg>
                      <span className="absolute text-xs font-bold tabular-nums">{pct}%</span>
                    </div>
                  );
                })()}
                <div className="flex-1 flex items-end justify-between gap-1 h-16 pt-2">
                  {(dash.forecast7Days || []).map((f) => {
                    const maxC = Math.max(1, ...(dash.forecast7Days || []).map((x) => x.count));
                    const hPct = Math.max(10, Math.round((f.count / maxC) * 100));
                    return (
                      <div key={f.date} className="flex-1 flex flex-col items-center gap-0.5 h-full justify-end" title={`${f.date} 待复习 ${f.count} 词`}>
                        <span className="text-[9px] tabular-nums opacity-70">{f.count}</span>
                        <div className="w-full max-w-[18px] rounded-t" style={{ height: `${hPct}%`, backgroundColor: f.label === '今天' ? 'var(--desk-accent)' : 'var(--desk-accent-soft)' }} />
                        <span className="text-[9px] opacity-65">{f.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="desk-card rounded-2xl p-4 space-y-3 text-xs">
              <div className="text-sm font-bold flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
                <span>AI 按话题一键生成高频词表</span>
              </div>
              <p style={{ color: 'var(--desk-muted)' }}>
                输入雅思/四六级常考话题（如“人工智能”“环境保护”“教育公平”），AI 自动生成 8 个带音标、同义替换和真题例句的高分词直接入库。
              </p>
              <form onSubmit={handleGenerateTopicVocab} className="space-y-2">
                <input
                  type="text"
                  value={aiTopic}
                  onChange={(e) => setAiTopic(e.target.value)}
                  placeholder={`输入话题，如：${targetExam === 'IELTS' ? '气候变化与能源转型' : '科技发展与大学生就业'}`}
                  className="w-full px-3 py-2 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                />
                <button
                  type="submit"
                  disabled={generatingVocab || !aiTopic.trim()}
                  className="w-full py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-45"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  {generatingVocab ? 'AI 正在编纂词表...' : `一键生成 8 个 ${targetExam} 高分词`}
                </button>
              </form>
            </div>

            <div className="desk-card rounded-2xl p-4 space-y-2.5 text-xs">
              <div className="text-sm font-bold">📦 词库管理与导出</div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(true)}
                  className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border font-medium cursor-pointer hover:opacity-85"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                >
                  <Plus className="w-3.5 h-3.5" /> 加生词
                </button>
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border font-medium cursor-pointer hover:opacity-85"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                >
                  <Upload className="w-3.5 h-3.5" /> 批量导入
                </button>
                <a
                  href={api.getEnglishAnkiUrl(examFilter)}
                  download
                  className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border font-medium hover:opacity-85"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-accent-strong)' }}
                >
                  <Download className="w-3.5 h-3.5" /> Anki CSV
                </a>
              </div>
              <div className="pt-2 border-t grid grid-cols-2 gap-2 text-[11px]" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>
                <div>雅思核心词：{dash.stats.byExam.IELTS}</div>
                <div>六级高频词：{dash.stats.byExam.CET6}</div>
                <div>四级高频词：{dash.stats.byExam.CET4}</div>
                <div>我的生词本：{dash.stats.byExam.CUSTOM}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sub-module 2: Listening & Past Papers */}
      {subTab === 'listening' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setListeningView('studio')}
              className="px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer"
              style={listeningView === 'studio' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { backgroundColor: 'var(--desk-card)', border: '1px solid var(--desk-border)' }}
            >
              🎧 精听训练 / S1 专项 / 本地 MP3
            </button>
            <button
              type="button"
              onClick={() => setListeningView('past')}
              className="px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer"
              style={listeningView === 'past' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { backgroundColor: 'var(--desk-card)', border: '1px solid var(--desk-border)' }}
            >
              📜 往年真题听力套卷（剑18 / 2023-2024 四六级）
            </button>
          </div>
          {listeningView === 'past' ? (
            <EnglishPastPaperTrainer
              section="listening"
              pastPapers={dash.pastPapers || []}
              initialPaper={dash.initialPastPaper}
              onLogged={() => { loadDashboard(); onRefreshAll?.(); }}
              onVocabAdded={loadDashboard}
              onOpenAiSettings={onOpenAiSettings}
              onNotify={onNotify}
            />
          ) : (
            <EnglishListeningPanel
              materials={dash.listeningMaterials}
              targetExam={targetExam}
              onLogged={() => { loadDashboard(); onRefreshAll?.(); }}
              onVocabAdded={loadDashboard}
              onOpenAiSettings={onOpenAiSettings}
              onNotify={onNotify}
            />
          )}
        </div>
      )}

      {/* Sub-module 3: Reading & Past Papers */}
      {subTab === 'reading' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setReadingView('intensive')}
              className="px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer"
              style={readingView === 'intensive' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { backgroundColor: 'var(--desk-card)', border: '1px solid var(--desk-border)' }}
            >
              📰 真题精读 & 同义替换拆解
            </button>
            <button
              type="button"
              onClick={() => setReadingView('past')}
              className="px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer"
              style={readingView === 'past' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { backgroundColor: 'var(--desk-card)', border: '1px solid var(--desk-border)' }}
            >
              📜 往年真题阅读套卷（含雅思 T/F/NG & 四六级仔细阅读）
            </button>
          </div>
          {readingView === 'past' ? (
            <EnglishPastPaperTrainer
              section="reading"
              pastPapers={dash.pastPapers || []}
              initialPaper={dash.initialPastPaper}
              onLogged={() => { loadDashboard(); onRefreshAll?.(); }}
              onVocabAdded={loadDashboard}
              onOpenAiSettings={onOpenAiSettings}
              onNotify={onNotify}
              onClickWord={(tok) => {
                const clean = tok.replace(/[^a-zA-Z-]/g, '').toLowerCase();
                if (clean.length >= 2) playEnglishWord(clean, accent, humanAudioOn);
              }}
            />
          ) : (
            <EnglishReadingPanel
              materials={dash.readingMaterials}
              vocabList={dash.vocab}
              onVocabAdded={loadDashboard}
              onNotify={onNotify}
              onOpenAiSettings={onOpenAiSettings}
            />
          )}
        </div>
      )}

      {/* Sub-module 4: AI Writing Grader & Past Papers */}
      {subTab === 'writing' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setWritingView('grader')}
              className="px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer"
              style={writingView === 'grader' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { backgroundColor: 'var(--desk-card)', border: '1px solid var(--desk-border)' }}
            >
              ✍️ AI 考官精批 & 升格写作台
            </button>
            <button
              type="button"
              onClick={() => setWritingView('past')}
              className="px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer"
              style={writingView === 'past' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { backgroundColor: 'var(--desk-card)', border: '1px solid var(--desk-border)' }}
            >
              📜 往年真题作文与翻译套卷（剑18 / 2023-2024 四六级）
            </button>
          </div>
          {writingView === 'past' ? (
            <EnglishPastPaperTrainer
              section="writing"
              pastPapers={dash.pastPapers || []}
              initialPaper={dash.initialPastPaper}
              onNotify={onNotify}
              onUseWritingPrompt={(wp) => {
                setInjectedWritingPrompt({ ...wp, ts: Date.now() });
                setWritingView('grader');
                onNotify?.(`已载入往年真题：${wp.title}`);
              }}
            />
          ) : (
            <EnglishWritingPanel
              prompts={dash.writingPrompts}
              essays={dash.essays}
              injectedPrompt={injectedWritingPrompt}
              onEssaySaved={() => { loadDashboard(); onRefreshAll?.(); }}
              onNotify={onNotify}
            />
          )}
        </div>
      )}

      {subTab === 'insights' && (
        <EnglishInsights examDate={examDate} targetExam={targetExam} onNotify={onNotify} onRefreshAll={onRefreshAll} />
      )}

      {subTab === 'translator' && (
        <FullTranslatorPanel onOpenAiSettings={onOpenAiSettings} onNotify={onNotify} />
      )}

      {/* Sub-module 5: IELTS Speaking Mock */}
      {subTab === 'speaking' && (
        <EnglishSpeakingHub
          cards={dash.speakingCards}
          essays={dash.essays}
          onSaved={() => { loadDashboard(); onRefreshAll?.(); }}
          onNotify={onNotify}
        />
      )}

      {/* Feature 1: Batch Import External Vocab List Modal (TXT / CSV / Eudic / MaiMemo) */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]" onClick={(e) => e.target === e.currentTarget && setImportModalOpen(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!importText.trim() || importingVocab) return;
              setImportingVocab(true);
              try {
                const res = await api.importEnglishVocab({ raw_text: importText, exam: importExam, topic: '外部导入' });
                setImportModalOpen(false);
                setImportText('');
                await loadDashboard();
                onNotify?.(`成功批量导入 ${res.imported} 个新词（共解析 ${res.totalLines} 行）`);
              } catch (err) {
                onNotify?.(err.message);
              } finally {
                setImportingVocab(false);
              }
            }}
            className="w-full max-w-lg desk-card rounded-2xl overflow-hidden shadow-2xl text-xs"
          >
            <div className="px-4 py-3 border-b flex items-center justify-between" style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}>
              <span className="text-sm font-semibold">批量导入外部词表（TXT / CSV / 墨墨 / 欧路导出）</span>
              <button type="button" onClick={() => setImportModalOpen(false)} className="cursor-pointer opacity-70"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <select
                  value={importExam}
                  onChange={(e) => setImportExam(e.target.value)}
                  className="px-2.5 py-1 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                >
                  <option value="IELTS">归入：雅思 IELTS</option>
                  <option value="CET6">归入：六级 CET-6</option>
                  <option value="CET4">归入：四级 CET-4</option>
                  <option value="CUSTOM">归入：我的生词本</option>
                </select>
                <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border cursor-pointer hover:opacity-85" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
                  <Upload className="w-3.5 h-3.5" />
                  <span>读取本地 .txt / .csv</span>
                  <input
                    type="file"
                    accept=".txt,.csv"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) setImportText(await f.text());
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              <textarea
                rows={8}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={'每行一个词，支持以下任意格式：\nubiquitous, 无处不在的\nmitigate\t缓解；减轻\nexacerbate - 使恶化\nephemeral'}
                className="w-full p-3 rounded-xl border outline-none font-mono leading-relaxed"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
              />
            </div>
            <div className="px-4 py-2.5 border-t flex justify-end gap-2" style={{ borderColor: 'var(--desk-border)' }}>
              <button type="button" onClick={() => setImportModalOpen(false)} className="px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>取消</button>
              <button type="submit" disabled={importingVocab || !importText.trim()} className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer disabled:opacity-45" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                {importingVocab ? '导入中...' : '一键批量入库'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Custom Word Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]" onClick={(e) => e.target === e.currentTarget && setAddModalOpen(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newWordForm.word.trim() || !newWordForm.meaning.trim()) return;
              await api.addEnglishVocab(newWordForm);
              setAddModalOpen(false);
              setNewWordForm({ word: '', phonetic: '', pos: 'v.', meaning: '', exam: targetExam, synonyms: '', example: '', mnemonic: '' });
              await loadDashboard();
              onNotify?.('已收录到英语词库');
            }}
            className="w-full max-w-md desk-card rounded-2xl overflow-hidden shadow-2xl text-xs"
          >
            <div className="px-4 py-3 border-b flex items-center justify-between" style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}>
              <span className="text-sm font-semibold">添加新单词到词库</span>
              <button type="button" onClick={() => setAddModalOpen(false)} className="cursor-pointer opacity-70"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <input required value={newWordForm.word} onChange={(e) => setNewWordForm((f) => ({ ...f, word: e.target.value }))} placeholder="英文单词 *" className="px-3 py-1.5 rounded-xl border outline-none" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }} />
                <input value={newWordForm.phonetic} onChange={(e) => setNewWordForm((f) => ({ ...f, phonetic: e.target.value }))} placeholder="音标 如 /ˈmɪtɪɡeɪt/" className="px-3 py-1.5 rounded-xl border outline-none" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }} />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input value={newWordForm.pos} onChange={(e) => setNewWordForm((f) => ({ ...f, pos: e.target.value }))} placeholder="词性" className="px-3 py-1.5 rounded-xl border outline-none" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }} />
                <input required value={newWordForm.meaning} onChange={(e) => setNewWordForm((f) => ({ ...f, meaning: e.target.value }))} placeholder="中文释义 *" className="col-span-2 px-3 py-1.5 rounded-xl border outline-none" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }} />
              </div>
              <input value={newWordForm.synonyms} onChange={(e) => setNewWordForm((f) => ({ ...f, synonyms: e.target.value }))} placeholder="同义替换词（逗号分隔）" className="w-full px-3 py-1.5 rounded-xl border outline-none" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }} />
              <input value={newWordForm.example} onChange={(e) => setNewWordForm((f) => ({ ...f, example: e.target.value }))} placeholder="真题例句（可选）" className="w-full px-3 py-1.5 rounded-xl border outline-none" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }} />
              <input value={newWordForm.mnemonic} onChange={(e) => setNewWordForm((f) => ({ ...f, mnemonic: e.target.value }))} placeholder="词根助记（可选）" className="w-full px-3 py-1.5 rounded-xl border outline-none" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }} />
            </div>
            <div className="px-4 py-2.5 border-t flex justify-end gap-2" style={{ borderColor: 'var(--desk-border)' }}>
              <button type="button" onClick={() => setAddModalOpen(false)} className="px-3 py-1.5 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>取消</button>
              <button type="submit" className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>保存到词库</button>
            </div>
          </form>
        </div>
      )}
      {/* #24 Floating Instant Dictionary & Add-to-Vocab Popover */}
      {wordLookup && (
        <div
          data-word-popover="1"
          className="fixed z-[95] w-68 desk-card rounded-2xl p-3 shadow-2xl border text-xs space-y-2 view-enter"
          style={{ left: `${wordLookup.x}px`, top: `${wordLookup.y}px`, borderColor: 'var(--desk-accent)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-bold text-sm truncate">{wordLookup.entry?.word || wordLookup.word}</span>
              {wordLookup.entry?.phonetic && (
                <span className="text-[11px] font-mono opacity-75 truncate">{wordLookup.entry.phonetic}</span>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  try {
                    const a = new Audio(api.getEnglishAudioUrl(wordLookup.word, accent));
                    a.play().catch(() => {});
                  } catch { /* ignore */ }
                }}
                className="p-1 rounded-lg border cursor-pointer hover:opacity-85"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
                title="朗读发音"
              >
                <Volume2 className="w-3.5 h-3.5" style={{ color: 'var(--desk-accent-strong)' }} />
              </button>
              <button
                type="button"
                onClick={() => setWordLookup(null)}
                className="p-1 rounded-lg opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {wordLookup.loading ? (
            <div className="text-[11px] py-1" style={{ color: 'var(--desk-muted)' }}>正在检索本地 8000+ 真题词库...</div>
          ) : wordLookup.entry ? (
            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                {wordLookup.entry.exam_type && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                    {wordLookup.entry.exam_type}
                  </span>
                )}
                {wordLookup.entry.pos && <span className="text-[10px] opacity-75">{wordLookup.entry.pos}</span>}
              </div>
              <div className="leading-relaxed">{wordLookup.entry.meaning}</div>
            </div>
          ) : (
            <div className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>
              本地词库暂未收录，可直接加入生词本并补充释义。
            </div>
          )}

          <div className="flex items-center justify-end gap-1.5 pt-1 border-t" style={{ borderColor: 'var(--desk-border)' }}>
            {wordLookup.added ? (
              <span className="text-[11px] font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>✅ 已加入生词本</span>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  try {
                    if (wordLookup.entry?.id) {
                      await api.updateEnglishVocab(wordLookup.entry.id, { is_starred: 1 });
                    } else {
                      await api.addEnglishVocab({
                        word: wordLookup.word,
                        exam_type: 'CUSTOM',
                        meaning: '阅读真题摘录生词',
                        is_starred: 1,
                      });
                    }
                    setWordLookup((prev) => (prev ? { ...prev, added: true } : null));
                    onNotify?.(`⭐ 已将「${wordLookup.word}」加入生词本`);
                  } catch (err) {
                    onNotify?.(err.message || '加入生词本失败');
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-semibold cursor-pointer text-[11px]"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                <Star className="w-3 h-3" /> 加入生词本
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
