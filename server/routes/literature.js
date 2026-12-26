import { recordTrashItem } from './healthTrash.js';

function cleanDoiOrArxiv(input = '') {
  const s = String(input || '').trim();
  const doiMatch = s.match(/(10\.\d{4,9}\/[-._;()/:A-Z0-9]+)/i);
  if (doiMatch) return { kind: 'doi', id: doiMatch[1].replace(/[.,;\s]+$/, '') };
  const arxivMatch = s.match(/(?:arxiv[:\s/]+)?(\d{4}\.\d{4,5}(?:v\d+)?)/i);
  if (arxivMatch) return { kind: 'arxiv', id: arxivMatch[1] };
  return null;
}

function decodeXmlEntities(str = '') {
  return String(str || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildBibtex(item = {}) {
  const firstAuthor = String(item.authors || 'author').split(/[,;]/)[0].trim().split(/\s+/).pop() || 'ref';
  const cleanAuthor = firstAuthor.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'ref';
  const yr = String(item.year || 'nd').replace(/[^0-9]/g, '') || 'nd';
  const titleWord = String(item.title || 'paper').replace(/[^a-zA-Z0-9\s]/g, '').trim().split(/\s+/)[0]?.toLowerCase() || 'paper';
  const key = `${cleanAuthor}${yr}${titleWord}`;
  const isArxiv = Boolean(item.arxiv_id) && !item.venue;
  const entryType = isArxiv ? 'misc' : 'article';
  const lines = [`@${entryType}{${key},`];
  lines.push(`  title = {${item.title || ''}},`);
  if (item.authors) lines.push(`  author = {${item.authors.replace(/,\s*/g, ' and ')}},`);
  if (item.year) lines.push(`  year = {${item.year}},`);
  if (item.venue) lines.push(`  journal = {${item.venue}},`);
  if (item.volume) lines.push(`  volume = {${item.volume}},`);
  if (item.pages) lines.push(`  pages = {${item.pages}},`);
  if (item.doi) lines.push(`  doi = {${item.doi}},`);
  if (item.arxiv_id) lines.push(`  eprint = {${item.arxiv_id}},\n  archivePrefix = {arXiv},`);
  if (item.url) lines.push(`  url = {${item.url}},`);
  lines.push('}');
  return lines.join('\n');
}

function normalizeTags(raw) {
  if (Array.isArray(raw)) return raw.map((t) => String(t || '').trim().replace(/^#+/, '')).filter(Boolean).slice(0, 12);
  if (typeof raw === 'string') {
    try {
      const p = JSON.parse(raw);
      if (Array.isArray(p)) return p.map((t) => String(t || '').trim().replace(/^#+/, '')).filter(Boolean).slice(0, 12);
    } catch { /* fallback csv */ }
    return raw.split(/[,，;；]+/).map((t) => t.trim().replace(/^#+/, '')).filter(Boolean).slice(0, 12);
  }
  return [];
}

async function fetchCrossRef(doi) {
  const res = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, {
    headers: { 'User-Agent': 'MossDesk/1.4 (mailto:mossdesk@example.com)' },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`CrossRef 未找到该 DOI (${res.status})`);
  const json = await res.json();
  const w = json?.message || {};
  const title = Array.isArray(w.title) ? w.title[0] : (w.title || '');
  const authors = (w.author || []).map((a) => [a.given, a.family].filter(Boolean).join(' ')).filter(Boolean).join(', ');
  const year = String(w['published-print']?.['date-parts']?.[0]?.[0] || w['published-online']?.['date-parts']?.[0]?.[0] || w.issued?.['date-parts']?.[0]?.[0] || '');
  const venue = Array.isArray(w['container-title']) ? w['container-title'][0] : (w['container-title'] || '');
  const meta = {
    doi,
    arxiv_id: '',
    title: decodeXmlEntities(title),
    authors,
    year,
    venue: decodeXmlEntities(venue),
    volume: String(w.volume || ''),
    pages: String(w.page || ''),
    url: String(w.URL || `https://doi.org/${doi}`),
    abstract: decodeXmlEntities(w.abstract || '').slice(0, 2000),
  };
  meta.bibtex = buildBibtex(meta);
  return meta;
}

async function fetchArxiv(arxivId) {
  const res = await fetch(`https://export.arxiv.org/api/query?id_list=${encodeURIComponent(arxivId)}`, {
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`arXiv 查询失败 (${res.status})`);
  const xml = await res.text();
  const entryMatch = xml.match(/<entry>([\s\S]*?)<\/entry>/);
  if (!entryMatch) throw new Error('arXiv 未找到该论文 ID');
  const entry = entryMatch[1];
  const title = decodeXmlEntities((entry.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
  const summary = decodeXmlEntities((entry.match(/<summary>([\s\S]*?)<\/summary>/) || [])[1] || '');
  const published = (entry.match(/<published>(\d{4})/) || [])[1] || '';
  const authorMatches = Array.from(entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/g));
  const authors = authorMatches.map((m) => decodeXmlEntities(m[1])).filter(Boolean).join(', ');
  const doi = ((entry.match(/<arxiv:doi[^>]*>([\s\S]*?)<\/arxiv:doi>/) || [])[1] || '').trim();
  const meta = {
    doi,
    arxiv_id: arxivId,
    title,
    authors,
    year: published,
    venue: 'arXiv Preprint',
    volume: '',
    pages: '',
    url: `https://arxiv.org/abs/${arxivId}`,
    abstract: summary.slice(0, 2000),
  };
  meta.bibtex = buildBibtex(meta);
  return meta;
}

export async function handleLiteratureRoutes({ req, res, pathname, method, url, db, sendJson, readJsonBody }) {
  if (method === 'GET' && pathname === '/api/literature') {
    const status = url.searchParams.get('status') || '';
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const rows = db.prepare(`
      SELECT l.*, f.original_name AS file_name, f.category AS file_category
      FROM literature_items l
      LEFT JOIN files f ON l.file_id = f.id
      ORDER BY l.updated_at DESC, l.id DESC
    `).all();
    const items = rows
      .filter((r) => !status || status === 'all' || r.status === status)
      .filter((r) => {
        if (!q) return true;
        return [r.title, r.authors, r.venue, r.doi, r.arxiv_id, r.tags_json, r.abstract].some((v) => String(v || '').toLowerCase().includes(q));
      })
      .map((r) => ({ ...r, tags: normalizeTags(r.tags_json) }));
    return sendJson(res, 200, { items }), true;
  }

  if (method === 'POST' && pathname === '/api/literature/fetch') {
    const body = await readJsonBody(req);
    const parsed = cleanDoiOrArxiv(body.identifier || '');
    if (!parsed) {
      return sendJson(res, 400, { error: '请输入有效的 DOI（如 10.1038/s41586-021-03819-2）或 arXiv ID（如 2303.08774）' }), true;
    }
    try {
      const meta = parsed.kind === 'doi' ? await fetchCrossRef(parsed.id) : await fetchArxiv(parsed.id);
      return sendJson(res, 200, { ok: true, source: parsed.kind, meta }), true;
    } catch (err) {
      return sendJson(res, 502, { error: err.message || '网络拉取失败，可手动填写文献信息' }), true;
    }
  }

  if (method === 'GET' && pathname === '/api/literature/export-bib') {
    const rows = db.prepare('SELECT * FROM literature_items ORDER BY year DESC, id DESC').all();
    const bib = rows.map((r) => r.bibtex || buildBibtex(r)).join('\n\n');
    res.writeHead(200, {
      'Content-Type': 'application/x-bibtex; charset=utf-8',
      'Content-Disposition': 'attachment; filename="mossdesk-library.bib"',
    });
    res.end(bib);
    return true;
  }

  if (method === 'POST' && pathname === '/api/literature') {
    const body = await readJsonBody(req);
    const title = String(body.title || '').trim();
    if (!title) return sendJson(res, 400, { error: '请输入文献标题' }), true;
    const now = new Date().toISOString();
    const tags = normalizeTags(body.tags || body.tags_json);
    const draft = {
      doi: String(body.doi || '').trim(),
      arxiv_id: String(body.arxiv_id || '').trim(),
      title,
      authors: String(body.authors || '').trim(),
      year: String(body.year || '').trim(),
      venue: String(body.venue || '').trim(),
      volume: String(body.volume || '').trim(),
      pages: String(body.pages || '').trim(),
      url: String(body.url || '').trim(),
      abstract: String(body.abstract || '').trim(),
    };
    const bibtex = String(body.bibtex || '').trim() || buildBibtex(draft);
    const fileId = body.file_id && db.prepare('SELECT id FROM files WHERE id = ?').get(Number(body.file_id)) ? Number(body.file_id) : null;
    const status = ['unread', 'reading', 'done'].includes(body.status) ? body.status : 'unread';
    const info = db.prepare(`
      INSERT INTO literature_items
        (doi, arxiv_id, title, authors, year, venue, volume, pages, url, abstract, bibtex, tags_json, file_id, status, notes, rating, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      draft.doi, draft.arxiv_id, draft.title, draft.authors, draft.year, draft.venue,
      draft.volume, draft.pages, draft.url, draft.abstract, bibtex,
      JSON.stringify(tags), fileId, status, String(body.notes || ''),
      Math.max(0, Math.min(5, Number(body.rating) || 0)), now, now,
    );
    const row = db.prepare('SELECT l.*, f.original_name AS file_name FROM literature_items l LEFT JOIN files f ON l.file_id = f.id WHERE l.id = ?').get(info.lastInsertRowid);
    return sendJson(res, 201, { item: { ...row, tags: normalizeTags(row.tags_json) } }), true;
  }

  const litMatch = pathname.match(/^\/api\/literature\/(\d+)$/);
  if (litMatch) {
    const id = Number(litMatch[1]);
    const existing = db.prepare('SELECT * FROM literature_items WHERE id = ?').get(id);
    if (!existing) return sendJson(res, 404, { error: '文献不存在' }), true;

    if (method === 'PATCH') {
      const body = await readJsonBody(req);
      const next = {
        title: body.title !== undefined ? String(body.title).trim() || existing.title : existing.title,
        authors: body.authors !== undefined ? String(body.authors).trim() : existing.authors,
        year: body.year !== undefined ? String(body.year).trim() : existing.year,
        venue: body.venue !== undefined ? String(body.venue).trim() : existing.venue,
        doi: body.doi !== undefined ? String(body.doi).trim() : existing.doi,
        arxiv_id: body.arxiv_id !== undefined ? String(body.arxiv_id).trim() : existing.arxiv_id,
        url: body.url !== undefined ? String(body.url).trim() : existing.url,
        abstract: body.abstract !== undefined ? String(body.abstract).trim() : existing.abstract,
        notes: body.notes !== undefined ? String(body.notes) : existing.notes,
        status: ['unread', 'reading', 'done'].includes(body.status) ? body.status : existing.status,
        rating: body.rating !== undefined ? Math.max(0, Math.min(5, Number(body.rating) || 0)) : existing.rating,
        file_id: body.file_id !== undefined ? (body.file_id ? Number(body.file_id) : null) : existing.file_id,
        tags_json: body.tags !== undefined ? JSON.stringify(normalizeTags(body.tags)) : existing.tags_json,
        bibtex: body.bibtex !== undefined ? String(body.bibtex) : existing.bibtex,
      };
      db.prepare(`
        UPDATE literature_items
        SET title = ?, authors = ?, year = ?, venue = ?, doi = ?, arxiv_id = ?, url = ?, abstract = ?, notes = ?, status = ?, rating = ?, file_id = ?, tags_json = ?, bibtex = ?, updated_at = ?
        WHERE id = ?
      `).run(
        next.title, next.authors, next.year, next.venue, next.doi, next.arxiv_id, next.url, next.abstract,
        next.notes, next.status, next.rating, next.file_id, next.tags_json, next.bibtex,
        new Date().toISOString(), id,
      );
      const updated = db.prepare('SELECT l.*, f.original_name AS file_name FROM literature_items l LEFT JOIN files f ON l.file_id = f.id WHERE l.id = ?').get(id);
      return sendJson(res, 200, { item: { ...updated, tags: normalizeTags(updated.tags_json) } }), true;
    }

    if (method === 'DELETE') {
      recordTrashItem(db, { itemType: 'literature', originalId: existing.id, title: existing.title, payload: existing });
      db.prepare('DELETE FROM literature_items WHERE id = ?').run(id);
      return sendJson(res, 200, { ok: true }), true;
    }
  }

  return false;
}
