import React, { useMemo, useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Plus,
  Search,
  Download,
  ShieldCheck,
  CheckCircle2,
  PauseCircle,
  XCircle,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { can, ROLES } from '../lib/permissions';
import { inspectionSchema } from '../lib/validation';
import { formatDate, formatNumber, todayIso } from '../lib/format';
import { exportToCsv, exportToExcel, exportToPdf } from '../lib/exporters';
import type { InspectionRecord, ReleaseStatus } from '../types/domain';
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

const STATUSES: ReleaseStatus[] = [
  'Pending Review',
  'Hold',
  'Rework Logged',
  'Partially Released',
  'Released',
  'Rejected',
];

export const InspectionReleasePage: React.FC = () => {
  const db = useAppStore((s) => s.db);
  const session = useAppStore((s) => s.session);
  const createInspection = useAppStore((s) => s.createInspection);
  const updateInspection = useAppStore((s) => s.updateInspection);
  const setInspectionStatus = useAppStore((s) => s.setInspectionStatus);

  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InspectionRecord | null>(null);
  const [selected, setSelected] = useState<InspectionRecord | null>(null);

  const [form, setForm] = useState({
    workOrderId: '',
    batchRef: '',
    inspectedQty: '10000',
    acceptedQty: '9800',
    rejectedQty: '200',
    packedQty: '9800',
    reviewer: session.activeUserName,
    inspectionNote: '',
    correctionRecord: '',
    inspectionDate: todayIso(),
    releaseStatus: 'Pending Review' as ReleaseStatus,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState('');

  const canView = can(session.activeRole, 'inspection', 'view');
  const canCreate = can(session.activeRole, 'inspection', 'create');
  const canApprove = can(session.activeRole, 'inspection', 'approve') || can(session.activeRole, 'inspection', 'edit');
  const canExport = can(session.activeRole, 'inspection', 'export');

  useEffect(() => {
    const focus = params.get('focus');
    if (focus) {
      const found = db.inspections.find((i) => i.id === focus);
      if (found) setSelected(found);
      params.delete('focus');
      setParams(params, { replace: true });
    }
  }, [params, db.inspections, setParams]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.inspections.filter((i) => {
      if (i.archived) return false;
      if (session.activeBranchId !== 'ALL' && i.branchId !== session.activeBranchId) return false;
      if (statusFilter !== 'ALL' && i.releaseStatus !== statusFilter) return false;
      if (!q) return true;
      return `${i.refCode} ${i.batchRef} ${i.workOrderRef} ${i.sku} ${i.reviewer}`.toLowerCase().includes(q);
    });
  }, [db.inspections, search, statusFilter, session.activeBranchId]);

  if (!canView) {
    return <AccessDenied moduleName="Inspection & Stock Release" roleLabel={ROLES[session.activeRole].label} />;
  }

  const openCreate = () => {
    const wo = db.workOrders.find((w) => !w.archived && w.status !== 'Cancelled');
    setEditing(null);
    setForm({
      workOrderId: wo?.id || '',
      batchRef: `BAT-${Math.floor(100 + Math.random() * 899)}`,
      inspectedQty: '10000',
      acceptedQty: '9800',
      rejectedQty: '200',
      packedQty: '9800',
      reviewer: session.activeUserName,
      inspectionNote: '',
      correctionRecord: '',
      inspectionDate: todayIso(),
      releaseStatus: 'Pending Review',
    });
    setErrors({});
    setBannerError('');
    setModalOpen(true);
  };

  const openEdit = (rec: InspectionRecord) => {
    setEditing(rec);
    setForm({
      workOrderId: rec.workOrderId,
      batchRef: rec.batchRef,
      inspectedQty: String(rec.inspectedQty),
      acceptedQty: String(rec.acceptedQty),
      rejectedQty: String(rec.rejectedQty),
      packedQty: String(rec.packedQty),
      reviewer: rec.reviewer,
      inspectionNote: rec.inspectionNote,
      correctionRecord: rec.correctionRecord,
      inspectionDate: rec.inspectionDate,
      releaseStatus: rec.releaseStatus,
    });
    setErrors({});
    setBannerError('');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError('');
    const parsed = inspectionSchema.safeParse({
      ...form,
      inspectedQty: Number(form.inspectedQty),
      acceptedQty: Number(form.acceptedQty),
      rejectedQty: Number(form.rejectedQty),
      packedQty: Number(form.packedQty),
    });
    if (!parsed.success) {
      const map: Record<string, string> = {};
      for (const i of parsed.error.issues) map[String(i.path[0] || 'form')] = i.message;
      setErrors(map);
      return;
    }

    if (editing) {
      const res = updateInspection(editing.id, parsed.data);
      if (!res.ok) {
        setBannerError(res.error || 'Could not update inspection.');
        return;
      }
      if (selected?.id === editing.id && res.data) setSelected(res.data);
    } else {
      const res = createInspection(parsed.data);
      if (!res.ok) {
        setBannerError(res.error || 'Could not save inspection.');
        return;
      }
    }
    setModalOpen(false);
  };

  const handleExport = (kind: 'csv' | 'xlsx' | 'pdf') => {
    if (!filtered.length) return;
    const rows = filtered.map((i) => ({
      Ref: i.refCode,
      Batch: i.batchRef,
      WorkOrder: i.workOrderRef,
      SKU: i.sku,
      Inspected: i.inspectedQty,
      Accepted: i.acceptedQty,
      Rejected: i.rejectedQty,
      Packed: i.packedQty,
      Dispatched: i.dispatchedQty,
      Reviewer: i.reviewer,
      Status: i.releaseStatus,
      Date: i.inspectionDate,
    }));
    if (kind === 'csv') exportToCsv('leo-inspection-release.csv', rows);
    else if (kind === 'xlsx') exportToExcel('leo-inspection-release.xlsx', 'Inspections', rows);
    else {
      exportToPdf(
        'leo-inspection-release.pdf',
        'Inspection & Stock Release',
        `${filtered.length} batches`,
        ['Ref', 'Batch', 'WO', 'Inspected', 'Accepted', 'Rejected', 'Packed', 'Disp.', 'Reviewer', 'Status'],
        filtered.map((i) => [
          i.refCode,
          i.batchRef,
          i.workOrderRef,
          i.inspectedQty,
          i.acceptedQty,
          i.rejectedQty,
          i.packedQty,
          i.dispatchedQty,
          i.reviewer,
          i.releaseStatus,
        ]),
        db.settings.companyName
      );
    }
  };

  const selectedRefreshed = selected ? db.inspections.find((i) => i.id === selected.id) || selected : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Inspection & Stock Release"
        subtitle="Manual QA review queue and packing reconciliation. Records administrative decisions only — no product conformity claims."
        badge="Module 05"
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
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" /> Log Inspection
              </Button>
            )}
          </>
        }
      />

      {/* Queue Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {['ALL', ...STATUSES].map((s) => {
          const count =
            s === 'ALL'
              ? db.inspections.filter((i) => !i.archived && (session.activeBranchId === 'ALL' || i.branchId === session.activeBranchId)).length
              : db.inspections.filter((i) => !i.archived && i.releaseStatus === s && (session.activeBranchId === 'ALL' || i.branchId === session.activeBranchId)).length;
          return (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors border ${
                statusFilter === s
                  ? 'bg-graphite-900 text-limeaccent-400 border-graphite-900 dark:bg-electric-600 dark:text-white dark:border-electric-600'
                  : 'bg-white dark:bg-graphite-900 text-graphite-600 dark:text-graphite-300 border-graphite-200 dark:border-graphite-800 hover:bg-graphite-100 dark:hover:bg-graphite-800'
              }`}
            >
              {s === 'ALL' ? 'All Batches' : s} ({count})
            </button>
          );
        })}
      </div>

      <Card className="p-3">
        <div className="relative">
          <Search className="h-4 w-4 text-graphite-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by batch, ref code, work order, SKU or reviewer…"
            className={`${inputClass} pl-9`}
          />
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ShieldCheck className="h-5 w-5" />}
            title="No inspection batches found"
            description="Log a batch inspection or switch queue filter tabs."
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[940px] text-xs">
              <thead>
                <tr className="bg-graphite-50 dark:bg-graphite-950/70 border-b border-graphite-200 dark:border-graphite-800 text-[11px] uppercase tracking-wider text-graphite-500">
                  <th className="py-2.5 px-4 font-semibold">Batch / Ref</th>
                  <th className="py-2.5 px-3 font-semibold">Work Order / SKU</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Accepted / Rejected</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Packed / Disp.</th>
                  <th className="py-2.5 px-3 font-semibold">Reviewer</th>
                  <th className="py-2.5 px-3 font-semibold">Note</th>
                  <th className="py-2.5 px-3 font-semibold">Release Status</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-graphite-100 dark:divide-graphite-800/70">
                {filtered.map((i) => (
                  <tr key={i.id} className="hover:bg-graphite-50 dark:hover:bg-graphite-800/40">
                    <td className="py-2.5 px-4">
                      <button
                        onClick={() => setSelected(i)}
                        className="font-mono font-bold text-electric-600 dark:text-electric-400 hover:underline"
                      >
                        {i.batchRef}
                      </button>
                      <div className="font-mono text-[10px] text-graphite-400">{i.refCode}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-mono font-medium">{i.workOrderRef}</div>
                      <div className="text-[11px] text-graphite-500">{i.sku}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      <span className="text-limeaccent-700 dark:text-limeaccent-400 font-semibold">{formatNumber(i.acceptedQty)}</span>
                      <span className="text-graphite-400"> / </span>
                      <span className="text-rose-600 dark:text-rose-400 font-semibold">{formatNumber(i.rejectedQty)}</span>
                      <div className="text-[10px] text-graphite-400">of {formatNumber(i.inspectedQty)}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      <span className="font-medium">{formatNumber(i.packedQty)}</span>
                      <span className="text-graphite-400"> / </span>
                      <span>{formatNumber(i.dispatchedQty)}</span>
                    </td>
                    <td className="py-2.5 px-3">{i.reviewer}</td>
                    <td className="py-2.5 px-3 max-w-[200px] truncate text-graphite-600 dark:text-graphite-300">
                      {i.inspectionNote}
                    </td>
                    <td className="py-2.5 px-3"><StatusBadge status={i.releaseStatus} /></td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                      <Button variant="ghost" size="sm" onClick={() => setSelected(i)}>Review</Button>
                      {canApprove && <Button variant="ghost" size="sm" onClick={() => openEdit(i)}>Edit</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Inspection ${editing.batchRef}` : 'Log Batch Inspection'}
        subtitle="Enforces Accepted + Rejected ≤ Inspected and Packed ≤ Accepted."
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleSubmit}>Save Inspection</Button>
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
            <select value={form.workOrderId} onChange={(e) => setForm({ ...form, workOrderId: e.target.value })} className={inputClass} disabled={Boolean(editing)}>
              <option value="">Select work order…</option>
              {db.workOrders.filter((w) => !w.archived).map((w) => (
                <option key={w.id} value={w.id}>{w.workOrderNo} — {w.sku}</option>
              ))}
            </select>
          </Field>
          <Field label="Batch Reference" required error={errors.batchRef}>
            <input value={form.batchRef} onChange={(e) => setForm({ ...form, batchRef: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Inspected Qty" required error={errors.inspectedQty}>
            <input type="number" min={1} value={form.inspectedQty} onChange={(e) => setForm({ ...form, inspectedQty: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Accepted Qty" required error={errors.acceptedQty}>
            <input type="number" min={0} value={form.acceptedQty} onChange={(e) => setForm({ ...form, acceptedQty: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Rejected Qty" required error={errors.rejectedQty}>
            <input type="number" min={0} value={form.rejectedQty} onChange={(e) => setForm({ ...form, rejectedQty: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Packed Qty" required error={errors.packedQty}>
            <input type="number" min={0} value={form.packedQty} onChange={(e) => setForm({ ...form, packedQty: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Reviewer" required error={errors.reviewer}>
            <input value={form.reviewer} onChange={(e) => setForm({ ...form, reviewer: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Inspection Date" required>
            <input type="date" value={form.inspectionDate} onChange={(e) => setForm({ ...form, inspectionDate: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Release Status">
            <select value={form.releaseStatus} onChange={(e) => setForm({ ...form, releaseStatus: e.target.value as ReleaseStatus })} className={inputClass}>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Correction / Rework Record">
            <input value={form.correctionRecord} onChange={(e) => setForm({ ...form, correctionRecord: e.target.value })} placeholder="e.g. Scrap bin or rework ID" className={inputClass} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Inspection Note" required error={errors.inspectionNote}>
              <textarea rows={2} value={form.inspectionNote} onChange={(e) => setForm({ ...form, inspectionNote: e.target.value })} className={inputClass} />
            </Field>
          </div>
        </form>
      </Modal>

      {/* Review Drawer */}
      <Drawer
        open={Boolean(selectedRefreshed)}
        onClose={() => setSelected(null)}
        title={selectedRefreshed ? `QA Review — ${selectedRefreshed.batchRef}` : ''}
        subtitle={selectedRefreshed ? `${selectedRefreshed.refCode} • ${selectedRefreshed.workOrderRef}` : ''}
      >
        {selectedRefreshed && (
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <StatusBadge status={selectedRefreshed.releaseStatus} />
              <span className="text-xs text-graphite-500">{formatDate(selectedRefreshed.inspectionDate, db.settings.dateFormat)}</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                <div className="text-graphite-500">Accepted Qty</div>
                <div className="text-lg font-bold text-limeaccent-700 dark:text-limeaccent-400 tabular-nums">{formatNumber(selectedRefreshed.acceptedQty)}</div>
              </div>
              <div className="p-3 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                <div className="text-graphite-500">Rejected Qty</div>
                <div className="text-lg font-bold text-rose-600 dark:text-rose-400 tabular-nums">{formatNumber(selectedRefreshed.rejectedQty)}</div>
              </div>
              <div className="p-3 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                <div className="text-graphite-500">Remaining for Dispatch</div>
                <div className="text-lg font-bold text-electric-600 dark:text-electric-400 tabular-nums">
                  {formatNumber(Math.max(0, selectedRefreshed.acceptedQty - selectedRefreshed.dispatchedQty))}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                <div className="text-graphite-500">Already Dispatched</div>
                <div className="text-lg font-bold text-graphite-900 dark:text-white tabular-nums">{formatNumber(selectedRefreshed.dispatchedQty)}</div>
              </div>
            </div>

            <div className="p-3 rounded-lg border border-graphite-200 dark:border-graphite-800 text-xs space-y-1.5">
              <div><strong>Reviewer:</strong> {selectedRefreshed.reviewer}</div>
              <div><strong>Note:</strong> {selectedRefreshed.inspectionNote}</div>
              <div><strong>Correction Record:</strong> {selectedRefreshed.correctionRecord || '—'}</div>
            </div>

            {canApprove && (
              <div className="flex flex-wrap gap-2">
                <Button variant="lime" size="sm" onClick={() => setInspectionStatus(selectedRefreshed.id, 'Released', 'Manual release approved')}>
                  <CheckCircle2 className="h-3.5 w-3.5" /> Release Stock
                </Button>
                <Button variant="outline" size="sm" onClick={() => setInspectionStatus(selectedRefreshed.id, 'Hold', 'Placed on manual hold')}>
                  <PauseCircle className="h-3.5 w-3.5" /> Hold
                </Button>
                <Button variant="outline" size="sm" onClick={() => setInspectionStatus(selectedRefreshed.id, 'Rejected', 'Batch rejected')}>
                  <XCircle className="h-3.5 w-3.5" /> Reject
                </Button>
                {['Released', 'Partially Released'].includes(selectedRefreshed.releaseStatus) && (
                  <Button variant="primary" size="sm" onClick={() => navigate(`/dispatch?new=1&insp=${selectedRefreshed.id}`)}>
                    Dispatch Batch <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
};
