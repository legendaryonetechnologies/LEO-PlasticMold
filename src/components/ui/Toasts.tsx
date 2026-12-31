import React from 'react';
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

export const Toasts: React.FC = () => {
  const toasts = useAppStore((s) => s.toasts);
  const dismiss = useAppStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-full max-w-sm pointer-events-none no-print">
      {toasts.map((t) => {
        const icon =
          t.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-limeaccent-600 dark:text-limeaccent-400 shrink-0" />
          ) : t.type === 'error' ? (
            <XCircle className="h-4 w-4 text-rose-500 shrink-0" />
          ) : t.type === 'warning' ? (
            <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
          ) : (
            <Info className="h-4 w-4 text-electric-500 shrink-0" />
          );

        return (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-2.5 p-3 rounded-xl bg-white dark:bg-graphite-900 border border-graphite-200 dark:border-graphite-700 shadow-lg"
          >
            <div className="mt-0.5">{icon}</div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-graphite-900 dark:text-white leading-tight">{t.title}</div>
              {t.message && (
                <div className="text-xs text-graphite-500 dark:text-graphite-400 mt-0.5 leading-snug">{t.message}</div>
              )}
            </div>
            <button
              onClick={() => dismiss(t.id)}
              className="p-0.5 text-graphite-400 hover:text-graphite-600 dark:hover:text-graphite-200"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
