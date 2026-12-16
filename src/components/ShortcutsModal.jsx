import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

const SHORTCUT_GROUPS = [
  {
    title: '🌐 全局通用',
    items: [
      { keys: 'Ctrl + K', desc: '打开 Raycast 风格全局命令面板 / 全库搜索' },
      { keys: '?', desc: '打开 / 关闭本快捷键总览弹窗' },
      { keys: 'Esc', desc: '关闭当前弹窗、预览或取消编辑' },
    ],
  },
  {
    title: '📁 资料与知识库',
    items: [
      { keys: 'Ctrl + F', desc: '文档预览页内关键词查找与高亮跳转' },
      { keys: 'Ctrl + V', desc: '直接粘贴剪贴板截图或文件并自动上传' },
      { keys: 'Ctrl + S', desc: '知识库 Markdown 笔记即时落盘保存' },
      { keys: '/', desc: '笔记编辑器内呼出斜杠快捷插入菜单' },
      { keys: '双击分组名', desc: '就地重命名自定义分组并同步更新路径' },
    ],
  },
  {
    title: '🎯 任务与目标 / 书库 / 课程',
    items: [
      { keys: '双击任务标题', desc: '行内快速修改任务标题（Enter 保存）' },
      { keys: '右键卡片', desc: '书架书籍 / 在线课程弹出快捷操作菜单' },
      { keys: '← / →', desc: '电子书阅读器平滑翻页（支持双页模式）' },
    ],
  },
  {
    title: '🔤 英语背词与阅读',
    items: [
      { keys: 'Space', desc: '翻转单词卡片显示释义与真题例句' },
      { keys: '1 / 2 / 3 / 4', desc: 'SM-2 记忆评分（不认识 / 模糊 / 认识 / 秒杀）' },
      { keys: 'R / S', desc: '重播英美真人发音 / 收藏标星生词' },
      { keys: '双击或划选英文词', desc: '阅读与真题中划词即查并一键加入生词本' },
    ],
  },
];

export default function ShortcutsModal({ open, onClose }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[3px]"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div
        className="w-full max-w-2xl desk-card rounded-2xl overflow-hidden shadow-2xl border text-xs view-enter"
        style={{ borderColor: 'var(--desk-border-strong)' }}
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between"
          style={{ backgroundColor: 'var(--desk-sidebar)', borderColor: 'var(--desk-border)' }}
        >
          <span className="text-sm font-bold flex items-center gap-2">
            <Keyboard className="w-4 h-4" style={{ color: 'var(--desk-accent-strong)' }} />
            <span>MossDesk 全局快捷键与顺手操作总览</span>
          </span>
          <button type="button" onClick={onClose} className="p-1 rounded-lg opacity-65 hover:opacity-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[70vh] overflow-y-auto desk-scrollbar">
          {SHORTCUT_GROUPS.map((grp) => (
            <div
              key={grp.title}
              className="p-3.5 rounded-2xl border space-y-2.5"
              style={{ backgroundColor: 'var(--desk-card-soft)', borderColor: 'var(--desk-border)' }}
            >
              <div className="font-bold text-xs" style={{ color: 'var(--desk-accent-strong)' }}>
                {grp.title}
              </div>
              <div className="space-y-2">
                {grp.items.map((it) => (
                  <div key={it.keys} className="flex items-start justify-between gap-2.5">
                    <span className="text-[11px] leading-relaxed" style={{ color: 'var(--desk-text)' }}>{it.desc}</span>
                    <kbd
                      className="px-2 py-0.5 rounded-lg border font-mono text-[10px] font-semibold shrink-0"
                      style={{ backgroundColor: 'var(--desk-card)', borderColor: 'var(--desk-border-strong)', color: 'var(--desk-accent-strong)' }}
                    >
                      {it.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div
          className="px-5 py-2.5 border-t flex items-center justify-between text-[11px]"
          style={{ borderColor: 'var(--desk-border)', backgroundColor: 'var(--desk-card-soft)', color: 'var(--desk-muted)' }}
        >
          <span>提示：随时按 <kbd className="px-1.5 py-0.5 rounded border font-mono">?</kbd> 呼出或关闭此面板</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1 rounded-xl font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--desk-accent)', color: 'var(--desk-accent-fg)' }}
          >
            知道了
          </button>
        </div>
      </div>
    </div>
  );
}
