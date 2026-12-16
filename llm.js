// Подключение к любой открытой модели по общему формату /chat/completions:
// OpenRouter, Ollama, vLLM, llama.cpp, LM Studio.
export class LlmError extends Error { constructor(status, kind) { super(`${kind} ${status ?? ''}`.trim()); this.status = status; this.kind = kind; } }

// Некоторые серверы присылают размышления модели прямо в тексте, между <think> и </think>. Их не показываем.
export function thinkFilter(emit) {
  let buf = '', hidden = false;
  const run = (end) => {
    for (;;) {
      const tag = hidden ? '</think>' : '<think>', i = buf.indexOf(tag);
      if (i >= 0) { if (!hidden && i) emit(buf.slice(0, i)); buf = buf.slice(i + tag.length); hidden = !hidden; continue; }
      let keep = 0;
      if (!end) for (let n = Math.min(tag.length - 1, buf.length); n; n--) if (tag.startsWith(buf.slice(-n))) { keep = n; break; }
      const out = buf.slice(0, buf.length - keep); buf = buf.slice(buf.length - keep);
      if (out && !hidden) emit(out);
      return;
    }
  };
  return { push(s) { buf += s; run(false); }, end() { run(true); } };
}

export function createLlm({ baseUrl, model, apiKey = '', maxTokens = 8000, fetchFn = fetch }) {
  const url = baseUrl.replace(/\/+$/, '') + '/chat/completions';
  return {
    spent: 0, // доллары, если сервер их сообщает (OpenRouter)
    async chat(messages, { onText = () => {}, signal } = {}) {
      const limit = AbortSignal.timeout(300_000);
      let text = '', finish = null, done = false;
      const filter = thinkFilter((t) => { if (!text) t = t.trimStart(); if (t) { text += t; onText(t); } });
      try {
        const r = await fetchFn(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(apiKey && { authorization: `Bearer ${apiKey}` }) },
          body: JSON.stringify({ model, messages, stream: true, temperature: 0.2, max_tokens: maxTokens }),
          signal: signal ? AbortSignal.any([signal, limit]) : limit,
        });
        if (!r.ok) { await r.body?.cancel(); throw new LlmError(r.status, r.status === 401 || r.status === 403 ? 'auth' : r.status === 402 ? 'money' : r.status === 429 ? 'busy' : r.status === 404 ? 'model' : 'server'); }
        const dec = new TextDecoder(); let buf = '';
        const line = (l) => {
          if (!l.startsWith('data:')) return;
          const d = l.slice(5).trim();
          if (d === '[DONE]') { done = true; return; }
          const j = JSON.parse(d);
          if (j.error) throw new LlmError(j.error.code, 'server');
          if (j.usage?.cost) this.spent += j.usage.cost;
          const c = j.choices?.[0];
          if (c?.delta?.content) filter.push(c.delta.content);
          if (c?.finish_reason) finish = c.finish_reason;
        };
        // Читаем через getReader: так работает и в Node, и в любом браузере (Safari не умеет for await по потоку).
        const reader = r.body.getReader();
        for (;;) {
          const { value: chunk, done: end } = await reader.read();
          if (end) break;
          buf += dec.decode(chunk, { stream: true });
          const lines = buf.split('\n'); buf = lines.pop();
          for (const l of lines) line(l);
        }
        if (buf.trim()) line(buf);
      } catch (e) {
        if (e instanceof LlmError || signal?.aborted) throw e;
        throw new LlmError(undefined, 'network');
      }
      filter.end();
      if (!finish && !done) throw new LlmError(undefined, 'network');
      if (!text.trim()) throw new LlmError(undefined, 'empty');
      return { text, complete: finish === 'stop' || (!finish && done) };
    },
  };
}
