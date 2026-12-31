import type {
  DispatchRecord,
  MaterialLot,
  ShiftProductionLog,
  WorkOrder,
} from '../types/domain';
import { round2 } from './format';

/** Authoritative stock on hand derived strictly from lot quantities. */
export function getLotStockKg(lot: Pick<MaterialLot, 'receivedQtyKg' | 'issuedQtyKg' | 'returnedQtyKg'>): number {
  return round2(lot.receivedQtyKg - lot.issuedQtyKg + lot.returnedQtyKg);
}

/** Unreserved stock currently free to reserve for another work order. */
export function getLotAvailableKg(
  lot: Pick<MaterialLot, 'receivedQtyKg' | 'issuedQtyKg' | 'returnedQtyKg' | 'reservedQtyKg'>
): number {
  return round2(getLotStockKg(lot) - lot.reservedQtyKg);
}

/** Lot inventory value at recorded cost per kg. */
export function getLotValue(lot: MaterialLot): number {
  return round2(getLotStockKg(lot) * lot.costPerKg);
}

/** Expected theoretical pieces from cycles × cavities (for comparison only). */
export function calcTheoreticalPieces(cycles: number, cavities: number): number {
  if (!Number.isFinite(cycles) || !Number.isFinite(cavities) || cycles < 0 || cavities < 0) return 0;
  return Math.round(cycles * cavities);
}

/** Recorded yield % = (actualPieces - rejectQty) / actualPieces * 100. */
export function calcYieldPercent(actualPieces: number, rejectQty: number): number {
  if (!Number.isFinite(actualPieces) || actualPieces <= 0) return 0;
  const good = Math.max(0, actualPieces - Math.max(0, rejectQty));
  return round2((good / actualPieces) * 100);
}

/** Reject rate % = rejectQty / actualPieces * 100. */
export function calcRejectRatePercent(actualPieces: number, rejectQty: number): number {
  if (!Number.isFinite(actualPieces) || actualPieces <= 0) return 0;
  return round2((Math.max(0, rejectQty) / actualPieces) * 100);
}

/** Good pieces produced in a shift log. */
export function getGoodPieces(log: Pick<ShiftProductionLog, 'actualPieces' | 'rejectQty'>): number {
  return Math.max(0, log.actualPieces - log.rejectQty);
}

/** Currency-safe invoice & costing totals for a dispatch record. */
export interface DispatchTotals {
  subtotal: number;
  discount: number;
  taxableAmount: number;
  taxAmount: number;
  extraCharges: number;
  grandTotal: number;
  totalRecordedCost: number;
  grossMargin: number;
  marginPercent: number;
  totalCollected: number;
  balanceDue: number;
}

export function calcDispatchTotals(record: DispatchRecord): DispatchTotals {
  const lineSubtotal =
    record.lineItems && record.lineItems.length > 0
      ? record.lineItems.reduce((sum, li) => sum + round2(li.qty * li.rate), 0)
      : round2(record.acceptedUnits * record.ratePerUnit);

  const subtotal = round2(lineSubtotal);
  const discount = round2(Math.min(Math.max(0, record.discountAmount), subtotal));
  const taxableAmount = round2(Math.max(0, subtotal - discount));
  const taxAmount = round2(taxableAmount * (Math.max(0, record.taxRatePercent) / 100));
  const extraCharges = round2(Math.max(0, record.extraCharges));
  const grandTotal = round2(taxableAmount + taxAmount + extraCharges);

  const totalRecordedCost = round2(Math.max(0, record.materialCost) + Math.max(0, record.labourCost));
  const grossMargin = round2(taxableAmount - totalRecordedCost);
  const marginPercent = taxableAmount > 0 ? round2((grossMargin / taxableAmount) * 100) : 0;

  const totalCollected = round2(Math.max(0, record.paidAmount) + Math.max(0, record.depositAmount));
  const balanceDue = round2(Math.max(0, grandTotal - totalCollected));

  return {
    subtotal,
    discount,
    taxableAmount,
    taxAmount,
    extraCharges,
    grandTotal,
    totalRecordedCost,
    grossMargin,
    marginPercent,
    totalCollected,
    balanceDue,
  };
}

/** Checks if two inclusive YYYY-MM-DD ranges overlap. */
export function dateRangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

/** Detects duplicate machine or mould resource scheduling conflicts. */
export function findScheduleConflict(
  existingOrders: WorkOrder[],
  candidate: {
    id?: string;
    machineId: string;
    mouldCode: string;
    shift: string;
    startDate: string;
    endDate: string;
  }
): { type: 'machine' | 'mould'; order: WorkOrder } | null {
  for (const wo of existingOrders) {
    if (wo.archived) continue;
    if (wo.id === candidate.id) continue;
    if (wo.status === 'Cancelled' || wo.status === 'Completed') continue;
    if (wo.shift !== candidate.shift) continue;
    if (!dateRangesOverlap(wo.startDate, wo.endDate, candidate.startDate, candidate.endDate)) continue;

    if (wo.machineId === candidate.machineId) {
      return { type: 'machine', order: wo };
    }
    if (wo.mouldCode === candidate.mouldCode) {
      return { type: 'mould', order: wo };
    }
  }
  return null;
}

/** Determines whether a mould's maintenance date is overdue or due soon. */
export function getMaintenanceFlag(
  maintenanceDate: string,
  todayStr: string = new Date().toISOString().slice(0, 10)
): 'overdue' | 'due_soon' | 'ok' {
  if (!maintenanceDate) return 'ok';
  if (maintenanceDate < todayStr) return 'overdue';
  const diffMs = new Date(maintenanceDate).getTime() - new Date(todayStr).getTime();
  const diffDays = diffMs / (1000 * 60 * 60 * 24);
  if (diffDays <= 7) return 'due_soon';
  return 'ok';
}
