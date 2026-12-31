import React, { useMemo, useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Search,
  Download,
  Box,
  LayoutGrid,
  Table2,
  Edit3,
  Archive,
  RotateCcw,
  Wrench,
  CheckCircle2,
  AlertTriangle,
  History,
  Copy,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { can, ROLES } from '../lib/permissions';
import { mouldSchema } from '../lib/validation';
import { getMaintenanceFlag } from '../lib/calculations';
import { formatDate, formatNumber, todayIso } from '../lib/format';
import { exportToCsv, exportToExcel, exportToPdf } from '../lib/exporters';
import type { MouldRecord, MouldStatus } from '../types/domain';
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

const STATUS_OPTIONS: MouldStatus[] = [
  'Available',
  'In Use',
  'Maintenance Hold',
  'Under Repair',
  'Archived',
];

export const MouldRegistryPage: React.FC = () => {
  const db = useAppStore((s) => s.db);
  const session = useAppStore((s) => s.session);
  const createMould = useAppStore((s) => s.createMould);
  const updateMould = useAppStore((s) => s.updateMould);
  const setMouldStatus = useAppStore((s) => s.setMouldStatus);
  const archiveMould = useAppStore((s) => s.archiveMould);
  const addToast = useAppStore((s) => s.addToast);

  const [params, setParams] = useSearchParams();
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [showArchived, setShowArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MouldRecord | null>(null);
  const [selected, setSelected] = useState<MouldRecord | null>(null);

  const [form, setForm] = useState({
    branchId: session.activeBranchId === 'ALL' ? db.branches[0]?.id || 'BR-CHN' : session.activeBranchId,
    productSku: '',
    productName: '',
    revision: 'Rev A',
    mouldId: '',
    cavityCount: '4',
    compatibleMachineLabel: '',
    maintenanceDate: todayIso(),
    status: 'Available' as MouldStatus,
    notes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const canView = can(session.activeRole, 'moulds', 'view');
  const canCreate = can(session.activeRole, 'moulds', 'create');
  const canEdit = can(session.activeRole, 'moulds', 'edit');
  const canArchive = can(session.activeRole, 'moulds', 'archive');
  const canExport = can(session.activeRole, 'moulds', 'export');

  useEffect(() => {
    const focus = params.get('focus');
    if (focus) {
      const found = db.moulds.find((m) => m.id === focus);
      if (found) setSelected(found);
      params.delete('focus');
      setParams(params, { replace: true });
    }
  }, [params, db.moulds, setParams]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.moulds.filter((m) => {
      if (!showArchived && m.archived) return false;
      if (showArchived && !m.archived) return false;
      if (session.activeBranchId !== 'ALL' && m.branchId !== session.activeBranchId) return false;
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
      if (!q) return true;
      return `${m.refCode} ${m.mouldId} ${m.productSku} ${m.productName} ${m.compatibleMachineLabel} ${m.revision}`
        .toLowerCase()
        .includes(q);
    });
  }, [db.moulds, search, statusFilter, showArchived, session.activeBranchId]);

  if (!canView) {
    return <AccessDenied moduleName="Product & Mould Registry" roleLabel={ROLES[session.activeRole].label} />;
  }

  const openCreate = () => {
    setEditing(null);
    setForm({
      branchId: session.activeBranchId === 'ALL' ? db.branches[0]?.id || 'BR-CHN' : session.activeBranchId,
      productSku: '',
      productName: '',
      revision: 'Rev A',
      mouldId: '',
      cavityCount: '4',
      compatibleMachineLabel: '',
      maintenanceDate: todayIso(),
      status: 'Available',
      notes: '',
    });
    setErrors({});
    setModalOpen(true);
  };

  const openEdit = (rec: MouldRecord) => {
    setEditing(rec);
    setForm({
      branchId: rec.branchId,
      productSku: rec.productSku,
      productName: rec.productName,
      revision: rec.revision,
      mouldId: rec.mouldId,
      cavityCount: String(rec.cavityCount),
      compatibleMachineLabel: rec.compatibleMachineLabel,
      maintenanceDate: rec.maintenanceDate,
      status: rec.status,
      notes: rec.notes,
    });
    setErrors({});
    setModalOpen(true);
  };

  const handleDuplicate = (rec: MouldRecord) => {
    setEditing(null);
    setForm({
      branchId: rec.branchId,
      productSku: rec.productSku,
      productName: rec.productName,
      revision: rec.revision,
      mouldId: `${rec.mouldId}-COPY`,
      cavityCount: String(rec.cavityCount),
      compatibleMachineLabel: rec.compatibleMachineLabel,
      maintenanceDate: rec.maintenanceDate,
      status: 'Available',
      notes: rec.notes,
    });
    setErrors({});
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = mouldSchema.safeParse({
      ...form,
      cavityCount: Number(form.cavityCount),
    });
    if (!parsed.success) {
      const errMap: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || 'form');
        errMap[key] = issue.message;
      }
      setErrors(errMap);
      return;
    }

    if (editing) {
      const res = updateMould(editing.id, { ...parsed.data, branchId: form.branchId });
      if (!res.ok) {
        setErrors({ mouldId: res.error || 'Failed to update mould' });
        return;
      }
      if (selected?.id === editing.id && res.data) setSelected(res.data);
    } else {
      const res = createMould({ ...parsed.data, branchId: form.branchId });
      if (!res.ok) {
        setErrors({ mouldId: res.error || 'Failed to register mould' });
        return;
      }
    }
    setModalOpen(false);
  };

  const exportRows = filtered.map((m) => ({
    Reference: m.refCode,
    MouldID: m.mouldId,
    ProductSKU: m.productSku,
    ProductName: m.productName,
    Revision: m.revision,
    Cavities: m.cavityCount,
    CompatibleMachineLabel: m.compatibleMachineLabel,
    MaintenanceDate: m.maintenanceDate,
    RecordedCycles: m.totalRecordedCycles,
    Status: m.status,
  }));

  const handleExport = (kind: 'csv' | 'xlsx' | 'pdf') => {
    if (!exportRows.length) {
      addToast({ type: 'warning', title: 'No records to export' });
      return;
    }
    if (kind === 'csv') exportToCsv('leo-mould-registry.csv', exportRows);
    else if (kind === 'xlsx') exportToExcel('leo-mould-registry.xlsx', 'Moulds', exportRows);
    else {
      exportToPdf(
        'leo-mould-registry.pdf',
        'Product & Mould Registry',
        `${filtered.length} records`,
        ['Ref', 'Mould ID', 'SKU', 'Rev', 'Cav', 'Machine Label', 'Maint. Date', 'Cycles', 'Status'],
        filtered.map((m) => [
          m.refCode,
          m.mouldId,
          m.productSku,
          m.revision,
          m.cavityCount,
          m.compatibleMachineLabel,
          m.maintenanceDate,
          m.totalRecordedCycles,
          m.status,
        ]),
        db.settings.companyName
      );
    }
  };

  const selectedRefreshed = selected ? db.moulds.find((m) => m.id === selected.id) || selected : null;
  const linkedOrders = selectedRefreshed
    ? db.workOrders.filter((w) => w.mouldRecordId === selectedRefreshed.id)
    : [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Product & Mould Registry"
        subtitle="Administrative mould history, cavity labels, maintenance dates and hold blocks. No engineering compatibility recommendations."
        badge="Module 01"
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
                <Plus className="h-3.5 w-3.5" /> Register Mould
              </Button>
            )}
          </>
        }
      />

      {/* Filter Toolbar */}
      <Card className="p-3 flex flex-col md:flex-row md:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-graphite-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by mould ID, SKU, product name, machine label…"
            className={`${inputClass} pl-9`}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`${inputClass} md:w-48`}
        >
          <option value="ALL">All Statuses</option>
          {STATUS_OPTIONS.map((s) => (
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
            onClick={() => setViewMode('grid')}
            className={`p-1.5 rounded ${viewMode === 'grid' ? 'bg-graphite-900 text-limeaccent-400 dark:bg-electric-600 dark:text-white' : 'text-graphite-500'}`}
            title="Matrix card view"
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

      {/* Main Workspace */}
      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Box className="h-5 w-5" />}
            title="No mould records match"
            description="Adjust your search or filters, or register a new product mould record."
            action={canCreate ? <Button variant="primary" size="sm" onClick={openCreate}>Register Mould</Button> : undefined}
          />
        </Card>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filtered.map((m) => {
            const flag = getMaintenanceFlag(m.maintenanceDate);
            const branch = db.branches.find((b) => b.id === m.branchId);
            return (
              <Card
                key={m.id}
                className="p-4 flex flex-col justify-between hover:border-electric-400 dark:hover:border-electric-500 transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-electric-700 dark:text-electric-400">
                          {m.mouldId}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-graphite-100 dark:bg-graphite-800 text-graphite-600 dark:text-graphite-300">
                          {m.revision}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-graphite-900 dark:text-white mt-1">
                        {m.productName}
                      </h3>
                      <div className="text-xs text-graphite-500 dark:text-graphite-400 font-mono">
                        {m.productSku} • {branch?.code || m.branchId}
                      </div>
                    </div>
                    <StatusBadge status={m.status} />
                  </div>

                  <div className="grid grid-cols-2 gap-2 mt-3 text-xs">
                    <div className="p-2 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                      <div className="text-[10px] uppercase tracking-wider text-graphite-500">Cavities</div>
                      <div className="font-bold text-graphite-900 dark:text-white tabular-nums">{m.cavityCount} cav</div>
                    </div>
                    <div className="p-2 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                      <div className="text-[10px] uppercase tracking-wider text-graphite-500">Recorded Cycles</div>
                      <div className="font-bold text-graphite-900 dark:text-white tabular-nums">
                        {formatNumber(m.totalRecordedCycles)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-graphite-500 dark:text-graphite-400">Machine label:</span>
                      <span className="font-medium text-graphite-800 dark:text-graphite-200 truncate">
                        {m.compatibleMachineLabel}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-graphite-500 dark:text-graphite-400">Maintenance date:</span>
                      <span
                        className={`font-medium flex items-center gap-1 ${
                          flag === 'overdue'
                            ? 'text-rose-600 dark:text-rose-400'
                            : flag === 'due_soon'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-graphite-800 dark:text-graphite-200'
                        }`}
                      >
                        {flag !== 'ok' && <AlertTriangle className="h-3 w-3" />}
                        {formatDate(m.maintenanceDate, db.settings.dateFormat)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-graphite-100 dark:border-graphite-800 flex items-center justify-between gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setSelected(m)}>
                    <History className="h-3.5 w-3.5" /> Details
                  </Button>
                  <div className="flex items-center gap-1">
                    {canEdit && !m.archived && m.status !== 'Maintenance Hold' && m.status !== 'In Use' && (
                      <Button
                        variant="outline"
                        size="sm"
                        title="Place on Maintenance Hold"
                        onClick={() => setMouldStatus(m.id, 'Maintenance Hold', 'Manual clerk hold')}
                      >
                        <Wrench className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    {canEdit && !m.archived && (m.status === 'Maintenance Hold' || m.status === 'Under Repair') && (
                      <Button
                        variant="lime"
                        size="sm"
                        onClick={() => setMouldStatus(m.id, 'Available', 'Maintenance check cleared')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Clear Hold
                      </Button>
                    )}
                    {canEdit && (
                      <Button variant="ghost" size="sm" onClick={() => openEdit(m)} title="Edit">
                        <Edit3 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    {canCreate && (
                      <Button variant="ghost" size="sm" onClick={() => handleDuplicate(m)} title="Duplicate">
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px] text-xs">
              <thead>
                <tr className="bg-graphite-50 dark:bg-graphite-950/70 border-b border-graphite-200 dark:border-graphite-800 text-[11px] uppercase tracking-wider text-graphite-500">
                  <th className="py-2.5 px-4 font-semibold">Ref</th>
                  <th className="py-2.5 px-3 font-semibold">Mould ID</th>
                  <th className="py-2.5 px-3 font-semibold">Product SKU</th>
                  <th className="py-2.5 px-3 font-semibold">Rev</th>
                  <th className="py-2.5 px-3 font-semibold">Cavities</th>
                  <th className="py-2.5 px-3 font-semibold">Machine Label</th>
                  <th className="py-2.5 px-3 font-semibold">Maint. Date</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-graphite-100 dark:divide-graphite-800/70">
                {filtered.map((m) => (
                  <tr key={m.id} className="hover:bg-graphite-50 dark:hover:bg-graphite-800/40">
                    <td className="py-2.5 px-4 font-mono text-graphite-500">{m.refCode}</td>
                    <td className="py-2.5 px-3">
                      <button
                        onClick={() => setSelected(m)}
                        className="font-mono font-bold text-electric-600 dark:text-electric-400 hover:underline"
                      >
                        {m.mouldId}
                      </button>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-graphite-900 dark:text-white">{m.productName}</div>
                      <div className="font-mono text-[11px] text-graphite-500">{m.productSku}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono">{m.revision}</td>
                    <td className="py-2.5 px-3 tabular-nums font-medium">{m.cavityCount}</td>
                    <td className="py-2.5 px-3">{m.compatibleMachineLabel}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {formatDate(m.maintenanceDate, db.settings.dateFormat)}
                    </td>
                    <td className="py-2.5 px-3"><StatusBadge status={m.status} /></td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                      <Button variant="ghost" size="sm" onClick={() => setSelected(m)}>View</Button>
                      {canEdit && <Button variant="ghost" size="sm" onClick={() => openEdit(m)}>Edit</Button>}
                      {canArchive && (
                        <Button variant="ghost" size="sm" onClick={() => archiveMould(m.id, !m.archived)}>
                          {m.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Mould ${editing.mouldId}` : 'Register Product & Mould'}
        subtitle="Manual administrative entry. No engineering compatibility checks are computed."
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleSubmit}>
              {editing ? 'Save Changes' : 'Register Mould'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Field label="Branch / Site" required>
            <select
              value={form.branchId}
              onChange={(e) => setForm({ ...form, branchId: e.target.value })}
              className={inputClass}
            >
              {db.branches.map((b) => (
                <option key={b.id} value={b.id}>{b.code} — {b.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Mould ID" required error={errors.mouldId}>
            <input
              value={form.mouldId}
              onChange={(e) => setForm({ ...form, mouldId: e.target.value })}
              placeholder="e.g. MLD-CAP42-08"
              className={inputClass}
            />
          </Field>
          <Field label="Product SKU" required error={errors.productSku}>
            <input
              value={form.productSku}
              onChange={(e) => setForm({ ...form, productSku: e.target.value })}
              placeholder="e.g. SKU-CAP-042"
              className={inputClass}
            />
          </Field>
          <Field label="Product Name" required error={errors.productName}>
            <input
              value={form.productName}
              onChange={(e) => setForm({ ...form, productName: e.target.value })}
              placeholder="e.g. Flip Cap 42mm"
              className={inputClass}
            />
          </Field>
          <Field label="Revision" required error={errors.revision}>
            <input
              value={form.revision}
              onChange={(e) => setForm({ ...form, revision: e.target.value })}
              placeholder="Rev A"
              className={inputClass}
            />
          </Field>
          <Field label="Cavity Count Label" required error={errors.cavityCount}>
            <input
              type="number"
              min={1}
              max={128}
              value={form.cavityCount}
              onChange={(e) => setForm({ ...form, cavityCount: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="Compatible Machine Label (as entered)" required error={errors.compatibleMachineLabel}>
            <input
              value={form.compatibleMachineLabel}
              onChange={(e) => setForm({ ...form, compatibleMachineLabel: e.target.value })}
              placeholder="e.g. IM-180B / 180T Class"
              className={inputClass}
            />
          </Field>
          <Field label="Maintenance Date" required error={errors.maintenanceDate}>
            <input
              type="date"
              value={form.maintenanceDate}
              onChange={(e) => setForm({ ...form, maintenanceDate: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="Status" required>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as MouldStatus })}
              className={inputClass}
            >
              {STATUS_OPTIONS.filter((s) => s !== 'Archived').map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Administrative Notes">
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Store rack location, maintenance reminders, owner reference…"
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
        title={selectedRefreshed ? `${selectedRefreshed.mouldId} — ${selectedRefreshed.productName}` : ''}
        subtitle={selectedRefreshed ? `${selectedRefreshed.refCode} • ${selectedRefreshed.productSku} • ${selectedRefreshed.revision}` : ''}
      >
        {selectedRefreshed && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <StatusBadge status={selectedRefreshed.status} />
              <div className="flex items-center gap-1.5">
                {canEdit && !selectedRefreshed.archived && (
                  <Button variant="outline" size="sm" onClick={() => openEdit(selectedRefreshed)}>
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </Button>
                )}
                {canArchive && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => archiveMould(selectedRefreshed.id, !selectedRefreshed.archived)}
                  >
                    {selectedRefreshed.archived ? 'Restore' : 'Archive'}
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                <div className="text-graphite-500">Cavity Count</div>
                <div className="text-base font-bold text-graphite-900 dark:text-white mt-0.5 tabular-nums">
                  {selectedRefreshed.cavityCount}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                <div className="text-graphite-500">Total Recorded Cycles</div>
                <div className="text-base font-bold text-graphite-900 dark:text-white mt-0.5 tabular-nums">
                  {formatNumber(selectedRefreshed.totalRecordedCycles)}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-graphite-50 dark:bg-graphite-800/60 col-span-2">
                <div className="text-graphite-500">Compatible Machine Label (as entered)</div>
                <div className="font-medium text-graphite-900 dark:text-white mt-0.5">
                  {selectedRefreshed.compatibleMachineLabel}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                <div className="text-graphite-500">Maintenance Date</div>
                <div className="font-medium text-graphite-900 dark:text-white mt-0.5">
                  {formatDate(selectedRefreshed.maintenanceDate, db.settings.dateFormat)}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                <div className="text-graphite-500">Last Maintenance</div>
                <div className="font-medium text-graphite-900 dark:text-white mt-0.5">
                  {formatDate(selectedRefreshed.lastMaintenanceDate, db.settings.dateFormat)}
                </div>
              </div>
            </div>

            {selectedRefreshed.notes && (
              <div className="text-xs p-3 rounded-lg border border-graphite-200 dark:border-graphite-800 text-graphite-600 dark:text-graphite-300">
                {selectedRefreshed.notes}
              </div>
            )}

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-graphite-500 mb-2">
                Linked Work Orders ({linkedOrders.length})
              </h4>
              {linkedOrders.length === 0 ? (
                <p className="text-xs text-graphite-500">No work orders linked yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {linkedOrders.map((wo) => (
                    <div
                      key={wo.id}
                      className="flex items-center justify-between p-2.5 rounded-lg border border-graphite-200 dark:border-graphite-800 text-xs"
                    >
                      <div>
                        <span className="font-mono font-semibold text-graphite-900 dark:text-white">{wo.workOrderNo}</span>
                        <div className="text-[11px] text-graphite-500">{wo.customer} • {formatNumber(wo.targetQty)} {wo.unit}</div>
                      </div>
                      <StatusBadge status={wo.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-graphite-500 mb-2">
                Mould History Timeline
              </h4>
              <div className="space-y-2 border-l-2 border-electric-500/50 pl-3">
                {selectedRefreshed.history.map((h) => (
                  <div key={h.id} className="text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-graphite-900 dark:text-white">{h.type}</span>
                      <span className="text-[10px] text-graphite-400">{formatDate(h.date, db.settings.dateFormat)}</span>
                    </div>
                    <p className="text-graphite-600 dark:text-graphite-300 mt-0.5">{h.summary}</p>
                    <span className="text-[10px] text-graphite-400">by {h.actor}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
};
