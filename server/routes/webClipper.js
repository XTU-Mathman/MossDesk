import { sanitizeSegment, saveUploadedFile, syncNoteToDisk } from '../storage.js';

function isBlockedHostname(hostname = '') {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h === '::1' || h === '0.0.0.0' || h.endsWith('.local')) return true;
  if (/^127\./.test(h)) return true;
  if (/^10\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  if (/^169\.254\./.test(h)) return true;
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  return false;
}

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&hellip;/gi, '…')
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&lsquo;|&rsquo;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try { return String.fromCodePoint(parseInt(hex, 16)); } catch { return ''; }
    })
    .replace(/&#(\d+);/g, (_, num) => {
      try { return String.fromCodePoint(Number(num)); } catch { return ''; }
    });
}

function resolveAbsUrl(raw = '', baseUrl = '') {
  const val = String(raw || '').trim();
  if (!val || val.startsWith('data:') || val.startsWith('javascript:')) return '';
  try {
    return new URL(val, baseUrl).toString();
  } catch {
    return val;
  }
}

export function extractReadableMarkdown(html = '', baseUrl = '') {
  const rawHtml = String(html || '');

  // Extract title from og:title, <title>, or <h1>
  const ogTitle = rawHtml.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1]
    || rawHtml.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1];
  const tagTitle = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const h1Title = rawHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]+>/g, '');

  let hostFallback = '网页剪藏';
  try { hostFallback = new URL(baseUrl).hostname; } catch { /* ignore */ }
  const title = decodeHtmlEntities((ogTitle || h1Title || tagTitle || hostFallback).replace(/\s+/g, ' ').trim()).slice(0, 120) || hostFallback;

  // Strip non-content tags
  let body = rawHtml
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|svg|iframe|form|button)[\s>][\s\S]*?<\/\1>/gi, '');

  // Prefer <article> or <main> container if substantive
  const articleMatch = body.match(/<article[\s>][\s\S]*?<\/article>/i);
  const mainMatch = body.match(/<main[\s>][\s\S]*?<\/main>/i);
  const bodyMatch = body.match(/<body[\s>][\s\S]*?<\/body>/i);

  let content = bodyMatch ? bodyMatch[0] : body;
  if (articleMatch && articleMatch[0].replace(/<[^>]+>/g, '').trim().length > 200) {
    content = articleMatch[0];
  } else if (mainMatch && mainMatch[0].replace(/<[^>]+>/g, '').trim().length > 200) {
    content = mainMatch[0];
  }

  content = content.replace(/<(nav|footer|aside)[\s>][\s\S]*?<\/\1>/gi, '');

  // Protect <pre> blocks first
  const codeBlocks = [];
  content = content.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, inner) => {
    const lang = inner.match(/class=["'][^"']*language-([a-z0-9_+-]+)/i)?.[1] || '';
    const text = decodeHtmlEntities(inner.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).trim();
    const idx = codeBlocks.length;
    codeBlocks.push(`\n\`\`\`${lang}\n${text}\n\`\`\`\n`);
    return `@@MOSS_CODE_${idx}@@`;
  });

  // Images
  content = content.replace(/<img\b([^>]*)>/gi, (_, attrs) => {
    const src = attrs.match(/(?:data-src|src)=["']([^"']+)["']/i)?.[1] || '';
    const abs = resolveAbsUrl(src, baseUrl);
    if (!abs) return '';
    const alt = decodeHtmlEntities(attrs.match(/alt=["']([^"']*)["']/i)?.[1] || '图片').replace(/[\[\]]/g, '');
    return `\n![${alt}](${abs})\n`;
  });

  // Links
  content = content.replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
    const abs = resolveAbsUrl(href, baseUrl);
    const txt = decodeHtmlEntities(label.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
    if (!abs || !txt) return txt;
    return `[${txt}](${abs})`;
  });

  // Headings
  content = content.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, lvl, inner) => {
    const hashes = '#'.repeat(Math.min(6, Math.max(1, Number(lvl))));
    const txt = inner.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    return txt ? `\n\n${hashes} ${txt}\n\n` : '';
  });

  // Blockquotes
  content = content.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner) => {
    const txt = inner.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim();
    if (!txt) return '';
    return `\n\n${txt.split('\n').map((l) => `> ${l.trim()}`).join('\n')}\n\n`;
  });

  // List items
  content = content.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => {
    const txt = inner.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    return txt ? `\n- ${txt}` : '';
  });

  // Inline formatting
  content = content
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) => `\`${inner.replace(/<[^>]+>/g, '')}\``)
    .replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner) => `**${inner.replace(/<[^>]+>/g, '').trim()}**`)
    .replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner) => `*${inner.replace(/<[^>]+>/g, '').trim()}*`)
    .replace(/<hr\s*\/?>/gi, '\n\n---\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|tr|ul|ol|table)>/gi, '\n\n')
    .replace(/<(td|th)[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, inner) => ` ${inner.replace(/<[^>]+>/g, '').trim()} |`);

  // Strip remaining tags & decode entities
  let md = decodeHtmlEntities(content.replace(/<[^>]+>/g, ''));

  // Restore code blocks
  md = md.replace(/@@MOSS_CODE_(\d+)@@/g, (_, idx) => codeBlocks[Number(idx)] || '');

  // Clean whitespace
  md = md
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { title, markdown: md };
}

export async function handleWebClipperRoutes({ req, res, pathname, method, db, dataDir, sendJson, readJsonBody }) {
  if (method !== 'POST' || pathname !== '/api/clip-url') return false;

  const body = await readJsonBody(req);
  const rawUrl = String(body.url || '').trim();
  const saveAs = body.saveAs === 'file' ? 'file' : 'note';
  const folder = String(body.folder || '网页剪藏').trim().slice(0, 40) || '网页剪藏';
  const group = String(body.group || '网页剪藏').trim().slice(0, 40) || '网页剪藏';

  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return sendJson(res, 400, { error: '请输入有效的网页链接（需以 http:// 或 https:// 开头）' }), true;
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return sendJson(res, 400, { error: '仅支持抓取 http:// 或 https:// 网页' }), true;
  }

  if (isBlockedHostname(parsedUrl.hostname)) {
    return sendJson(res, 400, { error: '出于安全限制，不允许剪藏本机或内网地址' }), true;
  }

  let html = '';
  try {
    const resp = await fetch(parsedUrl.toString(), {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!resp.ok) {
      return sendJson(res, 400, { error: `目标网页返回异常状态（HTTP ${resp.status}）` }), true;
    }
    const contentLen = Number(resp.headers.get('content-length') || 0);
    if (contentLen > 5 * 1024 * 1024) {
      return sendJson(res, 400, { error: '目标网页体积超过 5MB 上限，暂不支持剪藏' }), true;
    }
    const ctype = String(resp.headers.get('content-type') || '').toLowerCase();
    const text = await resp.text();
    if (text.length > 5 * 1024 * 1024) {
      return sendJson(res, 400, { error: '目标网页正文过长，超过 5MB 上限' }), true;
    }
    if (ctype.includes('text/plain') || ctype.includes('text/markdown')) {
      html = `<article><h1>${parsedUrl.pathname.split('/').pop() || parsedUrl.hostname}</h1><pre>${text}</pre></article>`;
    } else {
      html = text;
    }
  } catch (err) {
    return sendJson(res, 400, { error: `无法访问该网页：${err.message || '连接超时或被拦截'}` }), true;
  }

  const { title, markdown } = extractReadableMarkdown(html, parsedUrl.toString());
  if (!markdown || markdown.length < 10) {
    return sendJson(res, 400, { error: '未能从该网页提取到有效正文（可能是纯前端动态渲染页面或需要登录）' }), true;
  }

  const now = new Date().toISOString();
  const stamp = now.replace('T', ' ').slice(0, 16);
  const fullMd = [
    `> 🌐 原文链接：[${title}](${parsedUrl.toString()})`,
    `> 🕒 剪藏时间：${stamp}`,
    '',
    '---',
    '',
    markdown.slice(0, 180000),
  ].join('\n');

  const wordCount = markdown.replace(/\s+/g, '').length;
  let note = null;
  let file = null;

  if (saveAs === 'file') {
    const safeName = `${sanitizeSegment(title, 'web-clip').slice(0, 80)}.md`;
    const saved = saveUploadedFile({
      dataDir,
      buffer: Buffer.from(fullMd, 'utf8'),
      originalName: safeName,
      mimeType: 'text/markdown; charset=utf-8',
      category: 'text',
    });
    const info = db.prepare(`
      INSERT INTO files (original_name, stored_name, rel_path, category, module, mime_type, size_bytes, extracted_text, ai_summary, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      saved.originalName,
      saved.storedName,
      saved.relPath,
      saved.category,
      group,
      saved.mimeType,
      saved.sizeBytes,
      saved.extractedText,
      `网页剪藏来源：${parsedUrl.hostname}`,
      now,
    );
    file = db.prepare('SELECT * FROM files WHERE id = ?').get(info.lastInsertRowid);
  } else {
    const relPath = syncNoteToDisk(dataDir, folder, title, fullMd);
    const info = db.prepare(`
      INSERT INTO notes (folder, title, content, rel_path, updated_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(folder, title, fullMd, relPath, now, now);
    note = db.prepare('SELECT * FROM notes WHERE id = ?').get(info.lastInsertRowid);
  }

  return sendJson(res, 201, {
    ok: true,
    mode: saveAs,
    title,
    url: parsedUrl.toString(),
    wordCount,
    note,
    file,
    preview: fullMd.slice(0, 600),
  }), true;
}
