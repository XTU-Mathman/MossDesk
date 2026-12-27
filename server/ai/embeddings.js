import crypto from 'node:crypto';
import { isLocalEndpoint } from './client.js';

/**
 * Pure-JS Dense Vector Embeddings & Hybrid RRF helpers (#6.1).
 * Compatible with OpenAI / SiliconFlow / DashScope / Ollama `/v1/embeddings`.
 */

/** @param {string} baseUrl */
export function buildEmbeddingsUrl(baseUrl) {
  const trimmed = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/embeddings')) return trimmed;
  return `${trimmed}/embeddings`;
}

/** @param {Record<string, any>} settings */
export function getEmbeddingConfig(settings) {
  const baseUrl = String(settings?.ai_embedding_base_url || settings?.ai_base_url || '').trim();
  const apiKey = String(settings?.ai_embedding_api_key || settings?.ai_api_key || '').trim();
  const customModel = String(settings?.ai_embedding_model || '').trim();
  const defaultModel = isLocalEndpoint(baseUrl) ? 'nomic-embed-text' : 'text-embedding-3-small';
  const model = customModel || defaultModel;
  const configured = Boolean(baseUrl && (apiKey || isLocalEndpoint(baseUrl)));
  return { baseUrl, apiKey, model, configured, explicit: Boolean(customModel || settings?.ai_embedding_base_url) };
}

/** @param {string} text */
export function hashChunkContent(text) {
  return crypto.createHash('sha1').update(String(text || '')).digest('hex');
}

/**
 * Cosine similarity between two equal-length numeric vectors.
 * @param {number[]} a
 * @param {number[]} b
 */
export function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const x = Number(a[i]) || 0;
    const y = Number(b[i]) || 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

/**
 * Reciprocal Rank Fusion (RRF) combining lexical BM25 rankings and dense vector rankings.
 * @template T
 * @param {Array<{ key: string, item: T, score: number }>} bm25Ranked
 * @param {Array<{ key: string, item: T, score: number }>} vectorRanked
 * @param {{ k?: number, bm25Weight?: number, vectorWeight?: number }} [opts]
 */
export function reciprocalRankFusion(bm25Ranked, vectorRanked, opts = {}) {
  const k = opts.k ?? 60;
  const wBm25 = opts.bm25Weight ?? 1.0;
  const wVec = opts.vectorWeight ?? 1.15;

  /** @type {Map<string, { item: T, score: number, bm25Rank: number | null, vecRank: number | null, vecSim: number }>} */
  const map = new Map();

  bm25Ranked.forEach((entry, idx) => {
    const cur = map.get(entry.key) || { item: entry.item, score: 0, bm25Rank: null, vecRank: null, vecSim: 0 };
    cur.score += wBm25 / (k + idx + 1);
    cur.bm25Rank = idx + 1;
    map.set(entry.key, cur);
  });

  vectorRanked.forEach((entry, idx) => {
    const cur = map.get(entry.key) || { item: entry.item, score: 0, bm25Rank: null, vecRank: null, vecSim: 0 };
    cur.score += wVec / (k + idx + 1);
    cur.vecRank = idx + 1;
    cur.vecSim = entry.score;
    map.set(entry.key, cur);
  });

  return Array.from(map.values())
    .map((x) => ({
      item: x.item,
      score: x.score,
      matchSource: x.bm25Rank && x.vecRank ? 'hybrid' : x.vecRank ? 'vector' : 'bm25',
      vecSim: x.vecSim,
    }))
    .sort((a, b) => b.score - a.score);
}

/**
 * Call OpenAI-compatible `/embeddings` endpoint in batches.
 * @param {{ baseUrl: string, apiKey?: string, model: string, texts: string[], timeoutMs?: number }} opts
 * @returns {Promise<number[][]>}
 */
export async function embedTexts({ baseUrl, apiKey = '', model, texts, timeoutMs = 15000 }) {
  if (!Array.isArray(texts) || texts.length === 0) return [];
  const url = buildEmbeddingsUrl(baseUrl);
  /** @type {Record<string, string>} */
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey && apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      input: texts.map((t) => String(t || '').slice(0, 2000)),
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    const msg = await res.text().catch(() => '');
    throw new Error(`Embedding API HTTP ${res.status}: ${msg.slice(0, 160)}`);
  }

  const data = await res.json();
  const rows = Array.isArray(data?.data) ? data.data : [];
  if (rows.length !== texts.length) {
    throw new Error(`Embedding API returned ${rows.length} vectors for ${texts.length} inputs`);
  }
  rows.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  return rows.map((r) => (Array.isArray(r?.embedding) ? r.embedding : []));
}
