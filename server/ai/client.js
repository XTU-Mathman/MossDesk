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
