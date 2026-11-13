/**
 * Claude API client. The API key lives only in this browser (localStorage)
 * and requests go straight from the browser to Anthropic — there is no server.
 */
import Anthropic from '@anthropic-ai/sdk';
import { useSettings } from '../state/settings';

let cached: { key: string; client: Anthropic } | null = null;

export function getClient(): Anthropic {
  const key = useSettings.getState().apiKey.trim();
  if (!key) throw new Error('Add your Claude API key in Me → AI first.');
  if (cached?.key !== key) cached = { key, client: new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 2 }) };
  return cached.client;
}

export const model = () => useSettings.getState().model || 'claude-opus-5-5';

/**
 * Opt in to server-side refusal fallbacks: if the model declines a request for
 * policy reasons, the API retries it on a default fallback model in the same call.
 */
export const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };

/** Readable message for an API error. */
export function friendlyError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'Your Claude API key was rejected (401). Check it in Me → AI.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'This API key isn’t allowed to use that model (403). Try another model in Me → AI.';
  if (e instanceof Anthropic.NotFoundError) return 'That model wasn’t found (404). Pick another model in Me → AI.';
  if (e instanceof Anthropic.RateLimitError) return 'Rate limited by the API (429) — wait a minute and try again.';
  if (e instanceof Anthropic.BadRequestError) return `The API rejected the request (400): ${e.message}`;
  if (e instanceof Anthropic.APIConnectionError) return 'Couldn’t reach Anthropic — are you online?';
  if (e instanceof Anthropic.InternalServerError) return 'Anthropic’s servers had a problem (5xx). Try again shortly.';
  if (e instanceof Anthropic.APIError) return `API error ${e.status ?? ''}: ${e.message}`;
  if (e instanceof Error) return e.message;
  return String(e);
}

/** Check a response finished properly before using it. */
export function checkStop(msg: { stop_reason: string | null }) {
  if (msg.stop_reason === 'refusal') throw new Error('The model declined to write this one. Try a different topic.');
  if (msg.stop_reason === 'max_tokens') throw new Error('The response was cut off. Try a shorter length.');
}
