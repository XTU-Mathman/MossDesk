import React, { useEffect, useState } from 'react';
import { Menu, Search, Sparkles, ShieldCheck, Settings, Palette, Minus, Square, Copy, X } from 'lucide-react';
import { THEMES } from '../constants.js';

export default function TitleBar({
  breadcrumb,
  theme,
  onChangeTheme,
  aiConfigured,
  aiModel,
  lastBackupAt,
  backingUp,
  onBackup,
  onOpenSearch,
  onOpenSettings,
  onOpenAiDrawer,
  onToggleSidebar,
}) {
  const desktop = typeof window !== 'undefined' ? window.mossDesktop : null;
  const isDesktop = Boolean(desktop?.isDesktop);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!isDesktop) return undefined;
    desktop.isMaximized?.().then((v) => setMaximized(Boolean(v))).catch(() => {});
    return desktop.onMaximizeChange?.((v) => setMaximized(Boolean(v)));
  }, [desktop, isDesktop]);

  const backupText = backingUp
    ? '正在创建本地快照...'
    : lastBackupAt
      ? `已快照 · ${new Date(lastBackupAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`
      : '本地 SQLite 实时存储';

  return (
    <header
      onDoubleClick={() => isDesktop && desktop.toggleMaximize?.()}
      className="app-drag h-11 px-3 sm:px-4 flex items-center justify-between gap-2 border-b select-none shrink-0"
      style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}
    >
      {/* Left: Brand & Breadcrumb */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="app-no-drag lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-lg border cursor-pointer"
          style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
          title="切换侧边栏"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="2" y="2" width="20" height="20" rx="6" style={{ fill: 'var(--desk-accent-soft)', stroke: 'var(--desk-accent)' }} strokeWidth="1.5" />
            <path d="M17 7C11.5 7 7.5 10.5 7 16.5C12.5 16.5 16.5 13 17 7Z" style={{ fill: 'var(--desk-accent)' }} />
            <path d="M7 16.5C9.5 13.8 12.2 11.5 15.2 9.2" style={{ stroke: 'var(--desk-accent-fg)' }} strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          <span className="font-semibold text-sm tracking-tight shrink-0">MossDesk</span>
          <span className="hidden sm:inline text-xs" style={{ color: 'var(--desk-muted)' }}>/</span>
          <span className="hidden sm:inline text-xs truncate" style={{ color: 'var(--desk-muted)' }}>{breadcrumb}</span>
        </div>
      </div>

      {/* Center: Global Search Trigger */}
      <button
        type="button"
        onClick={onOpenSearch}
        className="app-no-drag hidden md:flex items-center justify-between gap-4 w-64 lg:w-80 px-3 py-1 rounded-xl border text-xs transition cursor-pointer hover:opacity-90"
        style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">搜索任务、笔记或上传的本地文件...</span>
        </span>
        <kbd className="px-1.5 py-0.5 rounded text-xs font-mono shrink-0" style={{ backgroundColor: 'var(--desk-neutral-bg)', color: 'var(--desk-text)' }}>
          Ctrl+K
        </kbd>
      </button>

      {/* Right: Backup Pill, Theme Switcher, AI Pill, Settings, Native Window Controls */}
      <div className="app-no-drag flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onBackup}
          disabled={backingUp}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs cursor-pointer transition hover:opacity-85 disabled:opacity-60"
          style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
          title="点击立即创建本地 SQLite + JSON 快照备份"
        >
          <span className="w-2 h-2 rounded-full pulse-dot shrink-0" style={{ backgroundColor: 'var(--desk-accent)' }} />
          <ShieldCheck className="w-3.5 h-3.5 sm:hidden" />
          <span className="hidden xl:inline">{backupText}</span>
        </button>

        {/* Theme Switcher */}
        <div
          className="hidden sm:inline-flex items-center p-0.5 rounded-xl border gap-0.5"
          style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
          title="切换主题"
        >
          <Palette className="w-3.5 h-3.5 mx-1.5" style={{ color: 'var(--desk-muted)' }} />
          {THEMES.map((t) => {
            const active = theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeTheme(t.id)}
                className="px-2 py-0.5 rounded-lg text-xs cursor-pointer transition"
                style={{
                  backgroundColor: active ? 'var(--desk-accent-soft)' : 'transparent',
                  color: active ? 'var(--desk-accent-strong)' : 'var(--desk-muted)',
                  fontWeight: active ? 600 : 400,
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* AI Status / Open Assistant */}
        <button
          type="button"
          onClick={() => (aiConfigured ? onOpenAiDrawer() : onOpenSettings('ai'))}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs cursor-pointer transition hover:opacity-85"
          style={
            aiConfigured
              ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-border-strong)', color: 'var(--desk-accent-strong)' }
              : { backgroundColor: 'var(--desk-amber-bg)', borderColor: 'var(--desk-amber-border)', color: 'var(--desk-amber-text)' }
          }
          title={aiConfigured ? '打开 AI 助手' : '点击配置自己的 AI API Key'}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline max-w-[130px] truncate">
            {aiConfigured ? `AI · ${aiModel || '已就绪'}` : 'AI 未配置'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onOpenSettings('ai')}
          className="w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer transition hover:opacity-80"
          style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
          title="AI 与备份设置"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>

        {/* Native Electron Frameless Window Controls */}
        {isDesktop && (
          <div className="flex items-center gap-0.5 pl-1.5 ml-1 border-l" style={{ borderColor: 'var(--desk-border)' }}>
            <button
              type="button"
              onClick={() => desktop.minimize()}
              className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition hover:bg-black/5"
              style={{ color: 'var(--desk-text)' }}
              title="最小化"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => desktop.toggleMaximize()}
              className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition hover:bg-black/5"
              style={{ color: 'var(--desk-text)' }}
              title={maximized ? '还原窗口' : '最大化'}
            >
              {maximized ? <Copy className="w-3 h-3" /> : <Square className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={() => desktop.close()}
              className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition hover:bg-[#e5534b] hover:text-white"
              style={{ color: 'var(--desk-text)' }}
              title="关闭 MossDesk"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
