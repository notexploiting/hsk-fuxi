import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Volume2 } from 'lucide-react';
import { speak } from '../lib/tts';
import { useSettings } from '../state/settings';
import { numSyllables, syllableToMarks } from '../lib/pinyin';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  const v = {
    primary: 'bg-accent text-accent-ink hover:bg-accent-2',
    secondary: 'bg-surface text-ink border border-line hover:bg-surface-2',
    ghost: 'text-ink-2 hover:bg-surface-2',
    danger: 'border border-danger text-danger hover:bg-danger-soft',
  }[variant];
  const s = { sm: 'px-2.5 py-1.5 text-sm gap-1.5', md: 'px-3.5 py-2 text-[15px] gap-2', lg: 'px-5 py-3 text-base gap-2' }[size];
  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center disabled:opacity-50 disabled:pointer-events-none ${v} ${s} ${className}`}
    />
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`border border-line ${className}`}>{children}</div>;
}

export function Chip({
  active,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      {...rest}
      className={`shrink-0 border px-3 py-1.5 text-sm ${
        active ? 'bg-ink text-bg border-ink' : 'bg-surface border-line text-ink-2 hover:bg-surface-2'
      } ${className}`}
    >
      {children}
    </button>
  );
}

export function LevelBadge({ level, className = '' }: { level: number | null | undefined; className?: string }) {
  if (!level) return null;
  return <span className={`text-xs whitespace-nowrap text-ink-3 ${className}`}>HSK {level}</span>;
}

export function SpeakButton({ text, className = '', size = 18, label = 'Listen' }: { text: string; className?: string; size?: number; label?: string }) {
  const rate = useSettings((s) => s.ttsRate);
  const voice = useSettings((s) => s.ttsVoice);
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        speak(text, { rate, voice });
      }}
      className={`inline-flex items-center justify-center p-1.5 text-ink-3 hover:text-accent hover:bg-surface-2 ${className}`}
    >
      <Volume2 size={size} />
    </button>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-4 py-2.5 cursor-pointer">
      <span className="text-[15px]">{label}</span>
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-5 w-5 shrink-0 accent-[var(--accent)]"
      />
    </label>
  );
}

export function Segmented<V extends string | number>({
  value,
  options,
  onChange,
  className = '',
}: {
  value: V;
  options: { value: V; label: ReactNode }[];
  onChange: (v: V) => void;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap gap-1 ${className}`}>
      {options.map((o) => (
        <Chip key={String(o.value)} active={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </Chip>
      ))}
    </div>
  );
}

export function PageHeader({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3 mb-5">
      <div className="min-w-0">
        <h1 className="text-2xl">{title}</h1>
        {sub && <p className="text-ink-2 mt-1 text-[15px] [overflow-wrap:anywhere]">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function ProgressBar({ value, max, className = '' }: { value: number; max: number; className?: string }) {
  const pct = max ? Math.min(100, (100 * value) / max) : 0;
  return (
    <div className={`h-2 bg-surface-2 overflow-hidden ${className}`}>
      <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Tone-coloured pinyin from numeric pinyin ("ni3 hao3" → nǐhǎo with each syllable coloured). */
export function Pinyin({ num, className = '', spaced = false }: { num: string; className?: string; spaced?: boolean }) {
  const syl = numSyllables(num);
  return (
    <span className={className}>
      {syl.map((s, i) => {
        const tone = /([1-5])$/.exec(s)?.[1] ?? '5';
        let m = syllableToMarks(s);
        if (!spaced && i > 0 && /^[aeoāáǎàēéěèōóǒò]/i.test(m)) m = "'" + m;
        return (
          <span key={i} className={`tone-${tone}`}>
            {m}
            {spaced && i < syl.length - 1 ? ' ' : ''}
          </span>
        );
      })}
    </span>
  );
}
