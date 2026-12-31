import type { ModuleKey, PermissionAction, RoleId } from '../types/domain';

export interface RoleDefinition {
  id: RoleId;
  label: string;
  shortLabel: string;
  defaultUser: string;
  description: string;
  modules: Partial<Record<ModuleKey, PermissionAction[]>>;
}

const ALL_ACTIONS: PermissionAction[] = [
  'view',
  'create',
  'edit',
  'approve',
  'review',
  'archive',
  'export',
  'configure',
];

const ALL_MODULES: ModuleKey[] = [
  'dashboard',
  'moulds',
  'orders',
  'materials',
  'production',
  'inspection',
  'dispatch',
  'reports',
  'communications',
  'assistant',
  'settings',
];

function fullAccess(): Partial<Record<ModuleKey, PermissionAction[]>> {
  const map: Partial<Record<ModuleKey, PermissionAction[]>> = {};
  for (const m of ALL_MODULES) {
    map[m] = [...ALL_ACTIONS];
  }
  return map;
}

export const ROLES: Record<RoleId, RoleDefinition> = {
  super_admin: {
    id: 'super_admin',
    label: 'Super Admin',
    shortLabel: 'Super Admin',
    defaultUser: 'Karthik Subramanian',
    description: 'Full access across all branches, modules, approvals and system settings.',
    modules: fullAccess(),
  },
  business_admin: {
    id: 'business_admin',
    label: 'Business Admin',
    shortLabel: 'Bus. Admin',
    defaultUser: 'Meenakshi Sundaram',
    description: 'Operational and financial administration across configured sites.',
    modules: fullAccess(),
  },
  factory_owner: {
    id: 'factory_owner',
    label: 'Factory Owner',
    shortLabel: 'Owner',
    defaultUser: 'Senthil Murugan',
    description: 'Executive oversight, approvals, reports, costing and settings.',
    modules: {
      dashboard: ['view', 'export'],
      moulds: ['view', 'approve', 'export'],
      orders: ['view', 'approve', 'export'],
      materials: ['view', 'approve', 'export'],
      production: ['view', 'review', 'export'],
      inspection: ['view', 'approve', 'export'],
      dispatch: ['view', 'approve', 'export'],
      reports: ['view', 'export'],
      communications: ['view', 'create'],
      assistant: ['view'],
      settings: ['view', 'configure'],
    },
  },
  planner: {
    id: 'planner',
    label: 'Planner',
    shortLabel: 'Planner',
    defaultUser: 'Divya Krishnan',
    description: 'Plans work orders, assigns machines/moulds and reserves polymer lots.',
    modules: {
      dashboard: ['view'],
      moulds: ['view'],
      orders: ['view', 'create', 'edit', 'approve', 'archive', 'export'],
      materials: ['view', 'create', 'edit'],
      production: ['view', 'export'],
      inspection: ['view'],
      dispatch: ['view'],
      reports: ['view', 'export'],
      communications: ['view', 'create'],
      assistant: ['view'],
    },
  },
  shift_recorder: {
    id: 'shift_recorder',
    label: 'Shift Recorder',
    shortLabel: 'Shift Rec.',
    defaultUser: 'Arjun Prakash',
    description: 'Logs shift cycle counts, pieces, material inputs, rejects and downtime.',
    modules: {
      dashboard: ['view'],
      moulds: ['view'],
      orders: ['view'],
      materials: ['view', 'edit'],
      production: ['view', 'create', 'edit', 'export'],
      inspection: ['view'],
      assistant: ['view'],
    },
  },
  mould_store_clerk: {
    id: 'mould_store_clerk',
    label: 'Mould Store Clerk',
    shortLabel: 'Mould Clerk',
    defaultUser: 'Bala Chandran',
    description: 'Maintains product & mould registry, maintenance holds and material stock.',
    modules: {
      dashboard: ['view'],
      moulds: ['view', 'create', 'edit', 'archive', 'export'],
      orders: ['view'],
      materials: ['view', 'create', 'edit', 'export'],
      production: ['view'],
      assistant: ['view'],
    },
  },
  qc_reviewer: {
    id: 'qc_reviewer',
    label: 'QC Reviewer',
    shortLabel: 'QC Review',
    defaultUser: 'Priya Narayanan',
    description: 'Manual batch inspection, hold/rework records and stock release sign-off.',
    modules: {
      dashboard: ['view'],
      moulds: ['view'],
      orders: ['view'],
      materials: ['view'],
      production: ['view', 'review'],
      inspection: ['view', 'create', 'edit', 'review', 'approve', 'export'],
      reports: ['view', 'export'],
      communications: ['view', 'create'],
      assistant: ['view'],
    },
  },
  accountant: {
    id: 'accountant',
    label: 'Accountant',
    shortLabel: 'Accountant',
    defaultUser: 'Lakshmi Venkatesh',
    description: 'Handles dispatches, invoicing, payments, recorded costing and exports.',
    modules: {
      dashboard: ['view', 'export'],
      orders: ['view'],
      materials: ['view', 'export'],
      inspection: ['view'],
      dispatch: ['view', 'create', 'edit', 'approve', 'archive', 'export'],
      reports: ['view', 'export'],
      communications: ['view', 'create'],
      assistant: ['view'],
    },
  },
  employee: {
    id: 'employee',
    label: 'Employee',
    shortLabel: 'Employee',
    defaultUser: 'Vignesh Kumar',
    description: 'Read-only operational visibility with limited shift note access.',
    modules: {
      dashboard: ['view'],
      moulds: ['view'],
      orders: ['view'],
      materials: ['view'],
      production: ['view'],
      inspection: ['view'],
      assistant: ['view'],
    },
  },
};

export const ROLE_LIST: RoleDefinition[] = Object.values(ROLES);

export function can(role: RoleId, module: ModuleKey, action: PermissionAction = 'view'): boolean {
  const perms = ROLES[role]?.modules[module];
  if (!perms) return false;
  return perms.includes(action);
}
