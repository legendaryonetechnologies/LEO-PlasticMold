import { describe, it, expect } from 'vitest';
import {
  calcDispatchTotals,
  calcRejectRatePercent,
  calcTheoreticalPieces,
  calcYieldPercent,
  findScheduleConflict,
  getLotAvailableKg,
  getLotStockKg,
  getMaintenanceFlag,
} from '../calculations';
import { can } from '../permissions';
import { createSeedDatabase } from '../../data/seed';
import { LocalStorageRepository } from '../../data/repository';

describe('LEO PlasticMold domain calculations', () => {
  it('reconciles polymer lot stock and free balance accurately', () => {
    const lot = { receivedQtyKg: 1000, issuedQtyKg: 350.5, returnedQtyKg: 25.5, reservedQtyKg: 200 };
    expect(getLotStockKg(lot)).toBe(675);
    expect(getLotAvailableKg(lot)).toBe(475);
  });

  it('computes theoretical pieces, yield %, and reject rate % safely', () => {
    expect(calcTheoreticalPieces(1250, 16)).toBe(20000);
    expect(calcYieldPercent(1000, 25)).toBe(97.5);
    expect(calcRejectRatePercent(1000, 25)).toBe(2.5);
    expect(calcYieldPercent(0, 0)).toBe(0);
  });

  it('detects machine and mould overlap conflicts on the same shift', () => {
    const db = createSeedDatabase();
    const activeOrder = db.workOrders.find((w) => w.status === 'In Production')!;
    const machineConflict = findScheduleConflict(db.workOrders, {
      machineId: activeOrder.machineId,
      mouldCode: 'MLD-OTHER-99',
      shift: activeOrder.shift,
      startDate: activeOrder.startDate,
      endDate: activeOrder.endDate,
    });
    expect(machineConflict?.type).toBe('machine');

    const mouldConflict = findScheduleConflict(db.workOrders, {
      machineId: 'MCH-OTHER',
      mouldCode: activeOrder.mouldCode,
      shift: activeOrder.shift,
      startDate: activeOrder.startDate,
      endDate: activeOrder.endDate,
    });
    expect(mouldConflict?.type).toBe('mould');
  });

  it('computes dispatch invoice totals, tax, margin and balance due', () => {
    const db = createSeedDatabase();
    const d = db.dispatches[0];
    const t = calcDispatchTotals(d);
    expect(t.subtotal).toBe(45000);
    expect(t.taxableAmount).toBe(44500);
    expect(t.taxAmount).toBe(8010);
    expect(t.grandTotal).toBe(53260);
    expect(t.totalRecordedCost).toBe(26000);
    expect(t.grossMargin).toBe(18500);
    expect(t.totalCollected).toBe(30000);
    expect(t.balanceDue).toBe(23260);
  });

  it('flags overdue maintenance dates', () => {
    expect(getMaintenanceFlag('2026-12-01', '2026-12-10')).toBe('overdue');
    expect(getMaintenanceFlag('2026-12-15', '2026-12-10')).toBe('due_soon');
    expect(getMaintenanceFlag('2027-02-01', '2026-12-10')).toBe('ok');
  });
});

describe('Role permissions matrix', () => {
  it('enforces demo role boundaries', () => {
    expect(can('super_admin', 'settings', 'configure')).toBe(true);
    expect(can('shift_recorder', 'production', 'create')).toBe(true);
    expect(can('shift_recorder', 'dispatch', 'create')).toBe(false);
    expect(can('qc_reviewer', 'inspection', 'approve')).toBe(true);
    expect(can('accountant', 'dispatch', 'create')).toBe(true);
    expect(can('employee', 'moulds', 'edit')).toBe(false);
  });
});

describe('Repository snapshot validation', () => {
  it('accepts valid seed snapshot and rejects corrupted backup', () => {
    const repo = new LocalStorageRepository();
    const seed = createSeedDatabase();
    expect(repo.validateSnapshot(seed).ok).toBe(true);
    expect(repo.validateSnapshot({ bad: true }).ok).toBe(false);
    expect(repo.validateSnapshot('not-an-object').ok).toBe(false);
  });
});
