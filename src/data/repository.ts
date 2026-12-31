import type { AppDatabase } from '../types/domain';

export const DB_STORAGE_KEY = 'leo_plasticmold_db_v1';
export const SESSION_STORAGE_KEY = 'leo_plasticmold_session_v1';
export const CURRENT_SCHEMA_VERSION = 1;

/**
 * Future-integration-ready persistence interface.
 * Replace LocalStorageRepository with an HTTP/REST/GraphQL adapter when
 * connecting an authorized production backend later.
 */
export interface PlasticMoldRepository {
  load(): AppDatabase | null;
  save(db: AppDatabase): void;
  clear(): void;
  validateSnapshot(raw: unknown): { ok: true; data: AppDatabase } | { ok: false; error: string };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export class LocalStorageRepository implements PlasticMoldRepository {
  private readonly key: string;

  constructor(key = DB_STORAGE_KEY) {
    this.key = key;
  }

  load(): AppDatabase | null {
    try {
      const raw = window.localStorage.getItem(this.key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const checked = this.validateSnapshot(parsed);
      return checked.ok ? checked.data : null;
    } catch {
      return null;
    }
  }

  save(db: AppDatabase): void {
    try {
      const payload: AppDatabase = {
        ...db,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        lastSavedAt: new Date().toISOString(),
      };
      window.localStorage.setItem(this.key, JSON.stringify(payload));
    } catch (err) {
      console.error('LEO PlasticMold local save error:', err);
    }
  }

  clear(): void {
    try {
      window.localStorage.removeItem(this.key);
    } catch {
      // ignore storage errors
    }
  }

  validateSnapshot(raw: unknown): { ok: true; data: AppDatabase } | { ok: false; error: string } {
    if (!isObject(raw)) {
      return { ok: false, error: 'Backup file must be a JSON object.' };
    }
    const requiredArrays = [
      'branches',
      'machines',
      'moulds',
      'workOrders',
      'materialLots',
      'shiftLogs',
      'inspections',
      'dispatches',
      'activities',
      'communications',
    ];
    for (const field of requiredArrays) {
      if (!Array.isArray(raw[field])) {
        return { ok: false, error: `Missing or invalid collection: "${field}".` };
      }
    }
    if (!isObject(raw.settings)) {
      return { ok: false, error: 'Missing or invalid "settings" object.' };
    }

    const db = raw as unknown as AppDatabase;

    // Relationship integrity checks
    const branchIds = new Set(db.branches.map((b) => b.id));
    const mouldIds = new Set(db.moulds.map((m) => m.id));
    const woIds = new Set(db.workOrders.map((w) => w.id));
    const inspIds = new Set(db.inspections.map((i) => i.id));

    for (const m of db.moulds) {
      if (!branchIds.has(m.branchId)) {
        return { ok: false, error: `Mould ${m.mouldId} references unknown branch "${m.branchId}".` };
      }
    }
    for (const wo of db.workOrders) {
      if (!mouldIds.has(wo.mouldRecordId)) {
        return { ok: false, error: `Work order ${wo.workOrderNo} references missing mould record.` };
      }
    }
    for (const log of db.shiftLogs) {
      if (!woIds.has(log.workOrderId)) {
        return { ok: false, error: `Shift log ${log.refCode} references missing work order.` };
      }
    }
    for (const insp of db.inspections) {
      if (!woIds.has(insp.workOrderId)) {
        return { ok: false, error: `Inspection ${insp.refCode} references missing work order.` };
      }
    }
    for (const disp of db.dispatches) {
      if (!inspIds.has(disp.inspectionId)) {
        return { ok: false, error: `Dispatch ${disp.refCode} references missing inspection batch.` };
      }
    }

    return { ok: true, data: db };
  }
}

export const defaultRepository: PlasticMoldRepository = new LocalStorageRepository();
