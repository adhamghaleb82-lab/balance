import { Check, ChevronDown, ChevronRight, Copy, type LucideIcon } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { useTween } from '../hooks';
import { currencyOf, formatMoney, formatNumber, symbolPrefix, type FormatOptions } from '../lib/currency';
import { normalizeText } from '../lib/parser';
import { copyText, haptic } from '../lib/platform';
import { useAppState } from '../lib/store';

const cx = (...names: Array<string | false | undefined>): string => names.filter(Boolean).join(' ');

/* ----------------------------------------------------------------- money */

export function useMoney(): (value: number, options?: FormatOptions) => string {
  const { currency } = useAppState().prefs;
  return (value, options) => formatMoney(value, currency, options);
}

/** A large amount that counts up, dims its decimals, and shrinks to fit its card. */
export function BigMoney({ value, max = 52, from }: { value: number; max?: number; from?: number }) {
  const { currency } = useAppState().prefs;
  const shown = useTween(value, 750, from ?? value);
  const settled = shown === value;
  const decimals = settled ? 'auto' : 'none';
  const [whole = '', fraction] = formatNumber(shown, currency, decimals).split('.');
  // Sized from the final text, so the number does not change size while it counts.
  const length = formatMoney(value, currency).length;
  const style: CSSProperties = { fontSize: `min(${max}px, ${(100 / (length * 0.6)).toFixed(2)}cqw)` };
  return (
    <span className="num block font-semibold leading-[1.05] tracking-[-0.035em] whitespace-nowrap" style={style}>
      <span className="sr-only">{formatMoney(value, currency)}</span>
      <span aria-hidden>
        {shown < 0 && whole !== '0' && '\u2212'}
        <span className="text-[0.62em] font-medium text-ink-2">{symbolPrefix(currency)}</span>
        {whole}
        {fraction && <span className="text-[0.62em] font-medium text-ink-2">.{fraction}</span>}
      </span>
    </span>
  );
}

/** One line of text that shrinks instead of being cut off. */
export function Fit({ text, max }: { text: string; max: number }) {
  return (
    <span className="block [container-type:inline-size]">
      <span className="block truncate" style={{ fontSize: `min(${max}px, ${(100 / (text.length * 0.57)).toFixed(2)}cqw)` }}>{text}</span>
    </span>
  );
}

/* --------------------------------------------------------------- layout */

export function Card({ title, action, children, className, label }: {
  title?: string; action?: ReactNode; children: ReactNode; className?: string; label?: string;
}) {
  const id = useId();
  return (
    <section className={cx('glass card', className)} aria-labelledby={title ? id : undefined} aria-label={label}>
      {title && (
        <div className="mb-3 flex min-h-7 items-center justify-between gap-3">
          <h2 id={id} className="text-[17px] font-semibold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function TextButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="press -m-2 flex items-center gap-0.5 p-2 text-[15px] font-medium text-accent-ink" onClick={onClick}>
      {children}
    </button>
  );
}

export function Row({ icon, title, detail, value, onClick, chevron = Boolean(onClick), tone }: {
  icon?: ReactNode; title: string; detail?: string; value?: ReactNode; onClick?: () => void; chevron?: boolean; tone?: 'bad';
}) {
  const content = (
    <>
      {icon}
      <span className="min-w-0 flex-1">
        <span className={cx('block truncate text-[16px] font-medium', tone === 'bad' && 'text-bad-ink')}>{title}</span>
        {detail && <span className="block text-[13px] text-ink-2">{detail}</span>}
      </span>
      {value !== undefined && <span className="num shrink-0 text-[15px] text-ink-2">{value}</span>}
      {chevron && <ChevronRight aria-hidden size={17} className="shrink-0 text-ink-3" />}
    </>
  );
  const className = 'flex min-h-[56px] w-full items-center gap-3 py-2 text-start';
  return onClick ? (
    <button type="button" className={cx(className, 'press press-soft')} onClick={onClick}>{content}</button>
  ) : (
    <div className={className}>{content}</div>
  );
}

export function Empty({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-7 text-center">
      <span className="glass mb-4 grid size-[68px] place-items-center rounded-[24px] text-accent-ink">
        <Icon size={30} strokeWidth={1.6} aria-hidden />
      </span>
      <h3 className="text-[18px] font-semibold">{title}</h3>
      <p className="mt-1.5 max-w-[270px] text-[15px] text-ink-2">{children}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/* -------------------------------------------------------------- controls */

export function Segmented<T extends string>({ label, options, value, onChange, glass = false }: {
  label: string; options: ReadonlyArray<{ value: T; label: string }>; value: T; onChange: (value: T) => void; glass?: boolean;
}) {
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      role="radiogroup"
      aria-label={label}
      className={cx('segmented', glass ? 'glass' : 'bg-fill')}
      style={{ '--count': options.length, '--index': index } as CSSProperties}
      onKeyDown={(event) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (!step) return;
        event.preventDefault();
        const next = (index + step + options.length) % options.length;
        onChange(options[next]!.value);
        ref.current?.querySelectorAll('button')[next]?.focus();
      }}
    >
      <span className="segmented-thumb" aria-hidden />
      {options.map((option, position) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={position === index ? 0 : -1}
          onClick={() => {
            if (option.value === value) return;
            haptic();
            onChange(option.value);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label mb-1.5 block px-1">{label}</span>
      {children}
      {(error ?? hint) && <span className={cx('mt-1.5 block px-1 text-[13px]', error ? 'text-bad-ink' : 'text-ink-2')}>{error ?? hint}</span>}
    </label>
  );
}

export const TextInput = ({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) => (
  <input type="text" autoComplete="off" autoCorrect="off" enterKeyHint="done" className={cx('field', className)} {...props} />
);

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="relative block min-w-0">
      <select className={cx('field pe-9', className)} {...props}>{children}</select>
      <ChevronDown aria-hidden size={16} className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-ink-3" />
    </span>
  );
}

const group = (text: string): string => {
  const [whole = '', ...rest] = text.split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (rest.length ? `.${rest.join('')}` : '');
};

/** Money field with live thousands separators. Accepts Arabic digits and a comma as the decimal key. */
export function AmountInput({ value, onChange, currency, large = false, ...props }: {
  value: number; onChange: (value: number) => void; currency?: string; large?: boolean;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const state = useAppState();
  const code = currency ?? state.prefs.currency;
  const { decimals } = currencyOf(code);
  const [text, setText] = useState(value ? String(value) : '');
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  if (Number(text || 0) !== value) setText(value ? String(value) : '');

  useLayoutEffect(() => {
    if (caret.current === null || !input.current) return;
    // Put the caret back after the same digit, wherever the commas moved.
    let seen = 0;
    let position = 0;
    const shown = input.current.value;
    while (position < shown.length && seen < caret.current) if (shown[position++] !== ',') seen++;
    if (document.activeElement === input.current) input.current.setSelectionRange(position, position);
    caret.current = null;
  });

  return (
    <span className={cx('field flex items-center gap-1.5', large && '!min-h-[68px] !rounded-[24px]')}>
      <span aria-hidden className={cx('shrink-0 text-ink-2', large && 'text-[22px]')}>{symbolPrefix(code).trim()}</span>
      <input
        ref={input}
        inputMode={decimals ? 'decimal' : 'numeric'}
        autoComplete="off"
        enterKeyHint="done"
        placeholder="0"
        className={cx('num w-full min-w-0 bg-transparent outline-none', large && 'text-[30px] font-semibold tracking-[-0.02em]')}
        value={group(text)}
        onChange={(event) => {
          const { value: raw, selectionStart } = event.target;
          const at = selectionStart ?? raw.length;
          const typed = (event.nativeEvent as InputEvent).data;
          const isDecimalKey = decimals > 0 && (typed === ',' || typed === '\u066b' || typed === '\u060c');
          const marked = isDecimalKey ? `${raw.slice(0, at - 1)}.${raw.slice(at)}` : raw;
          const clean = (part: string): string => normalizeText(part).replace(/[^\d.]/g, '');
          const [whole = '', ...fraction] = clean(marked).split('.');
          const next =
            whole.replace(/^0+(?=\d)/, '').slice(0, 11) + (fraction.length && decimals ? `.${fraction.join('').slice(0, decimals)}` : '');
          caret.current = Math.min(clean(marked.slice(0, at)).length, next.length);
          setText(next.startsWith('.') ? `0${next}` : next);
          onChange(Number(next || 0));
        }}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
        {...props}
      />
    </span>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange, describe }: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (value: number) => void; describe?: string;
}) {
  const last = useRef(value);
  const share = (value - min) / (max - min);
  return (
    <input
      type="range"
      className="slider"
      aria-label={label}
      aria-valuetext={describe}
      min={min}
      max={max}
      step={step}
      value={value}
      // The fill ends under the middle of the 40px thumb.
      style={{ '--value': `calc(${share * 100}% + ${(0.5 - share) * 40}px)` } as CSSProperties}
      onChange={(event) => {
        const next = Number(event.target.value);
        if (next !== last.current) haptic();
        last.current = next;
        onChange(next);
      }}
    />
  );
}

export function Chip({ selected, onClick, children, role = 'checkbox' }: {
  selected: boolean; onClick: () => void; children: ReactNode; role?: 'checkbox' | 'radio';
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      className={cx(
        'press flex min-h-[44px] items-center gap-2 rounded-[22px] border px-4 text-[15px] font-medium',
        selected ? 'border-accent-ink bg-accent-soft text-ink' : 'border-transparent bg-fill text-ink',
      )}
      onClick={() => {
        haptic();
        onClick();
      }}
    >
      {children}
    </button>
  );
}

/** A line of text to copy, with a button that confirms it worked. */
export function CopyBox({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  return (
    <div className="flex items-center gap-2 rounded-[18px] bg-fill p-2 ps-3.5">
      <code className="selectable min-w-0 flex-1 text-[13px] leading-snug break-all">{text}</code>
      <button
        type="button"
        className="press grid size-11 shrink-0 place-items-center rounded-[14px] bg-fill"
        aria-label={state === 'copied' ? `${label} copied` : `Copy ${label}`}
        onClick={async () => {
          setState((await copyText(text)) ? 'copied' : 'failed');
          setTimeout(() => setState('idle'), 1800);
        }}
      >
        {state === 'copied' ? <Check size={18} className="text-good-ink" /> : <Copy size={18} />}
      </button>
      {state === 'failed' && <span role="status" className="text-[12px] text-bad-ink">Select the text to copy it</span>}
    </div>
  );
}

/* -------------------------------------------------------------- progress */

/** Green, through amber, to red. Mixed in OKLCH so the steps in between stay vivid. */
export function healthColor(ratio: number): string {
  if (ratio <= 0.6) return 'var(--good)';
  if (ratio <= 0.85) return `color-mix(in oklch, var(--warn) ${Math.round(((ratio - 0.6) / 0.25) * 100)}%, var(--good))`;
  if (ratio < 1) return `color-mix(in oklch, var(--bad) ${Math.round(((ratio - 0.85) / 0.15) * 100)}%, var(--warn))`;
  return 'var(--bad)';
}

export function Bar({ ratio, color, label, marker, height = 8 }: { ratio: number; color: string; label: string; marker?: number; height?: number }) {
  const width = Math.min(1, Math.max(0, ratio));
  return (
    <div
      className="bar"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(width * 100)}
      style={{ height, borderRadius: height / 2, '--track': `color-mix(in srgb, ${color} 18%, var(--fill))` } as CSSProperties}
    >
      <div className="bar-fill" style={{ width: `${width * 100}%`, minWidth: width > 0 ? height : 0, borderRadius: height / 2, backgroundColor: color }} />
      {marker !== undefined && (
        <span
          aria-hidden
          className="absolute -inset-y-[4px] w-[2px] rounded-full bg-ink"
          style={{ left: `${Math.min(99.4, marker * 100)}%`, boxShadow: '0 0 0 2px var(--surface)' }}
        />
      )}
    </div>
  );
}

export function Ring({ ratio, size = 64, stroke = 7, color, label, children }: {
  ratio: number; size?: number; stroke?: number; color: string; label: string; children?: ReactNode;
}) {
  const shown = useTween(Math.min(1, Math.max(0, ratio)), 900, 0);
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  return (
    <div
      className="relative grid shrink-0 place-items-center"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(Math.min(1, ratio) * 100)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} style={{ stroke: `color-mix(in srgb, ${color} 20%, transparent)` }} />
        {shown > 0.002 && (
          <circle
            cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} strokeLinecap="round" stroke={color}
            strokeDasharray={length} strokeDashoffset={length * (1 - shown)}
          />
        )}
      </svg>
      {children}
    </div>
  );
}
