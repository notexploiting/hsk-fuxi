import type { Line } from './reading';
import { speak, ttsSupported } from './tts';

export function startReadingPlayback(
  lines: Line[],
  startLine: number,
  voiceSettings: { rate: number; voice: string },
  onLineChange: (lineIndex: number | null) => void,
) {
  let stopped = false;
  let cancelLine: (() => void) | undefined;

  function stop() {
    if (stopped) return;
    stopped = true;
    cancelLine?.();
    onLineChange(null);
  }

  function playFrom(startIndex: number) {
    if (stopped) return;
    for (let index = startIndex; index < lines.length; index++) {
      const line = lines[index];
      if (line.kind === 'break') continue;
      const text = line.zh.replace(/^[（(]|[）)]$/g, '');
      if (!text.trim()) continue;

      onLineChange(index);
      cancelLine = speak(text, {
        ...voiceSettings,
        onEnd: () => playFrom(index + 1),
        onCancel: stop,
      });
      return;
    }
    stop();
  }

  if (ttsSupported()) playFrom(startLine);
  else stop();
  return stop;
}
