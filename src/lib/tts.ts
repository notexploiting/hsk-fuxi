/**
 * Text-to-speech via the browser's Web Speech API (free, works offline on
 * most phones). Picks a Mandarin voice when one is installed.
 */
let voicesCache: SpeechSynthesisVoice[] = [];

export const ttsSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

export function zhVoices(): SpeechSynthesisVoice[] {
  if (!ttsSupported()) return [];
  const all = speechSynthesis.getVoices();
  if (all.length) voicesCache = all;
  return voicesCache
    .filter((v) => /^(zh|cmn)/i.test(v.lang))
    .sort((a, b) => score(b) - score(a));
}

function score(v: SpeechSynthesisVoice) {
  let s = 0;
  if (/zh[-_]CN|cmn/i.test(v.lang)) s += 4;
  if (/zh[-_]TW/i.test(v.lang)) s += 2;
  if (/HK|yue|Cantonese/i.test(v.lang + v.name)) s -= 6;
  if (/natural|neural|premium|enhanced|online/i.test(v.name)) s += 2;
  if (/google/i.test(v.name)) s += 1;
  return s;
}

export function onVoicesChanged(cb: () => void): () => void {
  if (!ttsSupported()) return () => {};
  speechSynthesis.addEventListener('voiceschanged', cb);
  return () => speechSynthesis.removeEventListener('voiceschanged', cb);
}

export interface SpeakOptions {
  rate?: number;
  voice?: string;
  onEnd?: () => void;
}

export function speak(text: string, opts: SpeakOptions = {}): void {
  if (!ttsSupported() || !text.trim()) {
    opts.onEnd?.();
    return;
  }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = zhVoices();
  const voice = voices.find((v) => v.name === opts.voice) ?? voices[0];
  if (voice) u.voice = voice;
  u.lang = voice?.lang ?? 'zh-CN';
  u.rate = opts.rate ?? 0.85;
  u.onend = () => opts.onEnd?.();
  u.onerror = () => opts.onEnd?.();
  speechSynthesis.speak(u);
}

export function stopSpeaking() {
  if (ttsSupported()) speechSynthesis.cancel();
}
