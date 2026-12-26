/**
 * Pure file classification & 3-level group tree helpers extracted from FileVaultView.jsx (#4.3).
 */

export const CODE_EXTS = new Set([
  'js', 'jsx', 'ts', 'tsx', 'py', 'java', 'c', 'cpp', 'h', 'hpp', 'cs', 'go', 'rs',
  'rb', 'php', 'sql', 'json', 'yaml', 'yml', 'toml', 'xml', 'html', 'css', 'scss',
  'sh', 'bash', 'ps1', 'bat', 'r', 'm', 'vue', 'svelte', 'ini', 'env',
]);
export const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac']);
export const VIDEO_EXTS = new Set(['mp4', 'webm', 'mkv', 'mov', 'm4v']);
export const OFFICE_EXTS = new Set(['docx', 'xlsx', 'csv', 'tsv']);
export const GROUP_SEP = ' / ';
export const MAX_GROUP_DEPTH = 3;

export function getGroupDepth(path = '') {
  return String(path || '').split(GROUP_SEP).filter(Boolean).length;
}

export function getGroupShortName(path = '') {
  const parts = String(path || '').split(GROUP_SEP).filter(Boolean);
  return parts[parts.length - 1] || String(path || '');
}

export function isInGroupOrDescendant(fileModule = '', groupPath = '') {
  if (!groupPath) return false;
  const fm = String(fileModule || '');
  return fm === groupPath || fm.startsWith(`${groupPath}${GROUP_SEP}`);
}

export function buildGroupTree(paths = []) {
  const roots = [];
  const nodeMap = new Map();

  const ensureNode = (fullPath) => {
    if (nodeMap.has(fullPath)) return nodeMap.get(fullPath);
    const parts = fullPath.split(GROUP_SEP).filter(Boolean).slice(0, MAX_GROUP_DEPTH);
    if (!parts.length) return null;
    const normalized = parts.join(GROUP_SEP);
    if (nodeMap.has(normalized)) return nodeMap.get(normalized);
    const node = {
      path: normalized,
      name: parts[parts.length - 1],
      depth: parts.length,
      children: [],
    };
    nodeMap.set(normalized, node);
    if (parts.length === 1) {
      roots.push(node);
    } else {
      const parentPath = parts.slice(0, -1).join(GROUP_SEP);
      const parent = ensureNode(parentPath);
      if (parent && !parent.children.some((c) => c.path === normalized)) {
        parent.children.push(node);
      }
    }
    return node;
  };

  for (const raw of paths) {
    const cleaned = String(raw || '').trim();
    if (cleaned) ensureNode(cleaned);
  }
  return roots;
}

export function flattenGroupTree(nodes = [], out = []) {
  for (const n of nodes) {
    out.push(n);
    if (n.children?.length) flattenGroupTree(n.children, out);
  }
  return out;
}

export function getExt(name = '') {
  const m = String(name).toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : '';
}

export function getFileKind(f) {
  const ext = getExt(f?.original_name);
  if (f?.category === 'image' || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].includes(ext)) return 'image';
  if (f?.category === 'pdf' || ext === 'pdf') return 'pdf';
  if (OFFICE_EXTS.has(ext)) return 'office';
  if (AUDIO_EXTS.has(ext) || String(f?.mime_type || '').startsWith('audio/')) return 'audio';
  if (VIDEO_EXTS.has(ext) || String(f?.mime_type || '').startsWith('video/')) return 'video';
  if (CODE_EXTS.has(ext)) return 'code';
  if (f?.category === 'ebook' || ext === 'epub') return 'ebook';
  if (f?.category === 'text' || ['md', 'txt', 'tex'].includes(ext)) return 'text';
  return 'document';
}

export function parseTags(raw) {
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw;
    return Array.isArray(arr) ? arr.filter(Boolean) : [];
  } catch {
    return [];
  }
}
