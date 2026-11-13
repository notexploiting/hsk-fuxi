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
    primary: 'bg-accent text-accent-ink hover:bg-accent-2 shadow-sm',
    secondary: 'bg-surface text-ink border border-line hover:bg-surface-2',
    ghost: 'text-ink-2 hover:bg-surface-2',
    danger: 'bg-danger-soft text-danger hover:brightness-95',
  }[variant];
  const s = { sm: 'px-2.5 py-1.5 text-sm rounded-lg gap-1.5', md: 'px-3.5 py-2 text-[15px] rounded-xl gap-2', lg: 'px-5 py-3 text-base rounded-xl gap-2' }[size];
  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none ${v} ${s} ${className}`}
    />
  );
}

export function Card({ children, className = '', accent = false }: { children: ReactNode; className?: string; accent?: boolean }) {
  const tone = accent ? 'bg-accent text-accent-ink border-accent' : 'bg-surface border-line';
  return <div className={`border rounded-2xl ${tone} ${className}`}>{children}</div>;
}

export function Chip({
  active,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      {...rest}
      className={`shrink-0 rounded-full border px-3 py-1.5 text-sm transition-colors ${
        active ? 'bg-ink text-bg border-ink' : 'bg-surface border-line text-ink-2 hover:bg-surface-2'
      } ${className}`}
    >
      {children}
    </button>
  );
}

export function LevelBadge({ level, className = '' }: { level: number | null | undefined; className?: string }) {
  if (!level)
    return <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold bg-surface-2 text-ink-3 ${className}`}>—</span>;
  const tone = level <= 2 ? 'bg-ok-soft text-ok' : level === 3 ? 'bg-accent-soft text-accent' : 'bg-warm-soft text-warm';
  return <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${tone} ${className}`}>HSK {level}</span>;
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
      className={`inline-flex items-center justify-center rounded-full p-1.5 text-ink-3 hover:text-accent hover:bg-surface-2 transition-colors ${className}`}
    >
      <Volume2 size={size} />
    </button>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-4 py-2.5 cursor-pointer">
      <span className="text-[15px]">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-line'}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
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
    <div className={`inline-flex rounded-xl bg-surface-2 p-1 gap-1 ${className}`}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${
            o.value === value ? 'bg-surface text-ink shadow-sm font-medium' : 'text-ink-2 hover:text-ink'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3 mb-5">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {sub && <p className="text-ink-2 mt-1 text-[15px]">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function ProgressBar({ value, max, className = '', tone = 'accent' }: { value: number; max: number; className?: string; tone?: 'accent' | 'ok' | 'warm' }) {
  const pct = max ? Math.min(100, (100 * value) / max) : 0;
  const color = { accent: 'bg-accent', ok: 'bg-ok', warm: 'bg-warm' }[tone];
  return (
    <div className={`h-2 rounded-full bg-surface-2 overflow-hidden ${className}`}>
      <div className={`h-full rounded-full ${color} transition-all`} style={{ width: `${pct}%` }} />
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
