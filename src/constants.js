export const MODULES = [
  { id: 'temp', name: '临时任务', icon: '⚡' },
  { id: 'research', name: '科研', icon: '🔬' },
  { id: 'reading', name: '阅读', icon: '📖' },
  { id: 'fitness', name: '健身', icon: '🏃' },
  { id: 'finance', name: '理财', icon: '💰' },
];

export const MODULE_MAP = Object.fromEntries(MODULES.map((m) => [m.id, m]));

export const THEMES = [
  { id: 'matcha', label: '森系抹茶' },
  { id: 'paper', label: '暖纸极简' },
  { id: 'forest', label: '静谧深林' },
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
  return Math.ceil((((temp - yearStart) / 86400000) + 1) / 7);
}
