/**
 * Shared reader theme palettes, note highlight colors, storage keys, and hotkey helpers
 * extracted from BookReaderModal.jsx (#4.3).
 */

export const READER_THEMES = [
  {
    id: 'paper',
    label: '护眼米纸',
    bg: '#f6f1e6',
    panelBg: '#efe9db',
    text: '#2e2923',
    muted: '#756b5e',
    border: '#e2d7c2',
    codeBg: '#ece4d3',
    quoteBg: '#efe8d9',
    accent: '#7a5c36',
  },
  {
    id: 'sage',
    label: '浅豆沙绿',
    bg: '#e9f1e5',
    panelBg: '#dfead9',
    text: '#243123',
    muted: '#5f715d',
    border: '#cde0c6',
    codeBg: '#dce8d7',
    quoteBg: '#e1ecd9',
    accent: '#466e34',
  },
  {
    id: 'parchment',
    label: '暖灰羊皮',
    bg: '#eceae4',
    panelBg: '#e2dfd8',
    text: '#2d2d2a',
    muted: '#6e6e68',
    border: '#d6d2c8',
    codeBg: '#e1ded6',
    quoteBg: '#e4e1da',
    accent: '#596b54',
  },
  {
    id: 'night',
    label: '夜间深墨',
    bg: '#191f1b',
    panelBg: '#141a16',
    text: '#dde5dd',
    muted: '#94a495',
    border: '#2d3930',
    codeBg: '#222c25',
    quoteBg: '#1f2822',
    accent: '#8ec07c',
  },
];

export const NOTE_COLORS = [
  { id: 'green', label: '抹茶绿', bar: '#5e8b49', bg: 'rgba(94, 139, 73, 0.14)' },
  { id: 'amber', label: '琥珀黄', bar: '#d4942a', bg: 'rgba(212, 148, 42, 0.16)' },
  { id: 'blue', label: '天空蓝', bar: '#4a85b5', bg: 'rgba(74, 133, 181, 0.15)' },
  { id: 'pink', label: '樱花粉', bar: '#c96f84', bg: 'rgba(201, 111, 132, 0.15)' },
];

export const PREFS_KEY = 'mossdesk_reader_prefs_v3';
export const TABS_KEY = 'mossdesk_reader_tabs_v1';
export const HOTKEYS_KEY = 'mossdesk_reader_hotkeys_v1';

export const DEFAULT_HOTKEYS = {
  nextPage: 'ArrowRight',
  prevPage: 'ArrowLeft',
  addBookmark: 'Ctrl+D',
  toggleSearch: 'Ctrl+F',
  toggleAi: 'Alt+A',
  toggleFullscreen: 'Alt+F',
  bossKey: 'Alt+B',
};

export const HOTKEY_LABELS = [
  { id: 'nextPage', label: '下一页 / 向下翻页' },
  { id: 'prevPage', label: '上一页 / 向上翻页' },
  { id: 'addBookmark', label: '快速添加书签' },
  { id: 'toggleSearch', label: '打开书内搜索' },
  { id: 'toggleAi', label: '呼出 / 收起 AI 伴读' },
  { id: 'toggleFullscreen', label: '切换专注全屏' },
  { id: 'bossKey', label: '一键老板键（瞬间回到工作台）' },
];

export function formatKeyEvent(e) {
  const parts = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey && e.key.length > 1) parts.push('Shift');
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (!['Control', 'Alt', 'Shift', 'Meta'].includes(key)) parts.push(key);
  return parts.join('+');
}

export function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function loadHotkeys() {
  try {
    const raw = localStorage.getItem(HOTKEYS_KEY);
    return raw ? { ...DEFAULT_HOTKEYS, ...JSON.parse(raw) } : { ...DEFAULT_HOTKEYS };
  } catch {
    return { ...DEFAULT_HOTKEYS };
  }
}
