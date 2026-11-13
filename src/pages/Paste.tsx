import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { FileUp } from 'lucide-react';
import { useLibrary, uid } from '../state/library';
import { useDict } from '../state/dict';
import { useSettings } from '../state/settings';
import { useIsKnown } from '../state/hooks';
import { detectFormat, parseText, type TextFormat } from '../lib/subtitles';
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
  const [style, setStyle] = useState<ReadingStyle | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const format: TextFormat = useMemo(() => detectFormat(text, fileName), [text, fileName]);
  const lines = useMemo(() => (text.trim() ? parseText(text, format) : []), [text, format]);
  const guessedStyle: ReadingStyle =
    format === 'lrc' ? 'song' : format === 'text' ? (lines.some((l) => l.speaker) ? 'chat' : 'text') : 'subtitles';
  const finalStyle = style ?? guessedStyle;
  const stats = useMemo(
    () => (lines.length ? analyzeTexts(dict, lines.map((l) => l.zh), isKnown, level) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lines, dict, version, isKnown, level],
  );

  const onFile = async (f: File) => {
    setFileName(f.name);
    setText(await f.text());
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ''));
  };

  const save = () => {
    const id = uid('mine');
    const speakers = [...new Set(lines.map((l) => l.speaker).filter(Boolean))];
    saveReading({
      id,
      source: 'mine',
      title: title.trim() || lines.find((l) => l.zh)?.zh.slice(0, 16) || '我的',
      style: finalStyle,
      me: speakers.includes('我') ? '我' : undefined,
      lines,
      createdAt: Date.now(),
    });
    navigate(`/read/${id}`, { replace: true });
  };

  return (
    <div>
      <PageHeader title={<T k="pasteTitle" hint="inline" />} sub={t('pasteHint').text} />
      <Card className="p-4 space-y-4">
        <label className="block">
          <span className="text-sm font-medium text-ink-2">
            <T k="titleLabel" hint="inline" />
          </span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="月亮代表我的心 / 第3集"
            className="zh mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-[17px] outline-none focus:border-accent"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-ink-2">
            <T k="textLabel" hint="inline" />
          </span>
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setFileName('');
            }}
            rows={10}
            placeholder={'你问我爱你有多深\n我爱你有几分……'}
            className="zh mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-[17px] leading-relaxed outline-none focus:border-accent"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".srt,.vtt,.ass,.ssa,.lrc,.txt,text/plain"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
          />
          <Button onClick={() => fileRef.current?.click()}>
            <FileUp size={16} /> <T k="chooseFile" />
          </Button>
          {fileName && <span className="text-sm text-ink-3">{fileName}</span>}
          {text && <span className="text-xs rounded-md bg-surface-2 px-2 py-1 text-ink-3 uppercase">{format}</span>}
        </div>
        <div className="-mx-1 flex flex-wrap gap-2">
          {STYLES.map((s) => (
            <Chip key={s} active={finalStyle === s} onClick={() => setStyle(s)}>
              <T k={STYLE_KEY[s]} />
            </Chip>
          ))}
        </div>
      </Card>

      {stats && (
        <Card className="mt-4 p-4">
          <p className="text-sm text-ink-2">
            {lines.filter((l) => l.kind !== 'break').length} lines · {t('youKnow', { n: stats.knownPct }).text}
          </p>
          <p className="mt-2 font-semibold">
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

      <Button variant="primary" size="lg" className="mt-5 w-full sm:w-auto" disabled={!lines.length} onClick={save}>
        <T k="save" hint="sub" />
      </Button>
    </div>
  );
}
