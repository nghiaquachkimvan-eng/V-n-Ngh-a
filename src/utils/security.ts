import type {
  PermissionAction,
  PermissionModule,
  RolePermissionMatrix,
  UserPermissionOverrides,
  UserRole,
} from '../types/pm';

export const ROLE_HIERARCHY: Record<UserRole, number> = {
  'Chủ sở hữu': 5,
  'Quản trị viên': 4,
  'Quản lý dự án': 3,
  'Nhân viên': 2,
  'Người xem': 1,
};

export const ALL_USER_ROLES: UserRole[] = [
  'Chủ sở hữu',
  'Quản trị viên',
  'Quản lý dự án',
  'Nhân viên',
  'Người xem',
];

export const MODULE_LABELS: Array<{ id: PermissionModule; label: string }> = [
  { id: 'projects', label: 'Dự án' },
  { id: 'tasks', label: 'Công việc' },
  { id: 'gantt', label: 'Gantt' },
  { id: 'resources', label: 'Nguồn lực' },
  { id: 'milestones', label: 'Mốc tiến độ' },
  { id: 'budget', label: 'Ngân sách & Chi phí' },
  { id: 'reports', label: 'Báo cáo' },
  { id: 'users', label: 'Người dùng' },
  { id: 'audit', label: 'Nhật ký' },
  { id: 'security', label: 'Cài đặt bảo mật' },
];

export const ACTION_LABELS: Array<{ id: PermissionAction; label: string }> = [
  { id: 'view', label: 'Xem' },
  { id: 'create', label: 'Tạo' },
  { id: 'edit', label: 'Sửa' },
  { id: 'delete', label: 'Xóa' },
  { id: 'export', label: 'Xuất' },
  { id: 'importExcel', label: 'Nhập Excel' },
  { id: 'backup', label: 'Sao lưu' },
  { id: 'restore', label: 'Phục hồi' },
];

export function evaluatePasswordStrength(password: string): {
  valid: boolean;
  error?: string;
  checks: { length: boolean; upper: boolean; lower: boolean; digit: boolean };
} {
  const checks = {
    length: password.length >= 10,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /[0-9]/.test(password),
  };
  if (!checks.length) return { valid: false, error: 'Mật khẩu tối thiểu 10 ký tự.', checks };
  if (!checks.upper) return { valid: false, error: 'Cần ít nhất 1 chữ hoa (A-Z).', checks };
  if (!checks.lower) return { valid: false, error: 'Cần ít nhất 1 chữ thường (a-z).', checks };
  if (!checks.digit) return { valid: false, error: 'Cần ít nhất 1 chữ số (0-9).', checks };
  return { valid: true, checks };
}

export function checkClientPermission(
  role: UserRole | undefined,
  matrix: RolePermissionMatrix | null,
  overrides: UserPermissionOverrides | undefined,
  module: PermissionModule,
  action: PermissionAction
): boolean {
  if (!role) return false;
  if (
    module === 'audit' &&
    ['create', 'edit', 'delete', 'restore', 'importExcel'].includes(action)
  ) {
    return false;
  }
  if (role === 'Chủ sở hữu') return true;
  if (!matrix) {
    // Offline fallback before server matrix is loaded
    if (role === 'Quản trị viên') return module !== 'security' || action === 'view';
    if (role === 'Quản lý dự án') {
      if (module === 'users' || module === 'security') return false;
      return action !== 'restore' && action !== 'delete';
    }
    if (role === 'Nhân viên') {
      if (module === 'budget' || module === 'users' || module === 'security') return false;
      return action === 'view' || (module === 'tasks' && action === 'edit');
    }
    return action === 'view' && !['budget', 'users', 'audit', 'security'].includes(module);
  }
  const ov = overrides?.[module]?.[action];
  if (typeof ov === 'boolean') return ov;
  return Boolean(matrix[role]?.[module]?.[action]);
}

export function formatVietnamTime(isoUtc: string | null | undefined): string {
  if (!isoUtc) return '';
  try {
    const d = new Date(isoUtc);
    if (Number.isNaN(d.getTime())) return isoUtc;
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return isoUtc;
  }
}

export function canManageUserRole(actor: UserRole | undefined, target: UserRole): boolean {
  if (!actor) return false;
  if (actor === 'Chủ sở hữu') return target !== 'Chủ sở hữu';
  return ROLE_HIERARCHY[actor] > ROLE_HIERARCHY[target];
}

export function getAssignableRoles(actor: UserRole | undefined): UserRole[] {
  if (!actor) return [];
  return ALL_USER_ROLES.filter((r) => {
    if (r === 'Chủ sở hữu') return false;
    if (actor === 'Chủ sở hữu') return true;
    return ROLE_HIERARCHY[actor] > ROLE_HIERARCHY[r];
  });
}
