import React, { useEffect, useState } from 'react';
import { Clock, Play, Plus, Trash2, Workflow, X, CheckCircle2 } from 'lucide-react';
import { api } from '../api.js';

const ACTION_OPTIONS = [
  { id: 'notify', label: '🔔 弹出桌面与工作台提醒' },
  { id: 'create_task', label: '⚡ 自动创建今日待办任务' },
  { id: 'rollover_overdue', label: '📅 自动顺延逾期任务到今日' },
  { id: 'weekly_report_backup', label: '📝 自动生成周报存库 + 快照备份' },
  { id: 'backup_snapshot', label: '🛡️ 自动创建本地数据库快照备份' },
  { id: 'check_english_due', label: '🔤 检查英语待复习生词并提醒' },
];

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export default function AutomationModal({ open, onClose, onRefreshAll, onNotify }) {
  const [loading, setLoading] = useState(false);
  const [rules, setRules] = useState([]);
  const [logs, setLogs] = useState([]);
  const [runningId, setRunningId] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    trigger_type: 'daily',
    trigger_time: '22:00',
    trigger_day: '0',
    action_type: 'notify',
    cfgTitle: '',
    cfgBody: '',
    cfgModule: 'research',
    cfgPriority: 'P1',
  });

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getAutomations();
      setRules(res.rules || []);
      setLogs(res.logs || []);
    } catch (err) {
      onNotify?.(err.message || '加载自动化规则失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) load();
  }, [open]);

  if (!open) return null;

  const handleToggle = async (rule) => {
    try {
      const next = rule.enabled ? 0 : 1;
      await api.updateAutomation(rule.id, { enabled: next });
      setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, enabled: next } : r)));
      onNotify?.(next ? `✅ 已开启自动化「${rule.name}」` : `⏸️ 已暂停「${rule.name}」`);
    } catch (err) {
      onNotify?.(err.message || '更新失败');
    }
  };

  const handleRunNow = async (rule) => {
    setRunningId(rule.id);
    try {
      const res = await api.runAutomationNow(rule.id);
      if (res.notify) {
        window.mossDesktop?.notify?.(res.notify.title, res.notify.body);
      }
      onNotify?.(`⚡ ${res.summary || '规则执行完成'}`);
      await load();
      onRefreshAll?.();
    } catch (err) {
      onNotify?.(err.message || '执行失败');
    } finally {
      setRunningId(null);
    }
  };

  const handleDelete = async (rule) => {
    try {
      await api.deleteAutomation(rule.id);
      setRules((prev) => prev.filter((r) => r.id !== rule.id));
      onNotify?.(`已删除规则「${rule.name}」`);
    } catch (err) {
      if (!err?.isCancelled) onNotify?.(err.message || '删除失败');
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const action_config = {};
    if (form.action_type === 'notify') {
      action_config.title = form.cfgTitle.trim() || `⏰ ${form.name.trim()}`;
      action_config.body = form.cfgBody.trim() || '定时自动化提醒已触发';
    } else if (form.action_type === 'create_task') {
      action_config.title = form.cfgTitle.trim() || form.name.trim();
      action_config.module = form.cfgModule;
      action_config.priority = form.cfgPriority;
    }
    try {
      await api.createAutomation({
        name: form.name.trim(),
        trigger_type: form.trigger_type,
        trigger_time: form.trigger_time,
        trigger_day: form.trigger_type === 'weekly' ? form.trigger_day : '',
        action_type: form.action_type,
        action_config,
        enabled: 1,
      });
      setForm({
        name: '',
        trigger_type: 'daily',
        trigger_time: '22:00',
        trigger_day: '0',
        action_type: 'notify',
        cfgTitle: '',
        cfgBody: '',
        cfgModule: 'research',
        cfgPriority: 'P1',
      });
      setCreateOpen(false);
      await load();
      onNotify?.('⚡ 已创建本地定时自动化规则');
    } catch (err) {
      onNotify?.(err.message || '创建失败');
    }
  };

  const fmtSchedule = (r) => {
    if (r.trigger_type === 'weekdays') return `工作日 ${r.trigger_time}`;
    if (r.trigger_type === 'weekly') return `每${WEEKDAY_NAMES[Number(r.trigger_day || 0)]} ${r.trigger_time}`;
    return `每天 ${r.trigger_time}`;
  };

  return (
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[3px]"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div
        className="w-full max-w-2xl desk-card rounded-2xl overflow-hidden shadow-2xl border text-xs view-enter"
        style={{ borderColor: 'var(--desk-border-strong)' }}
      >
        <div className="px-5 py-3.5 border-b flex items-center justify-between" style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}>
          <span className="text-sm font-bold flex items-center gap-2">
            <Workflow className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
            <span>定时自动化工作流（本地规则引擎）</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              <Plus className="w-3.5 h-3.5" /> 新建规则
            </button>
            <button type="button" onClick={onClose} className="p-1 rounded-lg opacity-65 hover:opacity-100 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto desk-scrollbar">
          {createOpen && (
            <form onSubmit={handleCreate} className="p-3.5 rounded-2xl border space-y-2.5" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-accent)' }}>
              <div className="font-bold text-xs" style={{ color: 'var(--desk-accent-strong)' }}>✨ 新建本地自动化规则</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="规则名称（如：每晚提醒背单词）"
                  className="px-2.5 py-1.5 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                />
                <select
                  value={form.action_type}
                  onChange={(e) => setForm((f) => ({ ...f, action_type: e.target.value }))}
                  className="px-2.5 py-1.5 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                >
                  {ACTION_OPTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={form.trigger_type}
                  onChange={(e) => setForm((f) => ({ ...f, trigger_type: e.target.value }))}
                  className="px-2.5 py-1.5 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                >
                  <option value="daily">每天</option>
                  <option value="weekdays">工作日（周一至五）</option>
                  <option value="weekly">每周指定一天</option>
                </select>
                {form.trigger_type === 'weekly' && (
                  <select
                    value={form.trigger_day}
                    onChange={(e) => setForm((f) => ({ ...f, trigger_day: e.target.value }))}
                    className="px-2.5 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                  >
                    {WEEKDAY_NAMES.map((w, i) => <option key={w} value={String(i)}>每{w}</option>)}
                  </select>
                )}
                <input
                  type="time"
                  value={form.trigger_time}
                  onChange={(e) => setForm((f) => ({ ...f, trigger_time: e.target.value }))}
                  className="px-2.5 py-1.5 rounded-xl border outline-none"
                  style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                />
              </div>

              {form.action_type === 'notify' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    value={form.cfgTitle}
                    onChange={(e) => setForm((f) => ({ ...f, cfgTitle: e.target.value }))}
                    placeholder="提醒标题（可选）"
                    className="px-2.5 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                  />
                  <input
                    value={form.cfgBody}
                    onChange={(e) => setForm((f) => ({ ...f, cfgBody: e.target.value }))}
                    placeholder="提醒正文内容..."
                    className="px-2.5 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                  />
                </div>
              )}

              {form.action_type === 'create_task' && (
                <div className="grid grid-cols-3 gap-2">
                  <input
                    value={form.cfgTitle}
                    onChange={(e) => setForm((f) => ({ ...f, cfgTitle: e.target.value }))}
                    placeholder="自动创建的任务标题..."
                    className="col-span-2 px-2.5 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                  />
                  <select
                    value={form.cfgPriority}
                    onChange={(e) => setForm((f) => ({ ...f, cfgPriority: e.target.value }))}
                    className="px-2 py-1.5 rounded-xl border outline-none"
                    style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                  >
                    <option value="P0">P0 紧急</option>
                    <option value="P1">P1 重要</option>
                    <option value="P2">P2 常规</option>
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-3 py-1 rounded-xl border cursor-pointer" style={{ borderColor: 'var(--desk-border)' }}>取消</button>
                <button type="submit" className="px-4 py-1 rounded-xl font-semibold cursor-pointer" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>保存并启用</button>
              </div>
            </form>
          )}

          {/* Rules List */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold flex items-center justify-between" style={{ color: 'var(--desk-muted)' }}>
              <span>自动化规则列表（应用运行时后台每分钟自动巡检触发）</span>
              <span>已启用 {rules.filter((r) => r.enabled).length} / {rules.length}</span>
            </div>
            {loading && rules.length === 0 ? (
              <div className="py-8 text-center" style={{ color: 'var(--desk-muted)' }}>正在加载规则...</div>
            ) : (
              rules.map((r) => {
                const actionLabel = ACTION_OPTIONS.find((a) => a.id === r.action_type)?.label || r.action_type;
                return (
                  <div
                    key={r.id}
                    className="p-3 rounded-2xl border flex items-center justify-between gap-3 transition"
                    style={{
                      backgroundColor: r.enabled ? 'var(--desk-card-soft)' : 'transparent',
                      borderColor: r.enabled ? 'var(--desk-accent)' : 'var(--desk-border)',
                      opacity: r.enabled ? 1 : 0.72,
                    }}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-xs">{r.name}</span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                          <Clock className="w-2.5 h-2.5" /> {fmtSchedule(r)}
                        </span>
                      </div>
                      <div className="text-[11px] flex items-center gap-2 flex-wrap" style={{ color: 'var(--desk-muted)' }}>
                        <span>{actionLabel}</span>
                        {r.last_run_at && <span>· 上次执行：{r.last_run_at.replace('T', ' ').slice(0, 16)}</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={runningId === r.id}
                        onClick={() => handleRunNow(r)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[11px] font-medium cursor-pointer hover:opacity-85 disabled:opacity-50"
                        style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                        title="立即试运行一次"
                      >
                        <Play className="w-3 h-3" /> {runningId === r.id ? '执行中' : '试运行'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggle(r)}
                        className="px-2.5 py-1 rounded-xl text-[11px] font-semibold cursor-pointer"
                        style={r.enabled ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { backgroundColor: 'var(--desk-card)', border: '1px solid var(--desk-border)', color: 'var(--desk-muted)' }}
                      >
                        {r.enabled ? '已开启' : '已暂停'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(r)}
                        className="p-1.5 rounded-xl opacity-60 hover:opacity-100 hover:text-red-500 cursor-pointer"
                        title="删除规则"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Execution Logs */}
          {logs.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--desk-border)' }}>
              <div className="text-[11px] font-bold" style={{ color: 'var(--desk-muted)' }}>📋 最近执行记录</div>
              <div className="space-y-1 max-h-36 overflow-y-auto desk-scrollbar">
                {logs.slice(0, 12).map((lg) => (
                  <div key={lg.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[11px]" style={{ backgroundColor: 'var(--desk-card-soft)' }}>
                    <span className="flex items-center gap-1.5 min-w-0 truncate">
                      <CheckCircle2 className="w-3 h-3 shrink-0" style={{ color: 'var(--desk-accent-strong)' }} />
                      <span className="font-semibold shrink-0">{lg.rule_name}:</span>
                      <span className="truncate opacity-85">{lg.summary}</span>
                    </span>
                    <span className="text-[10px] tabular-nums shrink-0" style={{ color: 'var(--desk-muted)' }}>
                      {String(lg.ran_at || '').replace('T', ' ').slice(5, 16)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
