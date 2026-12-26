import fs from 'node:fs';
import { getSettingsMap, getTodayStr } from '../db.js';
import { resolveSafeDataPath, syncNoteToDisk } from '../storage.js';
import {
  breakdownTasksWithAi,
  chatFileWithAi,
  chatWithAi,
  classifyFileWithAi,
  extractFileToKnowledgeNote,
  generateWeeklyReview,
  isAiConfigured,
  summarizeFileWithAi,
  testAiConnection,
} from '../ai.js';
import { callChatCompletions } from '../ai/client.js';
import { parseZipPreview } from './zipPreview.js';

/**
 * AI endpoints, File Vault AI suite, ZIP preview, and Multi-language Translator
 * extracted from server/index.js (#4.2).
 */
export async function handleAiTranslateRoutes({ req, res, pathname, method, db, dataDir, sendJson, readJsonBody }) {
  if (method === 'POST' && pathname === '/api/ai/test') {
    const body = await readJsonBody(req);
    const saved = getSettingsMap(db);
    const result = await testAiConnection({
      baseUrl: body.baseUrl || saved.ai_base_url,
      apiKey: String(body.apiKey || '').trim() || saved.ai_api_key || '',
      model: body.model || saved.ai_model,
    });
    return sendJson(res, 200, result), true;
  }

  if (method === 'POST' && pathname === '/api/ai/review') {
    const review = await generateWeeklyReview(db);
    return sendJson(res, 200, { review }), true;
  }

  if (method === 'POST' && pathname === '/api/ai/breakdown') {
    const body = await readJsonBody(req);
    const tasks = await breakdownTasksWithAi(db, body.prompt || '请结合我本周方向目标拆解今日任务', body.due_date || getTodayStr());
    return sendJson(res, 200, { tasks }), true;
  }

  if (method === 'POST' && pathname === '/api/ai/summarize-file') {
    const body = await readJsonBody(req);
    const file = await summarizeFileWithAi(db, dataDir, Number(body.file_id));
    return sendJson(res, 200, { file }), true;
  }

  const fileAiChatMatch = pathname.match(/^\/api\/files\/(\d+)\/ai-chat$/);
  if (fileAiChatMatch) {
    const fileId = Number(fileAiChatMatch[1]);
    const f = db.prepare('SELECT id FROM files WHERE id = ?').get(fileId);
    if (!f) return sendJson(res, 404, { error: '文件不存在' }), true;
    if (method === 'GET') {
      const messages = db.prepare('SELECT * FROM file_ai_messages WHERE file_id = ? ORDER BY id ASC LIMIT 80').all(fileId);
      const settings = getSettingsMap(db);
      return sendJson(res, 200, {
        messages,
        aiConfigured: isAiConfigured(settings),
        aiModel: settings.ai_model || '',
      }), true;
    }
    if (method === 'POST') {
      const body = await readJsonBody(req);
      const result = await chatFileWithAi(db, dataDir, fileId, body.message);
      return sendJson(res, 200, result), true;
    }
    if (method === 'DELETE') {
      db.prepare('DELETE FROM file_ai_messages WHERE file_id = ?').run(fileId);
      return sendJson(res, 200, { ok: true }), true;
    }
  }

  const fileAiClassifyMatch = pathname.match(/^\/api\/files\/(\d+)\/ai-classify$/);
  if (fileAiClassifyMatch && method === 'POST') {
    const fileId = Number(fileAiClassifyMatch[1]);
    const body = await readJsonBody(req);
    const apply = body.apply !== false;
    const result = await classifyFileWithAi(db, dataDir, fileId, apply);
    return sendJson(res, 200, result), true;
  }

  const fileAiToNoteMatch = pathname.match(/^\/api\/files\/(\d+)\/ai-to-note$/);
  if (fileAiToNoteMatch && method === 'POST') {
    const fileId = Number(fileAiToNoteMatch[1]);
    const result = await extractFileToKnowledgeNote(db, dataDir, fileId, syncNoteToDisk);
    return sendJson(res, 200, result), true;
  }

  const zipPreviewMatch = pathname.match(/^\/api\/files\/(\d+)\/zip-preview$/);
  if (zipPreviewMatch && method === 'GET') {
    const id = Number(zipPreviewMatch[1]);
    const file = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
    if (!file) return sendJson(res, 404, { error: '文件不存在' }), true;
    const abs = resolveSafeDataPath(dataDir, file.rel_path);
    if (!fs.existsSync(abs)) return sendJson(res, 404, { error: '磁盘文件不存在' }), true;
    const preview = await parseZipPreview(abs);
    return sendJson(res, 200, { preview }), true;
  }

  if (method === 'POST' && pathname === '/api/ai/chat') {
    const body = await readJsonBody(req);
    const result = await chatWithAi(db, dataDir, body.message, body.history, body.sources);
    return sendJson(res, 200, result), true;
  }

  if (method === 'POST' && pathname === '/api/translate') {
    const body = await readJsonBody(req);
    const text = String(body.text || '').trim().slice(0, 6000);
    if (!text) return sendJson(res, 400, { error: '请输入需要翻译或润色的文本' }), true;

    const LANG_NAMES = {
      'zh-CN': '简体中文',
      'zh-TW': '繁体中文（台湾/香港标准繁體）',
      en: '英文',
      de: '德语',
    };

    let sourceLang = String(body.sourceLang || '').trim();
    let targetLang = String(body.targetLang || '').trim();

    if (!targetLang) {
      let dir = String(body.direction || 'auto');
      if (dir !== 'en2zh' && dir !== 'zh2en') {
        const zhCount = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
        const enCount = (text.match(/[a-zA-Z]/g) || []).length;
        dir = zhCount >= enCount && zhCount > 0 ? 'zh2en' : 'en2zh';
      }
      sourceLang = dir === 'zh2en' ? 'zh-CN' : 'en';
      targetLang = dir === 'zh2en' ? 'en' : 'zh-CN';
    }

    if (!sourceLang || sourceLang === 'auto') {
      const zhCount = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
      const deHints = (text.match(/[äöüßÄÖÜ]|\b(und|der|die|das|nicht|ist|mit|für|auf|eine|ein)\b/gi) || []).length;
      if (zhCount > 0 && zhCount >= (text.match(/[a-zA-Z]/g) || []).length) sourceLang = 'zh-CN';
      else if (deHints >= 2) sourceLang = 'de';
      else sourceLang = 'en';
    }
    if (!LANG_NAMES[targetLang]) targetLang = sourceLang === 'en' ? 'zh-CN' : 'en';

    const polish = Boolean(body.polish);
    const polishStyle = String(body.polishStyle || 'academic');
    const stylePromptMap = {
      academic: '学术论文 / 雅思 8.0+ 高分风格（用词精准、句式地道高级、逻辑严密）',
      business: '商务正式专业风格（礼貌得体、简洁清晰、符合职场规范）',
      natural: '母语者地道自然风格（流畅生动、去翻译腔）',
      concise: '精炼简洁风格（去除冗余、直击重点）',
    };

    const settings = getSettingsMap(db);
    const detectedDir = `${sourceLang}->${targetLang}`;

    if (polish) {
      if (!isAiConfigured(settings)) {
        return sendJson(res, 400, {
          error: 'AI 润色需要配置大模型接口，请点击右上角「设置」填写 API Key（支持 DeepSeek / 通义千问 / Gemini / Ollama）。',
          needsConfig: true,
        }), true;
      }
      const styleDesc = stylePromptMap[polishStyle] || stylePromptMap.academic;
      const targetName = LANG_NAMES[targetLang] || '英文';
      const raw = await callChatCompletions({
        baseUrl: settings.ai_base_url,
        apiKey: settings.ai_api_key,
        model: settings.ai_model,
        messages: [
          {
            role: 'system',
            content: `你是资深多语种翻译与母语级润色专家。请将用户输入翻译并深度润色为「${targetName}」，风格要求：${styleDesc}。请严格按以下 JSON 格式输出：{"polished":"润色后的最终译文","notes":["修改亮点1（简短中文）","修改亮点2（简短中文）"]}`,
          },
          { role: 'user', content: text },
        ],
        temperature: 0.35,
        maxTokens: 1400,
      });
      let polished = raw;
      let notes = [];
      try {
        const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
        const parsed = JSON.parse(cleaned);
        if (parsed.polished) polished = String(parsed.polished).trim();
        if (Array.isArray(parsed.notes)) notes = parsed.notes.map(String).filter(Boolean).slice(0, 5);
      } catch { /* use raw */ }
      return sendJson(res, 200, { translated: polished, notes, detectedDir, sourceLang, targetLang, engine: 'ai-polish' }), true;
    }

    if (isAiConfigured(settings)) {
      try {
        const targetName = LANG_NAMES[targetLang];
        const translated = await callChatCompletions({
          baseUrl: settings.ai_base_url,
          apiKey: settings.ai_api_key,
          model: settings.ai_model,
          messages: [
            { role: 'system', content: `你是专业多语种翻译助手（支持简体中文、繁体中文、英文、德语）。请将用户输入准确自然地翻译为${targetName}，只输出译文本身，不要任何解释或多余符号。` },
            { role: 'user', content: text },
          ],
          temperature: 0.2,
          maxTokens: 1200,
        });
        return sendJson(res, 200, { translated, detectedDir, sourceLang, targetLang, engine: 'ai' }), true;
      } catch { /* fallback below */ }
    }

    if (sourceLang === 'en' && targetLang === 'zh-CN' && /^[a-zA-Z][a-zA-Z'-]{0,35}$/.test(text)) {
      const row = db.prepare('SELECT word, phonetic, pos, meaning FROM english_vocab WHERE lower(word) = lower(?) LIMIT 1').get(text);
      if (row && row.meaning) {
        const formatted = `${row.phonetic ? `${row.phonetic} ` : ''}${row.pos ? `${row.pos} ` : ''}${row.meaning}`.trim();
        return sendJson(res, 200, { translated: formatted, detectedDir, sourceLang, targetLang, engine: 'dict' }), true;
      }
    }

    const youdaoPairMap = {
      'zh-CN->en': 'ZH_CN2EN',
      'zh-TW->en': 'ZH_CN2EN',
      'en->zh-CN': 'EN2ZH_CN',
      'zh-CN->de': 'ZH_CN2DE',
      'zh-TW->de': 'ZH_CN2DE',
      'de->zh-CN': 'DE2ZH_CN',
    };
    const ydType = youdaoPairMap[`${sourceLang}->${targetLang}`];
    if (ydType) {
      try {
        const ydUrl = `https://fanyi.youdao.com/translate?&doctype=json&type=${ydType}&i=${encodeURIComponent(text)}`;
        const ydRes = await fetch(ydUrl, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) });
        if (ydRes.ok) {
          const ydData = await ydRes.json();
          const translated = Array.isArray(ydData?.translateResult)
            ? ydData.translateResult.map((row) => (Array.isArray(row) ? row.map((s) => s?.tgt || '').join('') : '')).join('\n').trim()
            : '';
          if (translated) return sendJson(res, 200, { translated, detectedDir, sourceLang, targetLang, engine: 'online' }), true;
        }
      } catch { /* next */ }
    }

    try {
      const mUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 500))}&langpair=${encodeURIComponent(sourceLang)}|${encodeURIComponent(targetLang)}`;
      const mRes = await fetch(mUrl, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(6000) });
      if (mRes.ok) {
        const mData = await mRes.json();
        const translated = String(mData?.responseData?.translatedText || '').trim();
        if (translated && !/^INVALID LANGUAGE PAIR/i.test(translated)) {
          return sendJson(res, 200, { translated, detectedDir, sourceLang, targetLang, engine: 'online' }), true;
        }
      }
    } catch { /* next */ }

    try {
      const gUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sourceLang)}&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(text)}`;
      const gRes = await fetch(gUrl, { signal: AbortSignal.timeout(4000) });
      if (gRes.ok) {
        const gData = await gRes.json();
        const translated = Array.isArray(gData?.[0]) ? gData[0].map((seg) => seg?.[0] || '').join('').trim() : '';
        if (translated) return sendJson(res, 200, { translated, detectedDir, sourceLang, targetLang, engine: 'online' }), true;
      }
    } catch { /* fallback */ }

    if (sourceLang === 'zh-CN' && targetLang === 'en' && text.length <= 12) {
      const rows = db.prepare('SELECT word, meaning FROM english_vocab WHERE meaning LIKE ? LIMIT 4').all(`%${text}%`);
      if (rows.length > 0) {
        const formatted = rows.map((r) => `${r.word} (${r.meaning.slice(0, 24)})`).join('；');
        return sendJson(res, 200, { translated: formatted, detectedDir, sourceLang, targetLang, engine: 'dict' }), true;
      }
    }

    return sendJson(res, 503, { error: '当前在线翻译服务暂不可用，请检查网络或在右上角「设置」配置 AI 接口' }), true;
  }

  return false;
}
