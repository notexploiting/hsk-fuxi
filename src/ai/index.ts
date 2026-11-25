/**
 * Lazy entry point to the AI features: the Anthropic SDK and schemas are only
 * downloaded the first time you use something AI-powered.
 */
import type { GenOptions } from './run';
import type { ChatSession } from '../state/library';
import type { Reading } from '../lib/reading';

export type { GenOptions };
export { pickTargets } from './targets';
export { PERSONAS, personaOf } from './prompts';

const load = () => import('./run');

export const claimOrGenerate = async (o: GenOptions) => (await load()).claimOrGenerate(o);
export const startGeneration = async (o: GenOptions) => (await load()).startGeneration(o);
export const maybePrefetch = async () => (await load()).maybePrefetch();
export const translateReading = async (r: Reading) => (await load()).translateReading(r);
export const exampleSentences = async (w: string) => (await load()).exampleSentences(w);
export const chatTurn = async (s: ChatSession) => (await load()).chatTurn(s);
export const helpMeSay = async (t: string, s?: ChatSession) => (await load()).helpMeSay(t, s);
export const testConnection = async () => (await load()).testConnection();
