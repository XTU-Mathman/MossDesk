import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROJECT_ROOT } from './db.js';
import { resolveSafeDataPath } from './storage.js';
import { decodeTextBuffer, extractEpubFullText } from './ebook.js';

const STOP_WORDS = new Set([
  '什么', '怎么', '为什么', '如何', '一下', '这个', '那个', '这段', '这里', '帮我', '请问',
  '可以', '能否', '意思', '解释', '总结', '概括', '说明', '关于', '里面', '其中',
  '本书', '这本书', '当前', '章节', 'the', 'and', 'for', 'that', 'this', 'with', 'from', 'what', 'how', 'why', 'are', 'was',
]);

// Remember endpoints that returned 404/unsupported for /embeddings to avoid repeat latency
const unsupportedEmbeddingEndpoints = new Set();

async function extractPdfTextFromDisk(absPath) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const rawBytes = new Uint8Array(fs.readFileSync(absPath));

  const pkgRoot = path.join(PROJECT_ROOT, 'node_modules', 'pdfjs-dist');
  const cMapDir = path.join(pkgRoot, 'cmaps');
  const fontDir = path.join(pkgRoot, 'standard_fonts');

  const opts = {
    data: rawBytes,
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: 0,
  };
  if (fs.existsSync(cMapDir)) {
    opts.cMapUrl = `${pathToFileURL(cMapDir).href}/`;
    opts.cMapPacked = true;
  }
  if (fs.existsSync(fontDir)) {
    opts.standardFontDataUrl = `${pathToFileURL(fontDir).href}/`;
  }

  const loadingTask = pdfjs.getDocument(opts);
  const doc = await loadingTask.promise;
  const maxPages = Math.min(doc.numPages, 350);
  const parts = [];

  for (let p = 1; p <= maxPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    let pageStr = '';
    for (const item of tc.items) {
      if ('str' in item && typeof item.str === 'string') {
        pageStr += item.str;
        if (item.hasEOL) pageStr += '\n';
        else pageStr += ' ';
      }
    }
    const cleaned = pageStr.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    if (cleaned) {
      parts.push(`--- 第 ${p} 页 ---\n${cleaned}`);
    }
  }

  try { await /** @type {any} */ (doc).destroy(); } catch { /* ignore */ }
  return { text: parts.join('\n\n'), pageCount: doc.numPages };
}

export async function extractFullTextForFile(db, dataDir, file) {
  if (!file) return { text: '', sourceKind: 'none', totalChars: 0, pageCount: 0 };

  let absPath = '';
  try {
    absPath = resolveSafeDataPath(dataDir, file.rel_path);
  } catch {
    absPath = '';
  }

  if (!absPath || !fs.existsSync(absPath)) {
    const fallback = String(file.extracted_text || '');
    return { text: fallback, sourceKind: 'metadata', totalChars: fallback.length, pageCount: 0 };
  }

  const isPdf = file.category === 'pdf' || /\.pdf$/i.test(file.original_name || '');
  if (isPdf) {
    const cacheDir = path.join(dataDir, 'cache');
    fs.mkdirSync(cacheDir, { recursive: true });
    const cachePath = path.join(cacheDir, `file_${file.id}.txt`);
    const srcMtime = fs.statSync(absPath).mtimeMs;

    if (fs.existsSync(cachePath) && fs.statSync(cachePath).mtimeMs >= srcMtime) {
      const cached = fs.readFileSync(cachePath, 'utf8');
      return { text: cached, sourceKind: 'pdf_cache', totalChars: cached.length, pageCount: 0 };
    }

    try {
      const { text, pageCount } = await extractPdfTextFromDisk(absPath);
      if (text) {
        fs.writeFileSync(cachePath, text, 'utf8');
        if (!file.extracted_text && db) {
          db.prepare('UPDATE files SET extracted_text = ? WHERE id = ?').run(text.slice(0, 24000), file.id);
        }
      }
      return { text, sourceKind: 'pdf', totalChars: text.length, pageCount };
    } catch (err) {
      console.warn('[BookText] PDF extraction failed:', err.message);
      const fallback = String(file.extracted_text || '');
      return { text: fallback, sourceKind: 'pdf_fallback', totalChars: fallback.length, pageCount: 0 };
    }
  }

  const isEpub = /\.epub$/i.test(file.original_name || '');
  if (isEpub) {
    const cacheDir = path.join(dataDir, 'cache');
    fs.mkdirSync(cacheDir, { recursive: true });
    const cachePath = path.join(cacheDir, `file_${file.id}.txt`);
    const srcMtime = fs.statSync(absPath).mtimeMs;

    if (fs.existsSync(cachePath) && fs.statSync(cachePath).mtimeMs >= srcMtime) {
      const cached = fs.readFileSync(cachePath, 'utf8');
      return { text: cached, sourceKind: 'epub_cache', totalChars: cached.length, pageCount: 0 };
    }

    try {
      const { text, chapterCount } = await extractEpubFullText(absPath);
      if (text) {
        fs.writeFileSync(cachePath, text, 'utf8');
        if (!file.extracted_text && db) {
          db.prepare('UPDATE files SET extracted_text = ? WHERE id = ?').run(text.slice(0, 24000), file.id);
        }
      }
      return { text, sourceKind: 'epub', totalChars: text.length, pageCount: chapterCount };
    } catch (err) {
      console.warn('[BookText] EPUB extraction failed:', err.message);
      const fallback = String(file.extracted_text || '');
      return { text: fallback, sourceKind: 'epub_fallback', totalChars: fallback.length, pageCount: 0 };
    }
  }

  const isText = file.category === 'text' || /\.(md|markdown|mdx|txt|tex|csv|json|py|js|ts|html|css|log)$/i.test(file.original_name || '');
  if (isText) {
    try {
      const buf = fs.readFileSync(absPath);
      const { text } = decodeTextBuffer(buf);
      const trimmed = text.slice(0, 2_000_000);
      return { text: trimmed, sourceKind: 'text', totalChars: trimmed.length, pageCount: 0 };
    } catch {
      const fallback = String(file.extracted_text || '');
      return { text: fallback, sourceKind: 'metadata', totalChars: fallback.length, pageCount: 0 };
    }
  }

  const fallback = String(file.extracted_text || '');
  return { text: fallback, sourceKind: 'metadata', totalChars: fallback.length, pageCount: 0 };
}

// --- Hybrid RAG: Tokenization + BM25 + Optional OpenAI-Compatible Embeddings (Feature #18) ---

function tokenizeForBm25(text = '') {
  const tokens = [];
  const str = String(text || '');

  // Latin / math / LaTeX identifiers
  const latin = str.match(/\\?[a-zA-Z][a-zA-Z0-9_]{1,24}/g) || [];
  for (const w of latin) {
    const low = w.toLowerCase();
    if (!STOP_WORDS.has(low)) tokens.push(low);
  }

  // CJK 2-grams and 3-grams
  const zhRuns = str.match(/[\u4e00-\u9fff]{2,}/g) || [];
  for (const run of zhRuns) {
    for (let i = 0; i <= run.length - 2; i++) {
      const bi = run.slice(i, i + 2);
      if (!STOP_WORDS.has(bi)) tokens.push(bi);
    }
    for (let i = 0; i <= run.length - 3; i++) {
      const tri = run.slice(i, i + 3);
      if (!STOP_WORDS.has(tri)) tokens.push(tri);
    }
  }

  return tokens;
}

function detectChunkLocation(fullText, pos, chunkText) {
  // Check PDF page marker "--- 第 X 页 ---"
  const localPage = chunkText.match(/---\s*第\s*(\d+)\s*页\s*---/);
  let pageNum = localPage ? Number(localPage[1]) : 0;
  if (!pageNum) {
    const before = fullText.slice(Math.max(0, pos - 4000), pos);
    const prevPages = Array.from(before.matchAll(/---\s*第\s*(\d+)\s*页\s*---/g));
    if (prevPages.length) pageNum = Number(prevPages[prevPages.length - 1][1]);
  }

  // Check Markdown / EPUB / TXT chapter heading
  let heading = '';
  const localH = chunkText.match(/(?:^|\n)(?:===+\s*([^\n=]{2,40})\s*===+|#{1,3}\s+([^\n]{2,40})|(第[零一二三四五六七八九十百千万0-9]+[章节卷回][^\n]{0,28}))/);
  if (localH) {
    heading = (localH[1] || localH[2] || localH[3] || '').trim();
  } else {
    const before = fullText.slice(Math.max(0, pos - 6000), pos);
    const prevH = Array.from(before.matchAll(/(?:^|\n)(?:===+\s*([^\n=]{2,40})\s*===+|#{1,3}\s+([^\n]{2,40})|(第[零一二三四五六七八九十百千万0-9]+[章节卷回][^\n]{0,28}))/g));
    if (prevH.length) {
      const last = prevH[prevH.length - 1];
      heading = (last[1] || last[2] || last[3] || '').trim();
    }
  }

  return { pageNum, heading };
}

function buildBookChunks(fullText = '', chunkSize = 900, step = 750) {
  const totalChars = fullText.length;
  const chunks = [];
  for (let pos = 0; pos < totalChars; pos += step) {
    const end = Math.min(totalChars, pos + chunkSize);
    const text = fullText.slice(pos, end).trim();
    if (!text) continue;
    const progress = Math.round((pos / Math.max(1, totalChars)) * 100);
    const { pageNum, heading } = detectChunkLocation(fullText, pos, text);
    const label = pageNum > 0
      ? `第 ${pageNum} 页 · ${progress}%`
      : heading
        ? `${heading.slice(0, 18)} · ${progress}%`
        : `全书 ${progress}%`;
    chunks.push({ idx: chunks.length, pos, end, progress, pageNum, heading, label, text });
  }
  return chunks;
}

function scoreChunksBM25(chunks, queryText) {
  const qTerms = Array.from(new Set(tokenizeForBm25(queryText))).slice(0, 28);
  if (!qTerms.length || !chunks.length) return [];

  const N = chunks.length;
  const docTokens = chunks.map((c) => tokenizeForBm25(c.text));
  const avgLen = docTokens.reduce((s, t) => s + t.length, 0) / Math.max(1, N);

  // Document frequency per query term
  const df = new Map();
  for (const qt of qTerms) df.set(qt, 0);
  const tfMaps = docTokens.map((toks) => {
    const m = new Map();
    for (const t of toks) {
      if (df.has(t)) m.set(t, (m.get(t) || 0) + 1);
    }
    for (const k of m.keys()) df.set(k, (df.get(k) || 0) + 1);
    return { map: m, len: toks.length };
  });

  const k1 = 1.5;
  const b = 0.75;
  const scored = [];
  for (let i = 0; i < N; i++) {
    const { map, len } = tfMaps[i];
    let score = 0;
    for (const qt of qTerms) {
      const f = map.get(qt) || 0;
      if (!f) continue;
      const idf = Math.log(1 + (N - (df.get(qt) || 0) + 0.5) / ((df.get(qt) || 0) + 0.5));
      const denom = f + k1 * (1 - b + b * (len / Math.max(1, avgLen)));
      score += idf * ((f * (k1 + 1)) / denom);
    }
    if (score > 0) {
      scored.push({ chunk: chunks[i], score });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored;
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na * nb) || 1);
}

async function fetchEmbeddings({ baseUrl, apiKey, model, inputs }) {
  const trimmed = String(baseUrl || '').trim().replace(/\/+$/, '');
  const url = trimmed.endsWith('/embeddings') ? trimmed : `${trimmed}/embeddings`;
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey && apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ model, input: inputs }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const json = await res.json();
  const data = json?.data;
  if (!Array.isArray(data) || data.length !== inputs.length) {
    throw new Error('Invalid embeddings payload');
  }
  return data.map((d) => d.embedding);
}

async function tryEmbeddingRerank({ chunks, queryText, fileId, dataDir, aiSettings }) {
  const baseUrl = (aiSettings?.ai_base_url || '').trim();
  if (!baseUrl || unsupportedEmbeddingEndpoints.has(baseUrl)) return null;
  if (!chunks.length || chunks.length > 80) return null;

  // Choose an appropriate embedding model name for OpenAI / Ollama / compatible APIs
  const embModel = aiSettings?.ai_embedding_model
    || (/127\.0\.0\.1|localhost/i.test(baseUrl) ? 'nomic-embed-text' : 'text-embedding-3-small');

  const cacheDir = dataDir ? path.join(dataDir, 'cache') : '';
  const cachePath = cacheDir && fileId ? path.join(cacheDir, `emb_${fileId}_${chunks.length}.json`) : '';

  try {
    let chunkVectors = null;
    if (cachePath && fs.existsSync(cachePath)) {
      const cached = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      if (cached.model === embModel && Array.isArray(cached.vectors) && cached.vectors.length === chunks.length) {
        chunkVectors = cached.vectors;
      }
    }

    if (!chunkVectors) {
      chunkVectors = await fetchEmbeddings({
        baseUrl,
        apiKey: aiSettings?.ai_api_key || '',
        model: embModel,
        inputs: chunks.map((c) => c.text.slice(0, 700)),
      });
      if (cachePath) {
        fs.mkdirSync(cacheDir, { recursive: true });
        fs.writeFileSync(cachePath, JSON.stringify({ model: embModel, vectors: chunkVectors }), 'utf8');
      }
    }

    const [qVec] = await fetchEmbeddings({
      baseUrl,
      apiKey: aiSettings?.ai_api_key || '',
      model: embModel,
      inputs: [queryText.slice(0, 700)],
    });

    const vecScored = chunks.map((chunk, i) => ({
      chunk,
      score: cosineSimilarity(qVec, chunkVectors[i]),
    }));
    vecScored.sort((a, b) => b.score - a.score);
    return vecScored;
  } catch {
    unsupportedEmbeddingEndpoints.add(baseUrl);
    return null;
  }
}

export function buildBookContextSlice({
  book,
  fullText = '',
  scrollRatio = 0,
  selectedQuote = '',
  question = '',
  headingTitle = '',
  bookNotes = [],
}) {
  return buildBookContextSliceCore({
    book,
    fullText,
    scrollRatio,
    selectedQuote,
    question,
    headingTitle,
    bookNotes,
    vecScored: null,
  });
}

export async function buildBookContextSliceAsync({
  book,
  fileId = null,
  dataDir = '',
  aiSettings = null,
  fullText = '',
  scrollRatio = 0,
  selectedQuote = '',
  question = '',
  headingTitle = '',
  bookNotes = [],
}) {
  const totalChars = fullText.length;
  let vecScored = null;
  if (totalChars > 9500 && aiSettings) {
    const chunks = buildBookChunks(fullText);
    vecScored = await tryEmbeddingRerank({
      chunks,
      queryText: `${question} ${selectedQuote}`.trim(),
      fileId,
      dataDir,
      aiSettings,
    });
  }
  return buildBookContextSliceCore({
    book,
    fullText,
    scrollRatio,
    selectedQuote,
    question,
    headingTitle,
    bookNotes,
    vecScored,
  });
}

function buildBookContextSliceCore({
  book,
  fullText = '',
  scrollRatio = 0,
  selectedQuote = '',
  question = '',
  headingTitle = '',
  bookNotes = [],
  vecScored = null,
}) {
  const safeRatio = Math.max(0, Math.min(1, Number(scrollRatio) || 0));
  const pct = Math.round(safeRatio * 100);
  const sections = [];
  const citations = [];

  sections.push(
    `【当前正在阅读的书籍】\n书名：《${book.title}》\n作者：${book.author || '未知'}\n分类：${book.category || '书籍'}\n当前阅读位置：约 ${pct}%${headingTitle ? `（章节：${headingTitle}）` : ''}`,
  );

  if (selectedQuote && selectedQuote.trim()) {
    sections.push(`【用户刚刚划词选中的重点原文（请重点针对此处作答）】\n${selectedQuote.trim().slice(0, 1800)}`);
  }

  const totalChars = fullText.length;
  let usedFullBook = false;
  let localRagHits = 0;
  let ragMode = 'full_book';

  if (totalChars > 0) {
    if (totalChars <= 9500) {
      usedFullBook = true;
      sections.push(`【本书完整正文（共 ${totalChars} 字）】\n${fullText}`);
      citations.push({
        label: headingTitle ? `${headingTitle} · ${pct}%` : `当前位置 · ${pct}%`,
        progress: pct,
        pageNum: book.last_page || 0,
        snippet: fullText.slice(0, 100).replace(/\s+/g, ' '),
      });
    } else {
      const center = Math.floor(totalChars * safeRatio);
      const winStart = Math.max(0, center - 2000);
      const winEnd = Math.min(totalChars, center + 4200);
      const currentWindow = fullText.slice(winStart, winEnd);
      const curLoc = detectChunkLocation(fullText, center, currentWindow);
      const curLabel = curLoc.pageNum > 0
        ? `第 ${curLoc.pageNum} 页 · ${pct}%`
        : headingTitle
          ? `${headingTitle.slice(0, 18)} · ${pct}%`
          : `当前窗口 · ${pct}%`;

      sections.push(`【用户眼前正在阅读的正文窗口 [出处: ${curLabel}]】\n${currentWindow}`);
      citations.push({
        label: curLabel,
        progress: pct,
        pageNum: curLoc.pageNum || book.last_page || 0,
        snippet: currentWindow.slice(0, 90).replace(/\s+/g, ' '),
      });

      // Hybrid RAG across the rest of the book (BM25 + optional Embedding RRF fusion)
      const allChunks = buildBookChunks(fullText);
      const outsideChunks = allChunks.filter((c) => !(c.pos >= winStart - 200 && c.end <= winEnd + 200));
      const bm25List = scoreChunksBM25(outsideChunks, `${question} ${selectedQuote}`);

      let topHits = [];
      if (vecScored && vecScored.length > 0) {
        ragMode = 'hybrid_bm25_embedding';
        const rrf = new Map();
        bm25List.forEach((item, rank) => {
          rrf.set(item.chunk.idx, (rrf.get(item.chunk.idx) || 0) + 1 / (60 + rank + 1));
        });
        const outsideSet = new Set(outsideChunks.map((c) => c.idx));
        let vRank = 0;
        for (const item of vecScored) {
          if (!outsideSet.has(item.chunk.idx)) continue;
          vRank += 1;
          rrf.set(item.chunk.idx, (rrf.get(item.chunk.idx) || 0) + 1 / (60 + vRank));
        }
        topHits = Array.from(rrf.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([idx]) => allChunks[idx])
          .filter(Boolean);
      } else {
        ragMode = 'bm25';
        topHits = bm25List.slice(0, 3).map((x) => x.chunk);
      }

      localRagHits = topHits.length;
      if (topHits.length > 0) {
        const ragBlock = topHits
          .map((h, i) => `（跨章节检索片段 ${i + 1} [出处: ${h.label}]）\n${h.text}`)
          .join('\n\n');
        sections.push(`【全书混合检索（${ragMode === 'hybrid_bm25_embedding' ? 'BM25+语义向量' : 'BM25'}）命中的其他相关片段】\n${ragBlock}`);
        for (const h of topHits) {
          citations.push({
            label: h.label,
            progress: h.progress,
            pageNum: h.pageNum || 0,
            snippet: h.text.slice(0, 90).replace(/\s+/g, ' '),
          });
        }
      }
    }
  } else if (book.notes) {
    sections.push(`【书籍简介 / 用户手记】\n${book.notes.slice(0, 2000)}`);
  }

  if (bookNotes.length > 0) {
    const recent = bookNotes
      .slice(0, 5)
      .map((n) => `- (${n.progress}%${n.heading_title ? ` · ${n.heading_title}` : ''}) ${n.quote ? `摘录「${n.quote.slice(0, 80)}」` : ''} ${n.note ? `想法：${n.note.slice(0, 120)}` : ''}`)
      .join('\n');
    sections.push(`【用户在本书已记下的近期笔记】\n${recent}`);
  }

  return {
    contextText: sections.join('\n\n'),
    citations,
    meta: {
      totalChars,
      usedFullBook,
      localRagHits,
      ragMode,
      hasBookText: totalChars > 0,
    },
  };
}
