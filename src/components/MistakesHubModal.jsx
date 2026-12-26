import React, { useEffect, useState } from 'react';
import { Brain, CheckCircle2, Loader2, Plus, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import { api } from '../api.js';
import { renderMarkdownWithLatex } from '../utils/renderMarkdown.js';

export default function MistakesHubModal({ open, onClose, onNotify }) {
  const [data, setData] = useState({ items: [], stats: {}, weakTags: [], subjects: [] });
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('all'); // 'all' | 'due' | 'active' | 'mastered'
  const [subject, setSubject] = useState('全部');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ subject: '数学', tags: '', question: '', user_answer: '', correct_answer: '', explanation: '' });
  const [expandedId, setExpandedId] = useState(null);
  const [aiBusyId, setAiBusyId] = useState(null);
  const [syncing, setSyncing] = useState(false);

  const loadData = async (nextFilter = filter, nextSubject = subject) => {
    setLoading(true);
    try {
      const res = await api.getMistakes({ filter: nextFilter, subject: nextSubject });
      setData(res);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    loadData(filter, subject);
  }, [open, filter, subject]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await api.syncMistakes();
      await loadData();
      onNotify?.(`✅ 已同步 ${res.totalImported} 条错题（课程 ${res.importedCourses} + 英语易错词 ${res.importedEnglish}）`);
    } catch (err) {
      onNotify?.(err.message || '同步失败');
    } finally {
      setSyncing(false);
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!form.question.trim()) return;
    try {
      await api.createMistake(form);
      setForm({ subject: form.subject, tags: '', question: '', user_answer: '', correct_answer: '', explanation: '' });
      setShowAdd(false);
      await loadData();
      onNotify?.('🧠 已加入智能错题本');
    } catch (err) {
      onNotify?.(err.message || '添加失败');
    }
  };

  const handleReview = async (id, rating) => {
    try {
      await api.reviewMistake(id, rating);
      await loadData();
      onNotify?.(rating >= 3 ? '已安排更长间隔复习' : '已重置为近期强化复习');
    } catch (err) {
      onNotify?.(err.message || '打卡失败');
    }
  };

  const handleAiVariation = async (id) => {
    setAiBusyId(id);
    setExpandedId(id);
    try {
      await api.generateMistakeVariation(id);
      await loadData();
      onNotify?.('✨ 已生成薄弱点剖析与变式练习');
    } catch (err) {
      onNotify?.(err.message || '生成失败');
    } finally {
      setAiBusyId(null);
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.deleteMistake(id);
      await loadData();
      onNotify?.('已移入 30 天回收站');
    } catch (err) {
      if (!err.isCancelled) onNotify?.(err.message || '删除失败');
    }
  };

  const stats = data.stats || {};
  const unsyncedTotal = (stats.unsyncedCourses || 0) + (stats.unsyncedEnglish || 0);

  return (
    <div
      className="fixed inset-0 z-[72] bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div
        className="w-full max-w-5xl max-h-[88vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl flex items-center justify-center" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold">AI 错题本与薄弱点复盘中心</h2>
              <p className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>
                汇总课程错题、英语高频易错词与手动错题 · SM-2 间隔重复 + AI 同类变式题
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={syncing}
              onClick={handleSync}
              className="px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
              style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              同步错题{unsyncedTotal > 0 ? ` (${unsyncedTotal})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              录入错题
            </button>
            <button type="button" onClick={onClose} className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* KPI + Filter Bar */}
        <div className="px-5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}>
          <div className="flex items-center gap-3 font-semibold">
            <span>总计 {stats.total || 0}</span>
            <span className="text-amber-600">今日待练 {stats.dueToday || 0}</span>
            <span className="text-emerald-600">已掌握 {stats.mastered || 0}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: '全部' },
              { id: 'due', label: '今日待复习' },
              { id: 'active', label: '未掌握' },
              { id: 'mastered', label: '已掌握' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className="px-2.5 py-1 rounded-lg font-medium cursor-pointer"
                style={filter === f.id ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { color: 'var(--desk-muted)' }}
              >
                {f.label}
              </button>
            ))}
            {(data.subjects || []).length > 0 && (
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="px-2 py-1 rounded-lg border text-xs bg-transparent ml-1"
                style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
              >
                <option value="全部">全部学科</option>
                {data.subjects.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto doc-scrollbar p-5 space-y-4">
          {/* Weak tags */}
          {(data.weakTags || []).length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold mr-1" style={{ color: 'var(--desk-muted)' }}>薄弱点雷达：</span>
              {data.weakTags.map((wt) => (
                <span key={wt.tag} className="text-[11px] px-2.5 py-0.5 rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-600 font-medium">
                  {wt.tag} · 权重 {wt.score}
                </span>
              ))}
            </div>
          )}

          {showAdd && (
            <form onSubmit={handleAdd} className="rounded-2xl border p-4 space-y-2.5" style={{ borderColor: 'var(--desk-accent)', backgroundColor: 'var(--desk-rail)' }}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="学科（如 数学/物理/英语）" className="px-3 py-1.5 rounded-xl border text-xs bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                <input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="知识点标签（逗号分隔）" className="px-3 py-1.5 rounded-xl border text-xs bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
              </div>
              <textarea required rows={2} value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} placeholder="错题题干（支持 LaTeX 公式）*" className="w-full px-3 py-1.5 rounded-xl border text-xs bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input value={form.user_answer} onChange={(e) => setForm({ ...form, user_answer: e.target.value })} placeholder="我的错误作答（可选）" className="px-3 py-1.5 rounded-xl border text-xs bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
                <input value={form.correct_answer} onChange={(e) => setForm({ ...form, correct_answer: e.target.value })} placeholder="正确答案" className="px-3 py-1.5 rounded-xl border text-xs bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
              </div>
              <textarea rows={2} value={form.explanation} onChange={(e) => setForm({ ...form, explanation: e.target.value })} placeholder="解题思路与复盘备注（可选）" className="w-full px-3 py-1.5 rounded-xl border text-xs bg-transparent" style={{ borderColor: 'var(--desk-border)' }} />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-1.5 rounded-xl border text-xs cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>取消</button>
                <button type="submit" className="px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>保存错题</button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--desk-muted)' }} /></div>
          ) : data.items.length === 0 ? (
            <div className="py-16 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>
              当前筛选下暂无错题。点击右上角「同步错题」一键导入课程/英语错题，或手动录入新错题。
            </div>
          ) : (
            <div className="space-y-3">
              {data.items.map((m) => {
                const isOpen = expandedId === m.id;
                return (
                  <div key={m.id} className="rounded-2xl border p-4 space-y-2.5" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                            {m.subject}
                          </span>
                          {m.mastered === 1 && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 inline-flex items-center gap-0.5">
                              <CheckCircle2 className="w-3 h-3" /> 已掌握
                            </span>
                          )}
                          {m.next_review_date && !m.mastered && (
                            <span className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>下次复习：{m.next_review_date}</span>
                          )}
                        </div>
                        <div className="text-xs font-semibold whitespace-pre-wrap">{m.question}</div>
                      </div>
                      <button type="button" onClick={() => handleDelete(m.id)} className="w-7 h-7 rounded-lg border flex items-center justify-center text-rose-500 shrink-0 cursor-pointer hover:bg-rose-500/10" style={{ borderColor: 'var(--desk-border)' }}>
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={() => setExpandedId(isOpen ? null : m.id)} className="px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
                        {isOpen ? '收起解析' : '查看答案与解析'}
                      </button>
                      <button type="button" disabled={aiBusyId === m.id} onClick={() => handleAiVariation(m.id)} className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                        {aiBusyId === m.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                        AI 变式题
                      </button>

                      <div className="flex items-center gap-1 ml-auto">
                        {[
                          { r: 1, label: '重来', cls: 'text-rose-600' },
                          { r: 2, label: '模糊', cls: 'text-amber-600' },
                          { r: 3, label: '掌握', cls: 'text-sky-600' },
                          { r: 4, label: '秒懂', cls: 'text-emerald-600' },
                        ].map((g) => (
                          <button key={g.r} type="button" onClick={() => handleReview(m.id, g.r)} className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold cursor-pointer ${g.cls}`} style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
                            {g.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {isOpen && (
                      <div className="rounded-xl border p-3 space-y-2 text-xs" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
                        {m.user_answer && <div><span className="font-bold text-rose-500">误答：</span>{m.user_answer}</div>}
                        {m.correct_answer && <div><span className="font-bold text-emerald-600">正解：</span>{m.correct_answer}</div>}
                        {m.explanation && <div className="whitespace-pre-wrap" style={{ color: 'var(--desk-muted)' }}>{m.explanation}</div>}
                        {m.ai_variation && (
                          <div className="pt-2 border-t prose prose-xs max-w-none" style={{ borderColor: 'var(--desk-border)' }} dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(m.ai_variation).html }} />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
