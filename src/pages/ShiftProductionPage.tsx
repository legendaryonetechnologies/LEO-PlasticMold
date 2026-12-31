import React, { useMemo, useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Search,
  Download,
  Activity,
  LayoutGrid,
  Table2,
  CheckCircle2,
  Flag,
  Archive,
  AlertCircle,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { can, ROLES } from '../lib/permissions';
import { shiftLogSchema } from '../lib/validation';
import {
  calcRejectRatePercent,
  calcTheoreticalPieces,
  calcYieldPercent,
  getLotStockKg,
} from '../lib/calculations';
import { formatDate, formatNumber, todayIso } from '../lib/format';
import { exportToCsv, exportToExcel, exportToPdf } from '../lib/exporters';
import type { ShiftLabel, ShiftProductionLog } from '../types/domain';
import {
  AccessDenied,
  Button,
  Card,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  StatusBadge,
  inputClass,
} from '../components/ui/Primitives';

const SHIFTS: ShiftLabel[] = [
  'Shift A (06:00–14:00)',
  'Shift B (14:00–22:00)',
  'Shift C (22:00–06:00)',
];

export const ShiftProductionPage: React.FC = () => {
  const db = useAppStore((s) => s.db);
  const session = useAppStore((s) => s.session);
  const createShiftLog = useAppStore((s) => s.createShiftLog);
  const updateShiftLogStatus = useAppStore((s) => s.updateShiftLogStatus);
  const archiveShiftLog = useAppStore((s) => s.archiveShiftLog);

  const [params, setParams] = useSearchParams();
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    workOrderId: '',
    lotId: '',
    shift: SHIFTS[0] as ShiftLabel,
    date: todayIso(),
    enteredCycleCount: '500',
    actualPieces: '7900',
    inputQtyKg: '60',
    rejectQty: '100',
    downtimeMinutes: '15',
    downtimeReason: 'None',
    operatorLabel: 'S. Ramesh',
    notes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState('');

  const canView = can(session.activeRole, 'production', 'view');
  const canCreate = can(session.activeRole, 'production', 'create');
  const canReview = can(session.activeRole, 'production', 'review') || can(session.activeRole, 'production', 'edit');
  const canArchive = can(session.activeRole, 'production', 'archive');
  const canExport = can(session.activeRole, 'production', 'export');

  useEffect(() => {
    const isNew = params.get('new');
    const woId = params.get('wo');
    if (isNew && canCreate) {
      const wo = db.workOrders.find((w) => w.id === woId) || db.workOrders.find((w) => !w.archived && w.status !== 'Cancelled');
      setForm({
        workOrderId: wo?.id || '',
        lotId: wo?.reservedLotId || '',
        shift: wo?.shift || SHIFTS[0],
        date: todayIso(),
        enteredCycleCount: '500',
        actualPieces: '7900',
        inputQtyKg: '60',
        rejectQty: '100',
        downtimeMinutes: '15',
        downtimeReason: 'None',
        operatorLabel: 'S. Ramesh',
        notes: '',
      });
      setErrors({});
      setBannerError('');
      setModalOpen(true);
      params.delete('new');
      params.delete('wo');
      setParams(params, { replace: true });
    }
  }, [params, db.workOrders, setParams]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.shiftLogs.filter((l) => {
      if (l.archived) return false;
      if (session.activeBranchId !== 'ALL' && l.branchId !== session.activeBranchId) return false;
      if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
      if (!q) return true;
      return `${l.refCode} ${l.workOrderRef} ${l.mouldCode} ${l.operatorLabel}`.toLowerCase().includes(q);
    });
  }, [db.shiftLogs, search, statusFilter, session.activeBranchId]);

  const selectedWo = db.workOrders.find((w) => w.id === form.workOrderId);
  const selectedMould = selectedWo ? db.moulds.find((m) => m.id === selectedWo.mouldRecordId) : undefined;
  const previewTheo = calcTheoreticalPieces(Number(form.enteredCycleCount), selectedMould?.cavityCount || 0);
  const previewYield = calcYieldPercent(Number(form.actualPieces), Number(form.rejectQty));

  if (!canView) {
    return <AccessDenied moduleName="Shift Production Logs" roleLabel={ROLES[session.activeRole].label} />;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError('');
    const parsed = shiftLogSchema.safeParse({
      ...form,
      enteredCycleCount: Number(form.enteredCycleCount),
      actualPieces: Number(form.actualPieces),
      inputQtyKg: Number(form.inputQtyKg),
      rejectQty: Number(form.rejectQty),
      downtimeMinutes: Number(form.downtimeMinutes),
    });
    if (!parsed.success) {
      const map: Record<string, string> = {};
      for (const i of parsed.error.issues) map[String(i.path[0] || 'form')] = i.message;
      setErrors(map);
      return;
    }
    const res = createShiftLog(parsed.data);
    if (!res.ok) {
      setBannerError(res.error || 'Could not post shift log.');
      return;
    }
    setModalOpen(false);
  };

  const handleExport = (kind: 'csv' | 'xlsx' | 'pdf') => {
    if (!filtered.length) return;
    const rows = filtered.map((l) => ({
      Ref: l.refCode,
      WorkOrder: l.workOrderRef,
      Mould: l.mouldCode,
      Shift: l.shift,
      Date: l.date,
      Cycles: l.enteredCycleCount,
      ActualPieces: l.actualPieces,
      RejectQty: l.rejectQty,
      YieldPercent: calcYieldPercent(l.actualPieces, l.rejectQty),
      InputKg: l.inputQtyKg,
      DowntimeMin: l.downtimeMinutes,
      Operator: l.operatorLabel,
      Status: l.status,
    }));
    if (kind === 'csv') exportToCsv('leo-shift-production.csv', rows);
    else if (kind === 'xlsx') exportToExcel('leo-shift-production.xlsx', 'ShiftLogs', rows);
    else {
      exportToPdf(
        'leo-shift-production.pdf',
        'Shift Production Logs',
        `${filtered.length} logs`,
        ['Ref', 'WO', 'Mould', 'Date', 'Cycles', 'Pieces', 'Rejects', 'Yield %', 'Input kg', 'Status'],
        filtered.map((l) => [
          l.refCode,
          l.workOrderRef,
          l.mouldCode,
          l.date,
          l.enteredCycleCount,
          l.actualPieces,
          l.rejectQty,
          `${calcYieldPercent(l.actualPieces, l.rejectQty)}%`,
          l.inputQtyKg,
          l.status,
        ]),
        db.settings.companyName
      );
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Shift Production Logs"
        subtitle="Record cycle counts, actual pieces, rejects, polymer input and downtime. No machine temperature/speed/pressure settings."
        badge="Module 04"
        actions={
          <>
            {canExport && (
              <div className="flex items-center gap-1">
                <Button variant="outline" size="sm" onClick={() => handleExport('csv')}>
                  <Download className="h-3.5 w-3.5" /> CSV
                </Button>
                <Button variant="outline" size="sm" onClick={() => handleExport('xlsx')}>Excel</Button>
                <Button variant="outline" size="sm" onClick={() => handleExport('pdf')}>PDF</Button>
              </div>
            )}
            {canCreate && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const wo = db.workOrders.find((w) => !w.archived && w.status !== 'Cancelled');
                  setForm({
                    workOrderId: wo?.id || '',
                    lotId: wo?.reservedLotId || '',
                    shift: wo?.shift || SHIFTS[0],
                    date: todayIso(),
                    enteredCycleCount: '500',
                    actualPieces: '7900',
                    inputQtyKg: '60',
                    rejectQty: '100',
                    downtimeMinutes: '15',
                    downtimeReason: 'None',
                    operatorLabel: 'S. Ramesh',
                    notes: '',
                  });
                  setErrors({});
                  setBannerError('');
                  setModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Post Shift Log
              </Button>
            )}
          </>
        }
      />

      {/* Toolbar */}
      <Card className="p-3 flex flex-col md:flex-row md:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-graphite-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ref code, work order, mould or operator…"
            className={`${inputClass} pl-9`}
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${inputClass} md:w-44`}>
          <option value="ALL">All Statuses</option>
          {(['Draft', 'Posted', 'Verified', 'Flagged', 'Voided'] as ShiftProductionLog['status'][]).map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <div className="flex items-center rounded-lg border border-graphite-300 dark:border-graphite-700 p-0.5 self-start md:self-auto">
          <button
            onClick={() => setViewMode('cards')}
            className={`p-1.5 rounded ${viewMode === 'cards' ? 'bg-graphite-900 text-limeaccent-400 dark:bg-electric-600 dark:text-white' : 'text-graphite-500'}`}
            title="Cycle record cards"
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
          <button
            onClick={() => setViewMode('table')}
            className={`p-1.5 rounded ${viewMode === 'table' ? 'bg-graphite-900 text-limeaccent-400 dark:bg-electric-600 dark:text-white' : 'text-graphite-500'}`}
            title="Table view"
          >
            <Table2 className="h-4 w-4" />
          </button>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Activity className="h-5 w-5" />}
            title="No shift logs found"
            description="Post a shift cycle record linked to an active work order."
          />
        </Card>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filtered.map((l) => {
            const yieldPct = calcYieldPercent(l.actualPieces, l.rejectQty);
            const rejPct = calcRejectRatePercent(l.actualPieces, l.rejectQty);
            const mch = db.machines.find((m) => m.id === l.machineId);
            return (
              <Card key={l.id} className="p-4 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-graphite-900 dark:text-white">{l.refCode}</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-graphite-900 text-limeaccent-400">
                          {mch?.code || l.machineId}
                        </span>
                      </div>
                      <div className="text-xs text-electric-600 dark:text-electric-400 font-mono mt-0.5">
                        {l.workOrderRef} • {l.mouldCode}
                      </div>
                    </div>
                    <StatusBadge status={l.status} />
                  </div>

                  {/* Cycle Record Strip */}
                  <div className="grid grid-cols-3 gap-2 mt-3 text-center">
                    <div className="p-2 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                      <div className="text-[10px] uppercase text-graphite-500">Cycles</div>
                      <div className="text-sm font-bold tabular-nums text-graphite-900 dark:text-white">
                        {formatNumber(l.enteredCycleCount)}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                      <div className="text-[10px] uppercase text-graphite-500">Pieces</div>
                      <div className="text-sm font-bold tabular-nums text-graphite-900 dark:text-white">
                        {formatNumber(l.actualPieces)}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                      <div className="text-[10px] uppercase text-graphite-500">Yield</div>
                      <div className={`text-sm font-bold tabular-nums ${yieldPct >= 97 ? 'text-limeaccent-700 dark:text-limeaccent-400' : 'text-amber-600 dark:text-amber-400'}`}>
                        {yieldPct}%
                      </div>
                    </div>
                  </div>

                  {/* Yield Bar */}
                  <div className="mt-2.5 h-1.5 rounded-full bg-rose-200 dark:bg-rose-900/40 overflow-hidden">
                    <div
                      className="h-full bg-limeaccent-500 rounded-full"
                      style={{ width: `${Math.min(100, Math.max(0, yieldPct))}%` }}
                    />
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] text-graphite-600 dark:text-graphite-300">
                    <span>Input: <strong>{formatNumber(l.inputQtyKg, 1)} kg</strong></span>
                    <span>Rejects: <strong className="text-rose-600 dark:text-rose-400">{formatNumber(l.rejectQty)} ({rejPct}%)</strong></span>
                    <span>Downtime: <strong>{l.downtimeMinutes} min</strong></span>
                    <span>Operator: <strong>{l.operatorLabel}</strong></span>
                  </div>
                  <div className="text-[10px] text-graphite-400 mt-1.5">
                    {formatDate(l.date, db.settings.dateFormat)} • {l.shift}
                  </div>
                </div>

                <div className="mt-3 pt-3 border-t border-graphite-100 dark:border-graphite-800 flex items-center justify-end gap-1.5">
                  {canReview && l.status === 'Posted' && (
                    <>
                      <Button variant="lime" size="sm" onClick={() => updateShiftLogStatus(l.id, 'Verified')}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => updateShiftLogStatus(l.id, 'Flagged')}>
                        <Flag className="h-3.5 w-3.5" /> Flag
                      </Button>
                    </>
                  )}
                  {canArchive && (
                    <Button variant="ghost" size="sm" onClick={() => archiveShiftLog(l.id, true)} title="Archive">
                      <Archive className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[900px] text-xs">
              <thead>
                <tr className="bg-graphite-50 dark:bg-graphite-950/70 border-b border-graphite-200 dark:border-graphite-800 text-[11px] uppercase tracking-wider text-graphite-500">
                  <th className="py-2.5 px-4 font-semibold">Ref</th>
                  <th className="py-2.5 px-3 font-semibold">Work Order</th>
                  <th className="py-2.5 px-3 font-semibold">Machine / Mould</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Cycles</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Pieces</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Input (kg)</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Rejects</th>
                  <th className="py-2.5 px-3 font-semibold">Date</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-graphite-100 dark:divide-graphite-800/70">
                {filtered.map((l) => (
                  <tr key={l.id} className="hover:bg-graphite-50 dark:hover:bg-graphite-800/40">
                    <td className="py-2.5 px-4 font-mono font-bold">{l.refCode}</td>
                    <td className="py-2.5 px-3 font-mono text-electric-600 dark:text-electric-400">{l.workOrderRef}</td>
                    <td className="py-2.5 px-3">
                      <span className="font-mono">{db.machines.find((m) => m.id === l.machineId)?.code}</span> / {l.mouldCode}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{formatNumber(l.enteredCycleCount)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold">{formatNumber(l.actualPieces)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{formatNumber(l.inputQtyKg, 1)}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-rose-600 dark:text-rose-400">{formatNumber(l.rejectQty)}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">{formatDate(l.date, db.settings.dateFormat)}</td>
                    <td className="py-2.5 px-3"><StatusBadge status={l.status} /></td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {canReview && l.status === 'Posted' && (
                        <Button variant="ghost" size="sm" onClick={() => updateShiftLogStatus(l.id, 'Verified')}>Verify</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Post Shift Log Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Post Shift Production Log"
        subtitle="Automatically increments mould cycle count and deducts polymer lot stock if selected."
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleSubmit}>Post Shift Log</Button>
          </>
        }
      >
        {bannerError && (
          <div className="mb-3 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {bannerError}
          </div>
        )}
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Field label="Work Order" required error={errors.workOrderId}>
            <select
              value={form.workOrderId}
              onChange={(e) => {
                const wo = db.workOrders.find((w) => w.id === e.target.value);
                setForm({ ...form, workOrderId: e.target.value, lotId: wo?.reservedLotId || form.lotId });
              }}
              className={inputClass}
            >
              <option value="">Select work order…</option>
              {db.workOrders
                .filter((w) => !w.archived && w.status !== 'Cancelled')
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.workOrderNo} — {w.sku} ({w.mouldCode})
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Polymer Lot (Optional deduction)">
            <select value={form.lotId} onChange={(e) => setForm({ ...form, lotId: e.target.value })} className={inputClass}>
              <option value="">No automatic deduction</option>
              {db.materialLots
                .filter((l) => !l.archived && l.status !== 'Quarantined')
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.batchNo} — {l.gradeLabel} ({getLotStockKg(l)} kg)
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Shift" required>
            <select value={form.shift} onChange={(e) => setForm({ ...form, shift: e.target.value as ShiftLabel })} className={inputClass}>
              {SHIFTS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Date" required error={errors.date}>
            <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Entered Cycle Count" required error={errors.enteredCycleCount}>
            <input type="number" min={1} value={form.enteredCycleCount} onChange={(e) => setForm({ ...form, enteredCycleCount: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Actual Pieces Produced" required error={errors.actualPieces}>
            <input type="number" min={0} value={form.actualPieces} onChange={(e) => setForm({ ...form, actualPieces: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Material Input Qty (kg)" required error={errors.inputQtyKg}>
            <input type="number" step="0.1" min={0} value={form.inputQtyKg} onChange={(e) => setForm({ ...form, inputQtyKg: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Reject Qty (pcs)" required error={errors.rejectQty}>
            <input type="number" min={0} value={form.rejectQty} onChange={(e) => setForm({ ...form, rejectQty: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Downtime (minutes)" error={errors.downtimeMinutes}>
            <input type="number" min={0} max={480} value={form.downtimeMinutes} onChange={(e) => setForm({ ...form, downtimeMinutes: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Downtime Reason">
            <select value={form.downtimeReason} onChange={(e) => setForm({ ...form, downtimeReason: e.target.value })} className={inputClass}>
              {db.settings.downtimeReasons.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </Field>
          <Field label="Operator Label" required error={errors.operatorLabel}>
            <input value={form.operatorLabel} onChange={(e) => setForm({ ...form, operatorLabel: e.target.value })} className={inputClass} />
          </Field>
          <div className="p-2.5 rounded-lg bg-graphite-50 dark:bg-graphite-800/70 border border-graphite-200 dark:border-graphite-700 text-xs flex flex-col justify-center">
            <div className="text-graphite-500">Live Calculation Preview</div>
            <div className="font-semibold text-graphite-900 dark:text-white mt-0.5 tabular-nums">
              Cycles × Cav: {formatNumber(previewTheo)} pcs • Yield: {previewYield}%
            </div>
          </div>
          <div className="sm:col-span-2">
            <Field label="Notes">
              <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} />
            </Field>
          </div>
        </form>
      </Modal>
    </div>
  );
};
