import React from 'react';
import { Sparkles, RefreshCw, MessageSquare, Settings, Clock } from 'lucide-react';

export default function AiReviewCard({
  review,
  aiConfigured,
  aiModel,
  generating,
  onRegenerate,
  onOpenChat,
  onOpenSettings,
  onOpenTimeline,
}) {
  const highlight = review?.highlight || '点击右上角“生成复盘”，结合本周任务与目标生成结构化复盘摘要。';
  const issue = review?.issue || (aiConfigured ? '准备就绪，可分析本周高优任务积压与节奏分布。' : '当前尚未配置 AI API Key，点击“生成复盘”可先使用本地统计引擎。');
  const advice = review?.advice || '配置自己的大模型 API（DeepSeek / 通义千问 / Gemini / Ollama）后，可获得深度个性化建议。';

  return (
    <div className="desk-card rounded-2xl p-3 flex flex-col justify-between gap-2 h-full">
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-xs font-semibold flex items-center gap-1.5 shrink-0">
            <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--desk-accent-strong)' }} />
            <span>AI 智能复盘</span>
          </h2>
          <span
            className="text-xs px-2 py-0.5 rounded-full truncate"
            style={{ backgroundColor: 'var(--desk-neutral-bg)', color: 'var(--desk-muted)' }}
          >
            {review ? `${review.model}` : (aiConfigured ? `引擎：${aiModel}` : '本地统计模式')}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenTimeline && (
            <button
              type="button"
              onClick={onOpenTimeline}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border text-xs font-medium cursor-pointer transition hover:opacity-85"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
              title="打开每日时间轴全景复盘"
            >
              <Clock className="w-3 h-3" style={{ color: 'var(--desk-accent-strong)' }} />
              <span>今日足迹</span>
            </button>
          )}
          {!aiConfigured && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border text-xs font-medium cursor-pointer transition hover:opacity-85"
              style={{ backgroundColor: 'var(--desk-amber-bg)', borderColor: 'var(--desk-amber-border)', color: 'var(--desk-amber-text)' }}
            >
              <Settings className="w-3 h-3" />
              <span>配置 AI</span>
            </button>
          )}
          <button
            type="button"
            onClick={onRegenerate}
            disabled={generating}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-medium cursor-pointer transition hover:opacity-85 disabled:opacity-50"
            style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
          >
            <RefreshCw className={`w-3 h-3 ${generating ? 'animate-spin' : ''}`} />
            <span>{generating ? '生成中...' : (review ? '重新生成' : '生成复盘')}</span>
          </button>
          <button
            type="button"
            onClick={onOpenChat}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-medium cursor-pointer transition hover:opacity-90"
            style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
          >
            <MessageSquare className="w-3 h-3" />
            <span>对话</span>
          </button>
        </div>
      </div>

      <div className="grid grid-rows-3 gap-2 flex-1 min-h-0">
        <div
          className="rounded-xl px-3 py-2 border flex flex-col justify-center gap-1 min-h-0 overflow-y-auto desk-scrollbar"
          style={{ backgroundColor: 'var(--desk-green-bg)', borderColor: 'var(--desk-green-border)' }}
        >
          <div className="text-xs font-semibold flex items-center gap-1.5 shrink-0" style={{ color: 'var(--desk-green-text)' }}>
            <span className="w-1.5 h-1.5 rounded-full bg-current" />
            <span>本周亮点</span>
          </div>
          <p className="text-xs leading-relaxed whitespace-pre-line" style={{ color: 'var(--desk-text)' }}>{highlight}</p>
        </div>

        <div
          className="rounded-xl px-3 py-2 border flex flex-col justify-center gap-1 min-h-0 overflow-y-auto desk-scrollbar"
          style={{ backgroundColor: 'var(--desk-amber-bg)', borderColor: 'var(--desk-amber-border)' }}
        >
          <div className="text-xs font-semibold flex items-center gap-1.5 shrink-0" style={{ color: 'var(--desk-amber-text)' }}>
            <span className="w-1.5 h-1.5 rounded-full bg-current" />
            <span>当前问题</span>
          </div>
          <p className="text-xs leading-relaxed whitespace-pre-line" style={{ color: 'var(--desk-text)' }}>{issue}</p>
        </div>

        <div
          className="rounded-xl px-3 py-2 border flex flex-col justify-center gap-1 min-h-0 overflow-y-auto desk-scrollbar"
          style={{ backgroundColor: 'var(--desk-neutral-bg)', borderColor: 'var(--desk-border)' }}
        >
          <div className="text-xs font-semibold flex items-center gap-1.5 shrink-0" style={{ color: 'var(--desk-accent-strong)' }}>
            <span className="w-1.5 h-1.5 rounded-full bg-current" />
            <span>下周建议</span>
          </div>
          <p className="text-xs leading-relaxed whitespace-pre-line" style={{ color: 'var(--desk-text)' }}>{advice}</p>
        </div>
      </div>
    </div>
  );
}
