export type RoleId =
  | 'super_admin'
  | 'business_admin'
  | 'factory_owner'
  | 'planner'
  | 'shift_recorder'
  | 'mould_store_clerk'
  | 'qc_reviewer'
  | 'accountant'
  | 'employee';

export type ModuleKey =
  | 'dashboard'
  | 'moulds'
  | 'orders'
  | 'materials'
  | 'production'
  | 'inspection'
  | 'dispatch'
  | 'reports'
  | 'communications'
  | 'assistant'
  | 'settings';

export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'approve'
  | 'review'
  | 'archive'
  | 'export'
  | 'configure';

export type BranchId = string;

export interface Branch {
  id: BranchId;
  code: string;
  name: string;
  city: string;
  state: string;
  active: boolean;
}

export interface MachineResource {
  id: string;
  code: string;
  label: string;
  branchId: BranchId;
  tonnageLabel: string;
  bay: string;
  status: 'Active' | 'Idle' | 'Maintenance' | 'Offline';
  notes?: string;
}

export type MouldStatus =
  | 'Available'
  | 'In Use'
  | 'Maintenance Hold'
  | 'Under Repair'
  | 'Archived';

export interface MouldHistoryEvent {
  id: string;
  date: string;
  type: 'Created' | 'Updated' | 'Maintenance' | 'Status Change' | 'Assigned' | 'Released';
  summary: string;
  actor: string;
}

export interface MouldRecord {
  id: string;
  refCode: string;
  branchId: BranchId;
  productSku: string;
  productName: string;
  revision: string;
  mouldId: string;
  cavityCount: number;
  compatibleMachineLabel: string;
  maintenanceDate: string;
  lastMaintenanceDate?: string;
  totalRecordedCycles: number;
  status: MouldStatus;
  notes: string;
  archived: boolean;
  history: MouldHistoryEvent[];
  createdAt: string;
  updatedAt: string;
}

export type WorkOrderStatus =
  | 'Draft'
  | 'Scheduled'
  | 'Material Reserved'
  | 'In Production'
  | 'Pending Inspection'
  | 'Completed'
  | 'On Hold'
  | 'Cancelled';

export type ShiftLabel = 'Shift A (06:00–14:00)' | 'Shift B (14:00–22:00)' | 'Shift C (22:00–06:00)';

export interface WorkOrder {
  id: string;
  refCode: string;
  branchId: BranchId;
  customer: string;
  workOrderNo: string;
  mouldRecordId: string;
  sku: string;
  targetQty: number;
  unit: string;
  mouldCode: string;
  machineId: string;
  shift: ShiftLabel;
  startDate: string;
  endDate: string;
  reservedLotId?: string;
  reservedQtyKg?: number;
  priority: 'Standard' | 'Urgent' | 'Critical';
  status: WorkOrderStatus;
  notes: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type MaterialLotStatus =
  | 'Available'
  | 'Reserved'
  | 'Low Stock'
  | 'Depleted'
  | 'Quarantined'
  | 'Archived';

export type MovementType = 'Receipt' | 'Reserve' | 'Issue' | 'Return' | 'Adjustment' | 'Release';

export interface MaterialMovement {
  id: string;
  lotId: string;
  type: MovementType;
  qtyKg: number;
  balanceAfterKg: number;
  workOrderRef?: string;
  date: string;
  note: string;
  actor: string;
}

export interface MaterialLot {
  id: string;
  refCode: string;
  branchId: BranchId;
  materialSku: string;
  gradeLabel: string;
  batchNo: string;
  supplier: string;
  receivedQtyKg: number;
  issuedQtyKg: number;
  returnedQtyKg: number;
  reservedQtyKg: number;
  costPerKg: number;
  receivedDate: string;
  status: MaterialLotStatus;
  notes: string;
  archived: boolean;
  movements: MaterialMovement[];
  createdAt: string;
  updatedAt: string;
}

export type ShiftLogStatus = 'Draft' | 'Posted' | 'Verified' | 'Flagged' | 'Voided';

export interface ShiftProductionLog {
  id: string;
  refCode: string;
  branchId: BranchId;
  workOrderId: string;
  workOrderRef: string;
  machineId: string;
  mouldCode: string;
  mouldRecordId: string;
  lotId?: string;
  shift: ShiftLabel;
  date: string;
  enteredCycleCount: number;
  cavityCountSnapshot: number;
  actualPieces: number;
  inputQtyKg: number;
  rejectQty: number;
  downtimeMinutes: number;
  downtimeReason: string;
  operatorLabel: string;
  status: ShiftLogStatus;
  notes: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ReleaseStatus =
  | 'Pending Review'
  | 'Hold'
  | 'Rework Logged'
  | 'Partially Released'
  | 'Released'
  | 'Rejected';

export interface InspectionRecord {
  id: string;
  refCode: string;
  branchId: BranchId;
  batchRef: string;
  workOrderId: string;
  workOrderRef: string;
  shiftLogId?: string;
  sku: string;
  inspectedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  packedQty: number;
  dispatchedQty: number;
  reviewer: string;
  inspectionNote: string;
  correctionRecord: string;
  inspectionDate: string;
  releaseStatus: ReleaseStatus;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type DispatchStatus =
  | 'Draft'
  | 'Posted'
  | 'Partially Paid'
  | 'Paid'
  | 'Voided';

export interface DispatchLineItem {
  id: string;
  description: string;
  sku: string;
  qty: number;
  unit: string;
  rate: number;
  amount: number;
}

export interface DispatchRecord {
  id: string;
  refCode: string;
  branchId: BranchId;
  workOrderId: string;
  workOrderRef: string;
  inspectionId: string;
  customer: string;
  lotRef: string;
  acceptedUnits: number;
  unit: string;
  ratePerUnit: number;
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string;
  discountAmount: number;
  taxLabel: string;
  taxRatePercent: number;
  extraCharges: number;
  materialCost: number;
  labourCost: number;
  paidAmount: number;
  depositAmount: number;
  lineItems: DispatchLineItem[];
  status: DispatchStatus;
  notes: string;
  voidReason?: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityEntry {
  id: string;
  timestamp: string;
  branchId: BranchId;
  module: ModuleKey;
  action: string;
  entityRef: string;
  actor: string;
  role: RoleId;
  details: string;
}

export interface CommTemplate {
  id: string;
  name: string;
  eventType: 'Work Order Scheduled' | 'Maintenance Due' | 'Inspection Released' | 'Invoice Posted' | 'Payment Follow-up';
  body: string;
}

export interface CommMessage {
  id: string;
  refCode: string;
  branchId: BranchId;
  recipientAlias: string;
  channel: 'WhatsApp Demo' | 'Local Reminder';
  eventType: CommTemplate['eventType'];
  relatedRef: string;
  message: string;
  status: 'Draft' | 'Simulated Sent' | 'Acknowledged';
  createdAt: string;
}

export interface AppSettings {
  companyName: string;
  productLabel: string;
  tagline: string;
  gstinPlaceholder: string;
  address: string;
  phonePlaceholder: string;
  emailPlaceholder: string;
  website: string;
  defaultBranchId: BranchId | 'ALL';
  currencySymbol: string;
  currencyCode: string;
  dateFormat: 'dd MMM yyyy' | 'yyyy-MM-dd' | 'dd/MM/yyyy';
  defaultTaxLabel: string;
  defaultTaxRatePercent: number;
  lowStockThresholdKg: number;
  workingHoursLabel: string;
  invoicePrefix: string;
  workOrderPrefix: string;
  theme: 'light' | 'dark';
  sidebarCollapsed: boolean;
  referenceGrades: string[];
  downtimeReasons: string[];
  customers: string[];
  suppliers: string[];
  templates: CommTemplate[];
}

export interface AppDatabase {
  schemaVersion: number;
  lastSavedAt: string;
  branches: Branch[];
  machines: MachineResource[];
  moulds: MouldRecord[];
  workOrders: WorkOrder[];
  materialLots: MaterialLot[];
  shiftLogs: ShiftProductionLog[];
  inspections: InspectionRecord[];
  dispatches: DispatchRecord[];
  activities: ActivityEntry[];
  communications: CommMessage[];
  settings: AppSettings;
}

export interface SessionState {
  activeRole: RoleId;
  activeUserName: string;
  activeBranchId: BranchId | 'ALL';
}
