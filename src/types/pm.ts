export type PriorityLevel = 'Cao' | 'Trung bình' | 'Thấp';

export type ProjectStatus =
  | 'Chưa bắt đầu'
  | 'Đang thực hiện'
  | 'Hoàn thành'
  | 'Tạm dừng';

export type TaskStatus =
  | 'Chưa bắt đầu'
  | 'Đang thực hiện'
  | 'Hoàn thành'
  | 'Tạm dừng'
  | 'Quá hạn';

export type MilestoneStatus =
  | 'Chưa đạt'
  | 'Đang theo dõi'
  | 'Hoàn thành'
  | 'Trễ hạn';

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

export interface SyncMetaFields {
  version?: number;
  updatedAt?: string;
  updatedBy?: string;
  updatedByOrg?: string;
  deletedAt?: string | null;
}

export type StakeholderParty =
  | 'Ban điều hành'
  | 'Quản lý dự án'
  | 'Đội ngũ triển khai'
  | 'Đối tác & Nhà thầu'
  | 'Chủ đầu tư & Giám sát';

export type ResourceType = 'Máy móc' | 'Thiết bị' | 'Phần mềm' | 'Tài chính';

export interface Department extends SyncMetaFields {
  id: string;
  code: string;
  name: string;
  headEmployeeId: string;
  description: string;
}

export interface Employee extends SyncMetaFields {
  id: string;
  code: string;
  fullName: string;
  position: string;
  departmentId: string;
  teamName: string;
  skills: string[];
  dailyCapacityHours: number;
  hourlyRate: number;
  email: string;
}

export interface ResourceItem extends SyncMetaFields {
  id: string;
  code: string;
  name: string;
  type: ResourceType;
  departmentId: string;
  projectId: string | null;
  quantity: number;
  unit: string;
  unitCost: number;
  status: 'Sẵn sàng' | 'Đang sử dụng' | 'Bảo trì';
}

export interface Project extends SyncMetaFields {
  id: string;
  code: string;
  name: string;
  managerId: string;
  departmentId: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  budget: number; // VND
  priority: PriorityLevel;
  status: ProjectStatus;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface Phase extends SyncMetaFields {
  id: string;
  projectId: string;
  code: string;
  name: string;
  order: number;
}

export interface Task extends SyncMetaFields {
  id: string;
  code: string;
  name: string;
  projectId: string;
  phaseId: string;
  assigneeId: string;
  supervisorId: string;
  plannedStart: string; // YYYY-MM-DD
  plannedEnd: string; // YYYY-MM-DD
  actualStart: string; // '' if not started
  actualEnd: string; // '' if not completed
  weight: number; // Trọng số công việc (1-10)
  predecessorIds: string[]; // Công việc tiền nhiệm
  priority: PriorityLevel;
  status: TaskStatus;
  progress: number; // 0-100
  notes: string;
}

export interface Subtask extends SyncMetaFields {
  id: string;
  taskId: string;
  title: string;
  assigneeId: string;
  completed: boolean;
  dueDate: string;
}

export interface Dependency extends SyncMetaFields {
  id: string;
  projectId: string;
  fromTaskId: string;
  toTaskId: string;
  type: 'FS' | 'SS';
}

export interface Milestone extends SyncMetaFields {
  id: string;
  code: string;
  name: string;
  projectId: string;
  dueDate: string;
  actualDate: string;
  status: MilestoneStatus;
  ownerId: string;
  description: string;
}

export interface BudgetAllocation extends SyncMetaFields {
  id: string;
  projectId: string;
  plannedBudget: number;
  laborPlanned: number;
  equipmentPlanned: number;
  materialPlanned: number;
  incidentalPlanned: number;
}

export type ExpenseCategory = 'Nhân công' | 'Thiết bị' | 'Vật tư' | 'Phát sinh';

export interface Expense extends SyncMetaFields {
  id: string;
  projectId: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  date: string;
  recordedBy: string;
}

export interface UserAccount {
  id: string;
  username: string;
  password: string;
  email?: string;
  fullName: string;
  role: UserRole;
  partyGroup?: StakeholderParty;
  organization?: string;
  employeeId: string;
  assignedProjectIds: string[];
  active: boolean;
  mustChangePassword?: boolean;
  totpEnabled?: boolean;
  lockedUntil?: string | null;
  permissionOverrides?: UserPermissionOverrides;
  createdAt?: string;
  updatedAt?: string;
  version?: number;
}

export interface Session {
  id: string;
  userId: string;
  username: string;
  fullName: string;
  role: UserRole;
  ip: string;
  deviceLabel: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface SecuritySettings {
  require2faAll: boolean;
  sessionTimeoutHours: number;
  maxLoginAttempts: number;
  lockoutMinutes: number;
  auditRetentionMonths: number;
  demoMode: boolean;
}

export interface SecurityAlertItem {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category: string;
  title: string;
  message: string;
  userId?: string | null;
  ip?: string | null;
  createdAt: string;
  read: boolean;
}

export interface AuditDiffField {
  field: string;
  before: unknown;
  after: unknown;
}

export interface AuditLogEntry {
  seq: number;
  id: string;
  timestampUtc: string;
  userId: string;
  userName: string;
  userRole: string;
  ip: string;
  userAgent: string;
  action: string;
  module: string;
  entityType: string;
  entityId: string;
  entityName: string;
  projectId: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  diff: AuditDiffField[];
  result: 'success' | 'failure';
  requestId: string;
  prevHash: string;
  hash: string;
}

export type SyncCollectionName =
  | 'departments'
  | 'employees'
  | 'resources'
  | 'projects'
  | 'phases'
  | 'tasks'
  | 'subtasks'
  | 'dependencies'
  | 'milestones'
  | 'budgets'
  | 'expenses';

export interface SyncChange {
  collection: SyncCollectionName;
  id: string;
  op: 'upsert' | 'delete';
  baseVersion: number;
  baseData?: Record<string, unknown> | null;
  data?: Record<string, unknown> | null;
  forceOverwrite?: boolean;
  queuedAt?: string;
}

export interface SyncConflict {
  collection: SyncCollectionName;
  id: string;
  projectId: string | null;
  label: string;
  conflictingFields: string[];
  localData: Record<string, unknown>;
  serverData: Record<string, unknown>;
  serverVersion: number;
  serverUpdatedAt: string;
  serverUpdatedBy: string;
  serverUpdatedByOrg: string;
}

export interface SoftLockInfo {
  key: string;
  collection: SyncCollectionName;
  id: string;
  userId: string;
  userName: string;
  organization: string;
  expiresAt: string;
}

export interface OnlineUserInfo {
  userId: string;
  userName: string;
  role: string;
  organization: string;
  clientId: string;
  connectedAt: string;
}

export type SyncConnectionState = 'synced' | 'syncing' | 'offline' | 'conflict';

export interface ActivityLog {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  action: 'Tạo mới' | 'Cập nhật' | 'Xóa' | 'Sao chép' | 'Nhập Excel' | 'Xuất báo cáo' | 'Sao lưu' | 'Phục hồi' | 'Đăng nhập' | 'Đăng xuất';
  entityType: string;
  entityName: string;
  details: string;
}

export type AlertSeverity = 'critical' | 'warning' | 'info';
export type AlertCategory =
  | 'Công việc quá hạn'
  | 'Công việc sắp đến hạn'
  | 'Dự án chậm tiến độ'
  | 'Mốc tiến độ bị trễ'
  | 'Nhân sự quá tải'
  | 'Ngân sách vượt mức'
  | 'Công việc chưa phân công';

export interface SystemNotification {
  id: string;
  category: AlertCategory;
  severity: AlertSeverity;
  title: string;
  message: string;
  projectId?: string;
  taskId?: string;
  employeeId?: string;
  milestoneId?: string;
  createdAt: string;
  read: boolean;
}

export type AppRoute =
  | 'dashboard'
  | 'projects'
  | 'project-detail'
  | 'tasks'
  | 'gantt'
  | 'multiproject'
  | 'resources'
  | 'milestones'
  | 'budget'
  | 'alerts'
  | 'reports'
  | 'users'
  | 'permissions'
  | 'audit'
  | 'security';

export interface AppDatabaseSnapshot {
  departments: Department[];
  employees: Employee[];
  resources: ResourceItem[];
  projects: Project[];
  phases: Phase[];
  tasks: Task[];
  subtasks: Subtask[];
  dependencies: Dependency[];
  milestones: Milestone[];
  budgets: BudgetAllocation[];
  expenses: Expense[];
  users: UserAccount[];
  activityLogs: ActivityLog[];
}
