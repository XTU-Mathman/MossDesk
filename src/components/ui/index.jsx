import React from 'react';
import { X } from 'lucide-react';
import VirtualList from './VirtualList.jsx';

export { VirtualList };

export function Button({
  variant = 'secondary', // 'primary' | 'secondary' | 'soft' | 'danger' | 'ghost'
  size = 'sm', // 'xs' | 'sm' | 'md'
  className = '',
  style = {},
  children,
  ...rest
}) {
  const sizeCls = size === 'xs'
    ? 'px-2 py-1 text-[11px] rounded-lg'
    : size === 'md'
      ? 'px-4 py-2 text-xs rounded-xl'
      : 'px-3 py-1.5 text-xs rounded-xl';

  const variantStyle = {
    primary: { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)', border: '1px solid transparent' },
    soft: { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)', border: '1px solid transparent' },
    secondary: { backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)', border: '1px solid var(--desk-border)' },
    danger: { backgroundColor: 'transparent', color: '#e11d48', border: '1px solid rgba(225,29,72,0.35)' },
    ghost: { backgroundColor: 'transparent', color: 'var(--desk-muted)', border: '1px solid transparent' },
  }[variant] || {};

  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-1.5 font-semibold cursor-pointer transition hover:opacity-85 disabled:opacity-50 disabled:cursor-not-allowed ${sizeCls} ${className}`}
      style={{ ...variantStyle, ...style }}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Badge({ tone = 'neutral', className = '', children }) {
  const styles = {
    neutral: { backgroundColor: 'var(--desk-card)', color: 'var(--desk-muted)' },
    accent: { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' },
    success: { backgroundColor: 'rgba(16,185,129,0.14)', color: '#059669' },
    warning: { backgroundColor: 'rgba(245,158,11,0.14)', color: '#d97706' },
    danger: { backgroundColor: 'rgba(244,63,94,0.14)', color: '#e11d48' },
  }[tone] || {};

  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${className}`} style={styles}>
      {children}
    </span>
  );
}

export function SegmentedTabs({ options = [], value, onChange, className = '' }) {
  return (
    <div
      className={`inline-flex items-center p-0.5 rounded-xl border ${className}`}
      style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-rail)' }}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange?.(opt.id)}
            className="px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition inline-flex items-center gap-1"
            style={active
              ? { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
              : { color: 'var(--desk-muted)' }}
          >
            {opt.icon}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function EmptyState({ icon = '✨', title = '暂无内容', description = '', actionLabel = '', onAction, secondaryLabel = '', onSecondaryAction }) {
  return (
    <div className="py-12 px-4 flex flex-col items-center justify-center text-center gap-2">
      <div className="w-12 h-12 rounded-2xl flex items-center justify-center text-xl mb-1" style={{ backgroundColor: 'var(--desk-accent-soft)' }}>
        {icon}
      </div>
      <div className="text-xs font-bold" style={{ color: 'var(--desk-text)' }}>{title}</div>
      {description && (
        <p className="text-[11px] max-w-sm leading-relaxed" style={{ color: 'var(--desk-muted)' }}>{description}</p>
      )}
      {(actionLabel || secondaryLabel) && (
        <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
          {actionLabel && onAction && (
            <Button variant="primary" size="sm" onClick={onAction}>{actionLabel}</Button>
          )}
          {secondaryLabel && onSecondaryAction && (
            <Button variant="secondary" size="sm" onClick={onSecondaryAction}>{secondaryLabel}</Button>
          )}
        </div>
      )}
    </div>
  );
}

export function SkeletonList({ rows = 4, height = 56, className = '' }) {
  return (
    <div className={`space-y-2.5 ${className}`} aria-busy="true" aria-label="加载中">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="ui-skeleton w-full" style={{ height: `${height}px`, borderRadius: 'var(--ui-radius-md)' }} />
      ))}
    </div>
  );
}

export function SkeletonTabView() {
  return (
    <div className="flex-1 min-h-0 p-4 space-y-3" aria-busy="true" aria-label="板块加载中">
      <div className="ui-skeleton h-10 w-56" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="ui-skeleton h-24 w-full" />
        <div className="ui-skeleton h-24 w-full" />
        <div className="ui-skeleton h-24 w-full" />
      </div>
      <div className="ui-skeleton h-64 w-full" />
    </div>
  );
}

export function ModalShell({
  open,
  onClose,
  icon,
  title,
  subtitle,
  headerRight = null,
  maxWidth = 'max-w-5xl',
  heightClass = 'max-h-[88vh]',
  zIndexClass = 'z-[72]',
  children,
}) {
  if (!open) return null;
  return (
    <div
      className={`fixed inset-0 ${zIndexClass} bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5`}
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div
        className={`w-full ${maxWidth} ${heightClass} rounded-3xl border flex flex-col overflow-hidden`}
        style={{
          backgroundColor: 'var(--desk-card)',
          borderColor: 'var(--desk-border)',
          color: 'var(--desk-text)',
          boxShadow: 'var(--ui-elev-modal)',
        }}
      >
        <div
          className="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
          style={{ borderColor: 'var(--desk-border)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {icon && (
              <div
                className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }}
              >
                {icon}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">{title}</h2>
              {subtitle && (
                <p className="text-[11px] truncate" style={{ color: 'var(--desk-muted)' }}>{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerRight}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer hover:opacity-80"
              style={{ borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
              title="关闭 (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
