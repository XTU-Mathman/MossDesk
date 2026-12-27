import React, { useEffect, useRef, useState } from 'react';
import { X, Sparkles, ShieldCheck, Download, CheckCircle2, AlertCircle, Eye, EyeOff, Palette, Upload, Trash2, Sun, Moon, Type, Smartphone, RefreshCw, Copy } from 'lucide-react';
import { AI_PRESETS, THEMES, WALLPAPER_PRESETS, formatBytes } from '../constants.js';
import { sanitizeSvg } from '../utils/sanitizeHtml.js';

export { WALLPAPER_PRESETS };

const FONT_PACKS = [
  { id: 'system', label: '现代无衬线', sample: '清晰利落' },
  { id: 'kai', label: '书卷文楷', sample: '温润雅致' },
  { id: 'serif', label: '文艺宋体', sample: '纸质书感' },
  { id: 'round', label: '柔和圆体', sample: '轻盈亲和' },
  { id: 'mono', label: '极客等宽', sample: 'Code 风格' },
];

export default function SettingsModal({
  open,
  initialTab,
  settings,
  storageStats,
  onClose,
  onSaveSettings,
  onUploadWallpaper,
  onClearWallpaper,
  onTestAi,
  onBackupNow,
  onCheckUpdate,
  onOpenOnboarding,
}) {
  const [tab, setTab] = useState(initialTab || 'ai');
  const [updateInfo, setUpdateInfo] = useState(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updaterState, setUpdaterState] = useState(null);

  useEffect(() => {
    const off = window.mossDesktop?.onUpdaterEvent?.((ev) => {
      setUpdaterState(ev);
    });
    return () => { if (typeof off === 'function') off(); };
  }, []);
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [embModel, setEmbModel] = useState('');
  const [embBaseUrl, setEmbBaseUrl] = useState('');
  const [lanStatus, setLanStatus] = useState(null);
  const [lanBusy, setLanBusy] = useState(false);
  const [backupDir, setBackupDir] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [wpUploading, setWpUploading] = useState(false);
  const wpInputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab || 'ai');
      setBaseUrl(settings.ai_base_url || 'https://api.deepseek.com/v1');
      setApiKey('');
      setModel(settings.ai_model || 'deepseek-chat');
      setEmbModel(settings.ai_embedding_model || '');
      setEmbBaseUrl(settings.ai_embedding_base_url || '');
      setBackupDir(settings.backup_dir || '');
      setTestResult(null);
      fetch('/api/mobile-lan/status')
        .then((r) => r.json())
        .then((d) => setLanStatus(d))
        .catch(() => {});
    }
  }, [open, initialTab, settings]);

  const handleToggleLan = async (enabled) => {
    setLanBusy(true);
    try {
      const r = await fetch('/api/mobile-lan/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      setLanStatus(await r.json());
    } finally {
      setLanBusy(false);
    }
  };

  const handleRegenLanPin = async () => {
    setLanBusy(true);
    try {
      const r = await fetch('/api/mobile-lan/regenerate', { method: 'POST' });
      setLanStatus(await r.json());
    } finally {
      setLanBusy(false);
    }
  };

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
      const payload = {
        ai_base_url: baseUrl.trim(),
        ai_model: model.trim(),
        ai_embedding_model: embModel.trim(),
        ai_embedding_base_url: embBaseUrl.trim(),
        backup_dir: backupDir.trim(),
      };
      if (apiKey.trim()) payload.ai_api_key = apiKey.trim();
      await onSaveSettings(payload);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    setSaving(true);
    try {
      await onSaveSettings({ clear_ai_api_key: true });
      setApiKey('');
      setTestResult({ ok: true, msg: '已清除本机保存的 API Key。' });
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
              onClick={() => setTab('appearance')}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-medium cursor-pointer"
              style={
                tab === 'appearance'
                  ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                  : { color: 'var(--desk-muted)' }
              }
            >
              <Palette className="w-3.5 h-3.5" /> 视觉外观
            </button>
            <button
              type="button"
              onClick={() => setTab('mobile')}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-medium cursor-pointer"
              style={
                tab === 'mobile'
                  ? { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', fontWeight: 600 }
                  : { color: 'var(--desk-muted)' }
              }
            >
              <Smartphone className="w-3.5 h-3.5" /> 手机随身同步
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
          {tab === 'mobile' ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl border space-y-3" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm flex items-center gap-2">
                      <Smartphone className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
                      局域网手机端随身工作台（LAN PWA）
                    </div>
                    <div className="text-[11px] mt-0.5" style={{ color: 'var(--desk-muted)' }}>
                      默认关闭以保证桌面端仅监听 127.0.0.1；开启后同一 Wi-Fi 下的手机扫码即可同步今日待办、课表与闪念速记。
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={lanBusy}
                    onClick={() => handleToggleLan(!lanStatus?.running)}
                    className="px-3.5 py-2 rounded-xl font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                    style={
                      lanStatus?.running
                        ? { backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)' }
                        : { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                    }
                  >
                    {lanBusy ? '切换中...' : lanStatus?.running ? '停止局域网服务' : '开启局域网服务'}
                  </button>
                </div>

                {lanStatus && (
                  <div className="pt-3 border-t grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-4 items-center" style={{ borderColor: 'var(--desk-border)' }}>
                    <div className="flex flex-col items-center gap-1.5">
                      <div
                        className="p-2 rounded-xl bg-white border"
                        style={{ borderColor: 'var(--desk-border)', opacity: lanStatus.running ? 1 : 0.45 }}
                        dangerouslySetInnerHTML={{ __html: sanitizeSvg(lanStatus.qrSvg || '') }}
                      />
                      <span className="text-[10px]" style={{ color: 'var(--desk-muted)' }}>
                        {lanStatus.running ? '🟢 服务运行中 · 手机扫码打开' : '⚪ 未开启 · 开启后可扫码'}
                      </span>
                    </div>
                    <div className="space-y-2.5 text-xs">
                      <div className="space-y-1">
                        <div className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>局域网访问地址</div>
                        <div className="flex items-center gap-2">
                          <code className="flex-1 px-2.5 py-1.5 rounded-lg border font-mono break-all" style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}>
                            {lanStatus.url}
                          </code>
                          <button
                            type="button"
                            onClick={() => navigator.clipboard?.writeText(lanStatus.url)}
                            className="p-1.5 rounded-lg border cursor-pointer"
                            style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                            title="复制地址"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>6 位一次性配对码（重置后会立即断开旧手机）</div>
                        <div className="flex items-center gap-2">
                          <code className="px-3 py-1.5 rounded-lg border font-mono text-base font-bold tracking-[0.25em]" style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }}>
                            {lanStatus.pin}
                          </code>
                          <button
                            type="button"
                            disabled={lanBusy}
                            onClick={handleRegenLanPin}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-medium cursor-pointer disabled:opacity-50"
                            style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)' }}
                          >
                            <RefreshCw className="w-3 h-3" /> 重置配对码
                          </button>
                        </div>
                      </div>
                      <div className="text-[11px] leading-relaxed" style={{ color: 'var(--desk-muted)' }}>
                        提示：iPhone Safari / Android Chrome 打开后点击「添加到主屏幕」，即可作为独立随身 App 使用。仅开放待办/课表/闪念接口，不暴露桌面文件与 API Key。
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : tab === 'appearance' ? (
            <div className="space-y-4">
              {/* #1 Custom Wallpaper & Gaussian Blur */}
              <div className="p-3.5 rounded-2xl border space-y-3" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <div className="flex items-center justify-between">
                  <div className="font-semibold flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5" style={{ color: 'var(--desk-accent-strong)' }} />
                    <span>自定义壁纸 & 磨砂背景层</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={wpInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file || !onUploadWallpaper) return;
                        setWpUploading(true);
                        try { await onUploadWallpaper(file); } finally { setWpUploading(false); }
                      }}
                    />
                    <button
                      type="button"
                      disabled={wpUploading}
                      onClick={() => wpInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-semibold cursor-pointer"
                      style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                    >
                      <Upload className="w-3 h-3" /> {wpUploading ? '上传中...' : '上传本地壁纸'}
                    </button>
                    {settings.wallpaper_preset && settings.wallpaper_preset !== 'none' && (
                      <button
                        type="button"
                        onClick={() => onClearWallpaper?.()}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border cursor-pointer"
                        style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-danger-text)' }}
                      >
                        <Trash2 className="w-3 h-3" /> 清除
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {WALLPAPER_PRESETS.map((wp) => {
                    const active = (settings.wallpaper_preset || 'none') === wp.id;
                    return (
                      <button
                        key={wp.id}
                        type="button"
                        onClick={() => onSaveSettings({ wallpaper_preset: wp.id })}
                        className="flex flex-col items-center gap-1 p-1.5 rounded-xl border cursor-pointer transition"
                        style={{
                          borderColor: active ? 'var(--desk-accent)' : 'var(--desk-border)',
                          backgroundColor: active ? 'var(--desk-accent-soft)' : 'var(--desk-card)',
                        }}
                      >
                        <div
                          className="w-full h-9 rounded-lg border border-black/10"
                          style={{ background: wp.css || 'var(--desk-bg)' }}
                        />
                        <span className="text-[10px] font-medium truncate w-full text-center">{wp.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <label className="space-y-1">
                    <div className="flex justify-between text-[11px]" style={{ color: 'var(--desk-muted)' }}>
                      <span>壁纸显色浓度</span>
                      <span className="tabular-nums font-semibold">{Math.round(Number(settings.wallpaper_opacity || 0.42) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0.1"
                      max="0.95"
                      step="0.05"
                      value={Number(settings.wallpaper_opacity || 0.42)}
                      onChange={(e) => onSaveSettings({ wallpaper_opacity: e.target.value })}
                      className="w-full cursor-pointer"
                      style={{ accentColor: 'var(--desk-accent)' }}
                    />
                  </label>
                  <label className="space-y-1">
                    <div className="flex justify-between text-[11px]" style={{ color: 'var(--desk-muted)' }}>
                      <span>壁纸高斯模糊</span>
                      <span className="tabular-nums font-semibold">{Number(settings.wallpaper_blur ?? 10)}px</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="28"
                      step="2"
                      value={Number(settings.wallpaper_blur ?? 10)}
                      onChange={(e) => onSaveSettings({ wallpaper_blur: e.target.value })}
                      className="w-full cursor-pointer"
                      style={{ accentColor: 'var(--desk-accent)' }}
                    />
                  </label>
                </div>
              </div>

              {/* #4 Auto Day / Night Theme Switch */}
              <div className="p-3.5 rounded-2xl border space-y-2.5" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <div className="flex items-center justify-between">
                  <div className="font-semibold flex items-center gap-1.5">
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                    <span>昼夜自动切换皮肤（07:00 日间 / 19:00 夜间）</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSaveSettings({ auto_day_night: settings.auto_day_night === '1' ? '0' : '1' })}
                    className="px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition"
                    style={
                      settings.auto_day_night === '1'
                        ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                        : { backgroundColor: 'var(--desk-card)', color: 'var(--desk-muted)', border: '1px solid var(--desk-border)' }
                    }
                  >
                    {settings.auto_day_night === '1' ? '已开启' : '未开启'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[11px] flex items-center gap-1" style={{ color: 'var(--desk-muted)' }}><Sun className="w-3 h-3" /> 日间皮肤</span>
                    <select
                      value={settings.day_theme || 'aurora'}
                      onChange={(e) => onSaveSettings({ day_theme: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-xl border text-xs outline-none"
                      style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    >
                      {THEMES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] flex items-center gap-1" style={{ color: 'var(--desk-muted)' }}><Moon className="w-3 h-3" /> 夜间皮肤</span>
                    <select
                      value={settings.night_theme || 'forest'}
                      onChange={(e) => onSaveSettings({ night_theme: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-xl border text-xs outline-none"
                      style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    >
                      {THEMES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                  </label>
                </div>
              </div>

              {/* #5 Global Font Pack & UI Scale */}
              <div className="p-3.5 rounded-2xl border space-y-3" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <div className="font-semibold flex items-center gap-1.5">
                  <Type className="w-3.5 h-3.5" style={{ color: 'var(--desk-accent-strong)' }} />
                  <span>全局字体包 & 界面缩放密度</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  {FONT_PACKS.map((fp) => {
                    const active = (settings.font_family || 'system') === fp.id;
                    return (
                      <button
                        key={fp.id}
                        type="button"
                        onClick={() => onSaveSettings({ font_family: fp.id })}
                        className="p-2 rounded-xl border text-left cursor-pointer transition"
                        style={
                          active
                            ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }
                            : { backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }
                        }
                      >
                        <div className="font-semibold text-[11px]">{fp.label}</div>
                        <div className="text-[10px] opacity-70 mt-0.5">{fp.sample}</div>
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>界面字号缩放</span>
                  <div className="flex items-center gap-1">
                    {['90', '95', '100', '105', '110'].map((sc) => {
                      const active = String(settings.ui_scale || '100') === sc;
                      return (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => onSaveSettings({ ui_scale: sc })}
                          className="px-2.5 py-1 rounded-lg border text-[11px] font-mono cursor-pointer"
                          style={
                            active
                              ? { backgroundColor: 'var(--desk-accent)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', fontWeight: 600 }
                              : { backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }
                          }
                        >
                          {sc}%
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* #27 Custom Accent Color Picker */}
              <div className="p-3.5 rounded-2xl border space-y-2.5" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <div className="flex items-center justify-between">
                  <div className="font-semibold">主题强调色调色盘（自定义主色）</div>
                  {settings.custom_accent && (
                    <button
                      type="button"
                      onClick={() => onSaveSettings({ custom_accent: '' })}
                      className="text-[11px] underline cursor-pointer"
                      style={{ color: 'var(--desk-muted)' }}
                    >
                      恢复皮肤默认
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { hex: '', label: '默认' },
                    { hex: '#10b981', label: '森林绿' },
                    { hex: '#3b82f6', label: '克莱因蓝' },
                    { hex: '#6366f1', label: '星云紫' },
                    { hex: '#f97316', label: '落日橙' },
                    { hex: '#ec4899', label: '樱花粉' },
                    { hex: '#06b6d4', label: '松石青' },
                    { hex: '#e11d48', label: '绯红' },
                  ].map((sw) => {
                    const active = (settings.custom_accent || '') === sw.hex;
                    return (
                      <button
                        key={sw.label}
                        type="button"
                        onClick={() => onSaveSettings({ custom_accent: sw.hex })}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] cursor-pointer transition"
                        style={{
                          backgroundColor: active ? 'var(--desk-accent-soft)' : 'var(--desk-card)',
                          borderColor: active ? 'var(--desk-accent)' : 'var(--desk-border)',
                          fontWeight: active ? 600 : 400,
                        }}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-black/15"
                          style={{ backgroundColor: sw.hex || 'var(--desk-accent)' }}
                        />
                        <span>{sw.label}</span>
                      </button>
                    );
                  })}
                  <label className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border text-[11px] cursor-pointer" style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}>
                    <input
                      type="color"
                      value={settings.custom_accent || '#6366f1'}
                      onChange={(e) => onSaveSettings({ custom_accent: e.target.value })}
                      className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0"
                    />
                    <span>自由取色</span>
                  </label>
                </div>
              </div>

              {/* #30 Homepage Modular Visibility & Layout Presets */}
              <div className="p-3.5 rounded-2xl border space-y-2.5" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold">主页模块自由显隐 & 排版预设</div>
                  <div className="flex items-center gap-1">
                    {[
                      { label: '全能仪表盘', cfg: { news: true, topRow: true, goals: true, bottomRow: true } },
                      { label: '极简专注台', cfg: { news: false, topRow: true, goals: false, bottomRow: true } },
                      { label: '紧凑信息流', cfg: { news: true, topRow: true, goals: true, bottomRow: false } },
                    ].map((pr) => (
                      <button
                        key={pr.label}
                        type="button"
                        onClick={() => onSaveSettings({ home_layout_json: JSON.stringify(pr.cfg) })}
                        className="px-2 py-0.5 rounded-lg border text-[10px] font-medium cursor-pointer hover:opacity-85"
                        style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                      >
                        {pr.label}
                      </button>
                    ))}
                  </div>
                </div>
                {(() => {
                  let cur = { news: true, topRow: true, goals: true, bottomRow: true };
                  try { cur = { ...cur, ...JSON.parse(settings.home_layout_json || '{}') }; } catch { /* ignore */ }
                  const toggleKey = (k) => onSaveSettings({ home_layout_json: JSON.stringify({ ...cur, [k]: !cur[k] }) });
                  return (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {[
                        { k: 'news', label: '每日要闻' },
                        { k: 'topRow', label: '待办 · 总览 · 阅读' },
                        { k: 'goals', label: '方向推进' },
                        { k: 'bottomRow', label: '热力图 · 图表 · 复盘' },
                      ].map((it) => (
                        <button
                          key={it.k}
                          type="button"
                          onClick={() => toggleKey(it.k)}
                          className="px-2.5 py-1.5 rounded-xl border text-[11px] font-medium cursor-pointer transition flex items-center justify-between"
                          style={
                            cur[it.k]
                              ? { backgroundColor: 'var(--desk-accent-soft)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-strong)' }
                              : { backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }
                          }
                        >
                          <span className="truncate">{it.label}</span>
                          <span>{cur[it.k] ? '✓' : '○'}</span>
                        </button>
                      ))}
                    </div>
                  );
                })()}
              </div>

              {/* #10 Frameless TitleBar Window Controls Style */}
              <div className="p-3.5 rounded-2xl border flex items-center justify-between gap-2" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <div>
                  <div className="font-semibold">顶部窗口控制按钮风格（桌面端）</div>
                  <div className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>切换 Windows 极简图标或 macOS 三色圆点</div>
                </div>
                <div className="flex items-center gap-1.5">
                  {[
                    { id: 'windows', label: 'Windows 极简' },
                    { id: 'macos', label: 'macOS 三色点' },
                  ].map((st) => {
                    const active = (settings.window_controls_style || 'windows') === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => onSaveSettings({ window_controls_style: st.id })}
                        className="px-3 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer"
                        style={
                          active
                            ? { backgroundColor: 'var(--desk-accent)', borderColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
                            : { backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }
                        }
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : tab === 'ai' ? (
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
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">
                      API Key（{settings.ai_api_key_encrypted ? '系统 DPAPI / safeStorage 加密存储' : '仅存本机 SQLite，接口脱敏不回显'}）
                    </span>
                    {settings.ai_api_key_set && (
                      <button
                        type="button"
                        onClick={handleClearKey}
                        className="text-[11px] font-medium cursor-pointer hover:underline"
                        style={{ color: 'var(--desk-danger-text)' }}
                      >
                        清除已存 Key
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder={
                        settings.ai_api_key_set
                          ? `已安全保存（${settings.ai_api_key_masked || '••••'}），留空保持不变`
                          : 'sk-xxxxxxxxxxxxxxxx（本地 Ollama 可留空）'
                      }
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t" style={{ borderColor: 'var(--desk-border)' }}>
                  <label className="block space-y-1">
                    <span className="font-medium text-[11px]" style={{ color: 'var(--desk-muted)' }}>向量模型 Embedding（可选，留空自动推断）</span>
                    <input
                      type="text"
                      value={embModel}
                      onChange={(e) => setEmbModel(e.target.value)}
                      placeholder="例如：text-embedding-3-small / nomic-embed-text"
                      className="w-full px-3 py-1.5 rounded-xl border outline-none font-mono text-[11px]"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-medium text-[11px]" style={{ color: 'var(--desk-muted)' }}>Embedding 接口地址（可选，默认复用 Base URL）</span>
                    <input
                      type="text"
                      value={embBaseUrl}
                      onChange={(e) => setEmbBaseUrl(e.target.value)}
                      placeholder="例如：http://127.0.0.1:11434/v1"
                      className="w-full px-3 py-1.5 rounded-xl border outline-none font-mono text-[11px]"
                      style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
                    />
                  </label>
                </div>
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
                <a
                  href="/api/system/logs"
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border font-medium"
                  style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
                  title="导出运行与错误诊断日志"
                >
                  <Download className="w-3.5 h-3.5" /> 导出诊断日志
                </a>
              </div>

              {/* #4 In-App Update Check & #29 Onboarding Re-launch */}
              <div className="p-3.5 rounded-2xl border space-y-2.5" style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">软件更新与新手引导</div>
                    <div className="text-[11px]" style={{ color: 'var(--desk-muted)' }}>
                      系统已开启每日自动快照（滚动保留最近 14 份）；点击检查 GitHub 最新正式版
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onOpenOnboarding && (
                      <button
                        type="button"
                        onClick={() => { onClose(); onOpenOnboarding(); }}
                        className="px-2.5 py-1.5 rounded-xl border text-[11px] font-medium cursor-pointer hover:opacity-85"
                        style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}
                      >
                        重新打开引导
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={checkingUpdate}
                      onClick={async () => {
                        setCheckingUpdate(true);
                        try {
                          if (window.mossDesktop?.checkForUpdate) {
                            const nat = await window.mossDesktop.checkForUpdate();
                            if (nat?.packaged && nat.ok) {
                              setUpdateInfo({
                                currentVersion: nat.currentVersion,
                                latestVersion: nat.latestVersion,
                                hasUpdate: nat.hasUpdate,
                                releaseUrl: 'https://github.com/XTU-Mathman/MossDesk/releases/latest',
                                native: true,
                              });
                              return;
                            }
                          }
                          if (onCheckUpdate) {
                            const res = await onCheckUpdate();
                            setUpdateInfo(res);
                          }
                        } finally {
                          setCheckingUpdate(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                    >
                      {checkingUpdate ? '检查中...' : '检查 GitHub 更新'}
                    </button>
                  </div>
                </div>
                {updateInfo && (
                  <div className="p-2.5 rounded-xl border text-[11px] flex flex-wrap items-center justify-between gap-2" style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border)' }}>
                    <span>
                      {updateInfo.offline
                        ? `当前版本 v${updateInfo.currentVersion}（暂无法连接 GitHub，请稍后重试）`
                        : updateInfo.hasUpdate
                          ? `🎉 发现新版 v${updateInfo.latestVersion}（当前 v${updateInfo.currentVersion}）`
                          : `✅ 当前已是最新版本 v${updateInfo.currentVersion}`}
                      {updaterState?.status === 'downloading' ? ` · 正在下载 ${updaterState.percent}%` : ''}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {updateInfo.native && updateInfo.hasUpdate && updaterState?.status !== 'downloaded' && (
                        <button
                          type="button"
                          onClick={() => window.mossDesktop?.downloadUpdate?.()}
                          className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                          style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
                        >
                          自动下载更新
                        </button>
                      )}
                      {updaterState?.status === 'downloaded' && (
                        <button
                          type="button"
                          onClick={() => window.mossDesktop?.installUpdate?.()}
                          className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                          style={{ backgroundColor: 'var(--desk-green-bg)', color: 'var(--desk-green-text)' }}
                        >
                          立即重启安装
                        </button>
                      )}
                      <a
                        href={updateInfo.releaseUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="underline font-semibold"
                        style={{ color: 'var(--desk-accent-strong)' }}
                      >
                        前往 Releases →
                      </a>
                    </div>
                  </div>
                )}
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
