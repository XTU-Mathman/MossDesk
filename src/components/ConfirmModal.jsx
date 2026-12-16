import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { registerConfirmListener } from '../utils/confirmDialog.js';

export default function ConfirmModal() {
  const [req, setReq] = useState(null);

  useEffect(() => {
    return registerConfirmListener((next) => {
      setReq(next);
    });
  }, []);

  useEffect(() => {
    if (!req) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        req.resolve(false);
        setReq(null);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        req.resolve(true);
        setReq(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [req]);

  if (!req) return null;

  const close = (result) => {
    const r = req;
    setReq(null);
    r.resolve(result);
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[3px]"
      onClick={(e) => { if (e.target === e.currentTarget) close(false); }}
    >
      <div
        className="w-full max-w-sm desk-card rounded-2xl overflow-hidden shadow-2xl border text-xs view-enter"
        style={{ borderColor: 'var(--desk-border-strong)' }}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-2"
          style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}
        >
          <span className="text-sm font-bold flex items-center gap-2">
            <span
              className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
              style={
                req.danger
                  ? { backgroundColor: 'var(--desk-danger-bg)', color: 'var(--desk-danger-text)' }
                  : { backgroundColor: 'var(--desk-accent-soft)', color: 'var(--desk-accent-strong)' }
              }
            >
              <AlertTriangle className="w-3.5 h-3.5" />
            </span>
            <span>{req.title || '确认操作'}</span>
          </span>
          <button
            type="button"
            onClick={() => close(false)}
            className="p-1 rounded-lg opacity-65 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2">
          <div className="text-[13px] font-medium leading-relaxed" style={{ color: 'var(--desk-text)' }}>
            {req.message}
          </div>
          {req.detail && (
            <div className="text-[11px] leading-relaxed" style={{ color: 'var(--desk-muted)' }}>
              {req.detail}
            </div>
          )}
        </div>

        <div
          className="px-4 py-2.5 border-t flex items-center justify-end gap-2"
          style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)' }}
        >
          <button
            type="button"
            onClick={() => close(false)}
            className="px-3.5 py-1.5 rounded-xl border font-medium cursor-pointer hover:opacity-85"
            style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card)', color: 'var(--desk-text)' }}
          >
            {req.cancelText || '取消'}
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => close(true)}
            className="px-4 py-1.5 rounded-xl font-semibold cursor-pointer hover:opacity-90"
            style={
              req.danger
                ? { backgroundColor: '#dc2626', color: '#ffffff' }
                : { backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }
            }
          >
            {req.confirmText || '确认删除'}
          </button>
        </div>
      </div>
    </div>
  );
}
