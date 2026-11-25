import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { requestProviderText } from '../src/ai/providers';
import { DEFAULT_SETTINGS } from '../src/state/settings';

const messages = [
  { role: 'assistant', content: '你好！' },
  { role: 'user', content: '再见！' },
] as const;
const schema = z.object({ reply: z.string() });

function streamResponse(text: string) {
  const bytes = new TextEncoder().encode(text);
  return new Response(new ReadableStream({
    start(controller) {
      // Simulate network boundaries through the frame separators and UTF-8 text.
      for (let offset = 0; offset < bytes.length; offset += 7) controller.enqueue(bytes.slice(offset, offset + 7));
      controller.close();
    },
  }));
}

afterEach(() => vi.unstubAllGlobals());

it('maps Gemini chat roles and sends its key and JSON schema to Google', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
    candidates: [{ content: { parts: [{ text: 'Internal', thought: true }, { text: '{"reply":"再见"}' }] }, finishReason: 'STOP' }],
  }));
  vi.stubGlobal('fetch', fetch);
  const settings = { ...DEFAULT_SETTINGS, aiProvider: 'gemini' as const, geminiApiKey: 'gemini-key', apiKey: 'claude-key' };
  await expect(requestProviderText(settings, 'Speak Mandarin', [...messages], schema)).resolves.toBe('{"reply":"再见"}');

  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
  expect(init?.headers).toEqual({ 'Content-Type': 'application/json', 'x-goog-api-key': 'gemini-key' });
  expect(JSON.parse(String(init?.body))).toMatchObject({
    systemInstruction: { parts: [{ text: 'Speak Mandarin' }] },
    contents: [{ role: 'model', parts: [{ text: '你好！' }] }, { role: 'user', parts: [{ text: '再见！' }] }],
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: { required: ['reply'] } },
  });
});

it('streams Gemini SSE snapshots including CRLF separators', async () => {
  const event = (text: string, finishReason?: string) =>
    'data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason }] }) + '\r\n\r\n';
  const fetch = vi.fn().mockResolvedValue(streamResponse(event('你') + event('好', 'STOP')));
  vi.stubGlobal('fetch', fetch);
  const onText = vi.fn();
  await expect(requestProviderText({ ...DEFAULT_SETTINGS, aiProvider: 'gemini', geminiApiKey: 'test' },
    '', [...messages], schema, onText)).resolves.toBe('你好');
  expect(fetch.mock.calls[0][0]).toContain(':streamGenerateContent?alt=sse');
  expect(onText.mock.calls).toEqual([['你'], ['你好']]);
});

it('streams Ollama NDJSON to the configured HTTPS base URL without any API key', async () => {
  const fetch = vi.fn().mockResolvedValue(streamResponse(
    '{"message":{"content":"你"},"done":false}\n{"message":{"content":"好"},"done":true,"done_reason":"stop"}',
  ));
  vi.stubGlobal('fetch', fetch);
  const onText = vi.fn();
  const settings = { ...DEFAULT_SETTINGS, aiProvider: 'ollama' as const, ollamaModel: 'local:tag',
    ollamaUrl: 'https://mac-studio.example.ts.net:8443/', apiKey: 'claude-key', geminiApiKey: 'gemini-key' };
  await expect(requestProviderText(settings, 'Mandarin', [...messages], schema, onText)).resolves.toBe('你好');

  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe('https://mac-studio.example.ts.net:8443/api/chat');
  expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
  expect(JSON.parse(init.body)).toMatchObject({
    model: 'local:tag', stream: true, format: { required: ['reply'] },
    messages: [{ role: 'system', content: 'Mandarin' }, ...messages],
  });
  expect(onText.mock.calls).toEqual([['你'], ['你好']]);
});

it('rejects insecure remote Ollama URLs and detects interrupted output', async () => {
  const fetch = vi.fn().mockResolvedValue(streamResponse('{"message":{"content":"partial"},"done":false}\n'));
  vi.stubGlobal('fetch', fetch);
  const settings = { ...DEFAULT_SETTINGS, aiProvider: 'ollama' as const, ollamaModel: 'local:tag' };
  await expect(requestProviderText({ ...settings, ollamaUrl: 'http://100.64.0.9:11434' }, '', [...messages])).rejects.toThrow('HTTPS');
  expect(fetch).not.toHaveBeenCalled();
  await expect(requestProviderText({ ...settings, ollamaUrl: 'http://127.0.0.1:11434' }, '', [...messages], schema, vi.fn()))
    .rejects.toThrow('stream ended early');
});
