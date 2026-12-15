import React from 'react';
import { AlertTriangle, RotateCcw, FileDown } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('[MossDesk ErrorBoundary]', error, info?.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const msg = this.state.error?.message || '界面渲染出现意外异常';
    return (
      <div className="flex-1 min-h-[260px] flex items-center justify-center p-6">
        <div className="desk-card max-w-md w-full rounded-2xl p-6 text-center space-y-3 shadow-xl">
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{ backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)' }}
          >
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="text-sm font-bold" style={{ color: 'var(--desk-text)' }}>
            {this.props.label ? `「${this.props.label}」暂时遇到了一点问题` : '页面渲染遇到异常（已拦截防白屏）'}
          </div>
          <div
            className="text-[11px] font-mono p-2.5 rounded-xl border text-left break-all max-h-28 overflow-y-auto"
            style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-muted)' }}
          >
            {msg}
          </div>
          <div className="flex items-center justify-center gap-2 pt-1 text-xs">
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, error: null });
                this.props.onReset?.();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
            >
              <RotateCcw className="w-3.5 h-3.5" /> 重新恢复本页
            </button>
            <a
              href="/api/system/logs"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border font-medium"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)', color: 'var(--desk-text)' }}
            >
              <FileDown className="w-3.5 h-3.5" /> 导出诊断日志
            </a>
          </div>
        </div>
      </div>
    );
  }
}
