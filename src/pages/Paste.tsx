import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { FileUp } from 'lucide-react';
import { useLibrary, uid } from '../state/library';
import { useDict } from '../state/dict';
import { useSettings } from '../state/settings';
import { useIsKnown } from '../state/hooks';
import { detectFormat, parseText } from '../lib/subtitles';
import { analyzeTexts } from '../lib/analysis';
import type { ReadingStyle } from '../lib/reading';
import { T, useT } from '../i18n/T';
import { Button, Card, Chip, PageHeader } from '../components/ui';
import { STYLE_KEY } from './Library';

const STYLES: ReadingStyle[] = ['song', 'subtitles', 'chat', 'story', 'text'];

export function Paste() {
  const t = useT();
  const navigate = useNavigate();
  const { dict, version } = useDict();
  const isKnown = useIsKnown();
  const level = useSettings((s) => s.level);
  const saveReading = useLibrary((s) => s.saveReading);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [selectedStyle, setSelectedStyle] = useState<ReadingStyle | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const format = useMemo(() => detectFormat(text, fileName), [text, fileName]);
  const lines = useMemo(() => (text.trim() ? parseText(text, format) : []), [text, format]);

  let defaultStyle: ReadingStyle = 'subtitles';
  if (format === 'lrc') {
    defaultStyle = 'song';
  } else if (format === 'text') {
    defaultStyle = lines.some((line) => line.speaker) ? 'chat' : 'text';
  }
  const style = selectedStyle ?? defaultStyle;

  const stats = useMemo(() => {
    if (!lines.length) return null;
    return analyzeTexts(dict, lines.map((line) => line.zh), isKnown, level);
    // The full dictionary loads into the existing object and increments version.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, dict, version, isKnown, level]);

  const importFile = async (file: File) => {
    const contents = await file.text();
    setText(contents);
    setFileName(file.name);
    setTitle((currentTitle) => currentTitle || file.name.replace(/\.[^.]+$/, ''));
  };

  const saveAndOpenReading = () => {
    const id = uid('mine');
    const firstChineseLine = lines.find((line) => line.zh);
    const readingTitle = title.trim() || firstChineseLine?.zh.slice(0, 16) || '我的';
    saveReading({
      id,
      source: 'mine',
      title: readingTitle,
      style,
      me: lines.some((line) => line.speaker === '我') ? '我' : undefined,
      lines,
      createdAt: Date.now(),
    });
    navigate(`/read/${id}`, { replace: true });
  };

  return (
    <div>
      <PageHeader title={<T k="pasteTitle" hint="inline" />} sub={t('pasteHint').text} />
      <div className="space-y-4">
        <label className="block">
          <span className="text-sm text-ink-2">
            <T k="titleLabel" hint="inline" />
          </span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="zh mt-1 w-full border border-line bg-bg px-3 py-2.5 text-[17px] outline-none focus:border-accent"
          />
        </label>
        <label className="block">
          <span className="text-sm text-ink-2">
            <T k="textLabel" hint="inline" />
          </span>
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setFileName('');
            }}
            rows={10}
            className="zh mt-1 w-full border border-line bg-bg px-3 py-2.5 text-[17px] leading-relaxed outline-none focus:border-accent"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".srt,.vtt,.ass,.ssa,.lrc,.txt,text/plain"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importFile(file);
            }}
          />
          <Button onClick={() => fileRef.current?.click()}>
            <FileUp size={16} /> <T k="chooseFile" />
          </Button>
          {fileName && <span className="text-sm text-ink-3 [overflow-wrap:anywhere]">{fileName}</span>}
          {text && <span className="text-xs bg-surface-2 px-2 py-1 text-ink-3">{format}</span>}
        </div>
        <div className="-mx-1 flex flex-wrap gap-2">
          {STYLES.map((option) => (
            <Chip key={option} active={style === option} onClick={() => setSelectedStyle(option)}>
              <T k={STYLE_KEY[option]} />
            </Chip>
          ))}
        </div>
      </div>

      {stats && (
        <Card className="mt-4 p-4">
          <p className="text-sm text-ink-2">
            {lines.filter((l) => l.kind !== 'break').length} lines · {t('youKnow', { n: stats.knownPct }).text}
          </p>
          <p className="mt-2">
            {stats.unknown.length ? <T k="newWordsHere" params={{ n: stats.unknown.length }} hint="sub" /> : <T k="allKnownHere" />}
          </p>
          <p className="zh mt-2 text-lg leading-relaxed text-ink-2">
            {stats.unknown
              .slice(0, 40)
              .map((w) => w.word)
              .join('　')}
            {stats.unknown.length > 40 && ' …'}
          </p>
        </Card>
      )}

      <Button variant="primary" size="lg" className="mt-5 w-full sm:w-auto" disabled={!lines.length} onClick={saveAndOpenReading}>
        <T k="save" hint="sub" />
      </Button>
    </div>
  );
}
