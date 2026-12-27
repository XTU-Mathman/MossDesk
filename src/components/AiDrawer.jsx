import React, { useEffect, useRef, useState } from 'react';
import { X, Sparkles, Send, Plus, Settings, Square, Wrench, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { MODULE_MAP } from '../constants.js';
import { streamAiSse } from '../utils/aiStream.js';
import { renderMarkdownWithLatex } from '../utils/renderMarkdown.js';

const TOOL_LABELS = {
  search_knowledge: '混合语义检索知识库',
  list_tasks: '查询任务清单',
  create_task: '创建待办任务',
  create_note: '写入知识库笔记',
  get_today_timeline: '读取今日时间轴',
  get_focus_stats: '统计近 7 天专注',
  list_due_mistakes: '读取待复习错题',
  fallback_chat: '回退流式对话',
};

export default function AiDrawer({
  open,
  initialMode,
  aiConfigured,
  aiModel,
  tasksCount,
  filesCount,
  today,
  onClose,
  onOpenSettings,
  onChat,
  onBreakdown,
  onImportTasks,
  onDataChanged,
}) {
  const [messages, setMessages] = useState([
    {
      role: 'ai',
      text: '你好！已升级为 **统一流式输出 + Agent 工具调用**。你可以切换下方「流式对话 / Agent 工具」模式，让我检索知识库、查看专注统计/错题、或直接帮你创建任务与笔记。',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [chatMode, setChatMode] = useState('agent'); // 'agent' | 'chat'
  const [sources, setSources] = useState({ tasks: true, notes: true, files: true });
  const endRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => {
    if (open && initialMode === 'breakdown') {
      setInput('请结合我当前的学习与语言目标，拆解今天最该做的 3 个任务');
    }
  }, [open, initialMode]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  useEffect(() => () => { abortRef.current?.abort(); }, []);

  if (!open) return null;

  const stopStreaming = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
  };

  const sendMessage = async (textToSend, isBreakdown = false) => {
    const q = (textToSend ?? input).trim();
    if (!q || loading) return;
    setInput('');

    const nextHistory = [...messages, { role: 'user', text: q }];
    setMessages(nextHistory);
    setLoading(true);

    if (isBreakdown) {
      try {
        const res = await onBreakdown(q, today);
        const list = res.tasks || [];
        const lines = list.map((t, i) => `${i + 1}. [${t.priority} · ${MODULE_MAP[t.module]?.name || t.module}] ${t.title}`).join('\n');
        setMessages((prev) => [
          ...prev,
          { role: 'ai', text: `已为你拆解出 ${list.length} 条可执行任务：\n\n${lines}`, suggestedTasks: list },
        ]);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          { role: 'ai', text: err.message || 'AI 请求失败', needsConfig: Boolean(err.needsConfig) },
        ]);
      } finally {
        setLoading(false);
      }
      return;
    }

    // Unified SSE streaming for 'agent' and 'chat' modes (#6.3 / #6.4)
    const aiMsgIndex = nextHistory.length;
    setMessages((prev) => [...prev, { role: 'ai', text: '', tools: [], streaming: true }]);
    const ac = new AbortController();
    abortRef.current = ac;
    let mutatedAny = false;

    try {
      await streamAiSse(
        '/api/ai/stream',
        {
          mode: chatMode,
          prompt: q,
          history: nextHistory.slice(-8),
          sources,
        },
        {
          signal: ac.signal,
          onEvent: (event, data) => {
            if (event === 'meta') {
              if (data?.needsConfig) {
                setMessages((prev) => prev.map((m, i) => (i === aiMsgIndex ? { ...m, needsConfig: true } : m)));
              }
            } else if (event === 'token') {
              const delta = data?.delta || '';
              if (!delta) return;
              setMessages((prev) => prev.map((m, i) => (i === aiMsgIndex ? { ...m, text: (m.text || '') + delta } : m)));
            } else if (event === 'tool') {
              setMessages((prev) => prev.map((m, i) => {
                if (i !== aiMsgIndex) return m;
                const list = [...(m.tools || [])];
                const idx = list.findIndex((t) => t.id === data.id);
                if (idx >= 0) list[idx] = { ...list[idx], ...data };
                else list.push(data);
                return { ...m, tools: list };
              }));
              if (data?.mutating && data?.status === 'done') mutatedAny = true;
            } else if (event === 'error') {
              setMessages((prev) => prev.map((m, i) => (
                i === aiMsgIndex
                  ? { ...m, text: (m.text ? `${m.text}\n\n` : '') + `⚠️ ${data?.error || '流式生成失败'}`, streaming: false }
                  : m
              )));
            } else if (event === 'done') {
              if (data?.mutated) mutatedAny = true;
              setMessages((prev) => prev.map((m, i) => (i === aiMsgIndex ? { ...m, streaming: false } : m)));
            }
          },
        },
      );
      if (mutatedAny) onDataChanged?.();
    } catch (err) {
      if (err?.name === 'AbortError') {
        setMessages((prev) => prev.map((m, i) => (
          i === aiMsgIndex ? { ...m, text: m.text || '（已停止生成）', streaming: false } : m
        )));
      } else if (typeof onChat === 'function' && chatMode === 'chat') {
        try {
          const res = await onChat(q, nextHistory, sources);
          setMessages((prev) => prev.map((m, i) => (i === aiMsgIndex ? { ...m, text: res.reply, streaming: false } : m)));
        } catch (fallbackErr) {
          setMessages((prev) => prev.map((m, i) => (
            i === aiMsgIndex ? { ...m, text: fallbackErr.message || 'AI 请求失败', needsConfig: Boolean(fallbackErr.needsConfig), streaming: false } : m
          )));
        }
      } else {
        setMessages((prev) => prev.map((m, i) => (
          i === aiMsgIndex ? { ...m, text: err.message || 'AI 请求失败', needsConfig: Boolean(err.needsConfig), streaming: false } : m
        )));
      }
    } finally {
      abortRef.current = null;
      setLoading(false);
      setMessages((prev) => prev.map((m, i) => (i === aiMsgIndex ? { ...m, streaming: false } : m)));
    }
  };

  const handleImport = async (msgIndex, tasks) => {
    await onImportTasks(tasks);
    setMessages((prev) =>
      prev.map((m, idx) => (idx === msgIndex ? { ...m, imported: true } : m)),
    );
  };

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px]" onClick={onClose} />
      <aside
        className="fixed top-0 right-0 bottom-0 w-full sm:w-[440px] z-50 border-l flex flex-col shadow-2xl"
        style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between shrink-0"
          style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
            >
              <Sparkles className="w-4 h-4" />
            </span>
            <div>
              <div className="text-sm font-semibold">MossDesk AI 助理</div>
              <div className="text-xs" style={{ color: 'var(--desk-muted)' }}>
                {aiConfigured ? `流式模型：${aiModel}` : '尚未配置 API Key'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenSettings}
              className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
              title="配置 AI 接口"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mounted Context + Mode Toggle */}
        <div
          className="px-4 py-2 border-b flex flex-wrap items-center justify-between gap-1.5 shrink-0"
          style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
        >
          <div className="flex items-center gap-1.5">
            <span className="px-2 py-0.5 rounded-full text-[11px]" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
              {tasksCount} 任务 · {filesCount} 资料
            </span>
          </div>
          <div className="flex items-center gap-1 p-0.5 rounded-lg border" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
            {[
              { id: 'agent', label: 'Agent 工具' },
              { id: 'chat', label: '流式对话' },
            ].map((md) => (
              <button
                key={md.id}
                type="button"
                onClick={() => setChatMode(md.id)}
                className="px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition"
                style={
                  chatMode === md.id
                    ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                    : { color: 'var(--desk-muted)' }
                }
              >
                {md.label}
              </button>
            ))}
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto desk-scrollbar p-4 space-y-3 text-xs">
          {messages.map((m, idx) => (
            <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[92%] px-3 py-2.5 rounded-2xl space-y-2 leading-relaxed ${
                  m.role === 'user' ? 'rounded-br-sm whitespace-pre-line' : 'rounded-bl-sm border'
                }`}
                style={
                  m.role === 'user'
                    ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                    : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }
                }
              >
                {m.tools && m.tools.length > 0 && (
                  <div className="space-y-1">
                    {m.tools.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px]"
                        style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                      >
                        {t.status === 'running' ? (
                          <Loader2 className="w-3 h-3 animate-spin shrink-0" style={{ color: 'var(--desk-accent-strong)' }} />
                        ) : t.status === 'error' ? (
                          <AlertCircle className="w-3 h-3 shrink-0" style={{ color: 'var(--desk-danger-text)' }} />
                        ) : (
                          <CheckCircle2 className="w-3 h-3 shrink-0" style={{ color: 'var(--desk-green-text)' }} />
                        )}
                        <Wrench className="w-3 h-3 shrink-0 opacity-60" />
                        <span className="font-semibold shrink-0">{TOOL_LABELS[t.name] || t.name}</span>
                        {t.summary && <span className="truncate opacity-75">· {t.summary}</span>}
                      </div>
                    ))}
                  </div>
                )}

                {m.role === 'user' ? (
                  <div>{m.text}</div>
                ) : (
                  <div
                    className="md-preview prose prose-xs max-w-none leading-relaxed"
                    dangerouslySetInnerHTML={{
                      __html: m.text
                        ? renderMarkdownWithLatex(m.text).html
                        : (m.streaming ? '<span style="opacity:.6">正在思考与调度工具...</span>' : ''),
                    }}
                  />
                )}

                {m.streaming && m.text && (
                  <span className="inline-block w-1.5 h-3.5 rounded-sm align-middle animate-pulse" style={{ backgroundColor: 'var(--desk-accent)' }} />
                )}

                {m.needsConfig && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium cursor-pointer"
                    style={{ backgroundColor: 'var(--desk-amber-bg)', color: 'var(--desk-amber-text)' }}
                  >
                    <Settings className="w-3.5 h-3.5" /> 打开 AI 配置
                  </button>
                )}

                {m.suggestedTasks && m.suggestedTasks.length > 0 && (
                  <button
                    type="button"
                    disabled={m.imported}
                    onClick={() => handleImport(idx, m.suggestedTasks)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium cursor-pointer disabled:opacity-55"
                    style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{m.imported ? '已全部写入今日焦点 ✓' : '一键加入今日焦点'}</span>
                  </button>
                )}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>

        {/* Context Toggles + Prompt Chips & Input */}
        <div className="p-3 border-t space-y-2 shrink-0" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}>
          <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
            <span style={{ color: 'var(--desk-muted)' }}>上下文引用：</span>
            {[
              { k: 'tasks', label: '任务与目标' },
              { k: 'notes', label: '知识库笔记' },
              { k: 'files', label: '资料库文件' },
            ].map((src) => (
              <button
                key={src.k}
                type="button"
                onClick={() => setSources((s) => ({ ...s, [src.k]: !s[src.k] }))}
                className="px-2 py-0.5 rounded-lg border cursor-pointer transition font-medium"
                style={
                  sources[src.k]
                    ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }
                    : { backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }
                }
              >
                {sources[src.k] ? '✓ ' : ''}{src.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => sendMessage('结合我本周的学习与语言方向目标，拆解今天最该做的 3 个可执行任务', true)}
              className="px-2.5 py-1 rounded-full border text-[11px] cursor-pointer hover:opacity-80"
              style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            >
              ✨ 拆解今日任务
            </button>
            <button
              type="button"
              onClick={() => sendMessage('请调用工具查看我近 7 天专注统计和今天的时间轴，并给出改进建议', false)}
              className="px-2.5 py-1 rounded-full border text-[11px] cursor-pointer hover:opacity-80"
              style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            >
              📊 分析专注与课表
            </button>
            <button
              type="button"
              onClick={() => sendMessage('查一下我到期需要复习的错题，帮我排出复习优先级', false)}
              className="px-2.5 py-1 rounded-full border text-[11px] cursor-pointer hover:opacity-80"
              style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            >
              🧠 排查到期错题
            </button>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
              placeholder={chatMode === 'agent' ? '输入指令（可调用工具检索/建任务/写笔记）...' : '输入问题，实时流式回复...'}
              className="flex-1 px-3 py-2 rounded-xl border text-xs outline-none"
              style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            />
            {loading ? (
              <button
                type="button"
                onClick={stopStreaming}
                className="w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer shrink-0"
                style={{ backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)' }}
                title="停止生成"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => sendMessage()}
                disabled={!input.trim()}
                className="w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer disabled:opacity-45 shrink-0"
                style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                title="发送"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
