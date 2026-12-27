/**
 * Client-side SSE streaming helper for MossDesk unified AI endpoints (#6.3).
 */

/**
 * Stream Server-Sent Events from a POST endpoint.
 * @param {string} url
 * @param {any} body
 * @param {{ signal?: AbortSignal, onEvent?: (event: string, data: any) => void }} [opts]
 */
export async function streamAiSse(url, body, opts = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(body ?? {}),
    signal: opts.signal,
  });

  if (!res.ok) {
    let message = `请求失败 (${res.status})`;
    try {
      const errJson = await res.json();
      if (errJson?.error) message = errJson.error;
    } catch { /* ignore */ }
    /** @type {Error & { status?: number }} */
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }

  if (!res.body) {
    throw new Error('当前浏览器不支持流式响应');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const dispatchBlock = (block) => {
    const lines = block.split(/\r?\n/);
    let eventName = 'message';
    const dataLines = [];
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }
    if (!dataLines.length) return;
    const raw = dataLines.join('\n');
    let parsed = raw;
    try { parsed = JSON.parse(raw); } catch { /* raw string */ }
    opts.onEvent?.(eventName, parsed);
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sepIdx;
    while ((sepIdx = buffer.search(/\r?\n\r?\n/)) !== -1) {
      const block = buffer.slice(0, sepIdx);
      const matchLen = buffer.slice(sepIdx).startsWith('\r\n\r\n') ? 4 : 2;
      buffer = buffer.slice(sepIdx + matchLen);
      if (block.trim()) dispatchBlock(block);
    }
  }
  if (buffer.trim()) dispatchBlock(buffer);
}
