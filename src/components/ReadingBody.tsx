import { useState } from 'react';
import { Play } from 'lucide-react';
import type { Line, Reading } from '../lib/reading';
import { ZhText } from './ZhText';

interface ReadingBodyProps {
  reading: Reading;
  showTranslations: boolean;
  playingLine: number | null;
  playFromLine: (index: number) => void;
}

export function ReadingBody(props: ReadingBodyProps) {
  switch (props.reading.style) {
    case 'post':
      return <PostBody {...props} />;
    case 'song':
      return <SongBody {...props} />;
    case 'drama':
    case 'dialogue':
    case 'chat':
      return <ScriptBody {...props} />;
    default:
      return <ProseBody {...props} />;
  }
}

function ReadingLineText({ line, readingId, showTranslations, onPlay }: {
  line: Line;
  readingId: string;
  showTranslations: boolean;
  onPlay?: () => void;
}) {
  const [showLineTranslation, setShowLineTranslation] = useState(false);

  return (
    <>
      <ZhText text={line.zh} context={{ en: line.en, readingId }} />
      {onPlay && (
        <span className="inline-flex align-middle ml-1">
          <button onClick={onPlay} className="p-1 text-ink-3 hover:text-accent" aria-label="Listen to this line">
            <Play size={13} />
          </button>
          {line.en && !showTranslations && (
            <button
              onClick={() => setShowLineTranslation(!showLineTranslation)}
              className="p-1 text-ink-3 hover:text-accent font-sans text-[11px]"
              aria-label="Show meaning"
              aria-pressed={showLineTranslation}
            >
              EN
            </button>
          )}
        </span>
      )}
      {line.en && (showTranslations || showLineTranslation) && (
        <p className="font-sans text-[0.68em] leading-snug text-ink-2 mt-1 mb-1">{line.en}</p>
      )}
    </>
  );
}

function PostBody({ reading, showTranslations, playingLine, playFromLine }: ReadingBodyProps) {
  const author = reading.me ?? '我';
  const firstComment = reading.lines.findIndex((line) => line.speaker && line.speaker !== author);
  const postEnd = firstComment < 0 ? reading.lines.length : firstComment;
  const post = reading.lines.slice(0, postEnd);
  const comments = reading.lines.slice(postEnd);

  function renderLine(line: Line, index: number, showSpeaker: boolean) {
    return (
      <div key={index} id={`line-${index}`} className={playingLine === index ? 'line-speaking' : ''}>
        {showSpeaker && line.speaker && <span className="zh mr-2 text-[0.72em] text-ink-2">{line.speaker}：</span>}
        <ReadingLineText line={line} readingId={reading.id} showTranslations={showTranslations} onPlay={() => playFromLine(index)} />
      </div>
    );
  }

  return (
    <div>
      <p className="zh text-[0.72em] text-ink-2">{author}</p>
      {post.map((line, index) => renderLine(line, index, false))}
      {comments.length > 0 && (
        <div className="mt-3 space-y-2 border-t border-line pt-3">
          {comments.map((line, index) => line.kind !== 'break' && renderLine(line, postEnd + index, true))}
        </div>
      )}
    </div>
  );
}

function SongBody({ reading, showTranslations, playingLine, playFromLine }: ReadingBodyProps) {
  return (
    <div className="py-2">
      {reading.lines.map((line, index) => {
        if (line.kind === 'break') return <div key={index} className="h-6" />;
        return (
          <div key={index} id={`line-${index}`} className={`px-2 ${playingLine === index ? 'line-speaking' : ''}`}>
            <ReadingLineText line={line} readingId={reading.id} showTranslations={showTranslations} onPlay={() => playFromLine(index)} />
          </div>
        );
      })}
    </div>
  );
}

function ScriptBody({ reading, showTranslations, playingLine, playFromLine }: ReadingBodyProps) {
  return (
    <div className="space-y-2.5">
      {reading.lines.map((line, index) => {
        if (line.kind === 'break') return <div key={index} className="h-3" />;
        const highlight = playingLine === index ? 'line-speaking' : '';
        if (line.kind === 'direction') {
          return (
            <div key={index} id={`line-${index}`} className={`text-[0.78em] text-ink-3 px-2 ${highlight}`}>
              <ReadingLineText line={line} readingId={reading.id} showTranslations={showTranslations} />
            </div>
          );
        }
        return (
          <div key={index} id={`line-${index}`} className={`flex gap-3 px-2 ${highlight}`}>
            {line.speaker && <span className="zh shrink-0 text-[0.72em] text-accent pt-[0.45em] min-w-[3.2em]">{line.speaker}</span>}
            <div className="min-w-0 flex-1">
              <ReadingLineText line={line} readingId={reading.id} showTranslations={showTranslations} onPlay={() => playFromLine(index)} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ProseBody({ reading, showTranslations, playingLine, playFromLine }: ReadingBodyProps) {
  const longReading = reading.lines.length > 120;
  return (
    <div className="space-y-3">
      {reading.lines.map((line, index) => {
        if (line.kind === 'break') return <div key={index} className="h-2" />;
        const highlight = playingLine === index ? 'line-speaking' : '';
        const diaryDate = reading.style === 'diary' && index === 0 ? 'text-[0.8em] text-ink-3' : '';
        return (
          <div key={index} id={`line-${index}`} className={`${longReading ? 'cv-auto' : ''} ${highlight} ${diaryDate}`}>
            {line.time && <span className="mr-2 font-mono text-[0.55em] text-ink-3">{line.time}</span>}
            {line.speaker && <span className="zh mr-1 text-accent">{line.speaker}：</span>}
            <ReadingLineText line={line} readingId={reading.id} showTranslations={showTranslations} onPlay={() => playFromLine(index)} />
          </div>
        );
      })}
    </div>
  );
}
