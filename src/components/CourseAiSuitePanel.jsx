import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileOutput,
  FileText,
  HelpCircle,
  ListChecks,
  Search,
  Send,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import mermaid from 'mermaid';
import { api } from '../api.js';
import { renderMarkdownWithLatex } from '../utils/renderMarkdown.js';

function formatSec(sec = 0) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export default function CourseAiSuitePanel({
  courseMeta,
  activeEpisode,
  activeEpIndex,
  currentSec,
  durationSec,
  hasAutoTimestamp,
  aiConfigured,
  aiModel,
  aiMessages,
  setAiMessages,
  aiInput,
  setAiInput,
  aiImageData,
  setAiImageData,
  aiLoading,
  onAskChat,
  onOpenAiSettings,
  onSaveToNote,
  onJumpTo,
  onCaptureFrameRaw,
  mistakes = [],
  setMistakes,
  subtitles = [],
  onSubtitleUploaded,
  onSegmentsGenerated,
  onNotifyBanner,
  externalTrigger,
}) {
  const [subTab, setSubTab] = useState('chat'); // 'chat' | 'tools' | 'quiz' | 'search'
  const [toolLoading, setToolLoading] = useState('');
  const [toolResult, setToolResult] = useState(null); // { mode, markdown, mermaidCode, model }
  const [mermaidSvg, setMermaidSvg] = useState('');
  const [speaking, setSpeaking] = useState(false);

  // Quiz & Mistakes state (Feature 9)
  const [quizList, setQuizList] = useState([]);
  const [quizAnswers, setQuizAnswers] = useState({});

  // Cross-episode Search state (Feature 12)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResult, setSearchResult] = useState(null);

  const aiEndRef = useRef(null);
  const subInputRef = useRef(null);
  const lastTriggerIdRef = useRef(0);

  // Render Mermaid diagram when mindmap tool produces mermaidCode
  useEffect(() => {
    let alive = true;
    if (!toolResult?.mermaidCode) {
      setMermaidSvg('');
      return () => { alive = false; };
    }
    try {
      mermaid.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'loose' });
      const id = `course-mm-${Date.now()}`;
      mermaid.render(id, toolResult.mermaidCode)
        .then(({ svg }) => {
          if (alive) setMermaidSvg(svg);
        })
        .catch(() => {
          if (alive) setMermaidSvg('');
        });
    } catch {
      setMermaidSvg('');
    }
    return () => { alive = false; };
  }, [toolResult?.mermaidCode]);

  // Stop speech synthesis on unmount
  useEffect(() => {
    return () => {
      try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
    };
  }, []);

  // Handle external quick triggers from player bottom bar ("没听懂" / "识板书")
  useEffect(() => {
    if (!externalTrigger || !externalTrigger.id || externalTrigger.id === lastTriggerIdRef.current) return;
    lastTriggerIdRef.current = externalTrigger.id;
    if (externalTrigger.mode === 'ocr_latex') {
      runTool('ocr_latex', externalTrigger.imageData);
    } else if (externalTrigger.mode === 'reexplain') {
      runTool('reexplain', externalTrigger.imageData);
    }
  }, [externalTrigger]);

  const handleUploadSubtitleFile = async (file) => {
    if (!file) return;
    try {
      const text = await file.text();
      const res = await api.uploadCourseSubtitle(courseMeta.id, {
        ep_index: activeEpIndex,
        raw_text: text,
      });
      onSubtitleUploaded?.(res.subtitle);
      onNotifyBanner?.(`已为 P${activeEpIndex} 导入字幕（${res.subtitle.cue_count} 条时间轴）`);
    } catch (err) {
      onNotifyBanner?.(err.message || '字幕导入失败');
    }
  };

  const runTool = async (mode, overrideImg = '') => {
    if (toolLoading) return;
    setToolLoading(mode);
    if (mode === 'quiz') setSubTab('quiz');
    else if (mode === 'cross_search') setSubTab('search');
    else if (mode === 'reexplain') setSubTab('chat');
    else setSubTab('tools');

    try {
      let img = overrideImg || '';
      if ((mode === 'ocr_latex' || mode === 'reexplain') && !img && onCaptureFrameRaw) {
        img = (await onCaptureFrameRaw()) || '';
      }

      const res = await api.runCourseAiTool(courseMeta.id, {
        mode,
        ep_index: activeEpIndex,
        current_sec: Math.floor(currentSec),
        duration_sec: Math.floor(durationSec),
        image_data: img,
        query: mode === 'cross_search' ? searchQuery : '',
      });

      if (mode === 'quiz') {
        setQuizList(res.questions || []);
        setQuizAnswers({});
        if (!res.questions?.length) onNotifyBanner?.('未生成有效测验题，请先记几条笔记或导入字幕');
      } else if (mode === 'segments') {
        if (res.segments?.length) {
          onSegmentsGenerated?.(res.segments);
          onNotifyBanner?.(`已生成 ${res.segments.length} 个时间轴知识点分段气泡`);
        } else {
          onNotifyBanner?.('未能生成时间轴分段，请先导入字幕或记录笔记');
        }
      } else if (mode === 'reexplain') {
        setAiMessages((prev) => [
          ...prev,
          {
            id: `u-${Date.now()}`,
            role: 'user',
            content: `🤯 「这里没听懂」（P${activeEpIndex} · ${formatSec(currentSec)}）：请结合前 2 分钟讲解和当前画面用大白话重新讲一遍`,
            image_data: img,
          },
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: res.markdown || '已为你重新解释。',
            model: res.model,
          },
        ]);
        setTimeout(() => aiEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      } else if (mode === 'cross_search') {
        setSearchResult(res);
      } else {
        setToolResult(res);
      }
    } catch (err) {
      if (mode === 'reexplain') {
        setAiMessages((prev) => [
          ...prev,
          { id: `e-${Date.now()}`, role: 'assistant', content: err.message, isError: true, needsConfig: Boolean(err.needsConfig) },
        ]);
      } else {
        onNotifyBanner?.(err.message || 'AI 工具调用失败');
      }
    } finally {
      setToolLoading('');
    }
  };

  const handleSelectQuizOption = async (idx, q, optLetter) => {
    if (quizAnswers[idx]) return;
    setQuizAnswers((prev) => ({ ...prev, [idx]: optLetter }));
    const correctLetter = String(q.answer || '').trim().charAt(0).toUpperCase();
    const isCorrect = optLetter === correctLetter;
    if (!isCorrect) {
      try {
        const res = await api.createCourseMistake(courseMeta.id, {
          ep_index: activeEpIndex,
          question: q.question,
          options: q.options || [],
          answer: q.answer,
          user_answer: optLetter,
          explanation: q.explanation || '',
        });
        setMistakes?.((prev) => [res.mistake, ...prev]);
        onNotifyBanner?.('答错题目已自动加入本课「错题本」');
      } catch { /* ignore */ }
    }
  };

  const handleToggleSpeech = (text) => {
    if (!window.speechSynthesis) {
      onNotifyBanner?.('当前环境不支持语音朗读');
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const plain = String(text || '').replace(/[#*`>$[\]()_~|-]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!plain) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(plain.slice(0, 2500));
    utter.lang = 'zh-CN';
    utter.rate = 1.05;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const hasSubForCurrentEp = subtitles.some((s) => s.ep_index === activeEpIndex);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Header + Subtitle Import */}
      <div className="px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
        <div className="min-w-0">
          <div className="font-semibold truncate" style={{ color: 'var(--desk-accent-strong)' }}>✨ 课程 AI 伴学工作台</div>
          <div className="truncate opacity-75 text-[11px]">
            {aiConfigured ? `${aiModel || '已配置'} · ${hasSubForCurrentEp ? `P${activeEpIndex} 已载入字幕` : '可导入 .srt/.vtt 字幕增强 AI'}` : '未配置 AI Key（跨集检索仍可本地使用）'}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <input
            ref={subInputRef}
            type="file"
            accept=".srt,.vtt,.txt"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.[0]) handleUploadSubtitleFile(e.target.files[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => subInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border cursor-pointer text-[11px] hover:opacity-85"
            style={{
              borderColor: hasSubForCurrentEp ? 'var(--desk-accent)' : 'var(--desk-border)',
              backgroundColor: hasSubForCurrentEp ? 'var(--desk-accent-soft)' : 'var(--desk-card)',
              color: hasSubForCurrentEp ? 'var(--desk-accent-strong)' : 'var(--desk-text)',
            }}
            title="导入本集 .srt / .vtt 字幕文件（用于 AI 大纲、思维导图、分段、2分钟回溯和跨集检索）"
          >
            <Upload className="w-3 h-3" />
            <span>{hasSubForCurrentEp ? '更新字幕' : '导入字幕'}</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!aiMessages.length) return;
              if (!window.confirm('确认清空本门课的历史 AI 对话记录？')) return;
              await api.clearCourseAiChat(courseMeta.id);
              setAiMessages([]);
              onNotifyBanner?.('已清空本课 AI 对话历史');
            }}
            className="p-1.5 rounded-lg border cursor-pointer hover:opacity-80"
            style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
            title="清空本课 AI 历史对话"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onOpenAiSettings?.()}
            className="p-1.5 rounded-lg border cursor-pointer"
            style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
            title="AI 接口设置"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Sub-tabs: 对话 | 工具箱 | 测验/错题 | 跨集检索 */}
      <div className="px-2.5 py-1.5 border-b grid grid-cols-4 gap-1 shrink-0 text-[11px]" style={{ borderColor: 'var(--desk-border)' }}>
        {[
          { id: 'chat', label: '对话问答' },
          { id: 'tools', label: '大纲/速览' },
          { id: 'quiz', label: `测验(${mistakes.filter((m) => !m.mastered).length})` },
          { id: 'search', label: '跨集检索' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className="py-1 rounded-lg cursor-pointer font-medium transition"
            style={
              subTab === t.id
                ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }
                : { color: 'var(--desk-muted)' }
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Sub-tab 1: Chat + "Didn't Understand" */}
      {subTab === 'chat' && (
        <>
          <div className="flex-1 overflow-y-auto desk-scrollbar p-3 space-y-3">
            {aiMessages.length === 0 ? (
              <div className="py-6 text-center space-y-2 opacity-80 px-2">
                <div>边看课边问 AI 助教！</div>
                <div className="text-[11px] leading-relaxed">
                  可点击底部「🤯 没听懂」打包前 2 分钟字幕与当前画面重讲，或点击「📐 识板书」直接提取屏幕公式转 LaTeX。
                </div>
              </div>
            ) : (
              aiMessages.map((msg) => (
                <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {msg.role === 'user' ? (
                    <div className="max-w-[88%] px-3 py-2 rounded-2xl rounded-br-sm space-y-1.5" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                      {msg.image_data && <img src={msg.image_data} alt="课程截帧" className="max-h-32 rounded-lg bg-black" />}
                      <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
                    </div>
                  ) : (
                    <div className="max-w-[95%] px-3 py-2.5 rounded-2xl rounded-bl-sm border space-y-2" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                      <div
                        className="md-preview text-xs"
                        dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(msg.content || '').html }}
                      />
                      {!msg.isError && (
                        <div className="flex justify-end gap-1.5 pt-1 border-t" style={{ borderColor: 'var(--desk-border)' }}>
                          <button
                            type="button"
                            onClick={() => onSaveToNote?.(msg.content, '#AI助教')}
                            className="px-2 py-0.5 rounded-lg cursor-pointer"
                            style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                          >
                            存入课程笔记
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
            {(aiLoading || toolLoading === 'reexplain') && <div className="opacity-70 px-2">AI 助教正在思考解答...</div>}
            <div ref={aiEndRef} />
          </div>

          <div className="p-2.5 border-t space-y-2 shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
            {aiImageData && (
              <div className="p-2 rounded-xl border flex items-center justify-between gap-2" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <div className="flex items-center gap-2 min-w-0">
                  <img src={aiImageData} alt="截帧" className="h-10 w-16 object-cover rounded bg-black" />
                  <span className="truncate font-medium" style={{ color: 'var(--desk-accent-strong)' }}>已附带当前视频截帧</span>
                </div>
                <button type="button" onClick={() => setAiImageData('')} className="cursor-pointer opacity-60"><X className="w-3.5 h-3.5" /></button>
              </div>
            )}
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                disabled={Boolean(toolLoading) || aiLoading}
                onClick={() => runTool('reexplain')}
                className="px-2 py-0.5 rounded-full border cursor-pointer hover:opacity-85 disabled:opacity-45 font-medium"
                style={{ borderColor: 'var(--desk-accent)', backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
              >
                🤯 这里没听懂
              </button>
              <button
                type="button"
                disabled={Boolean(toolLoading) || aiLoading}
                onClick={() => runTool('ocr_latex')}
                className="px-2 py-0.5 rounded-full border cursor-pointer hover:opacity-85 disabled:opacity-45"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
              >
                📐 识板书转 LaTeX
              </button>
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => onAskChat?.('请结合我记下的笔记总结本节课的 3 个核心要点')}
                className="px-2 py-0.5 rounded-full border cursor-pointer hover:opacity-85 disabled:opacity-45"
                style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
              >
                总结本节要点
              </button>
            </div>
            <div className="flex items-end gap-1.5">
              <textarea
                rows={2}
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    onAskChat?.();
                  }
                }}
                placeholder="向课程 AI 助教提问（Enter 发送）..."
                className="flex-1 px-2.5 py-1.5 rounded-xl border outline-none resize-none"
                style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
              />
              <button
                type="button"
                disabled={aiLoading || (!aiInput.trim() && !aiImageData)}
                onClick={() => onAskChat?.()}
                className="px-3 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-45"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Sub-tab 2: AI Tools (Mindmap #7, OCR LaTeX #8, Segments #10, 3-Min Study Guide #13) */}
      {subTab === 'tools' && (
        <div className="flex-1 overflow-y-auto desk-scrollbar p-3 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {[
              { mode: 'mindmap', label: '章节大纲 & 思维导图', desc: '提炼本集结构与 Mermaid 导图', icon: Brain },
              { mode: 'ocr_latex', label: '板书/PPT 转 LaTeX', desc: '截帧识别公式与代码源码', icon: FileText },
              { mode: 'segments', label: '生成时间轴分段气泡', desc: '自动标记进度条知识点气泡', icon: Sparkles },
              { mode: 'study_guide', label: '3 分钟考前速览讲稿', desc: '整理整课笔记 + 语音复盘', icon: BookOpen },
            ].map((item) => {
              const Icon = item.icon;
              const busy = toolLoading === item.mode;
              return (
                <button
                  key={item.mode}
                  type="button"
                  disabled={Boolean(toolLoading)}
                  onClick={() => runTool(item.mode)}
                  className="p-2.5 rounded-xl border text-left space-y-1 cursor-pointer hover:opacity-90 disabled:opacity-50"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                >
                  <div className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{busy ? '生成中...' : item.label}</span>
                  </div>
                  <div className="text-[10px] leading-snug" style={{ color: 'var(--desk-muted)' }}>{item.desc}</div>
                </button>
              );
            })}
          </div>

          {toolLoading && (
            <div className="p-4 rounded-xl border text-center opacity-80" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
              正在调用 AI 引擎生成，请稍候...
            </div>
          )}

          {toolResult && !toolLoading && (
            <div className="rounded-xl border p-3 space-y-2.5" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
              <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 border-b" style={{ borderColor: 'var(--desk-border)' }}>
                <span className="font-semibold" style={{ color: 'var(--desk-accent-strong)' }}>
                  {toolResult.mode === 'mindmap' ? '🧠 章节大纲与思维导图' : toolResult.mode === 'ocr_latex' ? '📐 板书公式 / 代码识别' : '⚡ 3 分钟考前速览讲稿'}
                </span>
                <div className="flex items-center gap-1">
                  {toolResult.mode === 'study_guide' && (
                    <button
                      type="button"
                      onClick={() => handleToggleSpeech(toolResult.markdown)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border cursor-pointer text-[11px]"
                      style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                      title="语音朗读复盘讲稿"
                    >
                      {speaking ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                      <span>{speaking ? '停止朗读' : '语音复盘'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(toolResult.markdown || '');
                      onNotifyBanner?.('已复制 Markdown / LaTeX 源码');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border cursor-pointer text-[11px]"
                    style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                  >
                    <ClipboardCopy className="w-3 h-3" /> 复制
                  </button>
                  <button
                    type="button"
                    onClick={() => onSaveToNote?.(toolResult.markdown, toolResult.mode === 'ocr_latex' ? '#公式' : '#重点')}
                    className="px-2 py-0.5 rounded-lg cursor-pointer text-[11px]"
                    style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                  >
                    存入笔记
                  </button>
                </div>
              </div>

              {mermaidSvg && (
                <div
                  className="p-2 rounded-lg bg-white overflow-x-auto border"
                  style={{ borderColor: 'var(--desk-border)' }}
                  dangerouslySetInnerHTML={{ __html: mermaidSvg }}
                />
              )}

              <div
                className="md-preview text-xs leading-relaxed"
                dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(toolResult.markdown || '').html }}
              />
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 3: Active Recall Quiz + Mistakes Book (#9) */}
      {subTab === 'quiz' && (
        <div className="flex-1 overflow-y-auto desk-scrollbar p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">随堂主动回忆测验（P{activeEpIndex}）</span>
            <button
              type="button"
              disabled={Boolean(toolLoading)}
              onClick={() => runTool('quiz')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-medium cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span>{toolLoading === 'quiz' ? '出题中...' : 'AI 出 3 道随堂题'}</span>
            </button>
          </div>

          {quizList.length > 0 && (
            <div className="space-y-2.5">
              {quizList.map((q, idx) => {
                const picked = quizAnswers[idx];
                const correctLetter = String(q.answer || '').trim().charAt(0).toUpperCase();
                return (
                  <div key={idx} className="p-2.5 rounded-xl border space-y-2" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                    <div
                      className="font-medium md-preview text-xs"
                      dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(`**Q${idx + 1}.** ${q.question || ''}`).html }}
                    />
                    <div className="space-y-1">
                      {(q.options || []).map((opt, oi) => {
                        const letter = String.fromCharCode(65 + oi);
                        const isPicked = picked === letter;
                        const isRight = letter === correctLetter;
                        let bg = 'var(--desk-card)';
                        let bd = 'var(--desk-border)';
                        if (picked) {
                          if (isRight) { bg = '#e7f4e4'; bd = '#4b7339'; }
                          else if (isPicked) { bg = '#fdecec'; bd = '#c55b5b'; }
                        }
                        return (
                          <button
                            key={oi}
                            type="button"
                            disabled={Boolean(picked)}
                            onClick={() => handleSelectQuizOption(idx, q, letter)}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg border cursor-pointer disabled:cursor-default transition"
                            style={{ backgroundColor: bg, borderColor: bd }}
                          >
                            <span dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(opt).html }} />
                          </button>
                        );
                      })}
                    </div>
                    {picked && (
                      <div className="text-[11px] pt-1 border-t space-y-1" style={{ borderColor: 'var(--desk-border)' }}>
                        <div className="font-semibold" style={{ color: picked === correctLetter ? '#3d6b2e' : '#b84242' }}>
                          {picked === correctLetter ? '✅ 回答正确！' : `❌ 正确答案：${correctLetter}（已自动收录至错题本）`}
                        </div>
                        {q.explanation && (
                          <div className="opacity-85 md-preview" dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(q.explanation).html }} />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Mistakes Book */}
          <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--desk-border)' }}>
            <div className="font-semibold flex items-center justify-between">
              <span>📕 本课错题本（{mistakes.length} 题）</span>
              <span className="text-[10px] font-normal" style={{ color: 'var(--desk-muted)' }}>
                待攻克 {mistakes.filter((m) => !m.mastered).length}
              </span>
            </div>
            {mistakes.length === 0 ? (
              <div className="py-6 text-center opacity-65">暂无错题，点击上方「AI 出 3 道随堂题」检验掌握程度</div>
            ) : (
              mistakes.map((m) => (
                <div
                  key={m.id}
                  className="p-2.5 rounded-xl border space-y-1.5"
                  style={{
                    backgroundColor: 'var(--desk-card-soft)',
                    borderColor: 'var(--desk-border)',
                    opacity: m.mastered ? 0.6 : 1,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-1.5 py-0.5 rounded font-mono text-[10px]" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                      P{m.ep_index} · 正解 {m.answer}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await api.updateCourseMistake(m.id, { mastered: !m.mastered });
                          setMistakes?.((prev) => prev.map((x) => (x.id === m.id ? res.mistake : x)));
                        }}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] cursor-pointer"
                        style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{m.mastered ? '已掌握' : '标已掌握'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteCourseMistake(m.id);
                          setMistakes?.((prev) => prev.filter((x) => x.id !== m.id));
                        }}
                        className="p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="md-preview text-xs" dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(m.question).html }} />
                  {m.explanation && (
                    <div className="text-[11px] opacity-80 md-preview" dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(`解析：${m.explanation}`).html }} />
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 4: Cross-Episode Knowledge Search & Jump (#12) */}
      {subTab === 'search' && (
        <div className="flex-1 overflow-y-auto desk-scrollbar p-3 space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (searchQuery.trim()) runTool('cross_search');
            }}
            className="flex items-center gap-1.5"
          >
            <div className="flex-1 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
              <Search className="w-3.5 h-3.5 shrink-0 opacity-60" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="问：哪一集讲了特征值 / 反向传播？"
                className="flex-1 bg-transparent outline-none min-w-0"
              />
            </div>
            <button
              type="submit"
              disabled={!searchQuery.trim() || Boolean(toolLoading)}
              className="px-3 py-1.5 rounded-xl font-semibold cursor-pointer disabled:opacity-45 shrink-0"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              {toolLoading === 'cross_search' ? '检索中...' : '跨集搜'}
            </button>
          </form>

          {!searchResult && !toolLoading && (
            <div className="py-8 text-center opacity-70 space-y-1">
              <div>在整门课的所有字幕、笔记、分段与目录中跨集检索</div>
              <div className="text-[11px]">支持一键点击定位卡片直跳对应集数与秒数</div>
            </div>
          )}

          {searchResult && (
            <div className="space-y-2.5">
              {searchResult.markdown && (
                <div className="p-2.5 rounded-xl border md-preview text-xs" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                  dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(searchResult.markdown).html }}
                />
              )}
              {searchResult.citations?.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold" style={{ color: 'var(--desk-muted)' }}>
                    📍 点击定位卡片直接跳集跳秒（{searchResult.citations.length} 处）
                  </div>
                  {searchResult.citations.map((c, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => onJumpTo?.(c.ep_index, c.timestamp_sec, c.timestamp_label)}
                      className="w-full text-left p-2 rounded-xl border cursor-pointer hover:opacity-90 space-y-1"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-1.5 py-0.5 rounded font-mono font-semibold text-[11px]" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                          ▶ P{c.ep_index} · {c.timestamp_label}
                        </span>
                        <span className="text-[10px] opacity-65">{c.source}</span>
                      </div>
                      <div className="text-[11px] line-clamp-2 opacity-85">{c.snippet}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
