import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Loader2, RotateCcw, ShieldCheck, Trash2, Wrench, X } from 'lucide-react';
import { api } from '../api.js';
import { formatBytes } from '../constants.js';

const TYPE_LABELS = {
  file: '📎 资料文件',
  task: '✅ 任务',
  note: '📝 知识库笔记',
  annotation: '🖍️ PDF 批注',
  literature: '🎓 学术文献',
  mistake: '🧠 错题',
};

export default function HealthTrashModal({ open, initialTab = 'health', onClose, onRefreshAll, onNotify }) {
  const [tab, setTab] = useState(initialTab);
  const [health, setHealth] = useState(null);
  const [trash, setTrash] = useState([]);
  const [loading, setLoading] = useState(false);
  const [repairing, setRepairing] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [h, t] = await Promise.all([api.getHealthCheck(), api.getUnifiedTrash()]);
      setHealth(h);
      setTrash(t.items || []);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setTab(initialTab || 'health');
    loadAll();
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleRepair = async (action) => {
    setRepairing(true);
    try {
      const res = await api.repairHealth(action);
      setHealth(res.report);
      await loadAll();
      const s = res.summary || {};
      onNotify?.(`✅ 体检修复完成：清理孤立 ${s.cleanedOrphans || 0} 条，移除过期回收站 ${s.prunedTrash || 0} 条${s.vacuumed ? '，数据库已 VACUUM 压缩' : ''}`);
    } catch (err) {
      onNotify?.(err.message || '修复失败');
    } finally {
      setRepairing(false);
    }
  };

  const handleRestore = async (item) => {
    try {
      const res = await api.restoreTrashItem(item.kind, item.id);
      await loadAll();
      onRefreshAll?.();
      onNotify?.(`↩️ 已还原「${res.restored}」`);
    } catch (err) {
      onNotify?.(err.message || '还原失败');
    }
  };

  const handleDeleteForever = async (item) => {
    try {
      await api.deleteTrashItemForever(item.kind, item.id);
      await loadAll();
      onNotify?.('已永久删除');
    } catch (err) {
      if (!err.isCancelled) onNotify?.(err.message || '删除失败');
    }
  };

  const handleEmptyTrash = async () => {
    try {
      const res = await api.emptyUnifiedTrash(false);
      await loadAll();
      onRefreshAll?.();
      onNotify?.(`已清空回收站（共 ${res.removed || 0} 项）`);
    } catch (err) {
      if (!err.isCancelled) onNotify?.(err.message || '清空失败');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[72] bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div
        className="w-full max-w-4xl max-h-[86vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0" style={{ borderColor: 'var(--desk-border)' }}>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl flex items-center justify-center" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
              {tab === 'health' ? <Activity className="w-5 h-5" /> : <Trash2 className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-sm font-bold">数据健康体检 & 全局 30 天回收站</h2>
              <p className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>
                SQLite 完整性检测、孤立数据清理、VACUUM 压缩，以及任务/笔记/文件/批注统一还原
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex p-0.5 rounded-xl border" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}>
              <button type="button" onClick={() => setTab('health')} className="px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer" style={tab === 'health' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { color: 'var(--desk-muted)' }}>
                健康体检
              </button>
              <button type="button" onClick={() => setTab('trash')} className="px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer" style={tab === 'trash' ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' } : { color: 'var(--desk-muted)' }}>
                全局回收站 ({trash.length})
              </button>
            </div>
            <button type="button" onClick={onClose} className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer" style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto doc-scrollbar p-5">
          {loading && !health ? (
            <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--desk-muted)' }} /></div>
          ) : tab === 'health' && health ? (
            <div className="space-y-4">
              {/* Score Banner */}
              <div className="rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-4" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-accent-soft)' }}>
                <div className="flex items-center gap-3.5">
                  <div className="w-16 h-16 rounded-2xl flex flex-col items-center justify-center font-extrabold shadow-sm" style={{ backgroundColor: health.score >= 85 ? 'var(--desk-accent)' : '#d97706', color: 'var(--desk-accent-fg)' }}>
                    <span className="text-2xl leading-none">{health.score}</span>
                    <span className="text-[10px] opacity-85">健康分</span>
                  </div>
                  <div>
                    <div className="text-sm font-bold flex items-center gap-1.5">
                      {health.integrity === 'ok' ? <ShieldCheck className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-rose-500" />}
                      SQLite 完整性：{health.integrity === 'ok' ? '正常 (OK)' : health.integrity}
                    </div>
                    <div className="text-xs mt-1" style={{ color: 'var(--desk-muted)' }}>
                      数据库大小：{formatBytes(health.dbSizeBytes)} · 文件 {health.counts?.files || 0} · 笔记 {health.counts?.notes || 0} · 任务 {health.counts?.tasks || 0} · 批注 {health.counts?.annotations || 0}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={repairing} onClick={() => handleRepair('vacuum')} className="px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}>
                    压缩数据库
                  </button>
                  <button type="button" disabled={repairing} onClick={() => handleRepair('all')} className="px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1" style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}>
                    {repairing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wrench className="w-3.5 h-3.5" />}
                    一键体检修复
                  </button>
                </div>
              </div>

              {/* Diagnostics Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl border p-3.5" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}>
                  <div className="text-xs font-bold">丢失的本地文件引用</div>
                  <div className={`text-xl font-extrabold mt-1 ${health.missingFiles.length ? 'text-rose-500' : 'text-emerald-600'}`}>
                    {health.missingFiles.length}
                  </div>
                  <p className="text-[11px] mt-0.5" style={{ color: 'var(--desk-muted)' }}>数据库有记录但磁盘缺失的文件</p>
                </div>
                <div className="rounded-2xl border p-3.5" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}>
                  <div className="text-xs font-bold">孤立关联记录</div>
                  <div className={`text-xl font-extrabold mt-1 ${health.orphans.total ? 'text-amber-600' : 'text-emerald-600'}`}>
                    {health.orphans.total}
                  </div>
                  <p className="text-[11px] mt-0.5" style={{ color: 'var(--desk-muted)' }}>批注 {health.orphans.annotations} · 书摘 {health.orphans.bookNotes} · 课笔记 {health.orphans.courseNotes}</p>
                </div>
                <div className="rounded-2xl border p-3.5" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}>
                  <div className="text-xs font-bold">回收站待清理</div>
                  <div className="text-xl font-extrabold mt-1" style={{ color: 'var(--desk-accent-strong)' }}>
                    {health.trash.total}
                  </div>
                  <p className="text-[11px] mt-0.5" style={{ color: 'var(--desk-muted)' }}>其中已过 30 天有效期 {health.trash.expired} 项</p>
                </div>
              </div>

              {/* Largest Files */}
              {health.largestFiles?.length > 0 && (
                <div className="rounded-2xl border p-4" style={{ borderColor: 'var(--desk-border)' }}>
                  <div className="text-xs font-bold mb-2">体积最大的本地文件 Top {health.largestFiles.length}</div>
                  <div className="space-y-1.5">
                    {health.largestFiles.map((f) => (
                      <div key={f.id} className="flex items-center justify-between text-xs py-1 border-b last:border-b-0" style={{ borderColor: 'var(--desk-border)' }}>
                        <span className="truncate pr-3">{f.name}</span>
                        <span className="font-mono text-[11px] shrink-0" style={{ color: 'var(--desk-muted)' }}>{formatBytes(f.size_bytes)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {health.missingFiles.length === 0 && health.orphans.total === 0 && (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-center gap-2 text-xs text-emerald-700 font-medium">
                  <CheckCircle2 className="w-4 h-4" />
                  一切健康！未发现丢失文件引用或孤立数据。
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs" style={{ color: 'var(--desk-muted)' }}>删除后的文件、任务、笔记、PDF 批注、文献与错题将保留 30 天，可随时还原</span>
                {trash.length > 0 && (
                  <button type="button" onClick={handleEmptyTrash} className="px-3 py-1 rounded-xl border border-rose-500/40 text-rose-500 text-xs font-semibold cursor-pointer hover:bg-rose-500/10">
                    清空回收站
                  </button>
                )}
              </div>

              {trash.length === 0 ? (
                <div className="py-16 text-center text-xs" style={{ color: 'var(--desk-muted)' }}>回收站空空如也 ✨</div>
              ) : (
                <div className="space-y-2">
                  {trash.map((item) => (
                    <div key={`${item.kind}-${item.id}`} className="rounded-2xl border p-3 flex items-center justify-between gap-3" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ backgroundColor: 'var(--desk-card)', color: 'var(--desk-muted)' }}>
                            {TYPE_LABELS[item.item_type] || item.item_type}
                          </span>
                          <span className="text-xs font-semibold truncate">{item.title}</span>
                        </div>
                        <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--desk-muted)' }}>
                          剩余保留 {item.days_left} 天{item.preview ? ` · ${item.preview}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button type="button" onClick={() => handleRestore(item)} className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1" style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}>
                          <RotateCcw className="w-3 h-3" /> 还原
                        </button>
                        <button type="button" onClick={() => handleDeleteForever(item)} className="px-2 py-1 rounded-lg border text-[11px] text-rose-500 cursor-pointer hover:bg-rose-500/10" style={{ borderColor: 'var(--desk-border)' }}>
                          彻底删除
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
