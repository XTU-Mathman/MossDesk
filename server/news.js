import { getSettingsMap, getTodayStr } from './db.js';
import { callChatCompletions, isAiConfigured } from './ai.js';

export const NEWS_CATEGORIES = [
  { id: 'china', label: '中国新闻' },
  { id: 'world', label: '国际新闻' },
  { id: 'ai', label: 'AI圈新闻' },
];

const FEED_SOURCES = {
  china: [
    { name: '中新网要闻', url: 'https://www.chinanews.com.cn/rss/importnews.xml', weight: 1.2 },
    { name: '人民网时政', url: 'http://www.people.com.cn/rss/politics.xml', weight: 1.0 },
    { name: '中新网滚动', url: 'https://www.chinanews.com.cn/rss/scroll-news.xml', weight: 0.9 },
    { name: 'GoogleNews中国', url: 'https://news.google.com/rss/headlines/section/topic/NATION?hl=zh-CN&gl=CN&ceid=CN:zh-Hans', weight: 1.1, isGoogle: true },
  ],
  world: [
    { name: '中新网国际', url: 'https://www.chinanews.com.cn/rss/world.xml', weight: 1.2 },
    { name: '人民网国际', url: 'http://www.people.com.cn/rss/world.xml', weight: 1.0 },
    { name: 'GoogleNews国际', url: 'https://news.google.com/rss/headlines/section/topic/WORLD?hl=zh-CN&gl=CN&ceid=CN:zh-Hans', weight: 1.15, isGoogle: true },
    { name: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', weight: 0.75 },
  ],
  ai: [
    { name: '量子位', url: 'https://www.qbitai.com/feed', weight: 1.85 },
    { name: 'OpenAI', url: 'https://openai.com/news/rss.xml', weight: 1.5 },
    { name: 'AI前沿中文', url: 'https://news.google.com/rss/search?q=OpenAI+OR+DeepSeek+OR+Gemini+OR+Claude+OR+%E5%A4%A7%E6%A8%A1%E5%9E%8B+OR+Agent+when:2d&hl=zh-CN&gl=CN&ceid=CN:zh-Hans', weight: 1.2, isGoogle: true },
    { name: 'TechCrunch AI', url: 'https://techcrunch.com/category/artificial-intelligence/feed/', weight: 1.25 },
    { name: 'MIT Tech Review', url: 'https://www.technologyreview.com/topic/artificial-intelligence/feed', weight: 1.1 },
  ],
};

const MAX_ITEMS_PER_CATEGORY = 6;
let refreshInFlight = null;

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      try { return String.fromCodePoint(parseInt(hex, 16)); } catch { return ''; }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try { return String.fromCodePoint(parseInt(dec, 10)); } catch { return ''; }
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripHtml(str = '') {
  return decodeHtmlEntities(str)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? m[1] : '';
}

function extractAtomLink(block) {
  const m = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*\/?>/i);
  if (m) return decodeHtmlEntities(m[1]).trim();
  return stripHtml(extractTag(block, 'link'));
}

function parseFeedXml(xml, sourceMeta) {
  const items = [];
  const itemMatches = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  const entryMatches = itemMatches.length ? [] : (xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || []);
  const blocks = itemMatches.length ? itemMatches : entryMatches;

  for (const block of blocks.slice(0, 18)) {
    let rawTitle = stripHtml(extractTag(block, 'title'));
    if (!rawTitle || rawTitle.length < 4) continue;

    let url = itemMatches.length
      ? stripHtml(extractTag(block, 'link')) || stripHtml(extractTag(block, 'guid'))
      : extractAtomLink(block);
    if (!url || !/^https?:\/\//i.test(url)) continue;

    let sourceName = sourceMeta.name;
    // Extract real media name from Google News "Title - Source" format
    if (sourceMeta.isGoogle) {
      const srcTag = stripHtml(extractTag(block, 'source'));
      const dashIdx = rawTitle.lastIndexOf(' - ');
      if (dashIdx > 8) {
        const trailing = rawTitle.slice(dashIdx + 3).trim();
        rawTitle = rawTitle.slice(0, dashIdx).trim();
        if (srcTag) sourceName = srcTag;
        else if (trailing && trailing.length <= 24) sourceName = trailing;
      } else if (srcTag) {
        sourceName = srcTag;
      }
    }

    const rawDesc = extractTag(block, 'description') || extractTag(block, 'summary');
    let summary = stripHtml(rawDesc);
    // Avoid redundant summary when Google News description just repeats the title
    if (!summary || summary === rawTitle || summary.startsWith(rawTitle.slice(0, 18))) {
      summary = '';
    } else if (summary.length > 110) {
      summary = `${summary.slice(0, 108)}…`;
    }

    const rawDate = stripHtml(
      extractTag(block, 'pubDate') || extractTag(block, 'published') || extractTag(block, 'updated'),
    );
    let publishedAt = '';
    let ts = 0;
    if (rawDate) {
      const parsed = Date.parse(rawDate);
      if (!Number.isNaN(parsed)) {
        ts = parsed;
        publishedAt = new Date(parsed).toISOString();
      }
    }

    items.push({
      title: rawTitle,
      summary,
      source: sourceName,
      url,
      published_at: publishedAt,
      ts,
      weight: sourceMeta.weight || 1,
    });
  }

  return items;
}

async function fetchSingleFeed(sourceMeta) {
  try {
    const res = await fetch(sourceMeta.url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 MossDesk/1.0',
        Accept: 'application/rss+xml, application/xml, text/xml, */*',
      },
      signal: AbortSignal.timeout(7500),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return parseFeedXml(xml, sourceMeta);
  } catch {
    return [];
  }
}

function normalizeTitleKey(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .slice(0, 22);
}

function selectBalancedTop(candidates, limit = MAX_ITEMS_PER_CATEGORY) {
  // Sort by recency (within 48h bonus) + source weight
  const now = Date.now();
  const scored = candidates.map((c) => {
    const ageHours = c.ts ? Math.max(0, (now - c.ts) / 3600000) : 24;
    const recencyScore = Math.max(0, 48 - ageHours) / 48;
    return { ...c, score: recencyScore * 1.4 + (c.weight || 1) };
  });
  scored.sort((a, b) => b.score - a.score);

  const seenTitle = new Set();
  const seenUrl = new Set();
  const perSourceCount = {};
  const picked = [];

  // First pass: max 3 items per source for diversity
  for (const item of scored) {
    if (picked.length >= limit) break;
    const tKey = normalizeTitleKey(item.title);
    if (!tKey || seenTitle.has(tKey) || seenUrl.has(item.url)) continue;
    if ((perSourceCount[item.source] || 0) >= 3) continue;
    seenTitle.add(tKey);
    seenUrl.add(item.url);
    perSourceCount[item.source] = (perSourceCount[item.source] || 0) + 1;
    picked.push(item);
  }

  // Second pass: fill remaining slots if needed
  if (picked.length < limit) {
    for (const item of scored) {
      if (picked.length >= limit) break;
      const tKey = normalizeTitleKey(item.title);
      if (!tKey || seenTitle.has(tKey) || seenUrl.has(item.url)) continue;
      seenTitle.add(tKey);
      seenUrl.add(item.url);
      picked.push(item);
    }
  }

  return picked;
}

async function curateCategoryWithAi(settings, categoryLabel, candidates) {
  if (!isAiConfigured(settings) || candidates.length === 0) return null;

  const pool = candidates.slice(0, 14);
  const listText = pool
    .map((c, idx) => `[${idx}] (${c.source}) ${c.title}${c.summary ? ` | ${c.summary.slice(0, 60)}` : ''}`)
    .join('\n');

  try {
    const raw = await callChatCompletions({
      baseUrl: settings.ai_base_url,
      apiKey: settings.ai_api_key,
      model: settings.ai_model,
      messages: [
        {
          role: 'system',
          content: `你是资深中文新闻主编。请从候选「${categoryLabel}」中挑选出最重要、最具信息量的 ${MAX_ITEMS_PER_CATEGORY} 条新闻，并把英文标题自然翻译为精炼中文，为每条写一句 20-40 字的中文核心摘要。只输出严格 JSON 数组：[{"index":0,"title":"中文标题","summary":"一句话核心摘要"}]`,
        },
        { role: 'user', content: listText },
      ],
      temperature: 0.2,
      maxTokens: 900,
    });

    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const parsed = JSON.parse(fenced ? fenced[1].trim() : raw.trim());
    if (!Array.isArray(parsed) || parsed.length === 0) return null;

    const result = [];
    const used = new Set();
    for (const entry of parsed) {
      const idx = Number(entry.index);
      if (Number.isNaN(idx) || idx < 0 || idx >= pool.length || used.has(idx)) continue;
      used.add(idx);
      const orig = pool[idx];
      result.push({
        ...orig,
        title: String(entry.title || orig.title).trim(),
        summary: String(entry.summary || orig.summary || '').trim(),
        ai_curated: 1,
      });
      if (result.length >= MAX_ITEMS_PER_CATEGORY) break;
    }
    return result.length >= 3 ? result : null;
  } catch {
    return null;
  }
}

export function getDailyNewsPayload(db, targetDate = getTodayStr()) {
  const rows = db.prepare(`
    SELECT * FROM daily_news
    WHERE news_date = ?
    ORDER BY category ASC, rank_order ASC, id ASC
  `).all(targetDate);

  const grouped = { china: [], world: [], ai: [] };
  let lastFetchedAt = '';
  let aiCurated = false;

  for (const r of rows) {
    if (grouped[r.category]) grouped[r.category].push(r);
    if (r.fetched_at && r.fetched_at > lastFetchedAt) lastFetchedAt = r.fetched_at;
    if (r.ai_curated === 1) aiCurated = true;
  }

  const dates = db.prepare('SELECT DISTINCT news_date FROM daily_news ORDER BY news_date DESC LIMIT 30')
    .all()
    .map((r) => r.news_date);

  return {
    date: targetDate,
    items: grouped,
    totalCount: rows.length,
    lastFetchedAt,
    aiCurated,
    availableDates: dates,
  };
}

export async function fetchAndStoreDailyNews(db, targetDate = getTodayStr()) {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const settings = getSettingsMap(db);
    const nowIso = new Date().toISOString();

    const perCatResults = await Promise.all(
      NEWS_CATEGORIES.map(async (cat) => {
        const sources = FEED_SOURCES[cat.id] || [];
        const fetchedArrays = await Promise.all(sources.map((s) => fetchSingleFeed(s)));
        const merged = fetchedArrays.flat();
        const balancedPool = selectBalancedTop(merged, 14);

        const aiPicked = await curateCategoryWithAi(settings, cat.label, balancedPool);
        const finalItems = aiPicked || selectBalancedTop(merged, MAX_ITEMS_PER_CATEGORY).map((item) => ({
          ...item,
          ai_curated: 0,
        }));

        return { category: cat.id, items: finalItems };
      }),
    );

    const totalFetched = perCatResults.reduce((acc, c) => acc + c.items.length, 0);
    if (totalFetched === 0) {
      throw new Error('当前无法连接到新闻源，请检查本机网络连接后点击「刷新要闻」重试。');
    }

    const delStmt = db.prepare('DELETE FROM daily_news WHERE news_date = ? AND category = ?');
    const insStmt = db.prepare(`
      INSERT INTO daily_news (news_date, category, title, summary, source, url, published_at, ai_curated, rank_order, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const group of perCatResults) {
      if (group.items.length === 0) continue; // preserve existing cache if one category temporarily failed
      delStmt.run(targetDate, group.category);
      group.items.forEach((item, idx) => {
        insStmt.run(
          targetDate,
          group.category,
          item.title,
          item.summary || '',
          item.source,
          item.url,
          item.published_at || '',
          item.ai_curated ? 1 : 0,
          idx,
          nowIso,
        );
      });
    }

    return getDailyNewsPayload(db, targetDate);
  })();

  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

export async function ensureTodayNews(db) {
  const today = getTodayStr();
  const current = getDailyNewsPayload(db, today);
  if (current.totalCount > 0) return current;
  try {
    return await fetchAndStoreDailyNews(db, today);
  } catch {
    return current;
  }
}

export function startDailyNewsScheduler(db) {
  // Non-blocking initial check on boot
  setTimeout(() => {
    const today = getTodayStr();
    const count = db.prepare('SELECT COUNT(*) AS cnt FROM daily_news WHERE news_date = ?').get(today).cnt;
    if (count === 0) {
      fetchAndStoreDailyNews(db, today).catch((err) => {
        console.warn('[DailyNews] Initial fetch skipped:', err.message);
      });
    }
  }, 600);

  // Check every 30 minutes for date rollover -> automatic daily extraction
  const timer = setInterval(() => {
    const today = getTodayStr();
    const count = db.prepare('SELECT COUNT(*) AS cnt FROM daily_news WHERE news_date = ?').get(today).cnt;
    if (count === 0) {
      fetchAndStoreDailyNews(db, today).catch((err) => {
        console.warn('[DailyNews] Scheduled daily fetch failed:', err.message);
      });
    }
  }, 30 * 60 * 1000);

  if (typeof timer.unref === 'function') timer.unref();
  return () => clearInterval(timer);
}
