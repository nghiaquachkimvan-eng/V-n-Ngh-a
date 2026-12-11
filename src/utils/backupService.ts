import type { AppDatabaseSnapshot } from '../types/pm';

export const BACKUP_APP_IDENTIFIER = 'MPMS_ENTERPRISE_BACKUP';
export const BACKUP_SCHEMA_VERSION = 1;

export const REQUIRED_SNAPSHOT_COLLECTIONS: Array<keyof AppDatabaseSnapshot> = [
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
  'users',
  'activityLogs',
];

export interface BackupRecordCounts {
  projects: number;
  phases: number;
  tasks: number;
  subtasks: number;
  employees: number;
  milestones: number;
  expenses: number;
  users: number;
}

export interface BackupPackage {
  appIdentifier: typeof BACKUP_APP_IDENTIFIER;
  appName: string;
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  recordCounts: BackupRecordCounts;
  data: AppDatabaseSnapshot;
}

export interface BackupValidationSuccess {
  ok: true;
  preview: {
    exportedAt: string;
    appVersion: string;
    counts: BackupRecordCounts;
  };
  snapshot: AppDatabaseSnapshot;
  errors: [];
}

export interface BackupValidationFailure {
  ok: false;
  errors: string[];
}

export type BackupValidationResult = BackupValidationSuccess | BackupValidationFailure;

export function computeBackupCounts(snapshot: AppDatabaseSnapshot): BackupRecordCounts {
  return {
    projects: snapshot.projects.length,
    phases: snapshot.phases.length,
    tasks: snapshot.tasks.length,
    subtasks: snapshot.subtasks.length,
    employees: snapshot.employees.length,
    milestones: snapshot.milestones.length,
    expenses: snapshot.expenses.length,
    users: snapshot.users.length,
  };
}

export function createBackupPayload(
  snapshot: AppDatabaseSnapshot,
  appVersion = '1.0.0',
  exportedAt = new Date().toISOString()
): BackupPackage {
  return {
    appIdentifier: BACKUP_APP_IDENTIFIER,
    appName: 'Multi-Project Management System (MPMS)',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appVersion,
    exportedAt,
    recordCounts: computeBackupCounts(snapshot),
    data: snapshot,
  };
}

export function serializeBackupJson(snapshot: AppDatabaseSnapshot, appVersion = '1.0.0'): string {
  const pkg = createBackupPayload(snapshot, appVersion);
  return JSON.stringify(pkg, null, 2);
}

export function generateBackupFileName(now = new Date()): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mi = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `MPMS_SAO_LUU_${yyyy}${mm}${dd}_${hh}${mi}${ss}.json`;
}

export function parseAndValidateBackupJson(rawText: string): BackupValidationResult {
  const errors: string[] = [];
  let parsed: unknown;

  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      errors: ['Tệp không phải định dạng JSON hợp lệ hoặc đã bị hỏng cấu trúc.'],
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      errors: ['Cấu trúc gốc của tệp sao lưu không hợp lệ.'],
    };
  }

  const obj = parsed as Record<string, unknown>;

  if (obj.appIdentifier !== BACKUP_APP_IDENTIFIER) {
    errors.push('Tệp JSON không thuộc hệ thống Multi-Project Management System (thiếu mã định danh MPMS).');
  }

  if (typeof obj.schemaVersion !== 'number' || obj.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    errors.push(`Phiên bản cấu trúc sao lưu không tương thích (yêu cầu v${BACKUP_SCHEMA_VERSION}).`);
  }

  const data = obj.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    errors.push('Thiếu khối dữ liệu "data" trong bản sao lưu.');
    return { ok: false, errors };
  }

  const dataObj = data as Record<string, unknown>;
  for (const key of REQUIRED_SNAPSHOT_COLLECTIONS) {
    if (!Array.isArray(dataObj[key])) {
      errors.push(`Thiếu hoặc sai định dạng danh sách "${key}".`);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const snapshot = dataObj as unknown as AppDatabaseSnapshot;

  if (snapshot.users.length === 0 || !snapshot.users.some((u) => u.active)) {
    errors.push('Bản sao lưu phải chứa ít nhất 1 tài khoản đang hoạt động để đảm bảo truy cập hệ thống.');
  }

  for (let i = 0; i < snapshot.projects.length; i++) {
    const p = snapshot.projects[i];
    if (!p || typeof p.id !== 'string' || typeof p.name !== 'string' || !p.name.trim()) {
      errors.push(`Dự án tại vị trí #${i + 1} bị thiếu mã ID hoặc tên dự án.`);
      break;
    }
  }

  for (let i = 0; i < snapshot.tasks.length; i++) {
    const t = snapshot.tasks[i];
    if (!t || typeof t.id !== 'string' || typeof t.projectId !== 'string' || typeof t.name !== 'string') {
      errors.push(`Công việc tại vị trí #${i + 1} bị thiếu thông tin liên kết bắt buộc.`);
      break;
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    preview: {
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
      appVersion: typeof obj.appVersion === 'string' ? obj.appVersion : '1.0.0',
      counts: computeBackupCounts(snapshot),
    },
    snapshot,
    errors: [],
  };
}

export interface ExportBackupOutcome {
  canceled: boolean;
  fileName: string;
  savedPath?: string;
  autoBackupPath?: string;
}

export async function exportBackupFile(
  snapshot: AppDatabaseSnapshot,
  appVersion = '1.0.0'
): Promise<ExportBackupOutcome> {
  const fileName = generateBackupFileName();
  const jsonContent = serializeBackupJson(snapshot, appVersion);

  if (typeof window !== 'undefined' && window.electronAPI?.isElectron) {
    const res = await window.electronAPI.saveBackupFile(fileName, jsonContent);
    return {
      canceled: res.canceled,
      fileName,
      savedPath: res.filePath,
      autoBackupPath: res.autoBackupPath,
    };
  }

  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);

  return {
    canceled: false,
    fileName,
  };
}
