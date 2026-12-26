import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Loader2, RotateCcw, ShieldCheck, Trash2, Wrench } from 'lucide-react';
import { api } from '../api.js';
import { formatBytes } from '../constants.js';
import { Badge, Button, EmptyState, ModalShell, SegmentedTabs, SkeletonList, VirtualList } from './ui/index.jsx';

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
    <ModalShell
      open={open}
      onClose={onClose}
      maxWidth="max-w-4xl"
      heightClass="max-h-[86vh]"
      icon={tab === 'health' ? <Activity className="w-5 h-5" /> : <Trash2 className="w-5 h-5" />}
      title="数据健康体检 & 全局 30 天回收站"
      subtitle="SQLite 完整性检测、孤立数据清理、VACUUM 压缩，以及任务/笔记/文件/批注统一还原"
      headerRight={(
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { id: 'health', label: '健康体检' },
            { id: 'trash', label: `全局回收站 (${trash.length})` },
          ]}
        />
      )}
    >
      <div className="flex-1 min-h-0 overflow-y-auto doc-scrollbar p-5">
        {loading && !health ? (
          <SkeletonList rows={4} height={68} />
        ) : tab === 'health' && health ? (
          <div className="space-y-4">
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
                <Button variant="secondary" disabled={repairing} onClick={() => handleRepair('vacuum')}>压缩数据库</Button>
                <Button variant="primary" disabled={repairing} onClick={() => handleRepair('all')}>
                  {repairing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wrench className="w-3.5 h-3.5" />}
                  一键体检修复
                </Button>
              </div>
            </div>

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
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs" style={{ color: 'var(--desk-muted)' }}>删除后的文件、任务、笔记、PDF 批注、文献与错题将保留 30 天，可随时还原</span>
              {trash.length > 0 && (
                <Button variant="danger" size="xs" onClick={handleEmptyTrash}>清空回收站</Button>
              )}
            </div>

            {trash.length === 0 ? (
              <EmptyState
                icon="🧹"
                title="回收站空空如也"
                description="所有已删除的文件、任务、笔记、PDF 批注、文献与错题都会在这里安全保留 30 天。"
                actionLabel="返回健康体检"
                onAction={() => setTab('health')}
              />
            ) : (
              <VirtualList
                items={trash}
                rowHeight={68}
                itemGap={8}
                threshold={25}
                getKey={(item) => `${item.kind}-${item.id}`}
                renderItem={(item) => (
                  <div className="h-full rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-3" style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Badge tone="neutral">{TYPE_LABELS[item.item_type] || item.item_type}</Badge>
                        <span className="text-xs font-semibold truncate">{item.title}</span>
                      </div>
                      <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--desk-muted)' }}>
                        剩余保留 {item.days_left} 天{item.preview ? ` · ${item.preview}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button variant="soft" size="xs" onClick={() => handleRestore(item)}>
                        <RotateCcw className="w-3 h-3" /> 还原
                      </Button>
                      <Button variant="danger" size="xs" onClick={() => handleDeleteForever(item)}>
                        彻底删除
                      </Button>
                    </div>
                  </div>
                )}
              />
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
}
