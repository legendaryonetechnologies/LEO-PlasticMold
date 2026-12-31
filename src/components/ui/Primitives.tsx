import React, { useEffect } from 'react';
import { X, AlertCircle, ShieldAlert } from 'lucide-react';

export function badgeClassForStatus(status: string): string {
  const s = status.toLowerCase();
  if (
    s.includes('paid') && !s.includes('partial') ||
    s === 'available' ||
    s === 'released' ||
    s === 'completed' ||
    s === 'verified' ||
    s === 'active' ||
    s === 'ok'
  ) {
    return 'bg-limeaccent-100 text-limeaccent-800 border-limeaccent-300 dark:bg-limeaccent-900/30 dark:text-limeaccent-300 dark:border-limeaccent-700/60';
  }
  if (
    s.includes('in production') ||
    s === 'in use' ||
    s === 'scheduled' ||
    s === 'material reserved' ||
    s === 'reserved' ||
    s === 'posted' ||
    s.includes('simulated')
  ) {
    return 'bg-electric-50 text-electric-700 border-electric-200 dark:bg-electric-900/35 dark:text-electric-300 dark:border-electric-700/60';
  }
  if (
    s.includes('pending') ||
    s.includes('partial') ||
    s === 'low stock' ||
    s === 'due_soon' ||
    s === 'on hold' ||
    s === 'hold' ||
    s.includes('rework') ||
    s === 'idle' ||
    s === 'draft'
  ) {
    return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-700/60';
  }
  if (
    s.includes('overdue') ||
    s.includes('maintenance') ||
    s.includes('repair') ||
    s === 'rejected' ||
    s === 'quarantined' ||
    s === 'voided' ||
    s === 'depleted' ||
    s === 'flagged' ||
    s === 'critical'
  ) {
    return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-700/60';
  }
  return 'bg-graphite-100 text-graphite-700 border-graphite-200 dark:bg-graphite-800 dark:text-graphite-300 dark:border-graphite-700';
}

export const StatusBadge: React.FC<{ status: string; className?: string }> = ({ status, className = '' }) => (
  <span
    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap ${badgeClassForStatus(status)} ${className}`}
  >
    <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
    {status}
  </span>
);

export const Card: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div
    className={`bg-white dark:bg-graphite-900 border border-graphite-200 dark:border-graphite-800 rounded-xl shadow-sm ${className}`}
  >
    {children}
  </div>
);

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  badge?: string;
  actions?: React.ReactNode;
}> = ({ title, subtitle, badge, actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
    <div className="min-w-0">
      <div className="flex items-center gap-2.5 flex-wrap">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-graphite-900 dark:text-white">
          {title}
        </h1>
        {badge && (
          <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded bg-graphite-900 text-limeaccent-400 dark:bg-graphite-800">
            {badge}
          </span>
        )}
      </div>
      {subtitle && (
        <p className="text-sm text-graphite-500 dark:text-graphite-400 mt-0.5">{subtitle}</p>
      )}
    </div>
    {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
  </div>
);

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost' | 'lime';
    size?: 'sm' | 'md' | 'icon';
  }
> = ({ variant = 'secondary', size = 'md', className = '', ...props }) => {
  const base =
    'inline-flex items-center justify-center gap-1.5 font-medium rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-electric-500/40 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap';
  const variants = {
    primary: 'bg-electric-600 hover:bg-electric-700 text-white shadow-sm',
    lime: 'bg-limeaccent-500 hover:bg-limeaccent-600 text-graphite-950 font-semibold shadow-sm',
    secondary:
      'bg-graphite-100 hover:bg-graphite-200 text-graphite-800 dark:bg-graphite-800 dark:hover:bg-graphite-700 dark:text-graphite-100',
    outline:
      'bg-transparent border border-graphite-300 dark:border-graphite-700 hover:bg-graphite-100 dark:hover:bg-graphite-800 text-graphite-700 dark:text-graphite-200',
    danger: 'bg-rose-600 hover:bg-rose-700 text-white shadow-sm',
    ghost: 'bg-transparent hover:bg-graphite-100 dark:hover:bg-graphite-800 text-graphite-600 dark:text-graphite-300',
  };
  const sizes = {
    sm: 'text-xs px-2.5 py-1.5',
    md: 'text-sm px-3.5 py-2',
    icon: 'p-2',
  };
  return <button className={`${base} ${variants[variant]} ${sizes[size]} ${className}`} {...props} />;
};

export const Field: React.FC<{
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}> = ({ label, required, error, hint, children }) => (
  <div className="space-y-1">
    <label className="block text-xs font-medium text-graphite-700 dark:text-graphite-300">
      {label}
      {required && <span className="text-rose-500 ml-0.5">*</span>}
    </label>
    {children}
    {error ? (
      <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1">
        <AlertCircle className="h-3 w-3 shrink-0" />
        {error}
      </p>
    ) : hint ? (
      <p className="text-[11px] text-graphite-500 dark:text-graphite-400">{hint}</p>
    ) : null}
  </div>
);

export const inputClass =
  'w-full rounded-lg border border-graphite-300 dark:border-graphite-700 bg-white dark:bg-graphite-950 px-3 py-2 text-sm text-graphite-900 dark:text-graphite-100 placeholder:text-graphite-400 focus:outline-none focus:ring-2 focus:ring-electric-500/40 focus:border-electric-500 transition-colors';

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ open, onClose, title, subtitle, maxWidth = 'max-w-2xl', children, footer }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-graphite-950/60 backdrop-blur-[2px]">
      <div
        className={`w-full ${maxWidth} bg-white dark:bg-graphite-900 border border-graphite-200 dark:border-graphite-700 rounded-xl shadow-2xl flex flex-col max-h-[90vh]`}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-graphite-200 dark:border-graphite-800">
          <div>
            <h2 className="text-base font-semibold text-graphite-900 dark:text-white">{title}</h2>
            {subtitle && <p className="text-xs text-graphite-500 dark:text-graphite-400 mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-graphite-400 hover:text-graphite-700 dark:hover:text-graphite-200 hover:bg-graphite-100 dark:hover:bg-graphite-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-5 py-4 overflow-y-auto flex-1">{children}</div>
        {footer && (
          <div className="px-5 py-3 border-t border-graphite-200 dark:border-graphite-800 bg-graphite-50 dark:bg-graphite-950/60 rounded-b-xl flex items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

export const Drawer: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-graphite-950/50 backdrop-blur-[1px]">
      <div className="w-full max-w-xl bg-white dark:bg-graphite-900 border-l border-graphite-200 dark:border-graphite-700 shadow-2xl flex flex-col h-full">
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-graphite-200 dark:border-graphite-800">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-graphite-900 dark:text-white truncate">{title}</h2>
            {subtitle && <p className="text-xs text-graphite-500 dark:text-graphite-400 mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Close panel"
            className="p-1.5 rounded-lg text-graphite-400 hover:text-graphite-700 dark:hover:text-graphite-200 hover:bg-graphite-100 dark:hover:bg-graphite-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
};

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-4">
    <div className="h-11 w-11 rounded-xl bg-graphite-100 dark:bg-graphite-800 flex items-center justify-center text-graphite-400 mb-3">
      {icon}
    </div>
    <h3 className="text-sm font-semibold text-graphite-900 dark:text-white">{title}</h3>
    <p className="text-xs text-graphite-500 dark:text-graphite-400 max-w-sm mt-1">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const AccessDenied: React.FC<{ moduleName: string; roleLabel: string }> = ({ moduleName, roleLabel }) => (
  <Card className="p-10 text-center max-w-lg mx-auto mt-10">
    <div className="h-12 w-12 rounded-xl bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto mb-3">
      <ShieldAlert className="h-6 w-6" />
    </div>
    <h2 className="text-base font-semibold text-graphite-900 dark:text-white">Access Restricted for Demo Role</h2>
    <p className="text-sm text-graphite-500 dark:text-graphite-400 mt-1">
      The active demo role <strong>{roleLabel}</strong> does not have permission to view <strong>{moduleName}</strong>.
      Switch roles from the header bar to inspect this workspace.
    </p>
    <p className="text-[11px] text-graphite-400 mt-3">Demo roles — not secure authentication.</p>
  </Card>
);
