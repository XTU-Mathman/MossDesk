import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

const epubCache = new Map();
const txtCache = new Map();

/**
 * Smart encoding detector & decoder for Chinese/English TXT files.
 * Handles UTF-8 BOM, UTF-16LE/BE BOM, strict UTF-8, and GB18030 (GBK/GB2312).
 */
export function decodeTextBuffer(buf) {
  if (!buf || !buf.length) return { text: '', encoding: 'utf-8' };

  // UTF-8 BOM
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return { text: buf.subarray(3).toString('utf8'), encoding: 'utf-8-bom' };
  }
  // UTF-16 LE BOM
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return { text: new TextDecoder('utf-16le').decode(buf.subarray(2)), encoding: 'utf-16le' };
  }
  // UTF-16 BE BOM
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    return { text: new TextDecoder('utf-16be').decode(buf.subarray(2)), encoding: 'utf-16be' };
  }

  // Try strict UTF-8 first
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    return { text, encoding: 'utf-8' };
  } catch {
    // Fallback to GB18030 (superset of GBK & GB2312)
    try {
      const text = new TextDecoder('gb18030').decode(buf);
      return { text, encoding: 'gb18030' };
    } catch {
      return { text: buf.toString('utf8'), encoding: 'utf-8-lossy' };
    }
  }
}

const TXT_CHAPTER_RE = /^(?:[ \t\u3000]*)(?:(第[零一二三四五六七八九十百千万两0-9]{1,8}[章节卷回集部篇](?:[\s\u3000:：、.\-—·][^\n]{0,42})?)|((?:序章|楔子|引子|序言|前言|尾声|后记|终章|番外|外传|大结局)(?:[\s\u3000:：、.\-—·][^\n]{0,36})?)|((?:Chapter|CHAPTER|Part|PART|Volume|VOLUME)\s+[0-9IVXLC]+(?:[\s:.\-—][^\n]{0,48})?))[ \t\u3000]*$/;

/**
 * Parse a TXT file into chapters with smart encoding detection and virtual chunking.
 * Caches by absPath + mtimeMs so switching chapters in 10MB+ novels is instant.
 */
export function parseTxtBook(absPath) {
  const st = fs.statSync(absPath);
  const cacheKey = `${absPath}:${st.mtimeMs}:${st.size}`;
  if (txtCache.has(cacheKey)) return txtCache.get(cacheKey);

  const rawBuf = fs.readFileSync(absPath);
  const { text: rawDecoded, encoding } = decodeTextBuffer(rawBuf);
  const normalized = rawDecoded.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');

  const headings = [];
  let charOffset = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed.length >= 2 && trimmed.length <= 64 && TXT_CHAPTER_RE.test(trimmed)) {
      headings.push({ lineIndex: i, charOffset, title: trimmed });
    }
    charOffset += line.length + 1;
  }

  const chapters = [];
  const MAX_CHUNK_CHARS = 18000;

  if (headings.length >= 2) {
    // Preface before first heading if substantial
    if (headings[0].lineIndex > 0) {
      const preface = lines.slice(0, headings[0].lineIndex).join('\n').trim();
      if (preface.length >= 20) {
        chapters.push({
          index: 0,
          title: '序 / 简介',
          content: preface,
          charCount: preface.length,
        });
      }
    }
    for (let h = 0; h < headings.length; h++) {
      const startLine = headings[h].lineIndex;
      const endLine = h + 1 < headings.length ? headings[h + 1].lineIndex : lines.length;
      const content = lines.slice(startLine, endLine).join('\n').trim();
      if (!content) continue;
      chapters.push({
        index: chapters.length,
        title: headings[h].title,
        content,
        charCount: content.length,
      });
    }
  } else if (normalized.length > MAX_CHUNK_CHARS) {
    // No explicit chapters in a long TXT: chunk cleanly on paragraph boundaries
    let cursor = 0;
    let partNum = 1;
    while (cursor < normalized.length) {
      let end = Math.min(normalized.length, cursor + MAX_CHUNK_CHARS);
      if (end < normalized.length) {
        const nlIdx = normalized.lastIndexOf('\n', end);
        if (nlIdx > cursor + Math.floor(MAX_CHUNK_CHARS * 0.5)) {
          end = nlIdx + 1;
        }
      }
      const chunk = normalized.slice(cursor, end).trim();
      if (chunk) {
        chapters.push({
          index: chapters.length,
          title: `第 ${partNum} 节`,
          content: chunk,
          charCount: chunk.length,
        });
        partNum += 1;
      }
      cursor = end;
    }
  } else {
    chapters.push({
      index: 0,
      title: '全文',
      content: normalized,
      charCount: normalized.length,
    });
  }

  const result = {
    format: 'txt',
    encoding,
    totalChars: normalized.length,
    hasDetectedChapters: headings.length >= 2,
    chapters,
  };

  if (txtCache.size > 12) {
    const oldest = txtCache.keys().next().value;
    txtCache.delete(oldest);
  }
  txtCache.set(cacheKey, result);
  return result;
}

// --- Native EPUB Parser (ZIP + OPF + NCX/NAV + Inline Images) ---

function decodeXmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));
}

function stripTags(html = '') {
  return decodeXmlEntities(
    String(html)
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<(?:p|div|br|h[1-6]|li|tr|blockquote)[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]{2,}/g, ' ')
      .trim(),
  );
}

function parseXmlAttrs(tagStr = '') {
  const attrs = {};
  const re = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(tagStr)) !== null) {
    attrs[m[1]] = decodeXmlEntities(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

function resolveZipPath(baseDir, href = '') {
  const cleanHref = decodeURIComponent(String(href).split('#')[0].split('?')[0]);
  if (!cleanHref) return '';
  const joined = baseDir ? path.posix.join(baseDir, cleanHref) : cleanHref;
  return path.posix.normalize(joined).replace(/^\/+/, '');
}

function guessImageMime(zipPath = '') {
  const ext = path.posix.extname(zipPath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.svg') return 'image/svg+xml';
  return 'application/octet-stream';
}

function extractBodyHtml(xhtml = '') {
  const bodyMatch = xhtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  let body = bodyMatch ? bodyMatch[1] : xhtml;
  // Remove scripts, external stylesheet links, inline <style> blocks that override reader theme
  body = body
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<link[^>]*>/gi, '')
    .replace(/<\?xml[^>]*\?>/gi, '');
  return body.trim();
}

export async function parseEpubBook(absPath) {
  const st = fs.statSync(absPath);
  const cacheKey = `${absPath}:${st.mtimeMs}:${st.size}`;
  if (epubCache.has(cacheKey)) return epubCache.get(cacheKey);

  const rawBuf = fs.readFileSync(absPath);
  const zip = await JSZip.loadAsync(rawBuf);

  // 1. Locate OPF via META-INF/container.xml
  let opfPath = '';
  const containerFile = zip.file('META-INF/container.xml');
  if (containerFile) {
    const containerXml = await containerFile.async('string');
    const rootMatch = containerXml.match(/full-path\s*=\s*["']([^"']+)["']/i);
    if (rootMatch) opfPath = rootMatch[1];
  }
  if (!opfPath) {
    const found = Object.keys(zip.files).find((k) => k.toLowerCase().endsWith('.opf'));
    opfPath = found || '';
  }
  if (!opfPath || !zip.file(opfPath)) {
    throw new Error('无法解析该 EPUB 文件（缺少有效的 OPF 清单）');
  }

  const opfDir = path.posix.dirname(opfPath) === '.' ? '' : path.posix.dirname(opfPath);
  const opfXml = await zip.file(opfPath).async('string');

  // 2. Extract Metadata
  const titleMatch = opfXml.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i);
  const authorMatch = opfXml.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i);
  const metaTitle = titleMatch ? stripTags(titleMatch[1]).trim() : '';
  const metaAuthor = authorMatch ? stripTags(authorMatch[1]).trim() : '';

  // 3. Parse Manifest & locate cover image
  const manifest = new Map();
  let ncxPath = '';
  let navPath = '';
  let coverIdFromMeta = '';
  const coverMetaMatch = opfXml.match(/<meta\b[^>]*name\s*=\s*["']cover["'][^>]*content\s*=\s*["']([^"']+)["'][^>]*\/?>/i)
    || opfXml.match(/<meta\b[^>]*content\s*=\s*["']([^"']+)["'][^>]*name\s*=\s*["']cover["'][^>]*\/?>/i);
  if (coverMetaMatch) coverIdFromMeta = coverMetaMatch[1].trim();

  let coverEntry = null;
  const itemRe = /<item\b([^>]+)\/?>/gi;
  let im;
  while ((im = itemRe.exec(opfXml)) !== null) {
    const attrs = parseXmlAttrs(im[1]);
    if (!attrs.id || !attrs.href) continue;
    const fullPath = resolveZipPath(opfDir, attrs.href);
    const entry = {
      id: attrs.id,
      href: attrs.href,
      fullPath,
      mediaType: attrs['media-type'] || '',
      properties: attrs.properties || '',
    };
    manifest.set(attrs.id, entry);
    if (entry.mediaType === 'application/x-dtbncx+xml' || entry.href.toLowerCase().endsWith('.ncx')) {
      ncxPath = fullPath;
    }
    if (entry.properties.split(/\s+/).includes('nav')) {
      navPath = fullPath;
    }
    if (entry.properties.split(/\s+/).includes('cover-image') || (coverIdFromMeta && entry.id === coverIdFromMeta)) {
      if (entry.mediaType.startsWith('image/')) coverEntry = entry;
    }
  }
  if (!coverEntry) {
    for (const entry of manifest.values()) {
      if (entry.mediaType.startsWith('image/') && /cover/i.test(`${entry.id} ${entry.href}`)) {
        coverEntry = entry;
        break;
      }
    }
  }

  // 4. Parse TOC Labels from NCX or EPUB3 NAV
  const hrefToTitle = new Map();
  if (ncxPath && zip.file(ncxPath)) {
    const ncxDir = path.posix.dirname(ncxPath) === '.' ? '' : path.posix.dirname(ncxPath);
    const ncxXml = await zip.file(ncxPath).async('string');
    const navPointRe = /<navPoint\b[\s\S]*?<text>([\s\S]*?)<\/text>[\s\S]*?<content\b([^>]+)\/?>/gi;
    let nm;
    while ((nm = navPointRe.exec(ncxXml)) !== null) {
      const label = stripTags(nm[1]).trim();
      const attrs = parseXmlAttrs(nm[2]);
      if (label && attrs.src) {
        const resolved = resolveZipPath(ncxDir, attrs.src);
        if (resolved && !hrefToTitle.has(resolved)) {
          hrefToTitle.set(resolved, label);
        }
      }
    }
  } else if (navPath && zip.file(navPath)) {
    const navDir = path.posix.dirname(navPath) === '.' ? '' : path.posix.dirname(navPath);
    const navHtml = await zip.file(navPath).async('string');
    const linkRe = /<a\b([^>]+)>([\s\S]*?)<\/a>/gi;
    let lm;
    while ((lm = linkRe.exec(navHtml)) !== null) {
      const attrs = parseXmlAttrs(lm[1]);
      const label = stripTags(lm[2]).trim();
      if (label && attrs.href) {
        const resolved = resolveZipPath(navDir, attrs.href);
        if (resolved && !hrefToTitle.has(resolved)) {
          hrefToTitle.set(resolved, label);
        }
      }
    }
  }

  // 5. Parse Spine order
  const spineItems = [];
  const itemrefRe = /<itemref\b([^>]+)\/?>/gi;
  let sr;
  while ((sr = itemrefRe.exec(opfXml)) !== null) {
    const attrs = parseXmlAttrs(sr[1]);
    if (!attrs.idref) continue;
    const item = manifest.get(attrs.idref);
    if (item && zip.file(item.fullPath)) {
      spineItems.push(item);
    }
  }

  // Fallback if spine was empty
  if (spineItems.length === 0) {
    for (const item of manifest.values()) {
      if (/html/i.test(item.mediaType) && zip.file(item.fullPath)) {
        spineItems.push(item);
      }
    }
  }

  const chapters = [];
  for (let i = 0; i < spineItems.length; i++) {
    const item = spineItems[i];
    const xhtml = await zip.file(item.fullPath).async('string');
    const hMatch = xhtml.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i) || xhtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const fallbackTitle = hMatch ? stripTags(hMatch[1]).trim().slice(0, 60) : '';
    const title = hrefToTitle.get(item.fullPath) || fallbackTitle || `第 ${i + 1} 章`;
    const plain = stripTags(xhtml);
    chapters.push({
      index: i,
      title,
      fullPath: item.fullPath,
      charCount: plain.length,
    });
  }

  const parsed = {
    format: 'epub',
    metaTitle,
    metaAuthor,
    coverPath: coverEntry?.fullPath || '',
    coverMime: coverEntry?.mediaType || '',
    totalChars: chapters.reduce((s, c) => s + c.charCount, 0),
    chapters,
    zip,
  };

  if (epubCache.size > 6) {
    const oldest = epubCache.keys().next().value;
    epubCache.delete(oldest);
  }
  epubCache.set(cacheKey, parsed);
  return parsed;
}

export async function getEpubChapterContent(absPath, chapterIndex = 0) {
  const parsed = await parseEpubBook(absPath);
  const idx = Math.max(0, Math.min(parsed.chapters.length - 1, Number(chapterIndex) || 0));
  const ch = parsed.chapters[idx];
  if (!ch) return { index: 0, title: '', html: '', text: '' };

  const xhtml = await parsed.zip.file(ch.fullPath).async('string');
  let bodyHtml = extractBodyHtml(xhtml);
  const chapterDir = path.posix.dirname(ch.fullPath) === '.' ? '' : path.posix.dirname(ch.fullPath);

  // Inline embedded images as base64 data URLs so images render cleanly & work with Lightbox
  const imgSrcMatches = Array.from(bodyHtml.matchAll(/(?:src|xlink:href)\s*=\s*["']([^"']+)["']/gi));
  const replacements = new Map();

  for (const m of imgSrcMatches) {
    const origSrc = m[1];
    if (!origSrc || origSrc.startsWith('data:') || origSrc.startsWith('http://') || origSrc.startsWith('https://')) continue;
    if (replacements.has(origSrc)) continue;
    const resolved = resolveZipPath(chapterDir, origSrc);
    const zipEntry = parsed.zip.file(resolved);
    if (zipEntry) {
      const b64 = await zipEntry.async('base64');
      const mime = guessImageMime(resolved);
      replacements.set(origSrc, `data:${mime};base64,${b64}`);
    }
  }

  for (const [origSrc, dataUrl] of replacements.entries()) {
    bodyHtml = bodyHtml.split(origSrc).join(dataUrl);
  }

  return {
    index: ch.index,
    title: ch.title,
    html: bodyHtml,
    text: stripTags(xhtml),
  };
}

export async function extractEpubCoverBuffer(absPath) {
  const parsed = await parseEpubBook(absPath);
  if (!parsed.coverPath || !parsed.zip.file(parsed.coverPath)) return null;
  const buf = await parsed.zip.file(parsed.coverPath).async('nodebuffer');
  const ext = path.posix.extname(parsed.coverPath).toLowerCase() || (parsed.coverMime === 'image/png' ? '.png' : '.jpg');
  return { buffer: buf, ext, mimeType: parsed.coverMime || guessImageMime(parsed.coverPath) };
}

export async function extractEpubFullText(absPath) {
  const parsed = await parseEpubBook(absPath);
  const parts = [];
  for (const ch of parsed.chapters) {
    const xhtml = await parsed.zip.file(ch.fullPath).async('string');
    const plain = stripTags(xhtml);
    if (plain) {
      parts.push(`=== ${ch.title} ===\n${plain}`);
    }
  }
  return {
    text: parts.join('\n\n'),
    metaTitle: parsed.metaTitle,
    metaAuthor: parsed.metaAuthor,
    chapterCount: parsed.chapters.length,
  };
}
