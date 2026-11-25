let voicesCache: SpeechSynthesisVoice[] = [];
let cancelCurrentSpeech: (() => void) | undefined;

export const ttsSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

export function zhVoices(): SpeechSynthesisVoice[] {
  if (!ttsSupported()) return [];
  const availableVoices = speechSynthesis.getVoices();
  // Some browsers return an empty list until the voices are ready.
  if (availableVoices.length) voicesCache = availableVoices;
  return voicesCache
    .filter((voice) => /^(zh|cmn)/i.test(voice.lang))
    .sort((a, b) => voiceScore(b) - voiceScore(a));
}

function voiceScore(voice: SpeechSynthesisVoice) {
  let score = 0;
  if (/zh[-_]CN|cmn/i.test(voice.lang)) score += 4;
  if (/zh[-_]TW/i.test(voice.lang)) score += 2;
  if (/HK|yue|Cantonese/i.test(voice.lang + voice.name)) score -= 6;
  if (/natural|neural|premium|enhanced|online/i.test(voice.name)) score += 2;
  if (/google/i.test(voice.name)) score += 1;
  return score;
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
  onCancel?: () => void;
}

export function speak(text: string, options: SpeakOptions = {}): (() => void) | undefined {
  if (!ttsSupported() || !text.trim()) {
    options.onEnd?.();
    return;
  }
  stopSpeaking();
  const utterance = new SpeechSynthesisUtterance(text);
  const voices = zhVoices();
  const voice = voices.find((voice) => voice.name === options.voice) ?? voices[0];
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang ?? 'zh-CN';
  utterance.rate = options.rate ?? 0.85;

  function cancel() {
    if (cancelCurrentSpeech !== cancel) return;
    // Cancel can deliver an error event from the old utterance.
    cancelCurrentSpeech = undefined;
    speechSynthesis.cancel();
    options.onCancel?.();
  }

  function finish(callback?: () => void) {
    if (cancelCurrentSpeech !== cancel) return;
    cancelCurrentSpeech = undefined;
    callback?.();
  }

  utterance.onend = () => finish(options.onEnd);
  utterance.onerror = ({ error }) => {
    if (error === 'canceled' || error === 'interrupted') finish(options.onCancel);
    else finish(options.onEnd);
  };
  cancelCurrentSpeech = cancel;
  speechSynthesis.speak(utterance);
  return cancel;
}

export function stopSpeaking() {
  cancelCurrentSpeech?.();
}
