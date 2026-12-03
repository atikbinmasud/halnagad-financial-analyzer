import { ReactNode, useEffect } from 'react';
import { X } from 'lucide-react';
import type { Status } from '../engine/ratios';
import { useT } from './i18n';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

export function Card({ children, className, title, action, subtitle }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode; subtitle?: ReactNode }) {
  return (
    <section className={cx('glass rounded-[22px]', className)}>
      {(title || action) && (
        <header className="glass-divider flex items-start justify-between gap-3 border-b px-5 py-3.5">
          <div>
            <h3 className="text-[13px] font-semibold tracking-wide text-slate-800 dark:text-slate-100">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Button({ children, onClick, variant = 'secondary', size = 'md', disabled, title, type = 'button', className }: {
  children: ReactNode; onClick?: () => void; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md'; disabled?: boolean; title?: string; type?: 'button' | 'submit'; className?: string;
}) {
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-full font-medium transition-all active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-4 text-[13px]',
        variant === 'primary' && 'btn-tint text-white',
        variant === 'secondary' && 'glass-field text-slate-700 hover:bg-[var(--glass-hover)] dark:text-slate-200',
        variant === 'ghost' && 'text-slate-600 hover:bg-[var(--glass-hover)] dark:text-slate-300',
        variant === 'danger' && 'text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10',
        className,
      )}
    >
      {children}
    </button>
  );
}

const STATUS_STYLE: Record<Status, string> = {
  Healthy: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/20',
  Watch: 'bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/20',
  Risk: 'bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-400/10 dark:text-rose-300 dark:ring-rose-400/20',
  Info: 'bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-400/10 dark:text-sky-300 dark:ring-sky-400/20',
  'N/A': 'bg-slate-50 text-slate-500 ring-slate-500/15 dark:bg-white/5 dark:text-slate-400 dark:ring-white/10',
};
export function StatusBadge({ s }: { s: Status }) {
  const { status } = useT();
  return <span className={cx('inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', STATUS_STYLE[s])}>{status(s)}</span>;
}

export function Chip({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'brand' | 'amber' | 'rose' | 'sky' }) {
  const t = {
    slate: 'bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300',
    brand: 'bg-brand-50 text-brand-800 dark:bg-brand-400/10 dark:text-brand-300',
    amber: 'bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-300',
    rose: 'bg-rose-50 text-rose-700 dark:bg-rose-400/10 dark:text-rose-300',
    sky: 'bg-sky-50 text-sky-700 dark:bg-sky-400/10 dark:text-sky-300',
  }[tone];
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium', t)}>{children}</span>;
}

export function Segmented<T extends string>({ value, options, onChange, size = 'md' }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; size?: 'sm' | 'md' }) {
  return (
    <div className="glass-field inline-flex rounded-full p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-full font-medium transition-all',
            size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3.5 py-1.5 text-xs',
            value === o.value ? 'pill-active text-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, children, width = 'max-w-lg' }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; width?: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/25 p-4 backdrop-blur-[6px]" onMouseDown={onClose}>
      <div className={cx('glass-strong w-full rounded-[26px]', width)} onMouseDown={(e) => e.stopPropagation()}>
        <div className="glass-divider flex items-center justify-between border-b px-5 py-3.5">
          <h2 className="text-sm font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded-full p-1 text-slate-400 hover:bg-[var(--glass-hover)] hover:text-slate-700 dark:hover:text-slate-200"><X size={16} /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-400">{hint}</span>}
    </label>
  );
}

export const inputCls =
  'glass-field h-9 w-full rounded-xl px-3 text-[13px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 dark:text-slate-100';

export function Progress({ value }: { value: number }) {
  return (
    <div className="glass-field h-1.5 w-full overflow-hidden rounded-full">
      <div className="h-full rounded-full bg-brand-600 transition-[width] duration-300 dark:bg-brand-400" style={{ width: `${Math.max(2, Math.min(100, value * 100))}%` }} />
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="glass-field mb-3 rounded-2xl p-3 text-slate-500 dark:text-slate-400">{icon}</div>
      <h3 className="text-sm font-semibold">{title}</h3>
      {children && <div className="mt-1 max-w-md text-[13px] text-slate-500 dark:text-slate-400">{children}</div>}
    </div>
  );
}
