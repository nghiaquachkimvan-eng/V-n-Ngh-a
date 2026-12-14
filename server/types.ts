export type UserRole =
  | 'Chủ sở hữu'
  | 'Quản trị viên'
  | 'Quản lý dự án'
  | 'Nhân viên'
  | 'Người xem';

export type PermissionModule =
  | 'projects'
  | 'tasks'
  | 'gantt'
  | 'resources'
  | 'milestones'
  | 'budget'
  | 'reports'
  | 'users'
  | 'audit'
  | 'security';

export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'export'
  | 'importExcel'
  | 'backup'
  | 'restore';

export type RolePermissionMatrix = Record<
  UserRole,
  Record<PermissionModule, Record<PermissionAction, boolean>>
>;

export type UserPermissionOverrides = Partial<
  Record<PermissionModule, Partial<Record<PermissionAction, boolean>>>
>;

export const ROLE_RANK: Record<UserRole, number> = {
  'Chủ sở hữu': 5,
  'Quản trị viên': 4,
  'Quản lý dự án': 3,
  'Nhân viên': 2,
  'Người xem': 1,
};

export const ALL_ROLES: UserRole[] = [
  'Chủ sở hữu',
  'Quản trị viên',
  'Quản lý dự án',
  'Nhân viên',
  'Người xem',
];

export const ALL_MODULES: PermissionModule[] = [
  'projects',
  'tasks',
  'gantt',
  'resources',
  'milestones',
  'budget',
  'reports',
  'users',
  'audit',
  'security',
];

export const ALL_ACTIONS: PermissionAction[] = [
  'view',
  'create',
  'edit',
  'delete',
  'export',
  'importExcel',
  'backup',
  'restore',
];

export const SYNC_COLLECTIONS = [
  'departments',
  'employees',
  'resources',
  'projects',
  'phases',
  'tasks',
  'subtasks',
  'dependencies',
  'milestones',
  'budgets',
  'expenses',
] as const;

export type SyncCollectionName = (typeof SYNC_COLLECTIONS)[number];

export interface DbUserRow {
  id: string;
  username: string;
  email: string;
  password_hash: string;
  full_name: string;
  role: UserRole;
  party_group: string;
  organization: string;
  employee_id: string;
  assigned_project_ids: string;
  active: number;
  must_change_password: number;
  failed_attempts: number;
  locked_until: string | null;
  totp_enabled: number;
  totp_secret_enc: string | null;
  totp_pending_enc: string | null;
  totp_failed_attempts: number;
  totp_locked_until: string | null;
  recovery_codes_hash: string;
  permission_overrides: string;
  created_at: string;
  updated_at: string;
  version: number;
  deleted_at: string | null;
}

export interface SafeUserDto {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: UserRole;
  partyGroup: string;
  organization: string;
  employeeId: string;
  assignedProjectIds: string[];
  active: boolean;
  mustChangePassword: boolean;
  totpEnabled: boolean;
  lockedUntil: string | null;
  permissionOverrides: UserPermissionOverrides;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface SecuritySettings {
  require2faAll: boolean;
  sessionTimeoutHours: number;
  maxLoginAttempts: number;
  lockoutMinutes: number;
  auditRetentionMonths: number;
  demoMode: boolean;
}
