export const MODULES = [
  { id: 'temp', name: '临时任务', icon: '⚡' },
  { id: 'research', name: '学习', icon: '📚' },
  { id: 'reading', name: '语言', icon: '🌐' },
  { id: 'fitness', name: '工作', icon: '💼' },
  { id: 'finance', name: '其他事项', icon: '📦' },
];

export const MODULE_MAP = Object.fromEntries(MODULES.map((m) => [m.id, m]));

export const WALLPAPER_PRESETS = [
  { id: 'none', label: '关闭壁纸', css: '' },
  { id: 'aurora-mist', label: '极光晨雾', css: 'linear-gradient(135deg, #c7d2fe 0%, #a7f3d0 48%, #fbcfe8 100%)' },
  { id: 'matcha-hills', label: '抹茶山岚', css: 'linear-gradient(140deg, #dcfce7 0%, #ecfccb 45%, #fef9c3 100%)' },
  { id: 'midnight-stars', label: '午夜星海', css: 'radial-gradient(circle at 20% 20%, #312e81 0%, #0f172a 55%, #020617 100%)' },
  { id: 'warm-paper', label: '暖阳纸韵', css: 'linear-gradient(135deg, #fef3c7 0%, #ffedd5 50%, #fce7f3 100%)' },
  { id: 'morandi-silk', label: '莫兰迪丝绸', css: 'linear-gradient(135deg, #cbd5e1 0%, #d8b4fe 45%, #bae6fd 100%)' },
];

export const THEMES = [
  { id: 'matcha', label: '森系抹茶', desc: '柔和圆角 · 清新自然', dot: '#5e8b49' },
  { id: 'paper', label: '暖纸极简', desc: '温润米白 · 舒适护眼', dot: '#8c6d46' },
  { id: 'forest', label: '静谧深林', desc: '深绿暗色 · 夜间专注', dot: '#8ec07c' },
  { id: 'aurora', label: '液态玻璃', desc: '极光渐变 · 高透磨砂', dot: '#6366f1' },
  { id: 'retro', label: '复古手账', desc: '方格纸纹 · 粗框立体', dot: '#f59e0b' },
  { id: 'cyber', label: '赛博终端', desc: '暗夜点阵 · 霓虹等宽', dot: '#22d3ee' },
  { id: 'ink', label: '典雅书卷', desc: '宣纸衬线 · 朱砂印红', dot: '#b83b32' },
];

export const AI_PRESETS = [
  { label: 'DeepSeek 官方', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { label: '通义千问 (DashScope)', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { label: 'Kimi (Moonshot)', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  { label: 'Gemini (OpenAI 兼容)', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash' },
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { label: '本地 Ollama (离线免费)', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b' },
];

export function formatBytes(bytes = 0) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function shiftDateStr(baseDateStr, offsetDays) {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + offsetDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function getWeekBounds(refDateStr) {
  const [y, m, d] = refDateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const jsDay = date.getDay();
  const diffToMon = jsDay === 0 ? -6 : 1 - jsDay;
  const mon = new Date(date);
  mon.setDate(date.getDate() + diffToMon);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  const fmt = (dt) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  return { start: fmt(mon), end: fmt(sun) };
}

export function getIsoWeekNumber(date = new Date()) {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  return Math.ceil((((temp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
}
