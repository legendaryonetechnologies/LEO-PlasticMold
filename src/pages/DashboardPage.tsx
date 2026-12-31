import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Box,
  CalendarClock,
  Layers,
  Activity,
  ShieldCheck,
  Truck,
  AlertTriangle,
  ArrowRight,
  Plus,
  CheckCircle2,
  Clock,
  Sparkles,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { useAppStore } from '../store/useAppStore';
import {
  calcDispatchTotals,
  calcRejectRatePercent,
  calcYieldPercent,
  getLotStockKg,
  getMaintenanceFlag,
} from '../lib/calculations';
import { formatCurrencyCompact, formatDate, formatNumber } from '../lib/format';
import { Card, PageHeader, StatusBadge, Button } from '../components/ui/Primitives';

const CHART_COLORS = ['#2563EB', '#84CC16', '#F59E0B', '#F43F5E', '#64748B', '#0EA5E9'];

export const DashboardPage: React.FC = () => {
  const db = useAppStore((s) => s.db);
  const session = useAppStore((s) => s.session);
  const navigate = useNavigate();
  const [periodDays, setPeriodDays] = useState<'all' | '7' | '30'>('all');

  const branchOk = (branchId: string) =>
    session.activeBranchId === 'ALL' || branchId === session.activeBranchId;

  const dateOk = (dateStr: string) => {
    if (periodDays === 'all') return true;
    const days = Number(periodDays);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    return dateStr >= cutoff.toISOString().slice(0, 10);
  };

  const scoped = useMemo(() => {
    const machines = db.machines.filter((m) => branchOk(m.branchId));
    const moulds = db.moulds.filter((m) => !m.archived && branchOk(m.branchId));
    const workOrders = db.workOrders.filter((w) => !w.archived && branchOk(w.branchId));
    const lots = db.materialLots.filter((l) => !l.archived && branchOk(l.branchId));
    const shiftLogs = db.shiftLogs.filter(
      (s) => !s.archived && s.status !== 'Voided' && branchOk(s.branchId) && dateOk(s.date)
    );
    const inspections = db.inspections.filter(
      (i) => !i.archived && branchOk(i.branchId) && dateOk(i.inspectionDate)
    );
    const dispatches = db.dispatches.filter(
      (d) => !d.archived && d.status !== 'Voided' && branchOk(d.branchId) && dateOk(d.invoiceDate)
    );
    return { machines, moulds, workOrders, lots, shiftLogs, inspections, dispatches };
  }, [db, session.activeBranchId, periodDays]);

  const metrics = useMemo(() => {
    const activeMoulds = scoped.moulds.filter((m) => m.status === 'In Use' || m.status === 'Available').length;
    const holdMoulds = scoped.moulds.filter((m) => m.status === 'Maintenance Hold' || m.status === 'Under Repair').length;
    const overdueMoulds = scoped.moulds.filter((m) => getMaintenanceFlag(m.maintenanceDate) === 'overdue').length;

    const totalCycles = scoped.shiftLogs.reduce((s, l) => s + l.enteredCycleCount, 0);
    const totalPieces = scoped.shiftLogs.reduce((s, l) => s + l.actualPieces, 0);
    const totalRejects = scoped.shiftLogs.reduce((s, l) => s + l.rejectQty, 0);
    const polymerUsedKg = scoped.shiftLogs.reduce((s, l) => s + l.inputQtyKg, 0);
    const stockOnHandKg = scoped.lots.reduce((s, l) => s + getLotStockKg(l), 0);
    const lowStockLots = scoped.lots.filter((l) => getLotStockKg(l) < db.settings.lowStockThresholdKg).length;

    const openOrders = scoped.workOrders.filter((w) => !['Completed', 'Cancelled'].includes(w.status)).length;
    const inProdOrders = scoped.workOrders.filter((w) => w.status === 'In Production').length;
    const pendingQc = scoped.inspections.filter((i) => ['Pending Review', 'Hold'].includes(i.releaseStatus)).length;

    const revenue = scoped.dispatches.reduce((s, d) => s + calcDispatchTotals(d).grandTotal, 0);
    const outstanding = scoped.dispatches.reduce((s, d) => s + calcDispatchTotals(d).balanceDue, 0);

    return {
      activeMoulds,
      holdMoulds,
      overdueMoulds,
      totalCycles,
      totalPieces,
      totalRejects,
      yieldPct: calcYieldPercent(totalPieces, totalRejects),
      rejectPct: calcRejectRatePercent(totalPieces, totalRejects),
      polymerUsedKg,
      stockOnHandKg,
      lowStockLots,
      openOrders,
      inProdOrders,
      pendingQc,
      revenue,
      outstanding,
    };
  }, [scoped, db.settings.lowStockThresholdKg]);

  const productionByDate = useMemo(() => {
    const map = new Map<string, { date: string; good: number; rejects: number; cycles: number }>();
    for (const log of scoped.shiftLogs) {
      const existing = map.get(log.date) || { date: log.date, good: 0, rejects: 0, cycles: 0 };
      existing.good += Math.max(0, log.actualPieces - log.rejectQty);
      existing.rejects += log.rejectQty;
      existing.cycles += log.enteredCycleCount;
      map.set(log.date, existing);
    }
    return Array.from(map.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((r) => ({ ...r, label: formatDate(r.date, 'dd MMM yyyy').slice(0, 6) }));
  }, [scoped.shiftLogs]);

  const orderStatusData = useMemo(() => {
    const map = new Map<string, number>();
    for (const w of scoped.workOrders) {
      map.set(w.status, (map.get(w.status) || 0) + 1);
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [scoped.workOrders]);

  const matrixRows = useMemo(() => {
    const shifts = [
      { key: 'Shift A (06:00–14:00)', short: 'Shift A' },
      { key: 'Shift B (14:00–22:00)', short: 'Shift B' },
      { key: 'Shift C (22:00–06:00)', short: 'Shift C' },
    ];
    return scoped.machines.map((machine) => ({
      machine,
      cells: shifts.map((shift) => {
        const assigned = scoped.workOrders.find(
          (w) =>
            w.machineId === machine.id &&
            w.shift === shift.key &&
            !['Completed', 'Cancelled'].includes(w.status)
        );
        return { shift: shift.short, shiftKey: shift.key, order: assigned };
      }),
    }));
  }, [scoped.machines, scoped.workOrders]);

  const pendingInspections = scoped.inspections.filter((i) =>
    ['Pending Review', 'Hold', 'Rework Logged'].includes(i.releaseStatus)
  );
  const recentActivities = db.activities
    .filter((a) => branchOk(a.branchId))
    .slice(0, 6);

  const workflowStages = [
    { label: 'Mould Registry', count: scoped.moulds.length, to: '/moulds', icon: Box },
    { label: 'Orders Scheduled', count: metrics.openOrders, to: '/orders', icon: CalendarClock },
    { label: 'Polymer Lots', count: scoped.lots.length, to: '/materials', icon: Layers },
    { label: 'Shift Logs', count: scoped.shiftLogs.length, to: '/production', icon: Activity },
    { label: 'QC Queue', count: metrics.pendingQc, to: '/inspection', icon: ShieldCheck },
    { label: 'Dispatches', count: scoped.dispatches.length, to: '/dispatch', icon: Truck },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Operations Dashboard"
        subtitle="Live injection moulding orders, machine/mould matrix, cycle counts and inventory reconciliation."
        badge="Demo Data"
        actions={
          <>
            <div className="flex items-center rounded-lg border border-graphite-300 dark:border-graphite-700 bg-white dark:bg-graphite-900 p-0.5 text-xs">
              {(['all', '30', '7'] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setPeriodDays(p)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    periodDays === p
                      ? 'bg-graphite-900 text-limeaccent-400 dark:bg-electric-600 dark:text-white'
                      : 'text-graphite-600 dark:text-graphite-300 hover:bg-graphite-100 dark:hover:bg-graphite-800'
                  }`}
                >
                  {p === 'all' ? 'All Time' : `Last ${p}d`}
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate('/assistant')}>
              <Sparkles className="h-3.5 w-3.5 text-electric-600" />
              Ask Assistant
            </Button>
            <Button variant="primary" size="sm" onClick={() => navigate('/orders?new=1')}>
              <Plus className="h-3.5 w-3.5" />
              New Work Order
            </Button>
          </>
        }
      />

      {/* End-to-end Pipeline Strip */}
      <Card className="p-3.5 overflow-x-auto">
        <div className="flex items-center justify-between gap-2 min-w-[700px]">
          {workflowStages.map((stage, idx) => {
            const Icon = stage.icon;
            return (
              <React.Fragment key={stage.label}>
                <Link
                  to={stage.to}
                  className="flex-1 flex items-center gap-2.5 px-3 py-2 rounded-lg bg-graphite-50 dark:bg-graphite-800/70 hover:bg-electric-50 dark:hover:bg-electric-900/30 border border-graphite-200/80 dark:border-graphite-700/60 transition-colors"
                >
                  <div className="h-8 w-8 rounded-lg bg-graphite-900 dark:bg-graphite-950 text-limeaccent-400 flex items-center justify-center shrink-0">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] text-graphite-500 dark:text-graphite-400 truncate">{stage.label}</div>
                    <div className="text-base font-bold text-graphite-900 dark:text-white tabular-nums leading-tight">
                      {stage.count}
                    </div>
                  </div>
                </Link>
                {idx < workflowStages.length - 1 && (
                  <ArrowRight className="h-4 w-4 text-graphite-300 dark:text-graphite-600 shrink-0" />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </Card>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <Link to="/orders" className="block group">
          <Card className="p-4 h-full hover:border-electric-400 dark:hover:border-electric-500 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-graphite-500 dark:text-graphite-400">Work Orders</span>
              <CalendarClock className="h-4 w-4 text-electric-600 dark:text-electric-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-graphite-900 dark:text-white tabular-nums">
                {metrics.openOrders}
              </span>
              <span className="text-xs text-limeaccent-700 dark:text-limeaccent-400 font-medium">
                {metrics.inProdOrders} in production
              </span>
            </div>
            <div className="mt-1.5 text-[11px] text-graphite-500 dark:text-graphite-400">
              {scoped.workOrders.length} total active-branch orders
            </div>
          </Card>
        </Link>

        <Link to="/moulds" className="block group">
          <Card className="p-4 h-full hover:border-electric-400 dark:hover:border-electric-500 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-graphite-500 dark:text-graphite-400">Active Moulds</span>
              <Box className="h-4 w-4 text-limeaccent-600 dark:text-limeaccent-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-graphite-900 dark:text-white tabular-nums">
                {metrics.activeMoulds}
              </span>
              <span className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                {metrics.holdMoulds} hold/repair
              </span>
            </div>
            <div className="mt-1.5 text-[11px] text-graphite-500 dark:text-graphite-400">
              {metrics.overdueMoulds} overdue maintenance date{metrics.overdueMoulds === 1 ? '' : 's'}
            </div>
          </Card>
        </Link>

        <Link to="/production" className="block group">
          <Card className="p-4 h-full hover:border-electric-400 dark:hover:border-electric-500 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-graphite-500 dark:text-graphite-400">Recorded Cycles & Output</span>
              <Activity className="h-4 w-4 text-electric-600 dark:text-electric-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-graphite-900 dark:text-white tabular-nums">
                {formatNumber(metrics.totalPieces)}
              </span>
              <span className="text-xs text-graphite-500 dark:text-graphite-400">pcs</span>
            </div>
            <div className="mt-1.5 text-[11px] text-graphite-500 dark:text-graphite-400 tabular-nums">
              {formatNumber(metrics.totalCycles)} cycles • Yield {metrics.yieldPct}% (Reject {metrics.rejectPct}%)
            </div>
          </Card>
        </Link>

        <Link to="/materials" className="block group">
          <Card className="p-4 h-full hover:border-electric-400 dark:hover:border-electric-500 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-graphite-500 dark:text-graphite-400">Polymer Usage & Stock</span>
              <Layers className="h-4 w-4 text-amber-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-graphite-900 dark:text-white tabular-nums">
                {formatNumber(metrics.polymerUsedKg, 1)}
              </span>
              <span className="text-xs text-graphite-500 dark:text-graphite-400">kg logged</span>
            </div>
            <div className="mt-1.5 text-[11px] text-graphite-500 dark:text-graphite-400 tabular-nums">
              {formatNumber(metrics.stockOnHandKg, 1)} kg on hand • {metrics.lowStockLots} low stock
            </div>
          </Card>
        </Link>
      </div>

      {/* Signature Operational View: Machine / Mould Matrix */}
      <Card className="overflow-hidden">
        <div className="px-4 py-3 border-b border-graphite-200 dark:border-graphite-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-graphite-900 dark:text-white">
              Machine / Mould Assignment Matrix
            </h2>
            <p className="text-xs text-graphite-500 dark:text-graphite-400">
              Live resource view preventing duplicate shift assignments across presses and tools.
            </p>
          </div>
          <Link
            to="/orders"
            className="text-xs font-medium text-electric-600 dark:text-electric-400 hover:underline flex items-center gap-1"
          >
            Open Scheduler <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[720px]">
            <thead>
              <tr className="bg-graphite-50 dark:bg-graphite-950/70 border-b border-graphite-200 dark:border-graphite-800 text-[11px] uppercase tracking-wider text-graphite-500">
                <th className="py-2.5 px-4 font-semibold w-52">Machine Resource</th>
                <th className="py-2.5 px-3 font-semibold">Shift A (06:00–14:00)</th>
                <th className="py-2.5 px-3 font-semibold">Shift B (14:00–22:00)</th>
                <th className="py-2.5 px-3 font-semibold">Shift C (22:00–06:00)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-graphite-100 dark:divide-graphite-800/80 text-xs">
              {matrixRows.map(({ machine, cells }) => (
                <tr key={machine.id} className="hover:bg-graphite-50/70 dark:hover:bg-graphite-800/30">
                  <td className="py-3 px-4 align-top">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-graphite-900 dark:text-white">{machine.code}</span>
                      <StatusBadge status={machine.status} />
                    </div>
                    <div className="text-[11px] text-graphite-500 dark:text-graphite-400 mt-0.5">{machine.tonnageLabel}</div>
                  </td>
                  {cells.map((cell) => (
                    <td key={cell.shiftKey} className="py-2.5 px-3 align-top">
                      {cell.order ? (
                        <button
                          onClick={() => navigate(`/orders?focus=${cell.order!.id}`)}
                          className="w-full text-left p-2.5 rounded-lg bg-electric-50/80 dark:bg-electric-950/40 border border-electric-200 dark:border-electric-800/70 hover:border-electric-400 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-mono font-semibold text-electric-700 dark:text-electric-300">
                              {cell.order.workOrderNo}
                            </span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-graphite-900 text-limeaccent-400">
                              {cell.order.mouldCode}
                            </span>
                          </div>
                          <div className="text-[11px] font-medium text-graphite-800 dark:text-graphite-200 truncate mt-1">
                            {cell.order.customer}
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-graphite-500 dark:text-graphite-400 mt-1 tabular-nums">
                            <span>{cell.order.sku}</span>
                            <span>{formatNumber(cell.order.targetQty)} {cell.order.unit}</span>
                          </div>
                        </button>
                      ) : machine.status === 'Maintenance' || machine.status === 'Offline' ? (
                        <div className="p-2.5 rounded-lg border border-dashed border-rose-300 dark:border-rose-800/60 bg-rose-50/40 dark:bg-rose-950/20 text-[11px] text-rose-600 dark:text-rose-400 text-center">
                          Blocked ({machine.status})
                        </div>
                      ) : (
                        <button
                          onClick={() => navigate(`/orders?new=1&machine=${machine.id}`)}
                          className="w-full p-2.5 rounded-lg border border-dashed border-graphite-200 dark:border-graphite-700 hover:border-electric-400 text-[11px] text-graphite-400 hover:text-electric-600 dark:hover:text-electric-400 transition-colors"
                        >
                          + Open slot — schedule
                        </button>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-graphite-900 dark:text-white">
                Recorded Good Output vs Rejects
              </h3>
              <p className="text-xs text-graphite-500 dark:text-graphite-400">
                Derived directly from Shift Production Logs (pieces)
              </p>
            </div>
            <Link to="/reports" className="text-xs font-medium text-electric-600 dark:text-electric-400 hover:underline">
              Full Report
            </Link>
          </div>
          {productionByDate.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-graphite-500">
              No shift production logs in the selected range.
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={productionByDate} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="good" name="Good Pieces" fill="#2563EB" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="rejects" name="Reject Pieces" fill="#F43F5E" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="p-4">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-graphite-900 dark:text-white">Work Order Status</h3>
            <p className="text-xs text-graphite-500 dark:text-graphite-400">
              Current distribution ({scoped.workOrders.length} orders)
            </p>
          </div>
          {orderStatusData.length === 0 ? (
            <div className="h-44 flex items-center justify-center text-xs text-graphite-500">No work orders.</div>
          ) : (
            <>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={orderStatusData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={42}
                      outerRadius={68}
                      paddingAngle={3}
                    >
                      {orderStatusData.map((_, i) => (
                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-2 gap-1.5 mt-2">
                {orderStatusData.map((entry, i) => (
                  <div key={entry.name} className="flex items-center justify-between text-[11px] gap-1">
                    <span className="flex items-center gap-1.5 text-graphite-600 dark:text-graphite-300 truncate">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }}
                      />
                      <span className="truncate">{entry.name}</span>
                    </span>
                    <span className="font-semibold text-graphite-900 dark:text-white tabular-nums">{entry.value}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
      </div>

      {/* Bottom Queues & Financial Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-graphite-900 dark:text-white flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Pending QC & Holds ({pendingInspections.length})
            </h3>
            <Link to="/inspection" className="text-xs text-electric-600 dark:text-electric-400 hover:underline">
              Review
            </Link>
          </div>
          {pendingInspections.length === 0 ? (
            <div className="py-6 text-center text-xs text-graphite-500 flex flex-col items-center gap-1">
              <CheckCircle2 className="h-5 w-5 text-limeaccent-600" />
              No batches awaiting manual QC release.
            </div>
          ) : (
            <div className="space-y-2">
              {pendingInspections.slice(0, 4).map((i) => (
                <button
                  key={i.id}
                  onClick={() => navigate(`/inspection?focus=${i.id}`)}
                  className="w-full p-2.5 rounded-lg border border-graphite-200 dark:border-graphite-800 hover:border-electric-400 text-left transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-graphite-900 dark:text-white">{i.batchRef}</span>
                    <StatusBadge status={i.releaseStatus} />
                  </div>
                  <div className="text-[11px] text-graphite-500 dark:text-graphite-400 mt-1">
                    {i.workOrderRef} • {formatNumber(i.inspectedQty)} pcs inspected
                  </div>
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-graphite-900 dark:text-white flex items-center gap-1.5">
              <Truck className="h-4 w-4 text-electric-600" />
              Dispatch & Billing Snapshot
            </h3>
            <Link to="/dispatch" className="text-xs text-electric-600 dark:text-electric-400 hover:underline">
              Open
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
              <div className="text-[11px] text-graphite-500 dark:text-graphite-400">Invoiced (Demo)</div>
              <div className="text-lg font-bold text-graphite-900 dark:text-white tabular-nums mt-0.5">
                {formatCurrencyCompact(metrics.revenue, db.settings.currencySymbol)}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
              <div className="text-[11px] text-graphite-500 dark:text-graphite-400">Outstanding</div>
              <div className="text-lg font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">
                {formatCurrencyCompact(metrics.outstanding, db.settings.currencySymbol)}
              </div>
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-graphite-100 dark:border-graphite-800 space-y-1.5">
            {scoped.dispatches.slice(0, 3).map((d) => (
              <div key={d.id} className="flex items-center justify-between text-xs">
                <span className="truncate text-graphite-700 dark:text-graphite-300">
                  <strong className="font-mono">{d.invoiceNo}</strong> · {d.customer}
                </span>
                <StatusBadge status={d.status} />
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-graphite-900 dark:text-white flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-graphite-500" />
              Recent Activity
            </h3>
            <Link to="/settings" className="text-xs text-electric-600 dark:text-electric-400 hover:underline">
              Audit Log
            </Link>
          </div>
          <div className="space-y-2.5">
            {recentActivities.map((act) => (
              <div key={act.id} className="text-xs border-l-2 border-electric-500 pl-2.5 py-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-graphite-900 dark:text-white">{act.action}</span>
                  <span className="font-mono text-[10px] text-graphite-400">{act.entityRef}</span>
                </div>
                <div className="text-[11px] text-graphite-500 dark:text-graphite-400 truncate">{act.details}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};
