import React, { useEffect, useState } from 'react';
import { X, Sparkles, ShieldCheck, Download, CheckCircle2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { AI_PRESETS, formatBytes } from '../constants.js';

export default function SettingsModal({
  open,
  initialTab,
  settings,
  storageStats,
  onClose,
  onSaveSettings,
  onTestAi,
  onBackupNow,
}) {
  const [tab, setTab] = useState(initialTab || 'ai');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [backupDir, setBackupDir] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialTab || 'ai');
      setBaseUrl(settings.ai_base_url || 'https://api.deepseek.com/v1');
      setApiKey(settings.ai_api_key || '');
      setModel(settings.ai_model || 'deepseek-chat');
      setBackupDir(settings.backup_dir || '');
      setTestResult(null);
    }
  }, [open, initialTab, settings]);

  if (!open) return null;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await onTestAi({ baseUrl, apiKey, model });
      setTestResult({ ok: true, msg: `连接成功（${res.latencyMs}ms）：${res.reply}` });
    } catch (err) {
      setTestResult({ ok: false, msg: err.message });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveSettings({
        ai_base_url: baseUrl.trim(),
        ai_api_key: apiKey.trim(),
        ai_model: model.trim(),
        backup_dir: backupDir.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px]"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-2xl desk-card rounded-2xl overflow-hidden shadow-2xl">
        <div className="px-4 py-3 border-b flex items-center justify-between" style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('ai')}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-medium cursor-pointer"
              style={
                tab === 'ai'
                  ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                  : { color: 'var(--desk-muted)' }
              }
            >
              <Sparkles className="w-3.5 h-3.5" /> AI 接口配置
            </button>
            <button
              type="button"
              onClick={() => setTab('backup')}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-medium cursor-pointer"
              style={
                tab === 'backup'
                  ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                  : { color: 'var(--desk-muted)' }
              }
            >
              <ShieldCheck className="w-3.5 h-3.5" /> 本地存储与防丢备份
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer"
            style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto desk-scrollbar text-xs">
          {tab === 'ai' ? (
            <>
              <div className="space-y-1.5">
                <div className="font-semibold">一键填充常见模型预设（标准 OpenAI 兼容协议）</div>
                <div className="flex flex-wrap gap-1.5">
                  {AI_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => { setBaseUrl(p.baseUrl); setModel(p.model); setTestResult(null); }}
                      className="px-2.5 py-1 rounded-xl border cursor-pointer transition hover:opacity-85"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="font-medium">接口地址（Base URL）</span>
                  <input
                    type="text"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder="例如：https://api.deepseek.com/v1"
                    className="w-full px-3 py-2 rounded-xl border outline-none font-mono"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  />
                </label>

                <label className="block space-y-1">
                  <span className="font-medium">API Key（仅存在本机 SQLite，绝不上传第三方）</span>
                  <div className="flex items-center gap-2">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder="sk-xxxxxxxxxxxxxxxx（本地 Ollama 可留空）"
                      className="flex-1 px-3 py-2 rounded-xl border outline-none font-mono"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="px-2.5 py-2 rounded-xl border cursor-pointer"
                      style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)' }}
                    >
                      {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                <label className="block space-y-1">
                  <span className="font-medium">模型名称（Model）</span>
                  <input
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="例如：deepseek-chat / qwen-plus / gemini-2.5-flash"
                    className="w-full px-3 py-2 rounded-xl border outline-none font-mono"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  />
                </label>
              </div>

              {testResult && (
                <div
                  className="rounded-xl p-3 border flex items-start gap-2"
                  style={
                    testResult.ok
                      ? { backgroundColor: 'var(--desk-green-bg)', borderColor: 'var(--desk-green-border)', color: 'var(--desk-green-text)' }
                      : { backgroundColor: 'var(--desk-danger-bg)', borderColor: 'var(--desk-danger-text)', color: 'var(--desk-danger-text)' }
                  }
                >
                  {testResult.ok ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
                  <span>{testResult.msg}</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t" style={{ borderColor: 'var(--desk-border)' }}>
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={testing}
                  className="px-3.5 py-2 rounded-xl border font-medium cursor-pointer hover:opacity-85 disabled:opacity-50"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                >
                  {testing ? '测试连接中...' : '测试连接'}
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="px-4 py-2 rounded-xl font-semibold cursor-pointer hover:opacity-90"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  {saving ? '保存中...' : '保存配置'}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-xl p-3.5 border space-y-2" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold">当前本地数据根目录</div>
                  {window.mossDesktop?.isDesktop && (
                    <button
                      type="button"
                      onClick={() => window.mossDesktop.openPath(storageStats?.dataDir)}
                      className="px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer hover:opacity-85"
                      style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-accent-strong)' }}
                    >
                      在资源管理器打开
                    </button>
                  )}
                </div>
                <div className="font-mono break-all" style={{ color: 'var(--desk-accent-strong)' }}>
                  {storageStats?.dataDir || 'data/'}
                </div>
                <div style={{ color: 'var(--desk-muted)' }}>
                  总占用：{formatBytes(storageStats?.totalBytes || 0)} · 上传原文件 {storageStats?.filesCount || 0} 个 · Markdown 笔记 {storageStats?.notesCount || 0} 篇
                </div>
              </div>

              <label className="block space-y-1.5">
                <span className="font-semibold">外部网盘自动镜像目录（防硬盘损坏双保险，推荐填 OneDrive / 坚果云路径）</span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={backupDir}
                    onChange={(e) => setBackupDir(e.target.value)}
                    placeholder="例如：C:\Users\ASUS\OneDrive\Backup 或 D:\Nutstore"
                    className="flex-1 px-3 py-2 rounded-xl border outline-none font-mono"
                    style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                  />
                  {window.mossDesktop?.isDesktop && (
                    <button
                      type="button"
                      onClick={async () => {
                        const chosen = await window.mossDesktop.pickFolder();
                        if (chosen) setBackupDir(chosen);
                      }}
                      className="px-3 py-2 rounded-xl border font-medium cursor-pointer shrink-0 hover:opacity-85"
                      style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-border-strong)', color: 'var(--desk-accent-strong)' }}
                    >
                      选择文件夹
                    </button>
                  )}
                </div>
                <span className="block" style={{ color: 'var(--desk-muted)' }}>
                  每次点击「立即创建快照」时，系统会自动把一致的 SQLite 数据库、JSON、Markdown 摘要及上传文件全部镜像一份到该目录的 <code className="font-mono">MossDesk_Backup</code> 下。
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSave}
                  className="px-3.5 py-2 rounded-xl font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                >
                  保存同步目录
                </button>
                <button
                  type="button"
                  onClick={onBackupNow}
                  className="px-3.5 py-2 rounded-xl border font-medium cursor-pointer"
                  style={{ backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-border-strong)', color: 'var(--desk-accent-strong)' }}
                >
                  立即执行完整快照
                </button>
                <a
                  href="/api/backup/export-json"
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl border font-medium"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                >
                  <Download className="w-3.5 h-3.5" /> 下载全量 JSON
                </a>
              </div>

              <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--desk-border)' }}>
                <div className="font-semibold">最近本地快照（最多保留展示 10 条）</div>
                {storageStats?.snapshots?.length ? (
                  <div className="space-y-1">
                    {storageStats.snapshots.map((s) => (
                      <div key={s.name} className="px-3 py-2 rounded-xl border flex items-center justify-between" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                        <span className="font-mono">{s.name}</span>
                        <span style={{ color: 'var(--desk-muted)' }}>{formatBytes(s.sizeBytes)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ color: 'var(--desk-muted)' }}>尚未创建快照，点击上方按钮即可生成第一份独立快照。</div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
