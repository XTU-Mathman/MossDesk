import { getSettingsMap, getTodayStr } from '../db.js';
import { isAiConfigured, streamChatCompletions } from '../ai/client.js';
import { AGENT_TOOLS, executeAgentTool, listAgentToolSummaries } from '../ai/agent.js';
import { runSemanticSearch } from './semanticSearch.js';

/**
 * Unified AI SSE streaming & Agent tool-calling routes (#6.3, #6.4).
 */
export async function handleAiAgentRoutes({ req, res, pathname, method, db, dataDir, sendJson, readJsonBody }) {
  if (method === 'GET' && pathname === '/api/ai/agent/tools') {
    return sendJson(res, 200, { tools: listAgentToolSummaries() }), true;
  }

  if (method !== 'POST' || pathname !== '/api/ai/stream') return false;

  const body = await readJsonBody(req);
  const mode = ['chat', 'rag', 'agent'].includes(body.mode) ? body.mode : 'chat';
  const prompt = String(body.prompt || body.query || '').trim();
  const history = Array.isArray(body.history) ? body.history.slice(-8) : [];
  const sources = body.sources && typeof body.sources === 'object' ? body.sources : { tasks: true, notes: true, files: true };
  if (!prompt) return sendJson(res, 400, { error: '请输入问题内容' }), true;

  const settings = getSettingsMap(db);
  const ac = new AbortController();
  req.on('close', () => ac.abort());

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
    'X-Content-Type-Options': 'nosniff',
  });

  const emit = (event, data) => {
    if (res.writableEnded || ac.signal.aborted) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    // --- Mode 1: Streaming Hybrid RAG Q&A (#6.1 + #6.3) ---
    if (mode === 'rag') {
      const scope = ['all', 'files', 'notes'].includes(body.scope) ? body.scope : 'all';
      const topK = Math.max(1, Math.min(20, Number(body.topK) || 12));
      const searchRes = await runSemanticSearch({ db, dataDir, query: prompt, scope, topK, withAiAnswer: false });
      emit('sources', searchRes);

      if (!searchRes.results.length) {
        emit('token', { delta: '未在当前本地知识库范围内找到相关段落，可以换个关键词或扩大范围重试。' });
        emit('done', { mode: 'rag', aiMode: 'none' });
        return res.end(), true;
      }

      const topPassages = searchRes.results.slice(0, 6);
      if (isAiConfigured(settings)) {
        const ctx = topPassages
          .map((r) => `[${r.rank}] 《${r.title}》（${r.location}）：${r.excerpt}`)
          .join('\n\n');
        emit('meta', { mode: 'rag', aiMode: 'ai', model: settings.ai_model || '', retrievalMode: searchRes.retrievalMode });
        try {
          await streamChatCompletions({
            baseUrl: settings.ai_base_url,
            apiKey: settings.ai_api_key,
            model: settings.ai_model,
            messages: [
              {
                role: 'system',
                content: '你是 MossDesk 本地知识库 RAG 助手。请仅依据提供的引用片段用简洁中文回答，并在关键句末尾标注来源编号（如 [1]、[2]）。如果信息不足，请如实说明。',
              },
              { role: 'user', content: `问题：${prompt}\n\n检索到的本地资料片段：\n${ctx}` },
            ],
            temperature: 0.3,
            maxTokens: 900,
            signal: ac.signal,
            onDelta: (delta) => emit('token', { delta }),
          });
          emit('done', { mode: 'rag', aiMode: 'ai', retrievalMode: searchRes.retrievalMode });
          return res.end(), true;
        } catch (err) {
          if (ac.signal.aborted) return res.end(), true;
          emit('meta', { mode: 'rag', aiMode: 'local', fallbackReason: err.message });
        }
      } else {
        emit('meta', { mode: 'rag', aiMode: 'local', retrievalMode: searchRes.retrievalMode });
      }

      const fallbackText = [
        `根据本地${searchRes.retrievalMode === 'hybrid-rrf' ? '混合向量 (RRF)' : ' BM25 语义'}索引，为您匹配到 **${searchRes.results.length} 条**最相关内容（离线摘要模式）：`,
        ...topPassages.slice(0, 4).map((r) => `- **[${r.rank}] 《${r.title}》**（${r.location} · 相关度 ${r.relevance}%）：${r.excerpt}`),
      ].join('\n');
      emit('token', { delta: fallbackText });
      emit('done', { mode: 'rag', aiMode: 'local', retrievalMode: searchRes.retrievalMode });
      return res.end(), true;
    }

    // Build concise local context for chat / agent modes
    const ctxParts = [`当前日期：${getTodayStr()}`];
    if (sources.tasks !== false) {
      const pending = db.prepare('SELECT title, module, priority, due_date FROM tasks WHERE done = 0 ORDER BY due_date ASC LIMIT 12').all();
      ctxParts.push(`待完成任务(${pending.length})：${pending.map((t) => `[${t.priority}/${t.module}] ${t.title}(${t.due_date})`).join('；') || '无'}`);
    }
    if (sources.notes !== false) {
      const notes = db.prepare('SELECT title, folder FROM notes ORDER BY updated_at DESC LIMIT 8').all();
      ctxParts.push(`最近知识库笔记：${notes.map((n) => `《${n.title}》(${n.folder})`).join('、') || '无'}`);
    }
    if (sources.files !== false) {
      const files = db.prepare("SELECT original_name, module FROM files WHERE COALESCE(deleted_at, '') = '' ORDER BY id DESC LIMIT 8").all();
      ctxParts.push(`最近资料库文件：${files.map((f) => `${f.original_name}(${f.module})`).join('、') || '无'}`);
    }

    if (!isAiConfigured(settings)) {
      emit('meta', { mode, aiMode: 'local', needsConfig: true });
      emit('token', { delta: '尚未配置 AI API Key（或本地 Ollama 地址），请点击右上角齿轮图标完成配置后再使用流式对话与 Agent 工具调用。' });
      emit('done', { mode, needsConfig: true });
      return res.end(), true;
    }

    const baseMessages = [
      {
        role: 'system',
        content: mode === 'agent'
          ? `你是 MossDesk 桌面个人工作台 AI Agent。你可以按需调用工具检索知识库、查看任务/课表/专注统计/错题、以及在用户明确要求时创建真实任务或笔记。回答简洁实用，使用 Markdown 排版。\n\n实时上下文：\n${ctxParts.join('\n')}`
          : `你是 MossDesk 桌面个人工作台 AI 助理。请结合用户本地实时上下文给出简洁、可执行的中文回答。\n\n实时上下文：\n${ctxParts.join('\n')}`,
      },
      ...history
        .filter((m) => m && (m.role === 'user' || m.role === 'ai' || m.role === 'assistant') && m.text)
        .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: String(m.text).slice(0, 1200) })),
      { role: 'user', content: prompt },
    ];

    emit('meta', { mode, aiMode: 'ai', model: settings.ai_model || '' });

    // --- Mode 2: Plain Streaming Chat (#6.3) ---
    if (mode === 'chat') {
      await streamChatCompletions({
        baseUrl: settings.ai_base_url,
        apiKey: settings.ai_api_key,
        model: settings.ai_model,
        messages: baseMessages,
        temperature: 0.5,
        maxTokens: 1400,
        signal: ac.signal,
        onDelta: (delta) => emit('token', { delta }),
      });
      emit('done', { mode: 'chat', aiMode: 'ai', mutated: false });
      return res.end(), true;
    }

    // --- Mode 3: Multi-step Tool-Calling Streaming Agent (#6.4) ---
    const messages = [...baseMessages];
    let mutated = false;
    const maxRounds = 4;

    for (let round = 0; round < maxRounds; round++) {
      if (ac.signal.aborted) break;
      /** @type {{ content: string, toolCalls: any[] }} */
      let turn;
      try {
        turn = await streamChatCompletions({
          baseUrl: settings.ai_base_url,
          apiKey: settings.ai_api_key,
          model: settings.ai_model,
          messages,
          tools: AGENT_TOOLS,
          temperature: 0.35,
          maxTokens: 1400,
          signal: ac.signal,
          onDelta: (delta) => emit('token', { delta }),
        });
      } catch (err) {
        if (ac.signal.aborted) break;
        // Graceful fallback if provider/model does not support function-calling tools
        if (round === 0 && (err.status === 400 || err.status === 422 || /tool/i.test(err.message))) {
          emit('tool', { id: 'fallback', name: 'fallback_chat', status: 'done', summary: '当前模型不支持工具调用，已切换为流式上下文对话' });
          await streamChatCompletions({
            baseUrl: settings.ai_base_url,
            apiKey: settings.ai_api_key,
            model: settings.ai_model,
            messages: baseMessages,
            temperature: 0.5,
            maxTokens: 1400,
            signal: ac.signal,
            onDelta: (delta) => emit('token', { delta }),
          });
          emit('done', { mode: 'agent', aiMode: 'ai', mutated: false, fallback: true });
          return res.end(), true;
        }
        throw err;
      }

      if (!turn.toolCalls.length) {
        emit('done', { mode: 'agent', aiMode: 'ai', mutated });
        return res.end(), true;
      }

      messages.push({
        role: 'assistant',
        content: turn.content || null,
        tool_calls: turn.toolCalls,
      });

      for (const tc of turn.toolCalls) {
        const toolName = tc.function?.name || '';
        const callId = tc.id || `${toolName}_${round}`;
        let parsedArgs = {};
        try { parsedArgs = JSON.parse(tc.function?.arguments || '{}'); } catch { /* ignore */ }
        emit('tool', { id: callId, name: toolName, status: 'running', args: parsedArgs });
        const result = await executeAgentTool(toolName, parsedArgs, { db, dataDir });
        if (result.mutating) mutated = true;
        emit('tool', {
          id: callId,
          name: toolName,
          status: result.ok ? 'done' : 'error',
          args: parsedArgs,
          summary: result.summary,
          mutating: result.mutating,
        });
        messages.push({
          role: 'tool',
          tool_call_id: callId,
          content: JSON.stringify(result.data ?? { ok: result.ok, summary: result.summary }),
        });
      }
    }

    emit('done', { mode: 'agent', aiMode: 'ai', mutated });
    return res.end(), true;
  } catch (err) {
    if (!ac.signal.aborted) {
      emit('error', { error: err?.message || 'AI 流式请求失败' });
    }
    if (!res.writableEnded) res.end();
    return true;
  }
}
