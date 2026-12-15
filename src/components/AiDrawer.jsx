import React, { useEffect, useRef, useState } from 'react';
import { X, Sparkles, Send, Plus, Settings } from 'lucide-react';
import { MODULE_MAP } from '../constants.js';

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
}) {
  const [messages, setMessages] = useState([
    {
      role: 'ai',
      text: '你好！我会实时读取你本地工作台的任务、方向目标、阅读进度和资料库文件摘要。你可以直接提问，或让我帮你把目标拆成今天可执行的子任务。',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sources, setSources] = useState({ tasks: true, notes: true, files: true });
  const endRef = useRef(null);

  useEffect(() => {
    if (open && initialMode === 'breakdown') {
      setInput('请结合我当前的学习与语言目标，拆解今天最该做的 3 个任务');
    }
  }, [open, initialMode]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  if (!open) return null;

  const sendMessage = async (textToSend, isBreakdown = false) => {
    const q = (textToSend ?? input).trim();
    if (!q || loading) return;
    setInput('');

    const nextHistory = [...messages, { role: 'user', text: q }];
    setMessages(nextHistory);
    setLoading(true);
    try {
      if (isBreakdown) {
        const res = await onBreakdown(q, today);
        const list = res.tasks || [];
        const lines = list.map((t, i) => `${i + 1}. [${t.priority} · ${MODULE_MAP[t.module]?.name || t.module}] ${t.title}`).join('\n');
        setMessages((prev) => [
          ...prev,
          { role: 'ai', text: `已为你拆解出 ${list.length} 条可执行任务：\n\n${lines}`, suggestedTasks: list },
        ]);
      } else {
        const res = await onChat(q, nextHistory, sources);
        setMessages((prev) => [...prev, { role: 'ai', text: res.reply }]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'ai', text: err.message || 'AI 请求失败', needsConfig: Boolean(err.needsConfig) },
      ]);
    } finally {
      setLoading(false);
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
        className="fixed top-0 right-0 bottom-0 w-full sm:w-[420px] z-50 border-l flex flex-col shadow-2xl"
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
                {aiConfigured ? `当前模型：${aiModel}` : '尚未配置 API Key'}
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

        {/* Mounted Context */}
        <div
          className="px-4 py-2 border-b flex flex-wrap items-center gap-1.5 shrink-0"
          style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
        >
          <span className="px-2 py-0.5 rounded-full text-xs" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
            实时上下文：{tasksCount} 条任务
          </span>
          <span className="px-2 py-0.5 rounded-full text-xs" style={{ backgroundColor: 'var(--desk-neutral-bg)', color: 'var(--desk-muted)' }}>
            {filesCount} 份本地资料
          </span>
          {!aiConfigured && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="ml-auto text-xs font-medium underline cursor-pointer"
              style={{ color: 'var(--desk-amber-text)' }}
            >
              去配置 API Key →
            </button>
          )}
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto desk-scrollbar p-4 space-y-3 text-xs">
          {messages.map((m, idx) => (
            <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[90%] px-3 py-2.5 rounded-2xl space-y-2 leading-relaxed whitespace-pre-line ${
                  m.role === 'user' ? 'rounded-br-sm' : 'rounded-bl-sm border'
                }`}
                style={
                  m.role === 'user'
                    ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                    : { backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }
                }
              >
                <div>{m.text}</div>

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
          {loading && (
            <div className="text-xs px-2" style={{ color: 'var(--desk-muted)' }}>AI 正在结合你的本地数据思考中...</div>
          )}
          <div ref={endRef} />
        </div>

        {/* #25 Multi-Source RAG Context Toggles + Prompt Chips & Input */}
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
              className="px-2.5 py-1 rounded-full border text-xs cursor-pointer hover:opacity-80"
              style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            >
              ✨ AI 拆解今日任务
            </button>
            <button
              type="button"
              onClick={() => sendMessage('请结合我本周任务完成情况，分析最需要优先解决的瓶颈是什么？', false)}
              className="px-2.5 py-1 rounded-full border text-xs cursor-pointer hover:opacity-80"
              style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            >
              分析本周卡点
            </button>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
              placeholder="输入问题，例如：帮我规划明天的学习与工作安排..."
              className="flex-1 px-3 py-2 rounded-xl border text-xs outline-none"
              style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            />
            <button
              type="button"
              onClick={() => sendMessage()}
              disabled={loading || !input.trim()}
              className="px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
