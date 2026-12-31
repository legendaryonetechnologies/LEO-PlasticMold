import { create } from 'zustand';
import type {
  ActivityEntry,
  AppDatabase,
  AppSettings,
  Branch,
  BranchId,
  CommMessage,
  DispatchRecord,
  InspectionRecord,
  MachineResource,
  MaterialLot,
  ModuleKey,
  MouldRecord,
  MouldStatus,
  MovementType,
  ReleaseStatus,
  RoleId,
  SessionState,
  ShiftProductionLog,
  WorkOrder,
  WorkOrderStatus,
} from '../types/domain';
import { defaultRepository, SESSION_STORAGE_KEY } from '../data/repository';
import { createSeedDatabase } from '../data/seed';
import { ROLES } from '../lib/permissions';
import {
  calcDispatchTotals,
  findScheduleConflict,
  getLotAvailableKg,
  getLotStockKg,
} from '../lib/calculations';
import { makeId, round2, todayIso } from '../lib/format';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
}

export interface ActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

function loadInitialDb(): AppDatabase {
  const existing = defaultRepository.load();
  if (existing) return existing;
  const seed = createSeedDatabase();
  defaultRepository.save(seed);
  return seed;
}

function loadInitialSession(db: AppDatabase): SessionState {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SessionState>;
      if (parsed.activeRole && ROLES[parsed.activeRole]) {
        return {
          activeRole: parsed.activeRole,
          activeUserName: parsed.activeUserName || ROLES[parsed.activeRole].defaultUser,
          activeBranchId: parsed.activeBranchId || db.settings.defaultBranchId || 'ALL',
        };
      }
    }
  } catch {
    // ignore
  }
  return {
    activeRole: 'super_admin',
    activeUserName: ROLES.super_admin.defaultUser,
    activeBranchId: db.settings.defaultBranchId || 'ALL',
  };
}

function saveSession(session: SessionState): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

function persistDb(db: AppDatabase): AppDatabase {
  const next: AppDatabase = { ...db, lastSavedAt: new Date().toISOString() };
  defaultRepository.save(next);
  return next;
}

function makeActivity(
  session: SessionState,
  branchId: BranchId,
  module: ModuleKey,
  action: string,
  entityRef: string,
  details: string
): ActivityEntry {
  return {
    id: makeId('ACT'),
    timestamp: new Date().toISOString(),
    branchId,
    module,
    action,
    entityRef,
    actor: session.activeUserName,
    role: session.activeRole,
    details,
  };
}

interface AppStoreState {
  db: AppDatabase;
  session: SessionState;
  toasts: ToastItem[];
  globalSearchOpen: boolean;

  // UI & Session
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  setGlobalSearchOpen: (open: boolean) => void;
  switchRole: (role: RoleId) => void;
  switchBranch: (branchId: BranchId | 'ALL') => void;
  toggleTheme: () => void;
  toggleSidebar: () => void;

  // Settings & Branch/Machine admin
  updateSettings: (patch: Partial<AppSettings>) => void;
  upsertBranch: (branch: Omit<Branch, 'id'> & { id?: string }) => ActionResult<Branch>;
  upsertMachine: (machine: Omit<MachineResource, 'id'> & { id?: string }) => ActionResult<MachineResource>;

  // 01 Mould Registry
  createMould: (
    input: Omit<MouldRecord, 'id' | 'refCode' | 'history' | 'archived' | 'createdAt' | 'updatedAt' | 'totalRecordedCycles'> & {
      totalRecordedCycles?: number;
    }
  ) => ActionResult<MouldRecord>;
  updateMould: (id: string, patch: Partial<MouldRecord>, historyNote?: string) => ActionResult<MouldRecord>;
  setMouldStatus: (id: string, status: MouldStatus, reason?: string) => ActionResult;
  archiveMould: (id: string, archived: boolean) => ActionResult;

  // 02 Work Orders & Schedule
  createWorkOrder: (
    input: Omit<WorkOrder, 'id' | 'refCode' | 'archived' | 'createdAt' | 'updatedAt' | 'sku' | 'mouldCode'>
  ) => ActionResult<WorkOrder>;
  updateWorkOrder: (id: string, patch: Partial<WorkOrder>) => ActionResult<WorkOrder>;
  setWorkOrderStatus: (id: string, status: WorkOrderStatus, note?: string) => ActionResult;
  archiveWorkOrder: (id: string, archived: boolean) => ActionResult;

  // 03 Material Inventory
  createMaterialLot: (
    input: Omit<MaterialLot, 'id' | 'refCode' | 'issuedQtyKg' | 'returnedQtyKg' | 'reservedQtyKg' | 'movements' | 'archived' | 'createdAt' | 'updatedAt'>
  ) => ActionResult<MaterialLot>;
  updateMaterialLot: (id: string, patch: Partial<MaterialLot>) => ActionResult<MaterialLot>;
  recordMaterialMovement: (params: {
    lotId: string;
    type: MovementType;
    qtyKg: number;
    workOrderId?: string;
    note: string;
  }) => ActionResult;
  archiveMaterialLot: (id: string, archived: boolean) => ActionResult;

  // 04 Shift Production Logs
  createShiftLog: (
    input: Omit<ShiftProductionLog, 'id' | 'refCode' | 'branchId' | 'workOrderRef' | 'machineId' | 'mouldCode' | 'mouldRecordId' | 'cavityCountSnapshot' | 'status' | 'archived' | 'createdAt' | 'updatedAt'> & {
      status?: ShiftProductionLog['status'];
    }
  ) => ActionResult<ShiftProductionLog>;
  updateShiftLogStatus: (id: string, status: ShiftProductionLog['status'], note?: string) => ActionResult;
  archiveShiftLog: (id: string, archived: boolean) => ActionResult;

  // 05 Inspection & Release
  createInspection: (
    input: Omit<InspectionRecord, 'id' | 'refCode' | 'branchId' | 'workOrderRef' | 'sku' | 'dispatchedQty' | 'archived' | 'createdAt' | 'updatedAt'>
  ) => ActionResult<InspectionRecord>;
  updateInspection: (id: string, patch: Partial<InspectionRecord>) => ActionResult<InspectionRecord>;
  setInspectionStatus: (id: string, status: ReleaseStatus, note?: string) => ActionResult;
  archiveInspection: (id: string, archived: boolean) => ActionResult;

  // 06 Dispatch & Costing
  createDispatch: (
    input: Omit<DispatchRecord, 'id' | 'refCode' | 'branchId' | 'workOrderId' | 'workOrderRef' | 'customer' | 'lotRef' | 'unit' | 'lineItems' | 'status' | 'archived' | 'createdAt' | 'updatedAt'>
  ) => ActionResult<DispatchRecord>;
  recordDispatchPayment: (id: string, amount: number, note?: string) => ActionResult;
  voidDispatch: (id: string, reason: string) => ActionResult;
  archiveDispatch: (id: string, archived: boolean) => ActionResult;

  // Communications
  addCommMessage: (input: Omit<CommMessage, 'id' | 'refCode' | 'createdAt'>) => CommMessage;
  updateCommStatus: (id: string, status: CommMessage['status']) => void;

  // Backup / Restore / Reset
  restoreDatabase: (raw: unknown) => ActionResult;
  resetDemoData: () => void;
}

const initialDb = loadInitialDb();
const initialSession = loadInitialSession(initialDb);

// Apply initial theme class
if (typeof document !== 'undefined') {
  document.documentElement.classList.toggle('dark', initialDb.settings.theme === 'dark');
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  db: initialDb,
  session: initialSession,
  toasts: [],
  globalSearchOpen: false,

  addToast: (toast) => {
    const id = makeId('TST');
    set((s) => ({ toasts: [...s.toasts.slice(-4), { ...toast, id }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 4500);
  },

  dismissToast: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  setGlobalSearchOpen: (open) => set({ globalSearchOpen: open }),

  switchRole: (role) => {
    const def = ROLES[role];
    if (!def) return;
    const nextSession: SessionState = {
      ...get().session,
      activeRole: role,
      activeUserName: def.defaultUser,
    };
    saveSession(nextSession);
    set({ session: nextSession });
    get().addToast({
      type: 'info',
      title: `Switched demo role: ${def.label}`,
      message: `${def.defaultUser} • Demo roles — not secure authentication.`,
    });
  },

  switchBranch: (branchId) => {
    const nextSession: SessionState = { ...get().session, activeBranchId: branchId };
    saveSession(nextSession);
    set({ session: nextSession });
  },

  toggleTheme: () => {
    const current = get().db.settings.theme;
    const nextTheme = current === 'dark' ? 'light' : 'dark';
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', nextTheme === 'dark');
    }
    const nextDb = persistDb({
      ...get().db,
      settings: { ...get().db.settings, theme: nextTheme },
    });
    set({ db: nextDb });
  },

  toggleSidebar: () => {
    const collapsed = !get().db.settings.sidebarCollapsed;
    const nextDb = persistDb({
      ...get().db,
      settings: { ...get().db.settings, sidebarCollapsed: collapsed },
    });
    set({ db: nextDb });
  },

  updateSettings: (patch) => {
    const nextSettings = { ...get().db.settings, ...patch };
    if (patch.theme && typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', patch.theme === 'dark');
    }
    const act = makeActivity(
      get().session,
      get().session.activeBranchId === 'ALL' ? get().db.branches[0]?.id || 'BR-CHN' : get().session.activeBranchId,
      'settings',
      'Settings Updated',
      'SYSTEM',
      `Updated configuration fields: ${Object.keys(patch).join(', ')}.`
    );
    const nextDb = persistDb({
      ...get().db,
      settings: nextSettings,
      activities: [act, ...get().db.activities].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: 'Settings saved locally' });
  },

  upsertBranch: (input) => {
    const { db } = get();
    const isEdit = Boolean(input.id);
    if (!input.name.trim() || !input.code.trim()) {
      return { ok: false, error: 'Branch code and name are required.' };
    }
    const dup = db.branches.find(
      (b) => b.code.toLowerCase() === input.code.trim().toLowerCase() && b.id !== input.id
    );
    if (dup) return { ok: false, error: `Branch code "${input.code}" already exists.` };

    const branch: Branch = {
      id: input.id || makeId('BR'),
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      city: input.city.trim(),
      state: input.state.trim(),
      active: input.active,
    };
    const branches = isEdit
      ? db.branches.map((b) => (b.id === branch.id ? branch : b))
      : [...db.branches, branch];
    const nextDb = persistDb({ ...db, branches });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: isEdit ? 'Branch updated' : 'Branch created' });
    return { ok: true, data: branch };
  },

  upsertMachine: (input) => {
    const { db } = get();
    const isEdit = Boolean(input.id);
    if (!input.code.trim() || !input.label.trim()) {
      return { ok: false, error: 'Machine code and label are required.' };
    }
    const dup = db.machines.find(
      (m) => m.code.toLowerCase() === input.code.trim().toLowerCase() && m.id !== input.id
    );
    if (dup) return { ok: false, error: `Machine code "${input.code}" already exists.` };

    const machine: MachineResource = {
      id: input.id || makeId('MCH'),
      code: input.code.trim().toUpperCase(),
      label: input.label.trim(),
      branchId: input.branchId,
      tonnageLabel: input.tonnageLabel.trim(),
      bay: input.bay.trim(),
      status: input.status,
      notes: input.notes?.trim() || '',
    };
    const machines = isEdit
      ? db.machines.map((m) => (m.id === machine.id ? machine : m))
      : [...db.machines, machine];
    const nextDb = persistDb({ ...db, machines });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: isEdit ? 'Machine updated' : 'Machine added' });
    return { ok: true, data: machine };
  },

  // 01 Mould Registry
  createMould: (input) => {
    const { db, session } = get();
    const duplicate = db.moulds.find(
      (m) => m.mouldId.toLowerCase() === input.mouldId.trim().toLowerCase()
    );
    if (duplicate) {
      return { ok: false, error: `Mould ID "${input.mouldId}" already exists in the registry.` };
    }
    const now = new Date().toISOString();
    const refSeq = String(db.moulds.length + 1).padStart(3, '0');
    const record: MouldRecord = {
      ...input,
      id: makeId('MLD'),
      refCode: `MR-2026-${refSeq}`,
      mouldId: input.mouldId.trim().toUpperCase(),
      productSku: input.productSku.trim().toUpperCase(),
      totalRecordedCycles: input.totalRecordedCycles ?? 0,
      archived: false,
      history: [
        {
          id: makeId('H'),
          date: todayIso(),
          type: 'Created',
          summary: `Registered ${input.mouldId.toUpperCase()} (${input.cavityCount} cavities) for ${input.productSku.toUpperCase()}.`,
          actor: session.activeUserName,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    const act = makeActivity(
      session,
      record.branchId,
      'moulds',
      'Mould Registered',
      record.mouldId,
      `Added ${record.productName} (${record.productSku}, ${record.revision}).`
    );
    const nextDb = persistDb({
      ...db,
      moulds: [record, ...db.moulds],
      activities: [act, ...db.activities].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `Mould ${record.mouldId} registered` });
    return { ok: true, data: record };
  },

  updateMould: (id, patch, historyNote) => {
    const { db, session } = get();
    const existing = db.moulds.find((m) => m.id === id);
    if (!existing) return { ok: false, error: 'Mould record not found.' };

    if (patch.mouldId && patch.mouldId.trim().toLowerCase() !== existing.mouldId.toLowerCase()) {
      const dup = db.moulds.find(
        (m) => m.id !== id && m.mouldId.toLowerCase() === patch.mouldId!.trim().toLowerCase()
      );
      if (dup) return { ok: false, error: `Mould ID "${patch.mouldId}" is already in use.` };
    }

    const updated: MouldRecord = {
      ...existing,
      ...patch,
      mouldId: patch.mouldId ? patch.mouldId.trim().toUpperCase() : existing.mouldId,
      productSku: patch.productSku ? patch.productSku.trim().toUpperCase() : existing.productSku,
      history: [
        {
          id: makeId('H'),
          date: todayIso(),
          type: patch.maintenanceDate && patch.maintenanceDate !== existing.maintenanceDate ? 'Maintenance' : 'Updated',
          summary: historyNote || 'Record details updated.',
          actor: session.activeUserName,
        },
        ...existing.history,
      ],
      updatedAt: new Date().toISOString(),
    };
    const act = makeActivity(
      session,
      updated.branchId,
      'moulds',
      'Mould Updated',
      updated.mouldId,
      historyNote || `Updated ${updated.mouldId}.`
    );
    const nextDb = persistDb({
      ...db,
      moulds: db.moulds.map((m) => (m.id === id ? updated : m)),
      activities: [act, ...db.activities].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `Updated ${updated.mouldId}` });
    return { ok: true, data: updated };
  },

  setMouldStatus: (id, status, reason) => {
    const { db, session } = get();
    const existing = db.moulds.find((m) => m.id === id);
    if (!existing) return { ok: false, error: 'Mould not found.' };
    if (status === 'Maintenance Hold' || status === 'Under Repair') {
      const activeWo = db.workOrders.find(
        (w) => !w.archived && w.mouldRecordId === id && w.status === 'In Production'
      );
      if (activeWo) {
        return {
          ok: false,
          error: `Cannot place ${existing.mouldId} on ${status} while Work Order ${activeWo.workOrderNo} is In Production.`,
        };
      }
    }
    const updated: MouldRecord = {
      ...existing,
      status,
      lastMaintenanceDate:
        status === 'Available' && (existing.status === 'Maintenance Hold' || existing.status === 'Under Repair')
          ? todayIso()
          : existing.lastMaintenanceDate,
      history: [
        {
          id: makeId('H'),
          date: todayIso(),
          type: 'Status Change',
          summary: `Status changed from ${existing.status} to ${status}${reason ? ` — ${reason}` : ''}.`,
          actor: session.activeUserName,
        },
        ...existing.history,
      ],
      updatedAt: new Date().toISOString(),
    };
    const act = makeActivity(
      session,
      updated.branchId,
      'moulds',
      `Mould ${status}`,
      updated.mouldId,
      reason || `Changed status to ${status}.`
    );
    const nextDb = persistDb({
      ...db,
      moulds: db.moulds.map((m) => (m.id === id ? updated : m)),
      activities: [act, ...db.activities].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `${updated.mouldId} set to ${status}` });
    return { ok: true };
  },

  archiveMould: (id, archived) => {
    const { db, session } = get();
    const existing = db.moulds.find((m) => m.id === id);
    if (!existing) return { ok: false, error: 'Mould not found.' };
    if (archived) {
      const linkedActive = db.workOrders.find(
        (w) => !w.archived && w.mouldRecordId === id && !['Completed', 'Cancelled'].includes(w.status)
      );
      if (linkedActive) {
        return {
          ok: false,
          error: `Cannot archive while active Work Order ${linkedActive.workOrderNo} references this mould.`,
        };
      }
    }
    const nextDb = persistDb({
      ...db,
      moulds: db.moulds.map((m) =>
        m.id === id ? { ...m, archived, status: archived ? 'Archived' : 'Available', updatedAt: new Date().toISOString() } : m
      ),
      activities: [
        makeActivity(session, existing.branchId, 'moulds', archived ? 'Mould Archived' : 'Mould Restored', existing.mouldId, `${existing.mouldId} ${archived ? 'archived' : 'restored'}.`),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'info', title: `${existing.mouldId} ${archived ? 'archived' : 'restored'}` });
    return { ok: true };
  },

  // 02 Work Orders & Machine Schedule
  createWorkOrder: (input) => {
    const { db, session } = get();
    const mould = db.moulds.find((m) => m.id === input.mouldRecordId);
    if (!mould) return { ok: false, error: 'Selected mould does not exist.' };
    if (mould.archived || mould.status === 'Maintenance Hold' || mould.status === 'Under Repair') {
      return {
        ok: false,
        error: `Mould ${mould.mouldId} is currently "${mould.status}" and blocked from new scheduling.`,
      };
    }
    const machine = db.machines.find((m) => m.id === input.machineId);
    if (!machine) return { ok: false, error: 'Selected machine does not exist.' };
    if (machine.status === 'Offline' || machine.status === 'Maintenance') {
      return { ok: false, error: `Machine ${machine.code} is currently "${machine.status}".` };
    }
    const dupNo = db.workOrders.find(
      (w) => w.workOrderNo.toLowerCase() === input.workOrderNo.trim().toLowerCase()
    );
    if (dupNo) return { ok: false, error: `Work Order number "${input.workOrderNo}" already exists.` };
    if (input.endDate < input.startDate) {
      return { ok: false, error: 'End date cannot be earlier than start date.' };
    }

    const conflict = findScheduleConflict(db.workOrders, {
      machineId: machine.id,
      mouldCode: mould.mouldId,
      shift: input.shift,
      startDate: input.startDate,
      endDate: input.endDate,
    });
    if (conflict) {
      return {
        ok: false,
        error:
          conflict.type === 'machine'
            ? `Schedule conflict: Machine ${machine.code} is already assigned to ${conflict.order.workOrderNo} on ${input.shift} (${conflict.order.startDate} to ${conflict.order.endDate}).`
            : `Schedule conflict: Mould ${mould.mouldId} is already assigned to ${conflict.order.workOrderNo} on ${input.shift} (${conflict.order.startDate} to ${conflict.order.endDate}).`,
      };
    }

    const now = new Date().toISOString();
    const record: WorkOrder = {
      ...input,
      id: makeId('WO'),
      refCode: input.workOrderNo.trim().toUpperCase(),
      workOrderNo: input.workOrderNo.trim().toUpperCase(),
      sku: mould.productSku,
      mouldCode: mould.mouldId,
      archived: false,
      createdAt: now,
      updatedAt: now,
    };

    const nextMoulds = db.moulds.map((m) =>
      m.id === mould.id
        ? {
            ...m,
            status: record.status === 'In Production' ? ('In Use' as MouldStatus) : m.status,
            history: [
              {
                id: makeId('H'),
                date: todayIso(),
                type: 'Assigned' as const,
                summary: `Scheduled on ${record.workOrderNo} (${machine.code}, ${record.shift}).`,
                actor: session.activeUserName,
              },
              ...m.history,
            ],
            updatedAt: now,
          }
        : m
    );

    const act = makeActivity(
      session,
      record.branchId,
      'orders',
      'Work Order Created',
      record.workOrderNo,
      `Scheduled ${record.targetQty} ${record.unit} of ${record.sku} on ${machine.code} with ${mould.mouldId}.`
    );

    const nextDb = persistDb({
      ...db,
      moulds: nextMoulds,
      workOrders: [record, ...db.workOrders],
      activities: [act, ...db.activities].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `Work Order ${record.workOrderNo} scheduled` });
    return { ok: true, data: record };
  },

  updateWorkOrder: (id, patch) => {
    const { db, session } = get();
    const existing = db.workOrders.find((w) => w.id === id);
    if (!existing) return { ok: false, error: 'Work Order not found.' };

    const nextStart = patch.startDate ?? existing.startDate;
    const nextEnd = patch.endDate ?? existing.endDate;
    const nextMachineId = patch.machineId ?? existing.machineId;
    const nextShift = patch.shift ?? existing.shift;
    const nextMouldRecId = patch.mouldRecordId ?? existing.mouldRecordId;
    const mould = db.moulds.find((m) => m.id === nextMouldRecId);
    if (!mould) return { ok: false, error: 'Selected mould not found.' };
    if (nextEnd < nextStart) return { ok: false, error: 'End date cannot precede start date.' };

    const conflict = findScheduleConflict(db.workOrders, {
      id,
      machineId: nextMachineId,
      mouldCode: mould.mouldId,
      shift: nextShift,
      startDate: nextStart,
      endDate: nextEnd,
    });
    if (conflict) {
      return {
        ok: false,
        error: `Conflict with ${conflict.order.workOrderNo} on ${conflict.type}.`,
      };
    }

    const updated: WorkOrder = {
      ...existing,
      ...patch,
      sku: mould.productSku,
      mouldCode: mould.mouldId,
      updatedAt: new Date().toISOString(),
    };
    const nextDb = persistDb({
      ...db,
      workOrders: db.workOrders.map((w) => (w.id === id ? updated : w)),
      activities: [
        makeActivity(session, updated.branchId, 'orders', 'Work Order Updated', updated.workOrderNo, `Updated schedule or details for ${updated.workOrderNo}.`),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `Updated ${updated.workOrderNo}` });
    return { ok: true, data: updated };
  },

  setWorkOrderStatus: (id, status, note) => {
    const { db, session } = get();
    const existing = db.workOrders.find((w) => w.id === id);
    if (!existing) return { ok: false, error: 'Work Order not found.' };

    const now = new Date().toISOString();
    const nextOrders = db.workOrders.map((w) =>
      w.id === id ? { ...w, status, updatedAt: now } : w
    );

    // Sync mould status cleanly when moving into/out of production
    let nextMoulds = db.moulds;
    if (status === 'In Production') {
      nextMoulds = db.moulds.map((m) =>
        m.id === existing.mouldRecordId ? { ...m, status: 'In Use', updatedAt: now } : m
      );
    } else if (status === 'Completed' || status === 'Cancelled') {
      const otherActive = nextOrders.some(
        (w) =>
          !w.archived &&
          w.id !== id &&
          w.mouldRecordId === existing.mouldRecordId &&
          w.status === 'In Production'
      );
      if (!otherActive) {
        nextMoulds = db.moulds.map((m) =>
          m.id === existing.mouldRecordId && m.status === 'In Use'
            ? { ...m, status: 'Available', updatedAt: now }
            : m
        );
      }
    }

    const nextDb = persistDb({
      ...db,
      workOrders: nextOrders,
      moulds: nextMoulds,
      activities: [
        makeActivity(
          session,
          existing.branchId,
          'orders',
          `Order ${status}`,
          existing.workOrderNo,
          note || `Transitioned ${existing.workOrderNo} from ${existing.status} to ${status}.`
        ),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `${existing.workOrderNo} → ${status}` });
    return { ok: true };
  },

  archiveWorkOrder: (id, archived) => {
    const { db, session } = get();
    const existing = db.workOrders.find((w) => w.id === id);
    if (!existing) return { ok: false, error: 'Work Order not found.' };
    if (archived && existing.status === 'In Production') {
      return { ok: false, error: 'Cannot archive a Work Order that is currently In Production.' };
    }
    const nextDb = persistDb({
      ...db,
      workOrders: db.workOrders.map((w) =>
        w.id === id ? { ...w, archived, updatedAt: new Date().toISOString() } : w
      ),
      activities: [
        makeActivity(session, existing.branchId, 'orders', archived ? 'Order Archived' : 'Order Restored', existing.workOrderNo, `Archived flag set to ${archived}.`),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'info', title: `${existing.workOrderNo} ${archived ? 'archived' : 'restored'}` });
    return { ok: true };
  },

  // 03 Material Inventory
  createMaterialLot: (input) => {
    const { db, session } = get();
    const dup = db.materialLots.find(
      (l) => l.batchNo.toLowerCase() === input.batchNo.trim().toLowerCase()
    );
    if (dup) return { ok: false, error: `Batch number "${input.batchNo}" already exists.` };
    const now = new Date().toISOString();
    const id = makeId('LOT');
    const refCode = `ML-2026-${String(db.materialLots.length + 1).padStart(2, '0')}`;
    const lot: MaterialLot = {
      ...input,
      id,
      refCode,
      materialSku: input.materialSku.trim().toUpperCase(),
      batchNo: input.batchNo.trim().toUpperCase(),
      issuedQtyKg: 0,
      returnedQtyKg: 0,
      reservedQtyKg: 0,
      archived: false,
      movements: [
        {
          id: makeId('MV'),
          lotId: id,
          type: 'Receipt',
          qtyKg: input.receivedQtyKg,
          balanceAfterKg: input.receivedQtyKg,
          date: input.receivedDate,
          note: `Opening receipt from ${input.supplier}.`,
          actor: session.activeUserName,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    const nextDb = persistDb({
      ...db,
      materialLots: [lot, ...db.materialLots],
      activities: [
        makeActivity(session, lot.branchId, 'materials', 'Lot Received', lot.batchNo, `Received ${lot.receivedQtyKg} kg of ${lot.gradeLabel}.`),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `Material lot ${lot.batchNo} received` });
    return { ok: true, data: lot };
  },

  updateMaterialLot: (id, patch) => {
    const { db, session } = get();
    const existing = db.materialLots.find((l) => l.id === id);
    if (!existing) return { ok: false, error: 'Material lot not found.' };
    const updated: MaterialLot = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    const nextDb = persistDb({
      ...db,
      materialLots: db.materialLots.map((l) => (l.id === id ? updated : l)),
      activities: [
        makeActivity(session, updated.branchId, 'materials', 'Lot Updated', updated.batchNo, `Updated ${updated.batchNo}.`),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `Updated lot ${updated.batchNo}` });
    return { ok: true, data: updated };
  },

  recordMaterialMovement: ({ lotId, type, qtyKg, workOrderId, note }) => {
    const { db, session } = get();
    const lot = db.materialLots.find((l) => l.id === lotId);
    if (!lot) return { ok: false, error: 'Material lot not found.' };
    if (qtyKg <= 0) return { ok: false, error: 'Quantity must be greater than zero.' };

    const wo = workOrderId ? db.workOrders.find((w) => w.id === workOrderId) : undefined;
    const stock = getLotStockKg(lot);
    const available = getLotAvailableKg(lot);

    let issuedQtyKg = lot.issuedQtyKg;
    let returnedQtyKg = lot.returnedQtyKg;
    let reservedQtyKg = lot.reservedQtyKg;
    let receivedQtyKg = lot.receivedQtyKg;

    if (type === 'Issue') {
      if (lot.status === 'Quarantined') {
        return { ok: false, error: `Lot ${lot.batchNo} is Quarantined and cannot be issued.` };
      }
      if (qtyKg > stock) {
        return { ok: false, error: `Insufficient stock. On hand: ${stock} kg.` };
      }
      issuedQtyKg = round2(issuedQtyKg + qtyKg);
      if (wo && reservedQtyKg > 0) {
        reservedQtyKg = round2(Math.max(0, reservedQtyKg - Math.min(reservedQtyKg, qtyKg)));
      }
    } else if (type === 'Return') {
      if (qtyKg > issuedQtyKg - returnedQtyKg) {
        return { ok: false, error: `Return exceeds net issued quantity (${round2(issuedQtyKg - returnedQtyKg)} kg).` };
      }
      returnedQtyKg = round2(returnedQtyKg + qtyKg);
    } else if (type === 'Reserve') {
      if (lot.status === 'Quarantined') {
        return { ok: false, error: `Lot ${lot.batchNo} is Quarantined and cannot be reserved.` };
      }
      if (qtyKg > available) {
        return { ok: false, error: `Cannot reserve ${qtyKg} kg. Unreserved stock available: ${available} kg.` };
      }
      reservedQtyKg = round2(reservedQtyKg + qtyKg);
    } else if (type === 'Release') {
      if (qtyKg > reservedQtyKg) {
        return { ok: false, error: `Release exceeds reserved quantity (${reservedQtyKg} kg).` };
      }
      reservedQtyKg = round2(reservedQtyKg - qtyKg);
    } else if (type === 'Receipt') {
      receivedQtyKg = round2(receivedQtyKg + qtyKg);
    }

    const nextStock = round2(receivedQtyKg - issuedQtyKg + returnedQtyKg);
    const threshold = db.settings.lowStockThresholdKg || 100;
    let nextStatus = lot.status;
    if (lot.status !== 'Quarantined' && !lot.archived) {
      if (nextStock <= 0) nextStatus = 'Depleted';
      else if (nextStock < threshold) nextStatus = 'Low Stock';
      else if (reservedQtyKg >= nextStock) nextStatus = 'Reserved';
      else nextStatus = 'Available';
    }

    const movement = {
      id: makeId('MV'),
      lotId,
      type,
      qtyKg: round2(qtyKg),
      balanceAfterKg: nextStock,
      workOrderRef: wo?.workOrderNo,
      date: todayIso(),
      note: note.trim() || `${type} recorded`,
      actor: session.activeUserName,
    };

    const nextLot: MaterialLot = {
      ...lot,
      receivedQtyKg,
      issuedQtyKg,
      returnedQtyKg,
      reservedQtyKg,
      status: nextStatus,
      movements: [movement, ...lot.movements],
      updatedAt: new Date().toISOString(),
    };

    // Update work order reservation link if reserving
    let nextOrders = db.workOrders;
    if (type === 'Reserve' && wo) {
      nextOrders = db.workOrders.map((w) =>
        w.id === wo.id
          ? {
              ...w,
              reservedLotId: lot.id,
              reservedQtyKg: round2((w.reservedQtyKg || 0) + qtyKg),
              status: w.status === 'Scheduled' || w.status === 'Draft' ? 'Material Reserved' : w.status,
              updatedAt: new Date().toISOString(),
            }
          : w
      );
    }

    const nextDb = persistDb({
      ...db,
      materialLots: db.materialLots.map((l) => (l.id === lotId ? nextLot : l)),
      workOrders: nextOrders,
      activities: [
        makeActivity(
          session,
          lot.branchId,
          'materials',
          `Lot ${type}`,
          lot.batchNo,
          `${type} ${qtyKg} kg${wo ? ` for ${wo.workOrderNo}` : ''}. Balance: ${nextStock} kg.`
        ),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `${type} recorded (${qtyKg} kg)` });
    return { ok: true };
  },

  archiveMaterialLot: (id, archived) => {
    const { db, session } = get();
    const lot = db.materialLots.find((l) => l.id === id);
    if (!lot) return { ok: false, error: 'Material lot not found.' };
    if (archived && lot.reservedQtyKg > 0) {
      return { ok: false, error: `Cannot archive lot ${lot.batchNo} while ${lot.reservedQtyKg} kg is reserved.` };
    }
    const nextDb = persistDb({
      ...db,
      materialLots: db.materialLots.map((l) =>
        l.id === id ? { ...l, archived, status: archived ? 'Archived' : 'Available', updatedAt: new Date().toISOString() } : l
      ),
      activities: [
        makeActivity(session, lot.branchId, 'materials', archived ? 'Lot Archived' : 'Lot Restored', lot.batchNo, `Updated archive state.`),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'info', title: `${lot.batchNo} ${archived ? 'archived' : 'restored'}` });
    return { ok: true };
  },

  // 04 Shift Production Logs
  createShiftLog: (input) => {
    const { db, session } = get();
    const wo = db.workOrders.find((w) => w.id === input.workOrderId);
    if (!wo) return { ok: false, error: 'Selected work order not found.' };
    if (wo.status === 'Cancelled' || wo.archived) {
      return { ok: false, error: `Cannot log production against a ${wo.status} work order.` };
    }
    const mould = db.moulds.find((m) => m.id === wo.mouldRecordId);
    if (!mould) return { ok: false, error: 'Linked mould record missing.' };
    if (input.rejectQty > input.actualPieces) {
      return { ok: false, error: 'Reject quantity cannot exceed actual pieces produced.' };
    }

    const chosenLotId = input.lotId || wo.reservedLotId;
    let nextLots = db.materialLots;
    if (chosenLotId && input.inputQtyKg > 0) {
      const lot = db.materialLots.find((l) => l.id === chosenLotId);
      if (lot) {
        const stock = getLotStockKg(lot);
        if (input.inputQtyKg > stock) {
          return {
            ok: false,
            error: `Input qty (${input.inputQtyKg} kg) exceeds available lot stock (${stock} kg) on ${lot.batchNo}.`,
          };
        }
        const newIssued = round2(lot.issuedQtyKg + input.inputQtyKg);
        const newStock = round2(lot.receivedQtyKg - newIssued + lot.returnedQtyKg);
        const newReserved = round2(Math.max(0, lot.reservedQtyKg - Math.min(lot.reservedQtyKg, input.inputQtyKg)));
        const threshold = db.settings.lowStockThresholdKg || 100;
        nextLots = db.materialLots.map((l) =>
          l.id === lot.id
            ? {
                ...l,
                issuedQtyKg: newIssued,
                reservedQtyKg: newReserved,
                status: newStock <= 0 ? 'Depleted' : newStock < threshold ? 'Low Stock' : l.status,
                movements: [
                  {
                    id: makeId('MV'),
                    lotId: lot.id,
                    type: 'Issue',
                    qtyKg: input.inputQtyKg,
                    balanceAfterKg: newStock,
                    workOrderRef: wo.workOrderNo,
                    date: input.date,
                    note: `Issued via shift log on ${input.shift}`,
                    actor: session.activeUserName,
                  },
                  ...l.movements,
                ],
                updatedAt: new Date().toISOString(),
              }
            : l
        );
      }
    }

    const now = new Date().toISOString();
    const refCode = `SHF-2026-${String(db.shiftLogs.length + 1).padStart(3, '0')}`;
    const log: ShiftProductionLog = {
      ...input,
      id: makeId('SL'),
      refCode,
      branchId: wo.branchId,
      workOrderRef: wo.workOrderNo,
      machineId: wo.machineId,
      mouldCode: wo.mouldCode,
      mouldRecordId: wo.mouldRecordId,
      lotId: chosenLotId,
      cavityCountSnapshot: mould.cavityCount,
      status: input.status || 'Posted',
      archived: false,
      createdAt: now,
      updatedAt: now,
    };

    const nextMoulds = db.moulds.map((m) =>
      m.id === mould.id
        ? {
            ...m,
            totalRecordedCycles: m.totalRecordedCycles + input.enteredCycleCount,
            status: m.status === 'Available' ? ('In Use' as MouldStatus) : m.status,
            updatedAt: now,
          }
        : m
    );

    const nextOrders = db.workOrders.map((w) =>
      w.id === wo.id && (w.status === 'Scheduled' || w.status === 'Material Reserved' || w.status === 'Draft')
        ? { ...w, status: 'In Production' as WorkOrderStatus, updatedAt: now }
        : w
    );

    const nextDb = persistDb({
      ...db,
      shiftLogs: [log, ...db.shiftLogs],
      moulds: nextMoulds,
      materialLots: nextLots,
      workOrders: nextOrders,
      activities: [
        makeActivity(
          session,
          log.branchId,
          'production',
          'Shift Log Posted',
          log.refCode,
          `${wo.workOrderNo}: ${log.enteredCycleCount} cycles, ${log.actualPieces} pcs, ${log.rejectQty} rejects.`
        ),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `Shift log ${log.refCode} posted` });
    return { ok: true, data: log };
  },

  updateShiftLogStatus: (id, status, note) => {
    const { db, session } = get();
    const existing = db.shiftLogs.find((l) => l.id === id);
    if (!existing) return { ok: false, error: 'Shift log not found.' };
    const nextDb = persistDb({
      ...db,
      shiftLogs: db.shiftLogs.map((l) =>
        l.id === id ? { ...l, status, updatedAt: new Date().toISOString() } : l
      ),
      activities: [
        makeActivity(session, existing.branchId, 'production', `Shift Log ${status}`, existing.refCode, note || `Status changed to ${status}.`),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `${existing.refCode} → ${status}` });
    return { ok: true };
  },

  archiveShiftLog: (id, archived) => {
    const { db, session } = get();
    const existing = db.shiftLogs.find((l) => l.id === id);
    if (!existing) return { ok: false, error: 'Shift log not found.' };
    const nextDb = persistDb({
      ...db,
      shiftLogs: db.shiftLogs.map((l) =>
        l.id === id ? { ...l, archived, updatedAt: new Date().toISOString() } : l
      ),
      activities: [
        makeActivity(session, existing.branchId, 'production', archived ? 'Shift Log Archived' : 'Shift Log Restored', existing.refCode, 'Archive updated.'),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'info', title: `${existing.refCode} ${archived ? 'archived' : 'restored'}` });
    return { ok: true };
  },

  // 05 Inspection & Release
  createInspection: (input) => {
    const { db, session } = get();
    const wo = db.workOrders.find((w) => w.id === input.workOrderId);
    if (!wo) return { ok: false, error: 'Selected work order not found.' };
    if (input.acceptedQty + input.rejectedQty > input.inspectedQty) {
      return { ok: false, error: 'Accepted + Rejected cannot exceed Inspected quantity.' };
    }
    if (input.packedQty > input.acceptedQty) {
      return { ok: false, error: 'Packed quantity cannot exceed Accepted quantity.' };
    }
    const now = new Date().toISOString();
    const refCode = `QC-2026-${String(db.inspections.length + 1).padStart(3, '0')}`;
    const record: InspectionRecord = {
      ...input,
      id: makeId('INSP'),
      refCode,
      branchId: wo.branchId,
      workOrderRef: wo.workOrderNo,
      sku: wo.sku,
      batchRef: input.batchRef.trim().toUpperCase(),
      dispatchedQty: 0,
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
    const nextDb = persistDb({
      ...db,
      inspections: [record, ...db.inspections],
      activities: [
        makeActivity(
          session,
          record.branchId,
          'inspection',
          'Inspection Logged',
          record.refCode,
          `Batch ${record.batchRef}: ${record.acceptedQty} accepted, ${record.rejectedQty} rejected (${record.releaseStatus}).`
        ),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `Inspection ${record.refCode} saved` });
    return { ok: true, data: record };
  },

  updateInspection: (id, patch) => {
    const { db, session } = get();
    const existing = db.inspections.find((i) => i.id === id);
    if (!existing) return { ok: false, error: 'Inspection record not found.' };
    const inspected = patch.inspectedQty ?? existing.inspectedQty;
    const accepted = patch.acceptedQty ?? existing.acceptedQty;
    const rejected = patch.rejectedQty ?? existing.rejectedQty;
    const packed = patch.packedQty ?? existing.packedQty;
    if (accepted + rejected > inspected) {
      return { ok: false, error: 'Accepted + Rejected cannot exceed Inspected quantity.' };
    }
    if (packed > accepted) {
      return { ok: false, error: 'Packed quantity cannot exceed Accepted quantity.' };
    }
    if (accepted < existing.dispatchedQty) {
      return { ok: false, error: `Accepted qty cannot be less than already dispatched qty (${existing.dispatchedQty}).` };
    }
    const updated: InspectionRecord = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    const nextDb = persistDb({
      ...db,
      inspections: db.inspections.map((i) => (i.id === id ? updated : i)),
      activities: [
        makeActivity(session, updated.branchId, 'inspection', 'Inspection Updated', updated.refCode, `Updated batch ${updated.batchRef} (${updated.releaseStatus}).`),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `Updated ${updated.refCode}` });
    return { ok: true, data: updated };
  },

  setInspectionStatus: (id, status, note) => {
    const { db, session } = get();
    const existing = db.inspections.find((i) => i.id === id);
    if (!existing) return { ok: false, error: 'Inspection record not found.' };
    if (status === 'Released' && existing.acceptedQty <= 0) {
      return { ok: false, error: 'Enter accepted quantity > 0 before releasing the batch.' };
    }
    const updated: InspectionRecord = {
      ...existing,
      releaseStatus: status,
      packedQty: status === 'Released' && existing.packedQty === 0 ? existing.acceptedQty : existing.packedQty,
      inspectionNote: note ? `${existing.inspectionNote} | ${note}` : existing.inspectionNote,
      updatedAt: new Date().toISOString(),
    };
    const nextDb = persistDb({
      ...db,
      inspections: db.inspections.map((i) => (i.id === id ? updated : i)),
      activities: [
        makeActivity(session, updated.branchId, 'inspection', `Batch ${status}`, updated.refCode, note || `Status updated to ${status}.`),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `${existing.refCode} → ${status}` });
    return { ok: true };
  },

  archiveInspection: (id, archived) => {
    const { db, session } = get();
    const existing = db.inspections.find((i) => i.id === id);
    if (!existing) return { ok: false, error: 'Inspection record not found.' };
    if (archived && existing.dispatchedQty > 0) {
      return { ok: false, error: 'Cannot archive a batch with posted dispatches.' };
    }
    const nextDb = persistDb({
      ...db,
      inspections: db.inspections.map((i) =>
        i.id === id ? { ...i, archived, updatedAt: new Date().toISOString() } : i
      ),
      activities: [
        makeActivity(session, existing.branchId, 'inspection', archived ? 'Inspection Archived' : 'Inspection Restored', existing.refCode, 'Archive updated.'),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'info', title: `${existing.refCode} ${archived ? 'archived' : 'restored'}` });
    return { ok: true };
  },

  // 06 Dispatch & Costing
  createDispatch: (input) => {
    const { db, session } = get();
    const insp = db.inspections.find((i) => i.id === input.inspectionId);
    if (!insp) return { ok: false, error: 'Inspection batch not found.' };
    if (!['Released', 'Partially Released'].includes(insp.releaseStatus)) {
      return { ok: false, error: `Batch ${insp.batchRef} is "${insp.releaseStatus}" and cannot be dispatched yet.` };
    }
    const remaining = Math.max(0, insp.acceptedQty - insp.dispatchedQty);
    if (input.acceptedUnits > remaining) {
      return { ok: false, error: `Cannot dispatch ${input.acceptedUnits} pcs. Remaining released balance: ${remaining} pcs.` };
    }
    const dupInv = db.dispatches.find(
      (d) => d.status !== 'Voided' && d.invoiceNo.toLowerCase() === input.invoiceNo.trim().toLowerCase()
    );
    if (dupInv) return { ok: false, error: `Invoice number "${input.invoiceNo}" already exists.` };
    const wo = db.workOrders.find((w) => w.id === insp.workOrderId);
    if (!wo) return { ok: false, error: 'Linked work order missing.' };

    const now = new Date().toISOString();
    const refCode = `DSP-2026-${String(db.dispatches.length + 1).padStart(3, '0')}`;
    const lineAmount = round2(input.acceptedUnits * input.ratePerUnit);

    const record: DispatchRecord = {
      ...input,
      id: makeId('DSP'),
      refCode,
      branchId: insp.branchId,
      workOrderId: wo.id,
      workOrderRef: wo.workOrderNo,
      customer: wo.customer,
      lotRef: insp.batchRef,
      unit: wo.unit,
      invoiceNo: input.invoiceNo.trim().toUpperCase(),
      lineItems: [
        {
          id: makeId('LI'),
          description: `${wo.sku} (Batch ${insp.batchRef})`,
          sku: wo.sku,
          qty: input.acceptedUnits,
          unit: wo.unit,
          rate: input.ratePerUnit,
          amount: lineAmount,
        },
      ],
      status: 'Posted',
      archived: false,
      createdAt: now,
      updatedAt: now,
    };

    const totals = calcDispatchTotals(record);
    record.status =
      totals.balanceDue <= 0 ? 'Paid' : totals.totalCollected > 0 ? 'Partially Paid' : 'Posted';

    const nextInspections = db.inspections.map((i) =>
      i.id === insp.id
        ? { ...i, dispatchedQty: i.dispatchedQty + input.acceptedUnits, updatedAt: now }
        : i
    );

    const totalDispatchedForWo =
      nextInspections
        .filter((i) => i.workOrderId === wo.id && !i.archived)
        .reduce((sum, i) => sum + i.dispatchedQty, 0);

    const nextOrders = db.workOrders.map((w) =>
      w.id === wo.id && totalDispatchedForWo >= w.targetQty
        ? { ...w, status: 'Completed' as WorkOrderStatus, updatedAt: now }
        : w
    );

    const nextDb = persistDb({
      ...db,
      dispatches: [record, ...db.dispatches],
      inspections: nextInspections,
      workOrders: nextOrders,
      activities: [
        makeActivity(
          session,
          record.branchId,
          'dispatch',
          'Dispatch Posted',
          record.invoiceNo,
          `Dispatched ${record.acceptedUnits} ${record.unit} to ${record.customer} (${record.status}).`
        ),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `Dispatch ${record.invoiceNo} posted` });
    return { ok: true, data: record };
  },

  recordDispatchPayment: (id, amount, note) => {
    const { db, session } = get();
    const rec = db.dispatches.find((d) => d.id === id);
    if (!rec) return { ok: false, error: 'Dispatch record not found.' };
    if (rec.status === 'Voided') return { ok: false, error: 'Cannot record payment on a voided invoice.' };
    if (amount <= 0) return { ok: false, error: 'Payment amount must be greater than zero.' };

    const totals = calcDispatchTotals(rec);
    if (amount > totals.balanceDue + 0.01) {
      return { ok: false, error: `Amount exceeds balance due (${totals.balanceDue.toFixed(2)}).` };
    }

    const updated: DispatchRecord = {
      ...rec,
      paidAmount: round2(rec.paidAmount + amount),
      updatedAt: new Date().toISOString(),
    };
    const nextTotals = calcDispatchTotals(updated);
    updated.status = nextTotals.balanceDue <= 0.01 ? 'Paid' : 'Partially Paid';

    const nextDb = persistDb({
      ...db,
      dispatches: db.dispatches.map((d) => (d.id === id ? updated : d)),
      activities: [
        makeActivity(session, updated.branchId, 'dispatch', 'Payment Recorded', updated.invoiceNo, `Recorded ${db.settings.currencySymbol}${amount.toFixed(2)}. ${note || ''}`),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `Payment recorded on ${updated.invoiceNo}` });
    return { ok: true };
  },

  voidDispatch: (id, reason) => {
    const { db, session } = get();
    const rec = db.dispatches.find((d) => d.id === id);
    if (!rec) return { ok: false, error: 'Dispatch record not found.' };
    if (rec.status === 'Voided') return { ok: false, error: 'Invoice is already voided.' };

    const now = new Date().toISOString();
    const nextInspections = db.inspections.map((i) =>
      i.id === rec.inspectionId
        ? { ...i, dispatchedQty: Math.max(0, i.dispatchedQty - rec.acceptedUnits), updatedAt: now }
        : i
    );
    const nextDispatches = db.dispatches.map((d) =>
      d.id === id ? { ...d, status: 'Voided' as const, voidReason: reason.trim() || 'Reversed by user', updatedAt: now } : d
    );
    const nextDb = persistDb({
      ...db,
      dispatches: nextDispatches,
      inspections: nextInspections,
      activities: [
        makeActivity(session, rec.branchId, 'dispatch', 'Dispatch Voided', rec.invoiceNo, `Reversed dispatch (${rec.acceptedUnits} ${rec.unit}). Reason: ${reason}`),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'warning', title: `${rec.invoiceNo} voided & qty restored` });
    return { ok: true };
  },

  archiveDispatch: (id, archived) => {
    const { db, session } = get();
    const rec = db.dispatches.find((d) => d.id === id);
    if (!rec) return { ok: false, error: 'Dispatch record not found.' };
    const nextDb = persistDb({
      ...db,
      dispatches: db.dispatches.map((d) =>
        d.id === id ? { ...d, archived, updatedAt: new Date().toISOString() } : d
      ),
      activities: [
        makeActivity(session, rec.branchId, 'dispatch', archived ? 'Dispatch Archived' : 'Dispatch Restored', rec.invoiceNo, 'Archive updated.'),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'info', title: `${rec.invoiceNo} ${archived ? 'archived' : 'restored'}` });
    return { ok: true };
  },

  addCommMessage: (input) => {
    const { db, session } = get();
    const msg: CommMessage = {
      ...input,
      id: makeId('CM'),
      refCode: `MSG-2026-${String(db.communications.length + 1).padStart(3, '0')}`,
      createdAt: new Date().toISOString(),
    };
    const nextDb = persistDb({
      ...db,
      communications: [msg, ...db.communications],
      activities: [
        makeActivity(session, msg.branchId, 'communications', msg.status, msg.refCode, `${msg.channel} draft logged for ${msg.recipientAlias}.`),
        ...db.activities,
      ].slice(0, 200),
    });
    set({ db: nextDb });
    get().addToast({ type: 'success', title: `Notification demo saved (${msg.status})` });
    return msg;
  },

  updateCommStatus: (id, status) => {
    const { db } = get();
    const nextDb = persistDb({
      ...db,
      communications: db.communications.map((c) => (c.id === id ? { ...c, status } : c)),
    });
    set({ db: nextDb });
    get().addToast({ type: 'info', title: `Message marked "${status}" (local demo only)` });
  },

  restoreDatabase: (raw) => {
    const check = defaultRepository.validateSnapshot(raw);
    if (!check.ok) {
      return { ok: false, error: check.error };
    }
    const nextDb = persistDb(check.data);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', nextDb.settings.theme === 'dark');
    }
    set({ db: nextDb });
    get().addToast({ type: 'success', title: 'Backup restored successfully' });
    return { ok: true };
  },

  resetDemoData: () => {
    const fresh = createSeedDatabase();
    defaultRepository.save(fresh);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', fresh.settings.theme === 'dark');
    }
    const freshSession: SessionState = {
      activeRole: 'super_admin',
      activeUserName: ROLES.super_admin.defaultUser,
      activeBranchId: 'ALL',
    };
    saveSession(freshSession);
    set({ db: fresh, session: freshSession });
    get().addToast({ type: 'info', title: 'Demo data reset to initial dataset' });
  },
}));
