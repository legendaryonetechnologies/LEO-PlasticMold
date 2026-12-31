import React, { useMemo, useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Plus,
  Search,
  Download,
  CalendarClock,
  LayoutGrid,
  Table2,
  Edit3,
  Archive,
  RotateCcw,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { can, ROLES } from '../lib/permissions';
import { workOrderSchema } from '../lib/validation';
import { formatDate, formatNumber, todayIso, daysFromNowIso } from '../lib/format';
import { exportToCsv, exportToExcel, exportToPdf } from '../lib/exporters';
import type { ShiftLabel, WorkOrder, WorkOrderStatus } from '../types/domain';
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

const SHIFTS: ShiftLabel[] = [
  'Shift A (06:00–14:00)',
  'Shift B (14:00–22:00)',
  'Shift C (22:00–06:00)',
];

const WO_STATUSES: WorkOrderStatus[] = [
  'Draft',
  'Scheduled',
  'Material Reserved',
  'In Production',
  'Pending Inspection',
  'Completed',
  'On Hold',
  'Cancelled',
];

export const OrdersSchedulePage: React.FC = () => {
  const db = useAppStore((s) => s.db);
  const session = useAppStore((s) => s.session);
  const createWorkOrder = useAppStore((s) => s.createWorkOrder);
  const updateWorkOrder = useAppStore((s) => s.updateWorkOrder);
  const setWorkOrderStatus = useAppStore((s) => s.setWorkOrderStatus);
  const archiveWorkOrder = useAppStore((s) => s.archiveWorkOrder);
  const addToast = useAppStore((s) => s.addToast);

  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [viewMode, setViewMode] = useState<'table' | 'board'>('table');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WorkOrder | null>(null);
  const [selected, setSelected] = useState<WorkOrder | null>(null);

  const [form, setForm] = useState({
    branchId: session.activeBranchId === 'ALL' ? db.branches[0]?.id || 'BR-CHN' : session.activeBranchId,
    customer: db.settings.customers[0] || '',
    workOrderNo: `${db.settings.workOrderPrefix}${Math.floor(110 + Math.random() * 800)}`,
    mouldRecordId: '',
    targetQty: '10000',
    unit: 'pcs',
    machineId: '',
    shift: SHIFTS[0] as ShiftLabel,
    startDate: todayIso(),
    endDate: daysFromNowIso(2),
    priority: 'Standard' as WorkOrder['priority'],
    status: 'Scheduled' as WorkOrderStatus,
    notes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formBannerError, setFormBannerError] = useState<string>('');

  const canView = can(session.activeRole, 'orders', 'view');
  const canCreate = can(session.activeRole, 'orders', 'create');
  const canEdit = can(session.activeRole, 'orders', 'edit');
  const canArchive = can(session.activeRole, 'orders', 'archive');
  const canExport = can(session.activeRole, 'orders', 'export');

  useEffect(() => {
    const focus = params.get('focus');
    const isNew = params.get('new');
    const presetMachine = params.get('machine');
    if (focus) {
      const found = db.workOrders.find((w) => w.id === focus);
      if (found) setSelected(found);
      params.delete('focus');
      setParams(params, { replace: true });
    } else if (isNew && canCreate) {
      openCreate(presetMachine || undefined);
      params.delete('new');
      params.delete('machine');
      setParams(params, { replace: true });
    }
  }, [params, db.workOrders, setParams]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.workOrders.filter((w) => {
      if (!showArchived && w.archived) return false;
      if (showArchived && !w.archived) return false;
      if (session.activeBranchId !== 'ALL' && w.branchId !== session.activeBranchId) return false;
      if (statusFilter !== 'ALL' && w.status !== statusFilter) return false;
      if (!q) return true;
      const mch = db.machines.find((m) => m.id === w.machineId);
      return `${w.workOrderNo} ${w.customer} ${w.sku} ${w.mouldCode} ${mch?.code || ''}`.toLowerCase().includes(q);
    });
  }, [db.workOrders, db.machines, search, statusFilter, showArchived, session.activeBranchId]);

  if (!canView) {
    return <AccessDenied moduleName="Orders & Machine Schedule" roleLabel={ROLES[session.activeRole].label} />;
  }

  const openCreate = (presetMachineId?: string) => {
    const branchId = session.activeBranchId === 'ALL' ? db.branches[0]?.id || 'BR-CHN' : session.activeBranchId;
    const availMould = db.moulds.find((m) => !m.archived && (m.status === 'Available' || m.status === 'In Use'));
    const availMachine =
      (presetMachineId && db.machines.find((m) => m.id === presetMachineId)) ||
      db.machines.find((m) => m.status === 'Active' || m.status === 'Idle');
    setEditing(null);
    setForm({
      branchId: availMachine?.branchId || branchId,
      customer: db.settings.customers[0] || '',
      workOrderNo: `${db.settings.workOrderPrefix}${db.workOrders.length + 109}`,
      mouldRecordId: availMould?.id || '',
      targetQty: '10000',
      unit: 'pcs',
      machineId: availMachine?.id || '',
      shift: SHIFTS[0],
      startDate: todayIso(),
      endDate: daysFromNowIso(2),
      priority: 'Standard',
      status: 'Scheduled',
      notes: '',
    });
    setErrors({});
    setFormBannerError('');
    setModalOpen(true);
  };

  const openEdit = (wo: WorkOrder) => {
    setEditing(wo);
    setForm({
      branchId: wo.branchId,
      customer: wo.customer,
      workOrderNo: wo.workOrderNo,
      mouldRecordId: wo.mouldRecordId,
      targetQty: String(wo.targetQty),
      unit: wo.unit,
      machineId: wo.machineId,
      shift: wo.shift,
      startDate: wo.startDate,
      endDate: wo.endDate,
      priority: wo.priority,
      status: wo.status,
      notes: wo.notes,
    });
    setErrors({});
    setFormBannerError('');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormBannerError('');
    const parsed = workOrderSchema.safeParse({
      ...form,
      targetQty: Number(form.targetQty),
    });
    if (!parsed.success) {
      const map: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        map[String(issue.path[0] || 'form')] = issue.message;
      }
      setErrors(map);
      return;
    }

    if (editing) {
      const res = updateWorkOrder(editing.id, { ...parsed.data, branchId: form.branchId });
      if (!res.ok) {
        setFormBannerError(res.error || 'Could not update work order.');
        return;
      }
      if (selected?.id === editing.id && res.data) setSelected(res.data);
    } else {
      const res = createWorkOrder({ ...parsed.data, branchId: form.branchId });
      if (!res.ok) {
        setFormBannerError(res.error || 'Could not schedule work order.');
        return;
      }
    }
    setModalOpen(false);
  };

  const handleExport = (kind: 'csv' | 'xlsx' | 'pdf') => {
    if (!filtered.length) {
      addToast({ type: 'warning', title: 'No orders to export' });
      return;
    }
    const rows = filtered.map((w) => ({
      WorkOrder: w.workOrderNo,
      Customer: w.customer,
      SKU: w.sku,
      TargetQty: w.targetQty,
      Unit: w.unit,
      Mould: w.mouldCode,
      Machine: db.machines.find((m) => m.id === w.machineId)?.code || w.machineId,
      Shift: w.shift,
      StartDate: w.startDate,
      EndDate: w.endDate,
      Status: w.status,
    }));
    if (kind === 'csv') exportToCsv('leo-work-orders.csv', rows);
    else if (kind === 'xlsx') exportToExcel('leo-work-orders.xlsx', 'Orders', rows);
    else {
      exportToPdf(
        'leo-work-orders.pdf',
        'Orders & Machine Schedule',
        `${filtered.length} work orders`,
        ['Work Order', 'Customer', 'SKU', 'Target', 'Mould', 'Machine', 'Shift', 'Window', 'Status'],
        filtered.map((w) => [
          w.workOrderNo,
          w.customer,
          w.sku,
          `${w.targetQty} ${w.unit}`,
          w.mouldCode,
          db.machines.find((m) => m.id === w.machineId)?.code || w.machineId,
          w.shift.slice(0, 7),
          `${w.startDate}→${w.endDate}`,
          w.status,
        ]),
        db.settings.companyName
      );
    }
  };

  const selectedRefreshed = selected ? db.workOrders.find((w) => w.id === selected.id) || selected : null;
  const linkedLogs = selectedRefreshed ? db.shiftLogs.filter((l) => l.workOrderId === selectedRefreshed.id && !l.archived) : [];
  const linkedInsp = selectedRefreshed ? db.inspections.filter((i) => i.workOrderId === selectedRefreshed.id && !i.archived) : [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Orders & Machine Schedule"
        subtitle="Prevent duplicate machine/mould shift assignments, respect maintenance holds, and manage job stages."
        badge="Module 02"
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
              <Button variant="primary" size="sm" onClick={() => openCreate()}>
                <Plus className="h-3.5 w-3.5" /> New Work Order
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
            placeholder="Search by work order, customer, SKU, mould or machine…"
            className={`${inputClass} pl-9`}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`${inputClass} md:w-48`}
        >
          <option value="ALL">All Statuses</option>
          {WO_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-xs text-graphite-600 dark:text-graphite-300 px-2 cursor-pointer whitespace-nowrap">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="rounded border-graphite-300"
          />
          Archived
        </label>
        <div className="flex items-center rounded-lg border border-graphite-300 dark:border-graphite-700 p-0.5 self-start md:self-auto">
          <button
            onClick={() => setViewMode('table')}
            className={`p-1.5 rounded ${viewMode === 'table' ? 'bg-graphite-900 text-limeaccent-400 dark:bg-electric-600 dark:text-white' : 'text-graphite-500'}`}
            title="Table view"
          >
            <Table2 className="h-4 w-4" />
          </button>
          <button
            onClick={() => setViewMode('board')}
            className={`p-1.5 rounded ${viewMode === 'board' ? 'bg-graphite-900 text-limeaccent-400 dark:bg-electric-600 dark:text-white' : 'text-graphite-500'}`}
            title="Stage Kanban view"
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarClock className="h-5 w-5" />}
            title="No work orders found"
            description="Adjust filters or schedule a new injection moulding work order."
            action={canCreate ? <Button variant="primary" size="sm" onClick={() => openCreate()}>New Work Order</Button> : undefined}
          />
        </Card>
      ) : viewMode === 'board' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {(['Scheduled', 'Material Reserved', 'In Production', 'Pending Inspection'] as WorkOrderStatus[]).map((stage) => {
            const items = filtered.filter((w) => w.status === stage);
            return (
              <Card key={stage} className="p-3 bg-graphite-50/70 dark:bg-graphite-900/60">
                <div className="flex items-center justify-between mb-2.5 px-1">
                  <span className="text-xs font-semibold text-graphite-800 dark:text-graphite-200">{stage}</span>
                  <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-graphite-200 dark:bg-graphite-800 text-graphite-700 dark:text-graphite-300">
                    {items.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {items.length === 0 ? (
                    <div className="text-[11px] text-graphite-400 text-center py-6 border border-dashed border-graphite-200 dark:border-graphite-700 rounded-lg">
                      No jobs in stage
                    </div>
                  ) : (
                    items.map((w) => {
                      const mch = db.machines.find((m) => m.id === w.machineId);
                      return (
                        <button
                          key={w.id}
                          onClick={() => setSelected(w)}
                          className="w-full text-left p-3 rounded-lg bg-white dark:bg-graphite-950 border border-graphite-200 dark:border-graphite-800 hover:border-electric-400 shadow-sm transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold text-electric-600 dark:text-electric-400">
                              {w.workOrderNo}
                            </span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-graphite-900 text-limeaccent-400">
                              {mch?.code || w.machineId}
                            </span>
                          </div>
                          <div className="text-xs font-medium text-graphite-900 dark:text-white mt-1 truncate">
                            {w.customer}
                          </div>
                          <div className="text-[11px] text-graphite-500 mt-0.5 tabular-nums">
                            {w.sku} • {formatNumber(w.targetQty)} {w.unit}
                          </div>
                          <div className="text-[10px] text-graphite-400 mt-1.5 flex items-center justify-between">
                            <span>{w.mouldCode}</span>
                            <span>{formatDate(w.startDate, db.settings.dateFormat).slice(0, 6)}</span>
                          </div>
                        </button>
                      );
                    })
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
                  <th className="py-2.5 px-4 font-semibold">Work Order</th>
                  <th className="py-2.5 px-3 font-semibold">Customer</th>
                  <th className="py-2.5 px-3 font-semibold">SKU</th>
                  <th className="py-2.5 px-3 font-semibold">Target Qty</th>
                  <th className="py-2.5 px-3 font-semibold">Mould / Machine</th>
                  <th className="py-2.5 px-3 font-semibold">Shift & Dates</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-graphite-100 dark:divide-graphite-800/70">
                {filtered.map((w) => {
                  const mch = db.machines.find((m) => m.id === w.machineId);
                  return (
                    <tr key={w.id} className="hover:bg-graphite-50 dark:hover:bg-graphite-800/40">
                      <td className="py-2.5 px-4">
                        <button
                          onClick={() => setSelected(w)}
                          className="font-mono font-bold text-electric-600 dark:text-electric-400 hover:underline"
                        >
                          {w.workOrderNo}
                        </button>
                        <div className="text-[10px] text-graphite-400">{w.priority}</div>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-graphite-900 dark:text-white">{w.customer}</td>
                      <td className="py-2.5 px-3 font-mono">{w.sku}</td>
                      <td className="py-2.5 px-3 tabular-nums font-medium">{formatNumber(w.targetQty)} {w.unit}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-mono font-semibold">{w.mouldCode}</div>
                        <div className="text-[11px] text-graphite-500">{mch?.code || w.machineId}</div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-medium">{w.shift.slice(0, 7)}</div>
                        <div className="text-[11px] text-graphite-500">
                          {formatDate(w.startDate, db.settings.dateFormat)} → {formatDate(w.endDate, db.settings.dateFormat)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3"><StatusBadge status={w.status} /></td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                        <Button variant="ghost" size="sm" onClick={() => setSelected(w)}>View</Button>
                        {canEdit && <Button variant="ghost" size="sm" onClick={() => openEdit(w)}>Edit</Button>}
                        {canArchive && (
                          <Button variant="ghost" size="sm" onClick={() => archiveWorkOrder(w.id, !w.archived)}>
                            {w.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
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

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Work Order ${editing.workOrderNo}` : 'Schedule New Work Order'}
        subtitle="Automatically checks for duplicate machine/mould shift overlap and mould maintenance holds."
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleSubmit}>
              {editing ? 'Save Changes' : 'Schedule Order'}
            </Button>
          </>
        }
      >
        {formBannerError && (
          <div className="mb-3 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{formBannerError}</span>
          </div>
        )}
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Field label="Work Order No" required error={errors.workOrderNo}>
            <input
              value={form.workOrderNo}
              onChange={(e) => setForm({ ...form, workOrderNo: e.target.value })}
              className={inputClass}
              disabled={Boolean(editing)}
            />
          </Field>
          <Field label="Customer" required error={errors.customer}>
            <input
              list="customer-options"
              value={form.customer}
              onChange={(e) => setForm({ ...form, customer: e.target.value })}
              className={inputClass}
            />
            <datalist id="customer-options">
              {db.settings.customers.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label="Product Mould (Registry)" required error={errors.mouldRecordId}>
            <select
              value={form.mouldRecordId}
              onChange={(e) => setForm({ ...form, mouldRecordId: e.target.value })}
              className={inputClass}
            >
              <option value="">Select mould…</option>
              {db.moulds
                .filter((m) => !m.archived)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.mouldId} — {m.productSku} ({m.status})
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Machine Resource" required error={errors.machineId}>
            <select
              value={form.machineId}
              onChange={(e) => {
                const mch = db.machines.find((m) => m.id === e.target.value);
                setForm({ ...form, machineId: e.target.value, branchId: mch?.branchId || form.branchId });
              }}
              className={inputClass}
            >
              <option value="">Select machine…</option>
              {db.machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.label} ({m.status})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Target Quantity" required error={errors.targetQty}>
            <input
              type="number"
              min={1}
              value={form.targetQty}
              onChange={(e) => setForm({ ...form, targetQty: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="Shift" required>
            <select
              value={form.shift}
              onChange={(e) => setForm({ ...form, shift: e.target.value as ShiftLabel })}
              className={inputClass}
            >
              {SHIFTS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </Field>
          <Field label="Start Date" required error={errors.startDate}>
            <input
              type="date"
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="End Date" required error={errors.endDate}>
            <input
              type="date"
              value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="Priority">
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value as WorkOrder['priority'] })}
              className={inputClass}
            >
              <option value="Standard">Standard</option>
              <option value="Urgent">Urgent</option>
              <option value="Critical">Critical</option>
            </select>
          </Field>
          <Field label="Status">
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as WorkOrderStatus })}
              className={inputClass}
            >
              {WO_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Scheduling Notes">
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className={inputClass}
              />
            </Field>
          </div>
        </form>
      </Modal>

      {/* Detail Drawer */}
      <Drawer
        open={Boolean(selectedRefreshed)}
        onClose={() => setSelected(null)}
        title={selectedRefreshed ? `${selectedRefreshed.workOrderNo} — ${selectedRefreshed.customer}` : ''}
        subtitle={selectedRefreshed ? `${selectedRefreshed.sku} • ${selectedRefreshed.mouldCode}` : ''}
      >
        {selectedRefreshed && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <StatusBadge status={selectedRefreshed.status} />
              <div className="flex items-center gap-1.5 flex-wrap">
                {canEdit && (
                  <Button variant="outline" size="sm" onClick={() => openEdit(selectedRefreshed)}>
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </Button>
                )}
                {canEdit && selectedRefreshed.status === 'Scheduled' && (
                  <Button
                    variant="lime"
                    size="sm"
                    onClick={() => setWorkOrderStatus(selectedRefreshed.id, 'In Production')}
                  >
                    Start Production
                  </Button>
                )}
                {canEdit && selectedRefreshed.status === 'In Production' && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setWorkOrderStatus(selectedRefreshed.id, 'Pending Inspection')}
                  >
                    Send to QC
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                <div className="text-graphite-500">Target Qty</div>
                <div className="font-bold text-base text-graphite-900 dark:text-white tabular-nums">
                  {formatNumber(selectedRefreshed.targetQty)} {selectedRefreshed.unit}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                <div className="text-graphite-500">Machine / Mould</div>
                <div className="font-mono font-bold text-graphite-900 dark:text-white">
                  {db.machines.find((m) => m.id === selectedRefreshed.machineId)?.code} / {selectedRefreshed.mouldCode}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-graphite-50 dark:bg-graphite-800/60 col-span-2">
                <div className="text-graphite-500">Shift Window</div>
                <div className="font-medium text-graphite-900 dark:text-white">
                  {selectedRefreshed.shift} • {formatDate(selectedRefreshed.startDate, db.settings.dateFormat)} to{' '}
                  {formatDate(selectedRefreshed.endDate, db.settings.dateFormat)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => navigate(`/materials?reserve=${selectedRefreshed.id}`)}>
                Reserve Polymer Lot <ArrowRight className="h-3 w-3" />
              </Button>
              <Button variant="outline" size="sm" onClick={() => navigate(`/production?new=1&wo=${selectedRefreshed.id}`)}>
                Log Shift Run <ArrowRight className="h-3 w-3" />
              </Button>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-graphite-500 mb-2">
                Recorded Shift Logs ({linkedLogs.length})
              </h4>
              {linkedLogs.length === 0 ? (
                <p className="text-xs text-graphite-500">No shift logs posted yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {linkedLogs.map((l) => (
                    <div key={l.id} className="flex items-center justify-between p-2.5 rounded-lg border border-graphite-200 dark:border-graphite-800 text-xs">
                      <div>
                        <span className="font-mono font-semibold">{l.refCode}</span>
                        <div className="text-[11px] text-graphite-500">
                          {l.enteredCycleCount} cycles • {formatNumber(l.actualPieces)} pcs • {l.rejectQty} rej
                        </div>
                      </div>
                      <StatusBadge status={l.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-graphite-500 mb-2">
                Inspection Batches ({linkedInsp.length})
              </h4>
              {linkedInsp.length === 0 ? (
                <p className="text-xs text-graphite-500">No inspections recorded yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {linkedInsp.map((i) => (
                    <div key={i.id} className="flex items-center justify-between p-2.5 rounded-lg border border-graphite-200 dark:border-graphite-800 text-xs">
                      <div>
                        <span className="font-mono font-semibold">{i.batchRef}</span>
                        <div className="text-[11px] text-graphite-500">
                          Accepted {formatNumber(i.acceptedQty)} / Dispatched {formatNumber(i.dispatchedQty)}
                        </div>
                      </div>
                      <StatusBadge status={i.releaseStatus} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
};
