import { z } from 'zod';
import { activeAiModel, type SettingsData } from '../state/settings';

export interface TextMessage {
  role: 'user' | 'assistant';
  content: string;
}

type Chunk = {
  text: string;
  finish?: boolean;
};

type GeminiResponse = {
  error?: { message?: string };
  promptFeedback?: { blockReason?: string };
  candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
};

function geminiChunk(data: GeminiResponse): Chunk {
  if (data.error) throw new Error(data.error.message || 'Gemini returned an error.');
  const candidate = data.candidates?.[0];
  const reason = candidate?.finishReason;
  if (reason === 'MAX_TOKENS') throw new Error('Gemini cut off the response. Try a shorter request.');
  if (data.promptFeedback?.blockReason || (reason && reason !== 'STOP' && reason !== 'FINISH_REASON_UNSPECIFIED')) {
    throw new Error('Gemini could not complete this response. Try a different request.');
  }
  return {
    text: candidate?.content?.parts?.filter((part) => !part.thought).map((part) => part.text ?? '').join('') ?? '',
    finish: reason === 'STOP',
  };
}

function ollamaChunk(data: { error?: string; message?: { content?: string }; done?: boolean; done_reason?: string }): Chunk {
  if (data.error) throw new Error(data.error);
  if (data.done_reason === 'length') throw new Error('Ollama cut off the response. Try a shorter request.');
  return { text: data.message?.content ?? '', finish: data.done };
}

function ollamaChatUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('Enter the Ollama server’s full URL in Me → AI.');
  }
  const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopback)) {
    throw new Error('Use an HTTPS URL for remote Ollama servers.');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('Enter an Ollama base URL without credentials, a query, or a fragment.');
  }
  return url.href.replace(/\/+$/, '') + '/api/chat';
}

async function readStream(
  response: Response,
  format: 'sse' | 'ndjson',
  onText: (snapshot: string) => void,
): Promise<string> {
  if (!response.body) throw new Error('The provider returned no response stream.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const boundary = format === 'sse' ? /\r?\n\r?\n/ : /\r?\n/;
  let buffer = '';
  let snapshot = '';
  let finished = false;

  function consume(frame: string) {
    const payload = format === 'ndjson'
      ? frame.trim()
      : frame.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n');
    if (!payload || payload === '[DONE]') return;
    const chunk = format === 'sse' ? geminiChunk(JSON.parse(payload)) : ollamaChunk(JSON.parse(payload));
    finished ||= !!chunk.finish;
    if (chunk.text) {
      snapshot += chunk.text;
      onText(snapshot);
    }
  }

  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const frames = buffer.split(boundary);
      buffer = frames.pop() ?? '';
      for (const frame of frames) consume(frame);
      if (done) break;
    }
    consume(buffer);
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  if (!finished) throw new Error('The response stream ended early. Try again.');
  return snapshot;
}

export async function requestProviderText(
  settings: SettingsData,
  system: string,
  messages: TextMessage[],
  schema?: z.ZodType,
  onText?: (snapshot: string) => void,
): Promise<string> {
  const gemini = settings.aiProvider === 'gemini';
  const name = gemini ? 'Gemini' : 'Ollama';
  const model = activeAiModel(settings);
  if (!model) throw new Error(`Choose a ${name} model in Me → AI.`);
  const stream = !!onText;
  const schemaJson = schema && z.toJSONSchema(schema, { target: 'draft-7' });
  if (schemaJson) delete schemaJson.$schema;

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  let url: string;
  let body: object;
  if (gemini) {
    const key = settings.geminiApiKey.trim();
    if (!key) throw new Error('Add your Gemini API key in Me → AI.');
    headers['x-goog-api-key'] = key;
    const modelId = encodeURIComponent(model.replace(/^models\//, ''));
    const method = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
    url = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:${method}`;
    body = {
      systemInstruction: system ? { parts: [{ text: system }] } : undefined,
      contents: messages.map(({ role, content }) => ({ role: role === 'assistant' ? 'model' : 'user', parts: [{ text: content }] })),
      generationConfig: schemaJson ? { responseMimeType: 'application/json', responseJsonSchema: schemaJson } : undefined,
    };
  } else {
    url = ollamaChatUrl(settings.ollamaUrl);
    body = {
      model,
      messages: system ? [{ role: 'system', content: system }, ...messages] : messages,
      stream,
      format: schemaJson,
    };
  }

  let response: Response;
  try {
    response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), credentials: 'omit', redirect: 'error' });
  } catch {
    if (gemini) throw new Error('Couldn’t reach Gemini. Check your connection.');
    throw new Error('Couldn’t reach Ollama. Check the URL, Tailscale connection, browser network permissions, and allowed origin.');
  }
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    const message = gemini ? error?.error?.message : error?.error;
    throw new Error(`${name} returned HTTP ${response.status}${typeof message === 'string' ? `: ${message}` : '.'}`);
  }

  if (onText) return readStream(response, gemini ? 'sse' : 'ndjson', onText);
  const result = await response.json();
  const chunk = gemini ? geminiChunk(result) : ollamaChunk(result);
  return chunk.text;
}
