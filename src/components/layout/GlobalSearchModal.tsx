import React, { useMemo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Box, CalendarClock, Layers, Activity, ShieldCheck, Truck, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { StatusBadge } from '../ui/Primitives';

interface SearchResult {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  status: string;
  to: string;
  icon: React.ReactNode;
}

export const GlobalSearchModal: React.FC = () => {
  const open = useAppStore((s) => s.globalSearchOpen);
  const setOpen = useAppStore((s) => s.setGlobalSearchOpen);
  const db = useAppStore((s) => s.db);
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!open);
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  const results = useMemo<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    const list: SearchResult[] = [];

    for (const m of db.moulds) {
      if (!q || `${m.mouldId} ${m.productSku} ${m.productName} ${m.compatibleMachineLabel}`.toLowerCase().includes(q)) {
        list.push({
          id: m.id,
          category: 'Mould',
          title: `${m.mouldId} — ${m.productName}`,
          subtitle: `${m.productSku} • ${m.revision} • ${m.cavityCount} cav`,
          status: m.status,
          to: `/moulds?focus=${m.id}`,
          icon: <Box className="h-4 w-4 text-electric-500" />,
        });
      }
    }
    for (const w of db.workOrders) {
      if (!q || `${w.workOrderNo} ${w.customer} ${w.sku} ${w.mouldCode}`.toLowerCase().includes(q)) {
        list.push({
          id: w.id,
          category: 'Order',
          title: `${w.workOrderNo} — ${w.customer}`,
          subtitle: `${w.sku} • ${w.targetQty.toLocaleString('en-IN')} ${w.unit}`,
          status: w.status,
          to: `/orders?focus=${w.id}`,
          icon: <CalendarClock className="h-4 w-4 text-limeaccent-600" />,
        });
      }
    }
    for (const l of db.materialLots) {
      if (!q || `${l.batchNo} ${l.materialSku} ${l.gradeLabel} ${l.supplier}`.toLowerCase().includes(q)) {
        list.push({
          id: l.id,
          category: 'Material',
          title: `${l.batchNo} — ${l.gradeLabel}`,
          subtitle: `${l.materialSku} • ${l.supplier}`,
          status: l.status,
          to: `/materials?focus=${l.id}`,
          icon: <Layers className="h-4 w-4 text-amber-500" />,
        });
      }
    }
    for (const s of db.shiftLogs) {
      if (!q || `${s.refCode} ${s.workOrderRef} ${s.mouldCode} ${s.operatorLabel}`.toLowerCase().includes(q)) {
        list.push({
          id: s.id,
          category: 'Shift Log',
          title: `${s.refCode} (${s.workOrderRef})`,
          subtitle: `${s.date} • ${s.enteredCycleCount} cycles • ${s.actualPieces} pcs`,
          status: s.status,
          to: `/production?focus=${s.id}`,
          icon: <Activity className="h-4 w-4 text-electric-500" />,
        });
      }
    }
    for (const i of db.inspections) {
      if (!q || `${i.refCode} ${i.batchRef} ${i.workOrderRef} ${i.sku}`.toLowerCase().includes(q)) {
        list.push({
          id: i.id,
          category: 'Inspection',
          title: `${i.refCode} — ${i.batchRef}`,
          subtitle: `${i.workOrderRef} • ${i.sku}`,
          status: i.releaseStatus,
          to: `/inspection?focus=${i.id}`,
          icon: <ShieldCheck className="h-4 w-4 text-limeaccent-600" />,
        });
      }
    }
    for (const d of db.dispatches) {
      if (!q || `${d.invoiceNo} ${d.refCode} ${d.customer} ${d.workOrderRef}`.toLowerCase().includes(q)) {
        list.push({
          id: d.id,
          category: 'Dispatch',
          title: `${d.invoiceNo} — ${d.customer}`,
          subtitle: `${d.workOrderRef} • ${d.acceptedUnits} ${d.unit}`,
          status: d.status,
          to: `/dispatch?focus=${d.id}`,
          icon: <Truck className="h-4 w-4 text-electric-500" />,
        });
      }
    }
    return list.slice(0, 18);
  }, [db, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-graphite-950/60 backdrop-blur-[2px]"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-graphite-900 border border-graphite-200 dark:border-graphite-700 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-graphite-200 dark:border-graphite-800">
          <Search className="h-4 w-4 text-graphite-400 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search moulds, work orders, polymer lots, shift logs, invoices…"
            className="flex-1 bg-transparent text-sm outline-none text-graphite-900 dark:text-white placeholder:text-graphite-400"
          />
          <button
            onClick={() => setOpen(false)}
            className="p-1 rounded hover:bg-graphite-100 dark:hover:bg-graphite-800 text-graphite-400"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-96 overflow-y-auto divide-y divide-graphite-100 dark:divide-graphite-800/70">
          {results.length === 0 ? (
            <div className="p-8 text-center text-sm text-graphite-500 dark:text-graphite-400">
              No matching records found for “{query}”.
            </div>
          ) : (
            results.map((r) => (
              <button
                key={`${r.category}-${r.id}`}
                onClick={() => {
                  navigate(r.to);
                  setOpen(false);
                  setQuery('');
                }}
                className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-graphite-50 dark:hover:bg-graphite-800/70 transition-colors"
              >
                <div className="h-8 w-8 rounded-lg bg-graphite-100 dark:bg-graphite-800 flex items-center justify-center shrink-0">
                  {r.icon}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-graphite-900 dark:text-white truncate">{r.title}</div>
                  <div className="text-xs text-graphite-500 dark:text-graphite-400 truncate">{r.subtitle}</div>
                </div>
                <StatusBadge status={r.status} />
              </button>
            ))
          )}
        </div>
        <div className="px-4 py-2 bg-graphite-50 dark:bg-graphite-950/70 border-t border-graphite-200 dark:border-graphite-800 flex items-center justify-between text-[11px] text-graphite-500">
          <span>{results.length} result{results.length === 1 ? '' : 's'} shown</span>
          <span>Ctrl+K to toggle • Esc to close</span>
        </div>
      </div>
    </div>
  );
};
