import React, { useMemo, useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Search,
  Download,
  Layers,
  ArrowUpDown,
  Archive,
  RotateCcw,
  Upload,
  AlertCircle,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { can, ROLES } from '../lib/permissions';
import { materialLotSchema } from '../lib/validation';
import { getLotAvailableKg, getLotStockKg, getLotValue } from '../lib/calculations';
import { formatCurrency, formatDate, formatNumber, todayIso } from '../lib/format';
import { exportToCsv, exportToExcel, exportToPdf, parseCsvOrExcel } from '../lib/exporters';
import type { MaterialLot, MaterialLotStatus, MovementType } from '../types/domain';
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

export const MaterialInventoryPage: React.FC = () => {
  const db = useAppStore((s) => s.db);
  const session = useAppStore((s) => s.session);
  const createMaterialLot = useAppStore((s) => s.createMaterialLot);
  const recordMaterialMovement = useAppStore((s) => s.recordMaterialMovement);
  const archiveMaterialLot = useAppStore((s) => s.archiveMaterialLot);
  const addToast = useAppStore((s) => s.addToast);

  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [selected, setSelected] = useState<MaterialLot | null>(null);

  const [form, setForm] = useState({
    branchId: session.activeBranchId === 'ALL' ? db.branches[0]?.id || 'BR-CHN' : session.activeBranchId,
    materialSku: 'RM-PP-',
    gradeLabel: db.settings.referenceGrades[0] || '',
    batchNo: '',
    supplier: db.settings.suppliers[0] || '',
    receivedQtyKg: '500',
    costPerKg: '120',
    receivedDate: todayIso(),
    status: 'Available' as MaterialLotStatus,
    notes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [moveForm, setMoveForm] = useState({
    lotId: '',
    type: 'Reserve' as MovementType,
    qtyKg: '50',
    workOrderId: '',
    note: '',
  });
  const [moveError, setMoveError] = useState('');

  // Import preview state
  const [importRows, setImportRows] = useState<Record<string, string>[]>([]);
  const [importError, setImportError] = useState('');

  const canView = can(session.activeRole, 'materials', 'view');
  const canCreate = can(session.activeRole, 'materials', 'create');
  const canEdit = can(session.activeRole, 'materials', 'edit');
  const canArchive = can(session.activeRole, 'materials', 'archive');
  const canExport = can(session.activeRole, 'materials', 'export');

  useEffect(() => {
    const focus = params.get('focus');
    const reserveWo = params.get('reserve');
    if (focus) {
      const found = db.materialLots.find((l) => l.id === focus);
      if (found) setSelected(found);
      params.delete('focus');
      setParams(params, { replace: true });
    } else if (reserveWo && canEdit) {
      const avail = db.materialLots.find((l) => !l.archived && l.status !== 'Quarantined' && getLotAvailableKg(l) > 0);
      setMoveForm({
        lotId: avail?.id || '',
        type: 'Reserve',
        qtyKg: '50',
        workOrderId: reserveWo,
        note: 'Reserved from Work Order detail panel',
      });
      setMoveError('');
      setMoveOpen(true);
      params.delete('reserve');
      setParams(params, { replace: true });
    }
  }, [params, db.materialLots, setParams]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.materialLots.filter((l) => {
      if (!showArchived && l.archived) return false;
      if (showArchived && !l.archived) return false;
      if (session.activeBranchId !== 'ALL' && l.branchId !== session.activeBranchId) return false;
      if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
      if (!q) return true;
      return `${l.refCode} ${l.materialSku} ${l.gradeLabel} ${l.batchNo} ${l.supplier}`.toLowerCase().includes(q);
    });
  }, [db.materialLots, search, statusFilter, showArchived, session.activeBranchId]);

  const totals = useMemo(() => {
    const stock = filtered.reduce((s, l) => s + getLotStockKg(l), 0);
    const reserved = filtered.reduce((s, l) => s + l.reservedQtyKg, 0);
    const value = filtered.reduce((s, l) => s + getLotValue(l), 0);
    return { stock, reserved, available: stock - reserved, value };
  }, [filtered]);

  if (!canView) {
    return <AccessDenied moduleName="Polymer & Material Inventory" roleLabel={ROLES[session.activeRole].label} />;
  }

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = materialLotSchema.safeParse({
      ...form,
      receivedQtyKg: Number(form.receivedQtyKg),
      costPerKg: Number(form.costPerKg),
    });
    if (!parsed.success) {
      const map: Record<string, string> = {};
      for (const i of parsed.error.issues) map[String(i.path[0] || 'form')] = i.message;
      setErrors(map);
      return;
    }
    const res = createMaterialLot({ ...parsed.data, branchId: form.branchId });
    if (!res.ok) {
      setErrors({ batchNo: res.error || 'Could not create lot.' });
      return;
    }
    setCreateOpen(false);
    setErrors({});
  };

  const handleMovement = (e: React.FormEvent) => {
    e.preventDefault();
    setMoveError('');
    const res = recordMaterialMovement({
      lotId: moveForm.lotId,
      type: moveForm.type,
      qtyKg: Number(moveForm.qtyKg),
      workOrderId: moveForm.workOrderId || undefined,
      note: moveForm.note,
    });
    if (!res.ok) {
      setMoveError(res.error || 'Movement rejected.');
      return;
    }
    setMoveOpen(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError('');
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseCsvOrExcel(file);
      if (!parsed.rows.length) {
        setImportError('File is empty or has no readable rows.');
        return;
      }
      setImportRows(parsed.rows.slice(0, 50));
    } catch {
      setImportError('Unable to parse file. Use a valid CSV or XLSX spreadsheet.');
    }
  };

  const commitImport = () => {
    let added = 0;
    let skipped = 0;
    for (const r of importRows) {
      const sku = r.materialSku || r.SKU || '';
      const grade = r.gradeLabel || r.Grade || '';
      const batch = r.batchNo || r.Batch || '';
      const supplier = r.supplier || r.Supplier || 'Imported Supplier (Demo)';
      const qty = Number(r.receivedQtyKg || r.QtyKg || 0);
      const cost = Number(r.costPerKg || r.CostPerKg || 0);
      if (!sku || !grade || !batch || qty <= 0) {
        skipped++;
        continue;
      }
      const res = createMaterialLot({
        branchId: session.activeBranchId === 'ALL' ? db.branches[0]?.id || 'BR-CHN' : session.activeBranchId,
        materialSku: sku,
        gradeLabel: grade,
        batchNo: batch,
        supplier,
        receivedQtyKg: qty,
        costPerKg: cost,
        receivedDate: todayIso(),
        status: 'Available',
        notes: 'Imported via CSV/Excel preview',
      });
      if (res.ok) added++;
      else skipped++;
    }
    addToast({
      type: added > 0 ? 'success' : 'warning',
      title: `Import finished: ${added} added, ${skipped} skipped`,
    });
    setImportRows([]);
    setImportOpen(false);
  };

  const handleExport = (kind: 'csv' | 'xlsx' | 'pdf') => {
    if (!filtered.length) return;
    const rows = filtered.map((l) => ({
      Ref: l.refCode,
      SKU: l.materialSku,
      GradeLabel: l.gradeLabel,
      Batch: l.batchNo,
      Supplier: l.supplier,
      ReceivedKg: l.receivedQtyKg,
      IssuedKg: l.issuedQtyKg,
      ReturnedKg: l.returnedQtyKg,
      StockKg: getLotStockKg(l),
      ReservedKg: l.reservedQtyKg,
      AvailableKg: getLotAvailableKg(l),
      CostPerKg: l.costPerKg,
      Status: l.status,
    }));
    if (kind === 'csv') exportToCsv('leo-polymer-inventory.csv', rows);
    else if (kind === 'xlsx') exportToExcel('leo-polymer-inventory.xlsx', 'PolymerLots', rows);
    else {
      exportToPdf(
        'leo-polymer-inventory.pdf',
        'Polymer & Material Inventory',
        `${filtered.length} lots • On Hand ${formatNumber(totals.stock, 1)} kg`,
        ['Batch', 'SKU', 'Grade Label', 'Supplier', 'Rcvd', 'Issued', 'Ret.', 'Stock', 'Cost/kg', 'Status'],
        filtered.map((l) => [
          l.batchNo,
          l.materialSku,
          l.gradeLabel,
          l.supplier,
          l.receivedQtyKg,
          l.issuedQtyKg,
          l.returnedQtyKg,
          getLotStockKg(l),
          l.costPerKg,
          l.status,
        ]),
        db.settings.companyName
      );
    }
  };

  const selectedRefreshed = selected ? db.materialLots.find((l) => l.id === selected.id) || selected : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Polymer & Material Inventory"
        subtitle="Trace material lots via authoritative receipt, reserve, issue and return ledger. No polymer formulation guidance."
        badge="Module 03"
        actions={
          <>
            {canCreate && (
              <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                <Upload className="h-3.5 w-3.5" /> Import
              </Button>
            )}
            {canExport && (
              <div className="flex items-center gap-1">
                <Button variant="outline" size="sm" onClick={() => handleExport('csv')}>
                  <Download className="h-3.5 w-3.5" /> CSV
                </Button>
                <Button variant="outline" size="sm" onClick={() => handleExport('xlsx')}>Excel</Button>
                <Button variant="outline" size="sm" onClick={() => handleExport('pdf')}>PDF</Button>
              </div>
            )}
            {canEdit && (
              <Button
                variant="lime"
                size="sm"
                onClick={() => {
                  const first = filtered.find((l) => l.status !== 'Quarantined');
                  setMoveForm({ lotId: first?.id || '', type: 'Reserve', qtyKg: '50', workOrderId: '', note: '' });
                  setMoveError('');
                  setMoveOpen(true);
                }}
              >
                <ArrowUpDown className="h-3.5 w-3.5" /> Movement
              </Button>
            )}
            {canCreate && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setForm({
                    branchId: session.activeBranchId === 'ALL' ? db.branches[0]?.id || 'BR-CHN' : session.activeBranchId,
                    materialSku: 'RM-PP-',
                    gradeLabel: db.settings.referenceGrades[0] || '',
                    batchNo: `B-NEW-${Math.floor(100 + Math.random() * 899)}`,
                    supplier: db.settings.suppliers[0] || '',
                    receivedQtyKg: '500',
                    costPerKg: '120',
                    receivedDate: todayIso(),
                    status: 'Available',
                    notes: '',
                  });
                  setErrors({});
                  setCreateOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Receive Lot
              </Button>
            )}
          </>
        }
      />

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-3.5">
          <div className="text-[11px] text-graphite-500">Stock On Hand</div>
          <div className="text-xl font-bold text-graphite-900 dark:text-white tabular-nums mt-0.5">
            {formatNumber(totals.stock, 1)} kg
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-graphite-500">Reserved for Orders</div>
          <div className="text-xl font-bold text-electric-600 dark:text-electric-400 tabular-nums mt-0.5">
            {formatNumber(totals.reserved, 1)} kg
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-graphite-500">Free / Unreserved</div>
          <div className="text-xl font-bold text-limeaccent-700 dark:text-limeaccent-400 tabular-nums mt-0.5">
            {formatNumber(totals.available, 1)} kg
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-graphite-500">Recorded Stock Value</div>
          <div className="text-xl font-bold text-graphite-900 dark:text-white tabular-nums mt-0.5">
            {formatCurrency(totals.value, db.settings.currencySymbol)}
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
            placeholder="Search by batch, material SKU, grade label, supplier…"
            className={`${inputClass} pl-9`}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`${inputClass} md:w-48`}
        >
          <option value="ALL">All Statuses</option>
          {(['Available', 'Reserved', 'Low Stock', 'Depleted', 'Quarantined'] as MaterialLotStatus[]).map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-xs text-graphite-600 dark:text-graphite-300 px-2 cursor-pointer">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          Archived
        </label>
      </Card>

      {/* Lot Table */}
      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Layers className="h-5 w-5" />}
            title="No polymer lots found"
            description="Receive a new material lot or adjust your search filter."
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[960px] text-xs">
              <thead>
                <tr className="bg-graphite-50 dark:bg-graphite-950/70 border-b border-graphite-200 dark:border-graphite-800 text-[11px] uppercase tracking-wider text-graphite-500">
                  <th className="py-2.5 px-4 font-semibold">Batch / SKU</th>
                  <th className="py-2.5 px-3 font-semibold">Grade Label</th>
                  <th className="py-2.5 px-3 font-semibold">Supplier</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Received</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Issued</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Returned</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Stock (Free)</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Cost / kg</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-graphite-100 dark:divide-graphite-800/70">
                {filtered.map((l) => {
                  const stock = getLotStockKg(l);
                  const free = getLotAvailableKg(l);
                  return (
                    <tr key={l.id} className="hover:bg-graphite-50 dark:hover:bg-graphite-800/40">
                      <td className="py-2.5 px-4">
                        <button
                          onClick={() => setSelected(l)}
                          className="font-mono font-bold text-electric-600 dark:text-electric-400 hover:underline"
                        >
                          {l.batchNo}
                        </button>
                        <div className="font-mono text-[11px] text-graphite-500">{l.materialSku}</div>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-graphite-900 dark:text-white">{l.gradeLabel}</td>
                      <td className="py-2.5 px-3 text-graphite-600 dark:text-graphite-300">{l.supplier}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatNumber(l.receivedQtyKg, 1)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatNumber(l.issuedQtyKg, 1)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{formatNumber(l.returnedQtyKg, 1)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        <span className="font-bold text-graphite-900 dark:text-white">{formatNumber(stock, 1)} kg</span>
                        <div className="text-[10px] text-graphite-500">Free: {formatNumber(free, 1)} kg</div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        {formatCurrency(l.costPerKg, db.settings.currencySymbol)}
                      </td>
                      <td className="py-2.5 px-3"><StatusBadge status={l.status} /></td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                        <Button variant="ghost" size="sm" onClick={() => setSelected(l)}>Ledger</Button>
                        {canEdit && !l.archived && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setMoveForm({ lotId: l.id, type: 'Reserve', qtyKg: '50', workOrderId: '', note: '' });
                              setMoveError('');
                              setMoveOpen(true);
                            }}
                          >
                            Move
                          </Button>
                        )}
                        {canArchive && (
                          <Button variant="ghost" size="sm" onClick={() => archiveMaterialLot(l.id, !l.archived)}>
                            {l.archived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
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

      {/* Receive Lot Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Receive Polymer / Material Lot"
        subtitle="Creates an opening receipt entry in the lot ledger."
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleCreate}>Save Lot</Button>
          </>
        }
      >
        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Field label="Branch / Site" required>
            <select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })} className={inputClass}>
              {db.branches.map((b) => <option key={b.id} value={b.id}>{b.code} — {b.name}</option>)}
            </select>
          </Field>
          <Field label="Material SKU" required error={errors.materialSku}>
            <input value={form.materialSku} onChange={(e) => setForm({ ...form, materialSku: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Grade Label" required error={errors.gradeLabel}>
            <input list="grade-list" value={form.gradeLabel} onChange={(e) => setForm({ ...form, gradeLabel: e.target.value })} className={inputClass} />
            <datalist id="grade-list">
              {db.settings.referenceGrades.map((g) => <option key={g} value={g} />)}
            </datalist>
          </Field>
          <Field label="Batch Number" required error={errors.batchNo}>
            <input value={form.batchNo} onChange={(e) => setForm({ ...form, batchNo: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Supplier" required error={errors.supplier}>
            <input list="supplier-list" value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} className={inputClass} />
            <datalist id="supplier-list">
              {db.settings.suppliers.map((s) => <option key={s} value={s} />)}
            </datalist>
          </Field>
          <Field label="Received Qty (kg)" required error={errors.receivedQtyKg}>
            <input type="number" step="0.1" min="0.1" value={form.receivedQtyKg} onChange={(e) => setForm({ ...form, receivedQtyKg: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Recorded Cost per kg" required error={errors.costPerKg}>
            <input type="number" step="0.01" min="0" value={form.costPerKg} onChange={(e) => setForm({ ...form, costPerKg: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Received Date" required>
            <input type="date" value={form.receivedDate} onChange={(e) => setForm({ ...form, receivedDate: e.target.value })} className={inputClass} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Notes">
              <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} />
            </Field>
          </div>
        </form>
      </Modal>

      {/* Stock Movement Modal */}
      <Modal
        open={moveOpen}
        onClose={() => setMoveOpen(false)}
        title="Record Material Stock Movement"
        subtitle="Prevents negative inventory, over-reservation and issuing quarantined lots."
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setMoveOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleMovement}>Post Movement</Button>
          </>
        }
      >
        {moveError && (
          <div className="mb-3 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {moveError}
          </div>
        )}
        <form onSubmit={handleMovement} className="space-y-3.5">
          <Field label="Material Lot" required>
            <select value={moveForm.lotId} onChange={(e) => setMoveForm({ ...moveForm, lotId: e.target.value })} className={inputClass}>
              <option value="">Select lot…</option>
              {db.materialLots
                .filter((l) => !l.archived)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.batchNo} — {l.gradeLabel} (Stock: {getLotStockKg(l)} kg, Free: {getLotAvailableKg(l)} kg)
                  </option>
                ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Movement Type" required>
              <select value={moveForm.type} onChange={(e) => setMoveForm({ ...moveForm, type: e.target.value as MovementType })} className={inputClass}>
                <option value="Reserve">Reserve</option>
                <option value="Issue">Issue</option>
                <option value="Return">Return</option>
                <option value="Release">Release Reservation</option>
                <option value="Receipt">Additional Receipt</option>
              </select>
            </Field>
            <Field label="Quantity (kg)" required>
              <input type="number" step="0.1" min="0.1" value={moveForm.qtyKg} onChange={(e) => setMoveForm({ ...moveForm, qtyKg: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <Field label="Link Work Order (Optional)">
            <select value={moveForm.workOrderId} onChange={(e) => setMoveForm({ ...moveForm, workOrderId: e.target.value })} className={inputClass}>
              <option value="">None</option>
              {db.workOrders
                .filter((w) => !w.archived && w.status !== 'Cancelled')
                .map((w) => (
                  <option key={w.id} value={w.id}>{w.workOrderNo} — {w.customer}</option>
                ))}
            </select>
          </Field>
          <Field label="Note / Reference">
            <input value={moveForm.note} onChange={(e) => setMoveForm({ ...moveForm, note: e.target.value })} placeholder="Reason or shift reference" className={inputClass} />
          </Field>
        </form>
      </Modal>

      {/* CSV/Excel Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => { setImportOpen(false); setImportRows([]); setImportError(''); }}
        title="Import Polymer Lots (CSV / Excel)"
        subtitle="Expected columns: materialSku, gradeLabel, batchNo, supplier, receivedQtyKg, costPerKg"
        footer={
          <>
            <Button variant="outline" onClick={() => setImportOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={importRows.length === 0} onClick={commitImport}>
              Import {importRows.length} Row{importRows.length === 1 ? '' : 's'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <input type="file" accept=".csv,.xlsx,.xls" onChange={handleFileChange} className="text-xs block w-full" />
          {importError && <p className="text-xs text-rose-600">{importError}</p>}
          {importRows.length > 0 && (
            <div className="max-h-60 overflow-auto border border-graphite-200 dark:border-graphite-700 rounded-lg">
              <table className="w-full text-[11px] text-left">
                <thead className="bg-graphite-100 dark:bg-graphite-800">
                  <tr>
                    {Object.keys(importRows[0]).map((h) => (
                      <th key={h} className="px-2 py-1.5 font-semibold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-graphite-100 dark:divide-graphite-800">
                  {importRows.slice(0, 10).map((r, i) => (
                    <tr key={i}>
                      {Object.values(r).map((v, j) => (
                        <td key={j} className="px-2 py-1">{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Modal>

      {/* Lot Ledger Drawer */}
      <Drawer
        open={Boolean(selectedRefreshed)}
        onClose={() => setSelected(null)}
        title={selectedRefreshed ? `${selectedRefreshed.batchNo} — ${selectedRefreshed.gradeLabel}` : ''}
        subtitle={selectedRefreshed ? `${selectedRefreshed.materialSku} • ${selectedRefreshed.supplier}` : ''}
      >
        {selectedRefreshed && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <StatusBadge status={selectedRefreshed.status} />
              <span className="text-xs text-graphite-500">
                Received {formatDate(selectedRefreshed.receivedDate, db.settings.dateFormat)}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="p-2.5 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                <div className="text-graphite-500">Stock</div>
                <div className="font-bold text-sm tabular-nums">{formatNumber(getLotStockKg(selectedRefreshed), 1)} kg</div>
              </div>
              <div className="p-2.5 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                <div className="text-graphite-500">Reserved</div>
                <div className="font-bold text-sm text-electric-600 tabular-nums">{formatNumber(selectedRefreshed.reservedQtyKg, 1)} kg</div>
              </div>
              <div className="p-2.5 rounded-lg bg-graphite-50 dark:bg-graphite-800/60">
                <div className="text-graphite-500">Free</div>
                <div className="font-bold text-sm text-limeaccent-700 tabular-nums">{formatNumber(getLotAvailableKg(selectedRefreshed), 1)} kg</div>
              </div>
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-graphite-500 mb-2">
                Movement Ledger ({selectedRefreshed.movements.length})
              </h4>
              <div className="space-y-2">
                {selectedRefreshed.movements.map((mv) => (
                  <div key={mv.id} className="p-2.5 rounded-lg border border-graphite-200 dark:border-graphite-800 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-graphite-900 dark:text-white">{mv.type}</span>
                      <span className="font-mono font-bold tabular-nums">{formatNumber(mv.qtyKg, 1)} kg</span>
                    </div>
                    <div className="text-[11px] text-graphite-500 mt-0.5">{mv.note}</div>
                    <div className="text-[10px] text-graphite-400 mt-1 flex items-center justify-between">
                      <span>{mv.workOrderRef ? `WO: ${mv.workOrderRef}` : mv.actor}</span>
                      <span>Bal: {formatNumber(mv.balanceAfterKg, 1)} kg • {formatDate(mv.date, db.settings.dateFormat)}</span>
                    </div>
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
