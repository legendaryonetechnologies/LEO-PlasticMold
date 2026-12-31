import { z } from 'zod';

export const mouldSchema = z.object({
  productSku: z.string().trim().min(2, 'Product SKU is required'),
  productName: z.string().trim().min(2, 'Product name is required'),
  revision: z.string().trim().min(1, 'Revision is required'),
  mouldId: z.string().trim().min(2, 'Mould ID is required'),
  cavityCount: z.coerce.number().int().min(1, 'Min 1 cavity').max(128, 'Max 128 cavities'),
  compatibleMachineLabel: z.string().trim().min(2, 'Compatible machine label is required'),
  maintenanceDate: z.string().min(1, 'Maintenance date is required'),
  status: z.enum(['Available', 'In Use', 'Maintenance Hold', 'Under Repair', 'Archived']),
  notes: z.string().optional().default(''),
});

export const workOrderSchema = z
  .object({
    customer: z.string().trim().min(2, 'Customer is required'),
    workOrderNo: z.string().trim().min(2, 'Work order reference is required'),
    mouldRecordId: z.string().min(1, 'Select a mould from the registry'),
    targetQty: z.coerce.number().int().min(1, 'Target qty must be positive').max(10000000),
    unit: z.string().trim().min(1, 'Unit is required'),
    machineId: z.string().min(1, 'Select a machine resource'),
    shift: z.enum([
      'Shift A (06:00–14:00)',
      'Shift B (14:00–22:00)',
      'Shift C (22:00–06:00)',
    ]),
    startDate: z.string().min(1, 'Start date is required'),
    endDate: z.string().min(1, 'End date is required'),
    priority: z.enum(['Standard', 'Urgent', 'Critical']),
    status: z.enum([
      'Draft',
      'Scheduled',
      'Material Reserved',
      'In Production',
      'Pending Inspection',
      'Completed',
      'On Hold',
      'Cancelled',
    ]),
    notes: z.string().optional().default(''),
  })
  .refine((data) => data.endDate >= data.startDate, {
    message: 'End date cannot be earlier than start date',
    path: ['endDate'],
  });

export const materialLotSchema = z.object({
  materialSku: z.string().trim().min(2, 'Material SKU is required'),
  gradeLabel: z.string().trim().min(2, 'Grade label is required'),
  batchNo: z.string().trim().min(2, 'Batch number is required'),
  supplier: z.string().trim().min(2, 'Supplier is required'),
  receivedQtyKg: z.coerce.number().positive('Received quantity must be > 0'),
  costPerKg: z.coerce.number().min(0, 'Cost cannot be negative'),
  receivedDate: z.string().min(1, 'Received date is required'),
  status: z.enum(['Available', 'Reserved', 'Low Stock', 'Depleted', 'Quarantined', 'Archived']),
  notes: z.string().optional().default(''),
});

export const shiftLogSchema = z
  .object({
    workOrderId: z.string().min(1, 'Select a work order'),
    lotId: z.string().optional(),
    shift: z.enum([
      'Shift A (06:00–14:00)',
      'Shift B (14:00–22:00)',
      'Shift C (22:00–06:00)',
    ]),
    date: z.string().min(1, 'Date is required'),
    enteredCycleCount: z.coerce.number().int().min(1, 'Cycle count must be >= 1'),
    actualPieces: z.coerce.number().int().min(0, 'Actual pieces cannot be negative'),
    inputQtyKg: z.coerce.number().min(0, 'Input qty cannot be negative'),
    rejectQty: z.coerce.number().int().min(0, 'Reject qty cannot be negative'),
    downtimeMinutes: z.coerce.number().int().min(0, 'Downtime cannot be negative').max(480, 'Max 480 mins per shift'),
    downtimeReason: z.string().optional().default('None'),
    operatorLabel: z.string().trim().min(2, 'Operator name/alias is required'),
    notes: z.string().optional().default(''),
  })
  .refine((data) => data.rejectQty <= data.actualPieces, {
    message: 'Reject quantity cannot exceed actual pieces produced',
    path: ['rejectQty'],
  });

export const inspectionSchema = z
  .object({
    workOrderId: z.string().min(1, 'Select a work order'),
    batchRef: z.string().trim().min(2, 'Batch reference is required'),
    inspectedQty: z.coerce.number().int().min(1, 'Inspected qty must be >= 1'),
    acceptedQty: z.coerce.number().int().min(0, 'Accepted qty cannot be negative'),
    rejectedQty: z.coerce.number().int().min(0, 'Rejected qty cannot be negative'),
    packedQty: z.coerce.number().int().min(0, 'Packed qty cannot be negative'),
    reviewer: z.string().trim().min(2, 'Reviewer is required'),
    inspectionNote: z.string().trim().min(3, 'Inspection note is required'),
    correctionRecord: z.string().optional().default(''),
    inspectionDate: z.string().min(1, 'Inspection date is required'),
    releaseStatus: z.enum([
      'Pending Review',
      'Hold',
      'Rework Logged',
      'Partially Released',
      'Released',
      'Rejected',
    ]),
  })
  .refine((d) => d.acceptedQty + d.rejectedQty <= d.inspectedQty, {
    message: 'Accepted + Rejected cannot exceed Inspected quantity',
    path: ['acceptedQty'],
  })
  .refine((d) => d.packedQty <= d.acceptedQty, {
    message: 'Packed quantity cannot exceed Accepted quantity',
    path: ['packedQty'],
  });

export const dispatchSchema = z
  .object({
    inspectionId: z.string().min(1, 'Select a released inspection batch'),
    acceptedUnits: z.coerce.number().int().min(1, 'Dispatch units must be >= 1'),
    ratePerUnit: z.coerce.number().min(0, 'Rate cannot be negative'),
    invoiceNo: z.string().trim().min(2, 'Invoice number is required'),
    invoiceDate: z.string().min(1, 'Invoice date is required'),
    dueDate: z.string().min(1, 'Due date is required'),
    discountAmount: z.coerce.number().min(0).default(0),
    taxLabel: z.string().trim().min(1).default('GST (Demo)'),
    taxRatePercent: z.coerce.number().min(0).max(50).default(18),
    extraCharges: z.coerce.number().min(0).default(0),
    materialCost: z.coerce.number().min(0).default(0),
    labourCost: z.coerce.number().min(0).default(0),
    paidAmount: z.coerce.number().min(0).default(0),
    depositAmount: z.coerce.number().min(0).default(0),
    notes: z.string().optional().default(''),
  })
  .refine((d) => d.dueDate >= d.invoiceDate, {
    message: 'Due date cannot be earlier than invoice date',
    path: ['dueDate'],
  });
