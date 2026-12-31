import React, { useMemo, useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Search,
  Download,
  Truck,
  IndianRupee,
  Printer,
  RotateCcw,
  AlertCircle,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { can, ROLES } from '../lib/permissions';
import { dispatchSchema } from '../lib/validation';
import { calcDispatchTotals } from '../lib/calculations';
import { formatCurrency, formatDate, formatNumber, todayIso, daysFromNowIso } from '../lib/format';
import { exportToCsv, exportToExcel, exportToPdf } from '../lib/exporters';
import type { DispatchRecord } from '../types/domain';
import {
  AccessDenied,
  Button,
  Card,
  Drawer,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  StatusBadge,
  inputClass,
} from '../components/ui/Primitives';
import { BrandLogo } from '../components/ui/BrandLogo';

export const DispatchCostingPage: React.FC = () => {
  const db = useAppStore((s) => s.db);
  const session = useAppStore((s) => s.session);
  const createDispatch = useAppStore((s) => s.createDispatch);
  const recordDispatchPayment = useAppStore((s) => s.recordDispatchPayment);
  const voidDispatch = useAppStore((s) => s.voidDispatch);

  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [payOpen, setPayOpen] = useState<DispatchRecord | null>(null);
  const [voidOpen, setVoidOpen] = useState<DispatchRecord | null>(null);
  const [selected, setSelected] = useState<DispatchRecord | null>(null);

  const [form, setForm] = useState({
    inspectionId: '',
    acceptedUnits: '5000',
    ratePerUnit: '4.5',
    invoiceNo: `${db.settings.invoicePrefix}${2604 + db.dispatches.length}`,
    invoiceDate: todayIso(),
    dueDate: daysFromNowIso(15),
    discountAmount: '0',
    taxLabel: db.settings.defaultTaxLabel,
    taxRatePercent: String(db.settings.defaultTaxRatePercent),
    extraCharges: '0',
    materialCost: '10000',
    labourCost: '3500',
    paidAmount: '0',
    depositAmount: '0',
    notes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState('');

  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [voidReason, setVoidReason] = useState('');

  const canView = can(session.activeRole, 'dispatch', 'view');
  const canCreate = can(session.activeRole, 'dispatch', 'create');
  const canEdit = can(session.activeRole, 'dispatch', 'edit') || can(session.activeRole, 'dispatch', 'approve');
  const canExport = can(session.activeRole, 'dispatch', 'export');

  const releasedBatches = useMemo(
    () =>
      db.inspections.filter(
        (i) =>
          !i.archived &&
          ['Released', 'Partially Released'].includes(i.releaseStatus) &&
          i.acceptedQty - i.dispatchedQty > 0
      ),
    [db.inspections]
  );

  useEffect(() => {
    const focus = params.get('focus');
    const isNew = params.get('new');
    const inspId = params.get('insp');
    if (focus) {
      const found = db.dispatches.find((d) => d.id === focus);
      if (found) setSelected(found);
      params.delete('focus');
      setParams(params, { replace: true });
    } else if (isNew && canCreate) {
      const target = releasedBatches.find((b) => b.id === inspId) || releasedBatches[0];
      setForm({
        inspectionId: target?.id || '',
        acceptedUnits: target ? String(Math.max(1, target.acceptedQty - target.dispatchedQty)) : '1000',
        ratePerUnit: '4.5',
        invoiceNo: `${db.settings.invoicePrefix}${2601 + db.dispatches.length + 1}`,
        invoiceDate: todayIso(),
        dueDate: daysFromNowIso(15),
        discountAmount: '0',
        taxLabel: db.settings.defaultTaxLabel,
        taxRatePercent: String(db.settings.defaultTaxRatePercent),
        extraCharges: '0',
        materialCost: '10000',
        labourCost: '3500',
        paidAmount: '0',
        depositAmount: '0',
        notes: '',
      });
      setErrors({});
      setBannerError('');
      setCreateOpen(true);
      params.delete('new');
      params.delete('insp');
      setParams(params, { replace: true });
    }
  }, [params, db.dispatches, releasedBatches, setParams]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.dispatches.filter((d) => {
      if (d.archived) return false;
      if (session.activeBranchId !== 'ALL' && d.branchId !== session.activeBranchId) return false;
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (!q) return true;
      return `${d.invoiceNo} ${d.refCode} ${d.customer} ${d.workOrderRef} ${d.lotRef}`.toLowerCase().includes(q);
    });
  }, [db.dispatches, search, statusFilter, session.activeBranchId]);

  const summary = useMemo(() => {
    const active = filtered.filter((d) => d.status !== 'Voided');
    return active.reduce(
      (acc, d) => {
        const t = calcDispatchTotals(d);
        acc.revenue += t.grandTotal;
        acc.collected += t.totalCollected;
        acc.balance += t.balanceDue;
        acc.margin += t.grossMargin;
        return acc;
      },
      { revenue: 0, collected: 0, balance: 0, margin: 0 }
    );
  }, [filtered]);

  if (!canView) {
    return <AccessDenied moduleName="Dispatch & Costing" roleLabel={ROLES[session.activeRole].label} />;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError('');
    const parsed = dispatchSchema.safeParse({
      ...form,
      acceptedUnits: Number(form.acceptedUnits),
      ratePerUnit: Number(form.ratePerUnit),
      discountAmount: Number(form.discountAmount),
      taxRatePercent: Number(form.taxRatePercent),
      extraCharges: Number(form.extraCharges),
      materialCost: Number(form.materialCost),
      labourCost: Number(form.labourCost),
      paidAmount: Number(form.paidAmount),
      depositAmount: Number(form.depositAmount),
    });
    if (!parsed.success) {
      const map: Record<string, string> = {};
      for (const i of parsed.error.issues) map[String(i.path[0] || 'form')] = i.message;
      setErrors(map);
      return;
    }
    const res = createDispatch(parsed.data);
    if (!res.ok) {
      setBannerError(res.error || 'Could not post dispatch.');
      return;
    }
    setCreateOpen(false);
  };

  const handleExport = (kind: 'csv' | 'xlsx' | 'pdf') => {
    if (!filtered.length) return;
    const rows = filtered.map((d) => {
      const t = calcDispatchTotals(d);
      return {
        Invoice: d.invoiceNo,
        WorkOrder: d.workOrderRef,
        Customer: d.customer,
        Lot: d.lotRef,
        Units: d.acceptedUnits,
        Rate: d.ratePerUnit,
        GrandTotal: t.grandTotal,
        Collected: t.totalCollected,
        Balance: t.balanceDue,
        RecordedCost: t.totalRecordedCost,
        Margin: t.grossMargin,
        Status: d.status,
      };
    });
    if (kind === 'csv') exportToCsv('leo-dispatch-costing.csv', rows);
    else if (kind === 'xlsx') exportToExcel('leo-dispatch-costing.xlsx', 'Dispatches', rows);
    else {
      exportToPdf(
        'leo-dispatch-costing.pdf',
        'Dispatch & Costing Summary (Demo)',
        `${filtered.length} records`,
        ['Invoice', 'Order', 'Customer', 'Units', 'Total', 'Paid', 'Balance', 'Cost', 'Status'],
        filtered.map((d) => {
          const t = calcDispatchTotals(d);
          return [d.invoiceNo, d.workOrderRef, d.customer, d.acceptedUnits, t.grandTotal, t.totalCollected, t.balanceDue, t.totalRecordedCost, d.status];
        }),
        db.settings.companyName
      );
    }
  };

  const sym = db.settings.currencySymbol;
  const selectedRefreshed = selected ? db.dispatches.find((d) => d.id === selected.id) || selected : null;

  // Live preview for create modal
  const prevSubtotal = Number(form.acceptedUnits || 0) * Number(form.ratePerUnit || 0);
  const prevTaxable = Math.max(0, prevSubtotal - Number(form.discountAmount || 0));
  const prevTax = prevTaxable * (Number(form.taxRatePercent || 0) / 100);
  const prevTotal = prevTaxable + prevTax + Number(form.extraCharges || 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Dispatch & Costing"
        subtitle="Partial fulfilment, synthetic demo invoices with configurable GST-style tax labels, payments and recorded margin."
        badge="Module 06"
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
                  const target = releasedBatches[0];
                  setForm({
                    inspectionId: target?.id || '',
                    acceptedUnits: target ? String(Math.max(1, target.acceptedQty - target.dispatchedQty)) : '1000',
                    ratePerUnit: '4.5',
                    invoiceNo: `${db.settings.invoicePrefix}${2601 + db.dispatches.length + 1}`,
                    invoiceDate: todayIso(),
                    dueDate: daysFromNowIso(15),
                    discountAmount: '0',
                    taxLabel: db.settings.defaultTaxLabel,
                    taxRatePercent: String(db.settings.defaultTaxRatePercent),
                    extraCharges: '0',
                    materialCost: '10000',
                    labourCost: '3500',
                    paidAmount: '0',
                    depositAmount: '0',
                    notes: '',
                  });
                  setErrors({});
                  setBannerError('');
                  setCreateOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Post Dispatch
              </Button>
            )}
          </>
        }
      />

      {/* Financial Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-3.5">
          <div className="text-[11px] text-graphite-500">Billed (Demo Total)</div>
          <div className="text-xl font-bold text-graphite-900 dark:text-white tabular-nums mt-0.5">
            {formatCurrency(summary.revenue, sym)}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-graphite-500">Collected + Deposits</div>
          <div className="text-xl font-bold text-limeaccent-700 dark:text-limeaccent-400 tabular-nums mt-0.5">
            {formatCurrency(summary.collected, sym)}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-graphite-500">Outstanding Balance</div>
          <div className="text-xl font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">
            {formatCurrency(summary.balance, sym)}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-graphite-500">Recorded Gross Margin</div>
          <div className="text-xl font-bold text-electric-600 dark:text-electric-400 tabular-nums mt-0.5">
            {formatCurrency(summary.margin, sym)}
          </div>
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-3 flex flex-col md:flex-row md:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-graphite-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by invoice, customer, work order or lot…"
            className={`${inputClass} pl-9`}
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${inputClass} md:w-44`}>
          <option value="ALL">All Statuses</option>
          <option value="Posted">Posted</option>
          <option value="Partially Paid">Partially Paid</option>
          <option value="Paid">Paid</option>
          <option value="Voided">Voided</option>
        </select>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Truck className="h-5 w-5" />}
            title="No dispatches found"
            description="Post a dispatch from any Released or Partially Released inspection batch."
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[980px] text-xs">
              <thead>
                <tr className="bg-graphite-50 dark:bg-graphite-950/70 border-b border-graphite-200 dark:border-graphite-800 text-[11px] uppercase tracking-wider text-graphite-500">
                  <th className="py-2.5 px-4 font-semibold">Invoice / Ref</th>
                  <th className="py-2.5 px-3 font-semibold">Customer / Order</th>
                  <th className="py-2.5 px-3 font-semibold">Lot</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Units × Rate</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Total (Demo)</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Paid / Bal</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Margin</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-graphite-100 dark:divide-graphite-800/70">
                {filtered.map((d) => {
                  const t = calcDispatchTotals(d);
                  return (
                    <tr key={d.id} className="hover:bg-graphite-50 dark:hover:bg-graphite-800/40">
                      <td className="py-2.5 px-4">
                        <button
                          onClick={() => setSelected(d)}
                          className="font-mono font-bold text-electric-600 dark:text-electric-400 hover:underline"
                        >
                          {d.invoiceNo}
                        </button>
                        <div className="text-[10px] text-graphite-400">{formatDate(d.invoiceDate, db.settings.dateFormat)}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-graphite-900 dark:text-white">{d.customer}</div>
                        <div className="font-mono text-[11px] text-graphite-500">{d.workOrderRef}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono">{d.lotRef}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {formatNumber(d.acceptedUnits)} × {sym}{d.ratePerUnit.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-graphite-900 dark:text-white">
                        {formatCurrency(t.grandTotal, sym)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        <div className="text-limeaccent-700 dark:text-limeaccent-400">{formatCurrency(t.totalCollected, sym)}</div>
                        <div className="text-[10px] text-amber-600 dark:text-amber-400">Bal: {formatCurrency(t.balanceDue, sym)}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        <div className={t.grossMargin >= 0 ? 'text-graphite-900 dark:text-white font-medium' : 'text-rose-600'}>
                          {formatCurrency(t.grossMargin, sym)}
                        </div>
                        <div className="text-[10px] text-graphite-400">{t.marginPercent}%</div>
                      </td>
                      <td className="py-2.5 px-3"><StatusBadge status={d.status} /></td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                        <Button variant="ghost" size="sm" onClick={() => setSelected(d)}>Invoice</Button>
                        {canEdit && d.status !== 'Voided' && t.balanceDue > 0.01 && (
                          <Button variant="outline" size="sm" onClick={() => { setPayOpen(d); setPayAmount(String(t.balanceDue)); setPayNote(''); }}>
                            <IndianRupee className="h-3 w-3" /> Pay
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Post Dispatch Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Post Dispatch & Demo Invoice"
        subtitle="Synthetic demo invoice only — not a real tax document or payment gateway."
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleSubmit}>Post Dispatch</Button>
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
          <div className="sm:col-span-2">
            <Field label="Released Inspection Batch" required error={errors.inspectionId}>
              <select
                value={form.inspectionId}
                onChange={(e) => {
                  const found = releasedBatches.find((b) => b.id === e.target.value);
                  setForm({
                    ...form,
                    inspectionId: e.target.value,
                    acceptedUnits: found ? String(found.acceptedQty - found.dispatchedQty) : form.acceptedUnits,
                  });
                }}
                className={inputClass}
              >
                <option value="">Select released batch…</option>
                {releasedBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batchRef} ({b.workOrderRef}) — Remaining: {formatNumber(b.acceptedQty - b.dispatchedQty)} pcs
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Invoice No (Demo)" required error={errors.invoiceNo}>
            <input value={form.invoiceNo} onChange={(e) => setForm({ ...form, invoiceNo: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Units to Dispatch" required error={errors.acceptedUnits}>
            <input type="number" min={1} value={form.acceptedUnits} onChange={(e) => setForm({ ...form, acceptedUnits: e.target.value })} className={inputClass} />
          </Field>
          <Field label={`Rate per Unit (${sym})`} required error={errors.ratePerUnit}>
            <input type="number" step="0.01" min={0} value={form.ratePerUnit} onChange={(e) => setForm({ ...form, ratePerUnit: e.target.value })} className={inputClass} />
          </Field>
          <Field label={`Discount (${sym})`}>
            <input type="number" step="0.01" min={0} value={form.discountAmount} onChange={(e) => setForm({ ...form, discountAmount: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Tax Label (Configurable Demo)">
            <input value={form.taxLabel} onChange={(e) => setForm({ ...form, taxLabel: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Tax Rate % (User-entered)">
            <input type="number" step="0.1" min={0} max={50} value={form.taxRatePercent} onChange={(e) => setForm({ ...form, taxRatePercent: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Material Cost (Recorded)">
            <input type="number" step="0.01" min={0} value={form.materialCost} onChange={(e) => setForm({ ...form, materialCost: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Labour Cost (Recorded)">
            <input type="number" step="0.01" min={0} value={form.labourCost} onChange={(e) => setForm({ ...form, labourCost: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Extra Charges (Freight/Packing)">
            <input type="number" step="0.01" min={0} value={form.extraCharges} onChange={(e) => setForm({ ...form, extraCharges: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Initial Paid Amount">
            <input type="number" step="0.01" min={0} value={form.paidAmount} onChange={(e) => setForm({ ...form, paidAmount: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Invoice Date" required>
            <input type="date" value={form.invoiceDate} onChange={(e) => setForm({ ...form, invoiceDate: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Due Date" required error={errors.dueDate}>
            <input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className={inputClass} />
          </Field>
          <div className="sm:col-span-2 p-3 rounded-lg bg-graphite-50 dark:bg-graphite-800/70 border border-graphite-200 dark:border-graphite-700 text-xs flex flex-wrap justify-between gap-2">
            <span>Subtotal: <strong>{formatCurrency(prevSubtotal, sym)}</strong></span>
            <span>Tax: <strong>{formatCurrency(prevTax, sym)}</strong></span>
            <span className="text-electric-700 dark:text-electric-300 font-bold">
              Estimated Total: {formatCurrency(prevTotal, sym)}
            </span>
          </div>
        </form>
      </Modal>

      {/* Payment Modal */}
      <Modal
        open={Boolean(payOpen)}
        onClose={() => setPayOpen(null)}
        title={payOpen ? `Record Payment — ${payOpen.invoiceNo}` : ''}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" onClick={() => setPayOpen(null)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!payOpen) return;
                const res = recordDispatchPayment(payOpen.id, Number(payAmount), payNote);
                if (res.ok) setPayOpen(null);
              }}
            >
              Save Payment
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label={`Amount (${sym})`} required>
            <input type="number" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Reference Note (Demo)">
            <input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="e.g. Demo NEFT ref" className={inputClass} />
          </Field>
        </div>
      </Modal>

      {/* Void Modal */}
      <Modal
        open={Boolean(voidOpen)}
        onClose={() => setVoidOpen(null)}
        title={voidOpen ? `Void Dispatch — ${voidOpen.invoiceNo}` : ''}
        subtitle="Reverses the invoice and restores the dispatched quantity back to the inspection batch."
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" onClick={() => setVoidOpen(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                if (!voidOpen) return;
                const res = voidDispatch(voidOpen.id, voidReason || 'Manual reversal');
                if (res.ok) {
                  setVoidOpen(null);
                  setSelected(null);
                }
              }}
            >
              Confirm Void
            </Button>
          </>
        }
      >
        <Field label="Reason for reversal" required>
          <textarea rows={2} value={voidReason} onChange={(e) => setVoidReason(e.target.value)} className={inputClass} />
        </Field>
      </Modal>

      {/* Printable Demo Invoice Drawer */}
      <Drawer
        open={Boolean(selectedRefreshed)}
        onClose={() => setSelected(null)}
        title={selectedRefreshed ? `Demo Invoice — ${selectedRefreshed.invoiceNo}` : ''}
        subtitle="Synthetic demonstration document — not a legal tax invoice"
      >
        {selectedRefreshed && (() => {
          const t = calcDispatchTotals(selectedRefreshed);
          return (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 no-print">
                <StatusBadge status={selectedRefreshed.status} />
                <div className="flex items-center gap-1.5">
                  <Button variant="outline" size="sm" onClick={() => window.print()}>
                    <Printer className="h-3.5 w-3.5" /> Print
                  </Button>
                  {canEdit && selectedRefreshed.status !== 'Voided' && (
                    <Button variant="danger" size="sm" onClick={() => { setVoidOpen(selectedRefreshed); setVoidReason(''); }}>
                      <RotateCcw className="h-3.5 w-3.5" /> Void
                    </Button>
                  )}
                </div>
              </div>

              <div className="p-4 rounded-xl border border-graphite-200 dark:border-graphite-700 bg-white dark:bg-graphite-950 space-y-4 print-surface">
                <div className="flex items-start justify-between gap-3 border-b border-graphite-200 dark:border-graphite-800 pb-3">
                  <div>
                    <BrandLogo invertText={false} />
                    <div className="text-[11px] text-graphite-500 mt-1">{db.settings.companyName}</div>
                    <div className="text-[10px] text-graphite-400">{db.settings.address}</div>
                    <div className="text-[10px] text-graphite-400 font-mono">GSTIN: {db.settings.gstinPlaceholder}</div>
                  </div>
                  <div className="text-right text-xs">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-rose-600">DEMO DOCUMENT</div>
                    <div className="font-mono font-bold text-sm mt-0.5">{selectedRefreshed.invoiceNo}</div>
                    <div className="text-graphite-500">{formatDate(selectedRefreshed.invoiceDate, db.settings.dateFormat)}</div>
                  </div>
                </div>

                <div className="text-xs grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-graphite-400 text-[10px] uppercase">Bill To</div>
                    <div className="font-semibold text-graphite-900 dark:text-white">{selectedRefreshed.customer}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-graphite-400 text-[10px] uppercase">Work Order / Lot</div>
                    <div className="font-mono">{selectedRefreshed.workOrderRef} / {selectedRefreshed.lotRef}</div>
                  </div>
                </div>

                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-y border-graphite-200 dark:border-graphite-800 text-[10px] uppercase text-graphite-500">
                      <th className="py-1.5 text-left">Description</th>
                      <th className="py-1.5 text-right">Qty</th>
                      <th className="py-1.5 text-right">Rate</th>
                      <th className="py-1.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedRefreshed.lineItems.map((li) => (
                      <tr key={li.id} className="border-b border-graphite-100 dark:border-graphite-800">
                        <td className="py-2">{li.description}</td>
                        <td className="py-2 text-right tabular-nums">{formatNumber(li.qty)}</td>
                        <td className="py-2 text-right tabular-nums">{formatCurrency(li.rate, sym)}</td>
                        <td className="py-2 text-right tabular-nums font-medium">{formatCurrency(li.amount, sym)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="text-xs space-y-1 ml-auto max-w-xs">
                  <div className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">{formatCurrency(t.subtotal, sym)}</span></div>
                  <div className="flex justify-between text-graphite-500"><span>Discount</span><span className="tabular-nums">-{formatCurrency(t.discount, sym)}</span></div>
                  <div className="flex justify-between text-graphite-500">
                    <span>{selectedRefreshed.taxLabel} ({selectedRefreshed.taxRatePercent}%)</span>
                    <span className="tabular-nums">{formatCurrency(t.taxAmount, sym)}</span>
                  </div>
                  <div className="flex justify-between text-graphite-500"><span>Extra Charges</span><span className="tabular-nums">{formatCurrency(t.extraCharges, sym)}</span></div>
                  <div className="flex justify-between font-bold text-sm border-t border-graphite-200 dark:border-graphite-700 pt-1.5">
                    <span>Grand Total</span>
                    <span className="tabular-nums">{formatCurrency(t.grandTotal, sym)}</span>
                  </div>
                  <div className="flex justify-between text-limeaccent-700 dark:text-limeaccent-400">
                    <span>Paid + Deposit</span><span className="tabular-nums">{formatCurrency(t.totalCollected, sym)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-amber-600 dark:text-amber-400">
                    <span>Balance Due</span><span className="tabular-nums">{formatCurrency(t.balanceDue, sym)}</span>
                  </div>
                </div>

                <div className="text-[10px] text-graphite-400 pt-2 border-t border-graphite-200 dark:border-graphite-800">
                  Recorded Costing: Material {formatCurrency(selectedRefreshed.materialCost, sym)} + Labour {formatCurrency(selectedRefreshed.labourCost, sym)} = {formatCurrency(t.totalRecordedCost, sym)} • Margin {formatCurrency(t.grossMargin, sym)} ({t.marginPercent}%).
                  Powered by Legendary One.
                </div>
              </div>
            </div>
          );
        })()}
      </Drawer>
    </div>
  );
};
