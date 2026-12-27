import fs from 'node:fs';
import { getSettingsMap } from '../db.js';
import { resolveSafeDataPath } from '../storage.js';
import { decodeTextBuffer } from '../ebook.js';
import { callChatCompletions, isAiConfigured } from '../ai.js';
import {
  cosineSimilarity,
  embedTexts,
  getEmbeddingConfig,
  hashChunkContent,
  reciprocalRankFusion,
} from '../ai/embeddings.js';

const SYNONYM_GROUPS = [
  ['偏微分方程', '数理方程', '数学物理方程', 'pde', '波动方程', '热传导方程', '拉普拉斯方程'],
  ['格林函数', 'green', 'greens', '边界条件', '边值问题'],
  ['机器学习', '深度学习', '神经网络', 'ml', 'dl', 'ai', '人工智能', 'llm', '大模型'],
  ['雅思', 'ielts', '四六级', 'cet4', 'cet6', '托福', '词汇', '单词'],
  ['公式', 'latex', '推导', '定理', '证明'],
  ['复盘', '总结', '周报', '回顾', '反思', 'summary', 'review'],
  ['论文', '文献', '科研', '实验', 'paper', 'arxiv', 'research'],
  ['算法', '数据结构', '代码', 'python', 'javascript', 'react', 'sql'],
];

const STOP_EN = new Set([
  'the', 'is', 'are', 'a', 'an', 'of', 'to', 'in', 'on', 'for', 'and', 'or', 'with', 'as', 'at', 'by', 'from', 'that', 'this', 'what', 'where', 'how',
]);
const STOP_ZH = new Set(['的', '了', '和', '是', '在', '我', '有', '就', '不', '人', '都', '一', '个', '上', '也', '很', '到', '说', '要', '去', '你', '会', '着', '看', '好', '这', '那', '么', '吗', '呢', '吧', '啊', '哪', '些', '关', '于', '之', '前', '记', '过']);

function tokenize(raw = '') {
  const text = String(raw || '').toLowerCase();
  const tokens = [];

  // English / alphanumeric tokens
  const enMatches = text.match(/[a-z0-9][a-z0-9_+-]*/g) || [];
  for (const w of enMatches) {
    if (w.length < 2 || STOP_EN.has(w)) continue;
    tokens.push(w);
    if (w.length > 4 && w.endsWith('ing')) tokens.push(w.slice(0, -3));
    else if (w.length > 4 && w.endsWith('ed')) tokens.push(w.slice(0, -2));
    else if (w.length > 3 && w.endsWith('s')) tokens.push(w.slice(0, -1));
  }

  // Chinese unigrams (filtered) & bigrams (strong semantic signal)
  const zhChunks = text.match(/[\u4e00-\u9fa5]+/g) || [];
  for (const seg of zhChunks) {
    for (let i = 0; i < seg.length; i++) {
      const ch = seg[i];
      if (!STOP_ZH.has(ch)) tokens.push(ch);
      if (i + 1 < seg.length) {
        tokens.push(seg.slice(i, i + 2));
      }
      if (i + 2 < seg.length) {
        tokens.push(seg.slice(i, i + 3));
      }
    }
  }
  return tokens;
}

function expandQueryTerms(baseTokens = [], rawQuery = '') {
  const lower = String(rawQuery || '').toLowerCase();
  const expanded = new Map();
  for (const t of baseTokens) {
    expanded.set(t, Math.max(expanded.get(t) || 0, 1.0));
  }
  for (const grp of SYNONYM_GROUPS) {
    if (grp.some((g) => lower.includes(g))) {
      for (const term of grp) {
        for (const sub of tokenize(term)) {
          if (!expanded.has(sub)) expanded.set(sub, 0.55);
        }
      }
    }
  }
  return expanded;
}

function splitChunks(text = '', chunkSize = 420, overlap = 80) {
  const clean = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  if (clean.length <= chunkSize) return [clean];
  const out = [];
  let start = 0;
  while (start < clean.length && out.length < 180) {
    let end = Math.min(clean.length, start + chunkSize);
    if (end < clean.length) {
      const nl = clean.lastIndexOf('\n', end);
      if (nl > start + 180) end = nl;
    }
    const piece = clean.slice(start, end).trim();
    if (piece.length >= 10) out.push(piece);
    if (end >= clean.length) break;
    start = Math.max(start + 120, end - overlap);
  }
  return out;
}

function buildExcerpt(text = '', query = '') {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= 220) return clean;
  const qLower = String(query || '').toLowerCase();
  const terms = tokenize(qLower).filter((t) => t.length >= 2);
  let bestPos = 0;
  for (const term of terms) {
    const idx = clean.toLowerCase().indexOf(term);
    if (idx >= 0) {
      bestPos = Math.max(0, idx - 60);
      break;
    }
  }
  const slice = clean.slice(bestPos, bestPos + 220);
  return `${bestPos > 0 ? '…' : ''}${slice}${bestPos + 220 < clean.length ? '…' : ''}`;
}

function collectRagChunks(db, dataDir, scope = 'all') {
  const chunks = [];

  // 1. Collect Files & PDF Annotations
  if (scope === 'all' || scope === 'files') {
    const fileRows = db.prepare(`
      SELECT id, original_name, rel_path, category, module, extracted_text, ai_summary, notes, tags_json
      FROM files
      WHERE COALESCE(deleted_at, '') = ''
      ORDER BY id DESC
      LIMIT 300
    `).all();
    for (const f of fileRows) {
      let fullText = String(f.extracted_text || '');
      if (['text', 'code'].includes(f.category) || /\.(md|txt|tex|py|js|ts|json|csv)$/i.test(f.original_name || '')) {
        try {
          const abs = resolveSafeDataPath(dataDir, f.rel_path);
          if (fs.existsSync(abs) && fs.statSync(abs).size <= 300 * 1024) {
            fullText = decodeTextBuffer(fs.readFileSync(abs)).text || fullText;
          }
        } catch { /* fallback to extracted_text */ }
      }
      const metaHead = [f.original_name, f.module, f.tags_json, f.ai_summary, f.notes].filter(Boolean).join(' ');
      const pieces = splitChunks(fullText || metaHead, 420, 80);
      if (!pieces.length) pieces.push(metaHead);
      pieces.forEach((p, idx) => {
        chunks.push({
          chunkKey: `file:${f.id}:${idx}`,
          sourceType: 'file',
          sourceId: f.id,
          fileId: f.id,
          title: f.original_name,
          location: f.module || '未分组',
          metaText: metaHead.toLowerCase(),
          text: p,
        });
      });
    }

    try {
      const anns = db.prepare(`
        SELECT fa.id, fa.file_id, fa.page_num, fa.quote, fa.note, f.original_name
        FROM file_annotations fa
        LEFT JOIN files f ON f.id = fa.file_id
        WHERE COALESCE(f.deleted_at, '') = ''
        LIMIT 500
      `).all();
      for (const a of anns) {
        const text = [a.quote, a.note].filter(Boolean).join('\n');
        if (!text) continue;
        chunks.push({
          chunkKey: `annotation:${a.id}:0`,
          sourceType: 'annotation',
          sourceId: a.id,
          fileId: a.file_id,
          pageNum: a.page_num || 1,
          title: a.original_name || 'PDF 文档',
          location: `PDF 批注 · 第 ${a.page_num || 1} 页`,
          metaText: String(a.original_name || '').toLowerCase(),
          text,
        });
      }
    } catch { /* ignore */ }
  }

  // 2. Collect Knowledge Base Notes, Book Notes, Course Notes
  if (scope === 'all' || scope === 'notes') {
    const noteRows = db.prepare('SELECT id, folder, title, content FROM notes ORDER BY id DESC LIMIT 400').all();
    for (const n of noteRows) {
      const pieces = splitChunks(n.content || n.title, 420, 80);
      pieces.forEach((p, idx) => {
        chunks.push({
          chunkKey: `note:${n.id}:${idx}`,
          sourceType: 'note',
          sourceId: n.id,
          title: n.title,
          location: n.folder || '未分类',
          metaText: `${n.title} ${n.folder || ''}`.toLowerCase(),
          text: p,
        });
      });
    }
    if (scope === 'all') {
      try {
        const bnRows = db.prepare(`
          SELECT bn.id, bn.book_id, bn.quote, bn.note, r.title AS book_title
          FROM book_notes bn LEFT JOIN reading r ON r.id = bn.book_id
          LIMIT 300
        `).all();
        for (const bn of bnRows) {
          const text = [bn.quote, bn.note].filter(Boolean).join('\n');
          if (!text) continue;
          chunks.push({
            chunkKey: `book_note:${bn.id}:0`,
            sourceType: 'book_note',
            sourceId: bn.id,
            bookId: bn.book_id,
            title: `《${bn.book_title || '书库书籍'}》书摘`,
            location: '我的书库',
            metaText: String(bn.book_title || '').toLowerCase(),
            text,
          });
        }
        const cnRows = db.prepare(`
          SELECT cn.id, cn.course_id, cn.ep_index, cn.timestamp_label, cn.content, c.title AS course_title
          FROM course_notes cn LEFT JOIN courses c ON c.id = cn.course_id
          LIMIT 300
        `).all();
        for (const cn of cnRows) {
          if (!cn.content) continue;
          chunks.push({
            chunkKey: `course_note:${cn.id}:0`,
            sourceType: 'course_note',
            sourceId: cn.id,
            courseId: cn.course_id,
            title: `《${cn.course_title || '在线课程'}》P${cn.ep_index}`,
            location: `在线课程 · ${cn.timestamp_label || '00:00'}`,
            metaText: String(cn.course_title || '').toLowerCase(),
            text: cn.content,
          });
        }
      } catch { /* ignore */ }
    }
  }

  return chunks;
}

/**
 * Reusable hybrid BM25 + Dense Vector RRF semantic search (#6.1).
 * Exported so both HTTP endpoints and AI Agent tools (#6.4) share the exact same retrieval core.
 * @param {{ db: import('node:sqlite').DatabaseSync, dataDir: string, query: string, scope?: string, topK?: number, withAiAnswer?: boolean }} opts
 */
export async function runSemanticSearch({ db, dataDir, query, scope = 'all', topK = 12, withAiAnswer = false }) {
  const t0 = Date.now();
  const safeScope = ['all', 'files', 'notes'].includes(scope) ? scope : 'all';
  const safeTopK = Math.max(1, Math.min(20, Number(topK) || 12));
  const chunks = collectRagChunks(db, dataDir, safeScope);
  const settings = getSettingsMap(db);
  const embCfg = getEmbeddingConfig(settings);

  // 3A. Build TF-IDF + BM25 Lexical Ranking
  const baseQueryTokens = tokenize(query);
  const qMap = expandQueryTerms(baseQueryTokens, query);
  const df = new Map();
  const tokenizedDocs = chunks.map((ch) => {
    const toks = tokenize(`${ch.title} ${ch.text}`);
    const freq = new Map();
    for (const tk of toks) freq.set(tk, (freq.get(tk) || 0) + 1);
    for (const tk of freq.keys()) {
      if (qMap.has(tk)) df.set(tk, (df.get(tk) || 0) + 1);
    }
    return { freq, len: Math.max(1, toks.length) };
  });

  const N = Math.max(1, chunks.length);
  const avgLen = tokenizedDocs.reduce((s, d) => s + d.len, 0) / N;
  const k1 = 1.4;
  const b = 0.75;
  const qLower = query.toLowerCase();

  const bm25Ranked = [];
  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    const doc = tokenizedDocs[i];
    let bm25 = 0;
    let matchedWeight = 0;
    let totalQWeight = 0;

    for (const [term, qWeight] of qMap.entries()) {
      totalQWeight += qWeight;
      const tf = doc.freq.get(term) || 0;
      if (tf > 0) {
        const docFreq = df.get(term) || 1;
        const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
        bm25 += qWeight * idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (doc.len / avgLen))));
        matchedWeight += qWeight;
      }
    }

    if (bm25 <= 0) continue;
    if (ch.text.toLowerCase().includes(qLower)) bm25 *= 1.45;
    if (ch.metaText.includes(qLower)) bm25 *= 1.3;
    const coverage = totalQWeight > 0 ? matchedWeight / totalQWeight : 0;
    bm25Ranked.push({ key: ch.chunkKey, item: ch, score: bm25 * (0.65 + 0.35 * coverage) });
  }
  bm25Ranked.sort((a, b) => b.score - a.score);

  // 3B. Optional Dense Vector Cosine Ranking + RRF Hybrid Fusion
  let retrievalMode = 'bm25';
  let indexedVectors = 0;
  /** @type {Array<{ item: any, score: number, matchSource: string, vecSim?: number }>} */
  let fused = [];

  try {
    const countRow = db.prepare('SELECT COUNT(*) AS c FROM rag_embeddings').get();
    indexedVectors = Number(countRow?.c || 0);
  } catch { /* ignore */ }

  if (indexedVectors > 0 && embCfg.configured) {
    try {
      const vecRows = db.prepare('SELECT chunk_key, vector_json FROM rag_embeddings WHERE model = ?').all(embCfg.model);
      if (vecRows.length > 0) {
        const chunkByKey = new Map(chunks.map((c) => [c.chunkKey, c]));
        const [queryVec] = await embedTexts({
          baseUrl: embCfg.baseUrl,
          apiKey: embCfg.apiKey,
          model: embCfg.model,
          texts: [query],
          timeoutMs: 8000,
        });
        if (queryVec?.length) {
          const vectorRanked = [];
          for (const vr of vecRows) {
            const ch = chunkByKey.get(vr.chunk_key);
            if (!ch) continue;
            let vec;
            try { vec = JSON.parse(String(vr.vector_json || '[]')); } catch { continue; }
            const sim = cosineSimilarity(queryVec, vec);
            if (sim > 0.12) vectorRanked.push({ key: vr.chunk_key, item: ch, score: sim });
          }
          vectorRanked.sort((a, b) => b.score - a.score);
          if (vectorRanked.length > 0) {
            fused = reciprocalRankFusion(bm25Ranked.slice(0, 40), vectorRanked.slice(0, 40));
            retrievalMode = 'hybrid-rrf';
          }
        }
      }
    } catch {
      // Graceful fallback to pure BM25
    }
  }

  if (retrievalMode !== 'hybrid-rrf') {
    fused = bm25Ranked.map((x) => ({ item: x.item, score: x.score, matchSource: 'bm25' }));
  }

  // Deduplicate: at most 2 best chunks per source
  const perSourceCount = new Map();
  const maxScore = fused[0]?.score || 1;
  const results = [];
  for (const entry of fused) {
    const ch = entry.item;
    const key = `${ch.sourceType}:${ch.sourceId}`;
    const used = perSourceCount.get(key) || 0;
    if (used >= 2) continue;
    perSourceCount.set(key, used + 1);
    const relevance = Math.max(15, Math.min(99, Math.round((entry.score / maxScore) * 96)));
    results.push({
      rank: results.length + 1,
      sourceType: ch.sourceType,
      sourceId: ch.sourceId,
      fileId: ch.fileId || null,
      pageNum: ch.pageNum || null,
      title: ch.title,
      location: ch.location,
      relevance,
      matchSource: entry.matchSource,
      excerpt: buildExcerpt(ch.text, query),
    });
    if (results.length >= safeTopK) break;
  }

  // 4. Optional Grounded AI RAG Answer
  let aiAnswer = '';
  let aiMode = 'none';
  if (withAiAnswer && results.length > 0) {
    const topPassages = results.slice(0, 6);
    if (isAiConfigured(settings)) {
      const ctx = topPassages
        .map((r) => `[${r.rank}] 《${r.title}》（${r.location}）：${r.excerpt}`)
        .join('\n\n');
      try {
        aiAnswer = await callChatCompletions({
          baseUrl: settings.ai_base_url,
          apiKey: settings.ai_api_key,
          model: settings.ai_model,
          messages: [
            {
              role: 'system',
              content: '你是 MossDesk 本地知识库 RAG 助手。请仅依据提供的引用片段用简洁中文回答用户问题，并在关键句末尾标注来源编号（如 [1]、[2]）。如果片段不足以完全回答，请如实说明。',
            },
            {
              role: 'user',
              content: `问题：${query}\n\n检索到的本地资料片段：\n${ctx}`,
            },
          ],
          temperature: 0.3,
          maxTokens: 700,
        });
        aiMode = 'ai';
      } catch {
        aiMode = 'local';
      }
    } else {
      aiMode = 'local';
    }
    if (aiMode === 'local') {
      aiAnswer = [
        `根据本地${retrievalMode === 'hybrid-rrf' ? '混合向量 (RRF)' : '语义'}索引，为您匹配到 **${results.length} 条**最相关内容（未配置大模型 API 时使用离线摘要模式）：`,
        ...topPassages.slice(0, 3).map((r) => `- **[${r.rank}] 《${r.title}》**（${r.location} · 相关度 ${r.relevance}%）：${r.excerpt}`),
      ].join('\n');
    }
  }

  return {
    query,
    totalChunks: chunks.length,
    indexedVectors,
    retrievalMode,
    embeddingModel: embCfg.configured ? embCfg.model : '',
    tookMs: Date.now() - t0,
    results,
    aiAnswer,
    aiMode,
  };
}

export async function handleSemanticSearchRoutes({ req, res, pathname, method, db, dataDir, sendJson, readJsonBody }) {
  if (method === 'GET' && pathname === '/api/search/semantic/stats') {
    const chunks = collectRagChunks(db, dataDir, 'all');
    const settings = getSettingsMap(db);
    const embCfg = getEmbeddingConfig(settings);
    let indexedVectors = 0;
    let indexedModel = '';
    try {
      const row = db.prepare('SELECT COUNT(*) AS c, MAX(model) AS m FROM rag_embeddings').get();
      indexedVectors = Number(row?.c || 0);
      indexedModel = String(row?.m || '');
    } catch { /* ignore */ }
    return sendJson(res, 200, {
      totalChunks: chunks.length,
      indexedVectors,
      indexedModel,
      embeddingConfigured: embCfg.configured,
      embeddingModel: embCfg.model,
      mode: indexedVectors > 0 && embCfg.configured ? 'hybrid-rrf' : 'bm25',
    }), true;
  }

  if (method === 'POST' && pathname === '/api/search/semantic/index') {
    const settings = getSettingsMap(db);
    const embCfg = getEmbeddingConfig(settings);
    const chunks = collectRagChunks(db, dataDir, 'all').slice(0, 240);
    if (!embCfg.configured) {
      return sendJson(res, 200, {
        ok: true,
        mode: 'bm25',
        indexed: 0,
        skipped: chunks.length,
        totalChunks: chunks.length,
        message: '未配置 Embedding API（可在设置中配置 AI API Key 或本地 Ollama nomic-embed-text），当前使用零成本本地 BM25 混合语义索引。',
      }), true;
    }

    const existing = new Map();
    for (const r of db.prepare('SELECT chunk_key, content_hash, model FROM rag_embeddings').all()) {
      existing.set(r.chunk_key, r);
    }

    const toEmbed = [];
    let skipped = 0;
    for (const ch of chunks) {
      const text = `${ch.title}\n${ch.text}`;
      const hash = hashChunkContent(text);
      const prev = existing.get(ch.chunkKey);
      if (prev && prev.content_hash === hash && prev.model === embCfg.model) {
        skipped += 1;
        continue;
      }
      toEmbed.push({ ch, text, hash });
    }

    const upsert = db.prepare(`
      INSERT INTO rag_embeddings (chunk_key, source_type, source_id, content_hash, model, dims, vector_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(chunk_key) DO UPDATE SET
        content_hash = excluded.content_hash,
        model = excluded.model,
        dims = excluded.dims,
        vector_json = excluded.vector_json,
        updated_at = excluded.updated_at
    `);
    const nowIso = new Date().toISOString();
    let indexed = 0;
    const batchSize = 16;

    try {
      for (let i = 0; i < toEmbed.length; i += batchSize) {
        const batch = toEmbed.slice(i, i + batchSize);
        const vectors = await embedTexts({
          baseUrl: embCfg.baseUrl,
          apiKey: embCfg.apiKey,
          model: embCfg.model,
          texts: batch.map((b) => b.text),
          timeoutMs: 25000,
        });
        for (let j = 0; j < batch.length; j++) {
          const bItem = batch[j];
          const vec = vectors[j];
          if (!vec?.length) continue;
          upsert.run(bItem.ch.chunkKey, bItem.ch.sourceType, bItem.ch.sourceId, bItem.hash, embCfg.model, vec.length, JSON.stringify(vec), nowIso);
          indexed += 1;
        }
      }
    } catch (err) {
      return sendJson(res, 200, {
        ok: false,
        mode: 'bm25',
        indexed,
        skipped,
        totalChunks: chunks.length,
        message: `向量索引构建失败，已自动保持 BM25 降级模式：${err?.message || 'Embedding 接口不可用'}`,
      }), true;
    }

    const countRow = db.prepare('SELECT COUNT(*) AS c FROM rag_embeddings').get();
    return sendJson(res, 200, {
      ok: true,
      mode: 'hybrid-rrf',
      model: embCfg.model,
      indexed,
      skipped,
      indexedVectors: Number(countRow?.c || 0),
      totalChunks: chunks.length,
      message: `已完成向量索引同步：新增/更新 ${indexed} 段，跳过未变更 ${skipped} 段（模型：${embCfg.model}）`,
    }), true;
  }

  if (method !== 'POST' || pathname !== '/api/search/semantic') return false;

  const body = await readJsonBody(req);
  const query = String(body.query || '').trim();
  if (!query) return sendJson(res, 400, { error: '请输入要检索的自然语言问题或关键词' }), true;
  const payload = await runSemanticSearch({
    db,
    dataDir,
    query,
    scope: body.scope,
    topK: body.topK,
    withAiAnswer: Boolean(body.withAiAnswer),
  });
  return sendJson(res, 200, payload), true;
}
