/**
 * Shared OpenAI-compatible AI client helpers extracted from server/ai.js (#4.3).
 */

/** @param {string} [baseUrl] */
export function isLocalEndpoint(baseUrl = '') {
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(String(baseUrl).trim());
}

/** @param {Record<string, any>} settings */
export function isAiConfigured(settings) {
  const baseUrl = (settings?.ai_base_url || '').trim();
  const apiKey = (settings?.ai_api_key || '').trim();
  if (!baseUrl) return false;
  return Boolean(apiKey) || isLocalEndpoint(baseUrl);
}

/** @param {string} message */
export function makeAiConfigError(message) {
  /** @type {Error & { needsConfig?: boolean }} */
  const err = new Error(message);
  err.needsConfig = true;
  return err;
}

/** @param {string} baseUrl */
function buildCompletionsUrl(baseUrl) {
  const trimmed = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/chat/completions')) return trimmed;
  return `${trimmed}/chat/completions`;
}

/**
 * @param {{ baseUrl?: string, apiKey?: string, model?: string, messages: any[], temperature?: number, maxTokens?: number }} opts
 */
export async function callChatCompletions({ baseUrl, apiKey, model, messages, temperature = 0.5, maxTokens = 1200 }) {
  const url = buildCompletionsUrl(baseUrl);
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey && apiKey.trim()) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: model || 'deepseek-chat',
        messages,
        temperature,
        max_tokens: maxTokens,
      }),
      signal: AbortSignal.timeout(45000),
    });
  } catch (err) {
    throw new Error(`无法连接到 AI 接口（${url}）：${err.message}`);
  }

  const rawText = await res.text();
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error('API Key 无效或无权限，请检查「设置 -> AI 接口配置」。');
    }
    if (res.status === 404) {
      throw new Error('AI 接口地址或模型名称不正确（404），请确认 Base URL（通常以 /v1 结尾）和模型名。');
    }
    if (res.status === 429) {
      throw new Error('AI 接口触发频率限制或余额不足（429），请稍后重试。');
    }
    throw new Error(`AI 接口返回异常（HTTP ${res.status}）：${rawText.slice(0, 220)}`);
  }

  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error('AI 接口返回的不是有效的 JSON 格式。');
  }

  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('AI 接口返回内容为空。');
  }
  return String(content).trim();
}

/**
 * @param {{ baseUrl?: string, apiKey?: string, model?: string }} opts
 */
export async function testAiConnection({ baseUrl, apiKey, model }) {
  if (!baseUrl || !baseUrl.trim()) {
    throw new Error('请填写接口地址（Base URL）');
  }
  if (!apiKey?.trim() && !isLocalEndpoint(baseUrl)) {
    throw new Error('请填写 API Key（本地 Ollama 地址可留空）');
  }
  const t0 = Date.now();
  const reply = await callChatCompletions({
    baseUrl,
    apiKey,
    model,
    messages: [{ role: 'user', content: '请只回复“连接正常”四个字。' }],
    temperature: 0,
    maxTokens: 24,
  });
  return { ok: true, reply, latencyMs: Date.now() - t0 };
}

/**
 * Call OpenAI-compatible chat completions with optional function-calling tools (non-streaming).
 * Returns the raw assistant message object ({ role, content, tool_calls? }).
 * @param {{ baseUrl?: string, apiKey?: string, model?: string, messages: any[], tools?: any[], toolChoice?: any, temperature?: number, maxTokens?: number, signal?: AbortSignal }} opts
 */
export async function callChatCompletionsWithTools({
  baseUrl, apiKey, model, messages, tools, toolChoice = 'auto', temperature = 0.4, maxTokens = 1200, signal,
}) {
  const url = buildCompletionsUrl(baseUrl);
  /** @type {Record<string, string>} */
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey && apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;

  /** @type {Record<string, any>} */
  const payload = {
    model: model || 'deepseek-chat',
    messages,
    temperature,
    max_tokens: maxTokens,
  };
  if (Array.isArray(tools) && tools.length > 0) {
    payload.tools = tools;
    payload.tool_choice = toolChoice;
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: signal || AbortSignal.timeout(45000),
  });
  const rawText = await res.text();
  if (!res.ok) {
    /** @type {Error & { status?: number }} */
    const err = new Error(`AI 接口返回异常（HTTP ${res.status}）：${rawText.slice(0, 220)}`);
    err.status = res.status;
    throw err;
  }
  const data = JSON.parse(rawText);
  const msg = data?.choices?.[0]?.message;
  if (!msg) throw new Error('AI 接口返回内容为空。');
  return msg;
}

/**
 * Unified OpenAI-compatible SSE streaming client (#6.3).
 * Emits incremental text via `onDelta(chunk)` and collects streamed `tool_calls`.
 * @param {{
 *   baseUrl?: string,
 *   apiKey?: string,
 *   model?: string,
 *   messages: any[],
 *   tools?: any[],
 *   temperature?: number,
 *   maxTokens?: number,
 *   signal?: AbortSignal,
 *   onDelta?: (text: string) => void,
 * }} opts
 * @returns {Promise<{ content: string, toolCalls: any[] }>}
 */
export async function streamChatCompletions({
  baseUrl, apiKey, model, messages, tools, temperature = 0.5, maxTokens = 1400, signal, onDelta,
}) {
  const url = buildCompletionsUrl(baseUrl);
  /** @type {Record<string, string>} */
  const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
  if (apiKey && apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;

  /** @type {Record<string, any>} */
  const payload = {
    model: model || 'deepseek-chat',
    messages,
    temperature,
    max_tokens: maxTokens,
    stream: true,
  };
  if (Array.isArray(tools) && tools.length > 0) {
    payload.tools = tools;
    payload.tool_choice = 'auto';
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: signal || AbortSignal.timeout(60000),
  });

  if (!res.ok) {
    const rawText = await res.text().catch(() => '');
    /** @type {Error & { status?: number }} */
    const err = new Error(
      res.status === 401 || res.status === 403
        ? 'API Key 无效或无权限，请检查「设置 -> AI 接口配置」。'
        : `AI 流式接口返回异常（HTTP ${res.status}）：${rawText.slice(0, 220)}`,
    );
    err.status = res.status;
    throw err;
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error('AI 流式响应不支持 ReadableStream');
  }

  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let content = '';
  /** @type {Map<number, { id: string, type: string, function: { name: string, arguments: string } }>} */
  const tcMap = new Map();

  const processLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const dataStr = trimmed.slice(5).trim();
    if (!dataStr || dataStr === '[DONE]') return;
    let parsed;
    try { parsed = JSON.parse(dataStr); } catch { return; }
    const delta = parsed?.choices?.[0]?.delta;
    if (!delta) return;
    if (typeof delta.content === 'string' && delta.content) {
      content += delta.content;
      onDelta?.(delta.content);
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const idx = Number(tc.index ?? 0);
        const cur = tcMap.get(idx) || { id: '', type: 'function', function: { name: '', arguments: '' } };
        if (tc.id) cur.id = tc.id;
        if (tc.function?.name) cur.function.name += tc.function.name;
        if (tc.function?.arguments) cur.function.arguments += tc.function.arguments;
        tcMap.set(idx, cur);
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) processLine(line);
  }
  if (buffer.trim()) processLine(buffer);

  return {
    content,
    toolCalls: Array.from(tcMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, v]) => v),
  };
}
