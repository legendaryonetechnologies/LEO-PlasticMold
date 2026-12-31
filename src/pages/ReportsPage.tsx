import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useAppStore } from '../store/useAppStore';
import { can, ROLES } from '../lib/permissions';
import { calcDispatchTotals, calcYieldPercent, getLotStockKg } from '../lib/calculations';
import { formatCurrency, formatNumber } from '../lib/format';
import { exportToCsv, exportToExcel, exportToPdf } from '../lib/exporters';
import { AccessDenied, Button, Card, PageHeader, inputClass } from '../components/ui/Primitives';

type ReportTab = 'production' | 'utilisation' | 'materials' | 'costing';

export const ReportsPage: React.FC = () => {
  const db = useAppStore((s) => s.db);
  const session = useAppStore((s) => s.session);

  const [tab, setTab] = useState<ReportTab>('production');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  if (!can(session.activeRole, 'reports', 'view')) {
    return <AccessDenied moduleName="Report Centre" roleLabel={ROLES[session.activeRole].label} />;
  }

  const branchOk = (branchId: string) =>
    session.activeBranchId === 'ALL' || branchId === session.activeBranchId;
  const dateOk = (dateStr: string) => {
    if (fromDate && dateStr < fromDate) return false;
    if (toDate && dateStr > toDate) return false;
    return true;
  };

  const sym = db.settings.currencySymbol;

  const prodRows = useMemo(
    () =>
      db.shiftLogs
        .filter((l) => !l.archived && l.status !== 'Voided' && branchOk(l.branchId) && dateOk(l.date))
        .map((l) => ({
          Ref: l.refCode,
          Date: l.date,
          WorkOrder: l.workOrderRef,
          Mould: l.mouldCode,
          Cycles: l.enteredCycleCount,
          ActualPieces: l.actualPieces,
          Rejects: l.rejectQty,
          YieldPct: calcYieldPercent(l.actualPieces, l.rejectQty),
          InputKg: l.inputQtyKg,
          DowntimeMin: l.downtimeMinutes,
        })),
    [db.shiftLogs, session.activeBranchId, fromDate, toDate]
  );

  const utilRows = useMemo(() => {
    const machines = db.machines.filter((m) => branchOk(m.branchId));
    return machines.map((m) => {
      const logs = db.shiftLogs.filter(
        (l) => !l.archived && l.machineId === m.id && dateOk(l.date)
      );
      const orders = db.workOrders.filter((w) => !w.archived && w.machineId === m.id);
      return {
        Machine: m.code,
        Label: m.tonnageLabel,
        Status: m.status,
        Orders: orders.length,
        LoggedShifts: logs.length,
        Cycles: logs.reduce((s, l) => s + l.enteredCycleCount, 0),
        Pieces: logs.reduce((s, l) => s + l.actualPieces, 0),
        DowntimeMin: logs.reduce((s, l) => s + l.downtimeMinutes, 0),
      };
    });
  }, [db.machines, db.shiftLogs, db.workOrders, session.activeBranchId, fromDate, toDate]);

  const materialRows = useMemo(
    () =>
      db.materialLots
        .filter((l) => !l.archived && branchOk(l.branchId) && dateOk(l.receivedDate))
        .map((l) => {
          const stock = getLotStockKg(l);
          return {
            Batch: l.batchNo,
            SKU: l.materialSku,
            GradeLabel: l.gradeLabel,
            ReceivedKg: l.receivedQtyKg,
            IssuedKg: l.issuedQtyKg,
            ReturnedKg: l.returnedQtyKg,
            StockKg: stock,
            Value: Number((stock * l.costPerKg).toFixed(2)),
            Status: l.status,
          };
        }),
    [db.materialLots, session.activeBranchId, fromDate, toDate]
  );

  const costingRows = useMemo(
    () =>
      db.dispatches
        .filter((d) => !d.archived && d.status !== 'Voided' && branchOk(d.branchId) && dateOk(d.invoiceDate))
        .map((d) => {
          const t = calcDispatchTotals(d);
          return {
            Invoice: d.invoiceNo,
            Date: d.invoiceDate,
            Customer: d.customer,
            Units: d.acceptedUnits,
            Taxable: t.taxableAmount,
            Tax: t.taxAmount,
            Total: t.grandTotal,
            Cost: t.totalRecordedCost,
            Margin: t.grossMargin,
            Collected: t.totalCollected,
            Balance: t.balanceDue,
          };
        }),
    [db.dispatches, session.activeBranchId, fromDate, toDate]
  );

  const activeRows =
    tab === 'production'
      ? prodRows
      : tab === 'utilisation'
        ? utilRows
        : tab === 'materials'
          ? materialRows
          : costingRows;

  const activeTitle =
    tab === 'production'
      ? 'Production & Yield Report'
      : tab === 'utilisation'
        ? 'Machine Utilisation Report'
        : tab === 'materials'
          ? 'Polymer Stock Reconciliation'
          : 'Dispatch & Recorded Costing Report';

  const handleExport = (kind: 'csv' | 'xlsx' | 'pdf') => {
    if (!activeRows.length) return;
    const base = `leo-report-${tab}`;
    if (kind === 'csv') exportToCsv(`${base}.csv`, activeRows);
    else if (kind === 'xlsx') exportToExcel(`${base}.xlsx`, tab, activeRows);
    else {
      const headers = Object.keys(activeRows[0]);
      exportToPdf(
        `${base}.pdf`,
        activeTitle,
        `${activeRows.length} rows`,
        headers,
        activeRows.map((r) => headers.map((h) => String((r as Record<string, unknown>)[h] ?? ''))),
        db.settings.companyName
      );
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Report Centre"
        subtitle="Filterable operational, machine utilisation, polymer stock and recorded costing reports. Exports match visible rows."
        badge="Analytics"
        actions={
          <div className="flex items-center gap-1.5 flex-wrap no-print">
            <Button variant="outline" size="sm" onClick={() => handleExport('csv')}>
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => handleExport('xlsx')}>Excel</Button>
            <Button variant="outline" size="sm" onClick={() => handleExport('pdf')}>PDF</Button>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" /> Print
            </Button>
          </div>
        }
      />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              ['production', 'Production & Yield'],
              ['utilisation', 'Machine Utilisation'],
              ['materials', 'Polymer Stock'],
              ['costing', 'Dispatch & Costing'],
            ] as [ReportTab, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors ${
                tab === key
                  ? 'bg-graphite-900 text-limeaccent-400 border-graphite-900 dark:bg-electric-600 dark:text-white dark:border-electric-600'
                  : 'bg-white dark:bg-graphite-900 text-graphite-600 dark:text-graphite-300 border-graphite-200 dark:border-graphite-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className={`${inputClass} w-36 py-1.5 text-xs`} aria-label="From date" />
          <span className="text-xs text-graphite-400">to</span>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className={`${inputClass} w-36 py-1.5 text-xs`} aria-label="To date" />
          {(fromDate || toDate) && (
            <Button variant="ghost" size="sm" onClick={() => { setFromDate(''); setToDate(''); }}>Clear</Button>
          )}
        </div>
      </div>

      {/* Chart */}
      <Card className="p-4">
        <h3 className="text-sm font-semibold text-graphite-900 dark:text-white mb-3">{activeTitle}</h3>
        <div className="h-64">
          {activeRows.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-graphite-500">
              No records match the selected date range and branch filter.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              {tab === 'production' ? (
                <BarChart data={prodRows}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis dataKey="Ref" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="ActualPieces" name="Actual Pieces" fill="#2563EB" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Rejects" name="Rejects" fill="#F43F5E" radius={[4, 4, 0, 0]} />
                </BarChart>
              ) : tab === 'utilisation' ? (
                <BarChart data={utilRows}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis dataKey="Machine" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="Cycles" name="Recorded Cycles" fill="#84CC16" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="DowntimeMin" name="Downtime (min)" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                </BarChart>
              ) : tab === 'materials' ? (
                <BarChart data={materialRows}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis dataKey="Batch" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="StockKg" name="Stock On Hand (kg)" fill="#2563EB" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="IssuedKg" name="Issued (kg)" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                </BarChart>
              ) : (
                <BarChart data={costingRows}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis dataKey="Invoice" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="Total" name={`Invoice Total (${sym})`} fill="#2563EB" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Cost" name={`Recorded Cost (${sym})`} fill="#F43F5E" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Margin" name={`Gross Margin (${sym})`} fill="#84CC16" radius={[4, 4, 0, 0]} />
                </BarChart>
              )}
            </ResponsiveContainer>
          )}
        </div>
      </Card>

      {/* Underlying Rows */}
      <Card className="overflow-hidden">
        <div className="px-4 py-2.5 border-b border-graphite-200 dark:border-graphite-800 flex items-center justify-between text-xs">
          <span className="font-semibold text-graphite-900 dark:text-white">Underlying Data ({activeRows.length} rows)</span>
          <span className="text-graphite-400">Matches CSV / Excel / PDF exports</span>
        </div>
        <div className="overflow-x-auto">
          {activeRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-graphite-500">No rows to display.</div>
          ) : (
            <table className="w-full text-left border-collapse text-xs min-w-[700px]">
              <thead>
                <tr className="bg-graphite-50 dark:bg-graphite-950/70 border-b border-graphite-200 dark:border-graphite-800 text-[10px] uppercase tracking-wider text-graphite-500">
                  {Object.keys(activeRows[0]).map((h) => (
                    <th key={h} className="py-2 px-3 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-graphite-100 dark:divide-graphite-800/70">
                {activeRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-graphite-50 dark:hover:bg-graphite-800/40">
                    {Object.entries(row).map(([k, v]) => (
                      <td key={k} className="py-2 px-3 tabular-nums whitespace-nowrap">
                        {typeof v === 'number'
                          ? ['Total', 'Taxable', 'Tax', 'Cost', 'Margin', 'Collected', 'Balance', 'Value'].includes(k)
                            ? formatCurrency(v, sym)
                            : formatNumber(v, k.includes('Kg') || k.includes('Pct') ? 1 : 0)
                          : String(v)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </div>
  );
};
