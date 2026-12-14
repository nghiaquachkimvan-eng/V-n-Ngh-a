import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  ALL_ROLES,
  SYNC_COLLECTIONS,
  type DbUserRow,
  type RolePermissionMatrix,
  type SafeUserDto,
  type SecuritySettings,
  type SyncCollectionName,
  type UserPermissionOverrides,
  type UserRole,
} from '../types.ts';
import { buildDefaultPermissionMatrix, sanitizePermissionMatrix } from '../permissions/matrix.ts';
import { hashPassword } from '../auth/crypto.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function resolveDataDir(): string {
  const configured = process.env.DATA_DIR?.trim();
  const base = configured
    ? path.resolve(configured)
    : path.resolve(__dirname, '../../.data');
  if (!fs.existsSync(base)) {
    fs.mkdirSync(base, { recursive: true });
  }
  return base;
}

export function resolveBackupDir(): string {
  const dir = path.join(resolveDataDir(), 'backups');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

let dbInstance: Database.Database | null = null;

export function getDb(): Database.Database {
  if (dbInstance) return dbInstance;
  const dbPath = path.join(resolveDataDir(), 'mpms.sqlite');
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  initializeSchema(db);
  dbInstance = db;
  return db;
}

/**
 * Allows unit tests to initialize an isolated in-memory or temp database.
 */
export function initCustomDb(dbPath: string): Database.Database {
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  initializeSchema(db);
  dbInstance = db;
  return db;
}

function initializeSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL,
      party_group TEXT NOT NULL DEFAULT 'Đội ngũ triển khai',
      organization TEXT NOT NULL DEFAULT '',
      employee_id TEXT NOT NULL DEFAULT '',
      assigned_project_ids TEXT NOT NULL DEFAULT '[]',
      active INTEGER NOT NULL DEFAULT 1,
      must_change_password INTEGER NOT NULL DEFAULT 0,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      totp_enabled INTEGER NOT NULL DEFAULT 0,
      totp_secret_enc TEXT,
      totp_pending_enc TEXT,
      totp_failed_attempts INTEGER NOT NULL DEFAULT 0,
      totp_locked_until TEXT,
      recovery_codes_hash TEXT NOT NULL DEFAULT '[]',
      permission_overrides TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      deleted_at TEXT
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_single_owner
      ON users(role) WHERE role = 'Chủ sở hữu' AND deleted_at IS NULL;

    CREATE TABLE IF NOT EXISTS role_permissions (
      role TEXT PRIMARY KEY,
      matrix_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      refresh_token_hash TEXT NOT NULL,
      ip TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      device_label TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS entity_records (
      collection TEXT NOT NULL,
      id TEXT NOT NULL,
      project_id TEXT,
      data_json TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      updated_by_id TEXT NOT NULL DEFAULT '',
      updated_by_name TEXT NOT NULL DEFAULT '',
      updated_by_org TEXT NOT NULL DEFAULT '',
      deleted_at TEXT,
      PRIMARY KEY (collection, id)
    );
    CREATE INDEX IF NOT EXISTS idx_entity_collection ON entity_records(collection, deleted_at);
    CREATE INDEX IF NOT EXISTS idx_entity_project ON entity_records(project_id);

    CREATE TABLE IF NOT EXISTS audit_logs (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL UNIQUE,
      timestamp_utc TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      ip TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL,
      module TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      entity_name TEXT NOT NULL DEFAULT '',
      project_id TEXT,
      before_json TEXT,
      after_json TEXT,
      diff_json TEXT,
      result TEXT NOT NULL,
      request_id TEXT NOT NULL,
      prev_hash TEXT NOT NULL,
      hash TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit_logs(timestamp_utc DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_project ON audit_logs(project_id);

    CREATE TRIGGER IF NOT EXISTS trg_audit_no_update
      BEFORE UPDATE ON audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'Audit logs are strictly append-only');
      END;

    CREATE TRIGGER IF NOT EXISTS trg_audit_no_delete
      BEFORE DELETE ON audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'Audit logs are strictly append-only');
      END;

    CREATE TABLE IF NOT EXISTS security_alerts (
      id TEXT PRIMARY KEY,
      severity TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      user_id TEXT,
      ip TEXT,
      created_at TEXT NOT NULL,
      read_by_json TEXT NOT NULL DEFAULT '[]'
    );
  `);

  // Seed default meta keys
  const upsertMeta = db.prepare('INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)');
  upsertMeta.run('workspace_revision', '1');
  upsertMeta.run('require_2fa_all', 'false');
  upsertMeta.run('session_timeout_hours', '8');
  upsertMeta.run('max_login_attempts', '5');
  upsertMeta.run('lockout_minutes', '15');
  upsertMeta.run('audit_retention_months', '12');

  // Seed default role permissions
  const defaults = buildDefaultPermissionMatrix();
  const upsertPerm = db.prepare(
    'INSERT OR IGNORE INTO role_permissions (role, matrix_json, updated_at) VALUES (?, ?, ?)'
  );
  const now = new Date().toISOString();
  for (const role of ALL_ROLES) {
    upsertPerm.run(role, JSON.stringify(defaults[role]), now);
  }
}

export function getMeta(key: string, fallback = ''): string {
  const row = getDb().prepare('SELECT value FROM app_meta WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

export function setMeta(key: string, value: string): void {
  getDb()
    .prepare(
      'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    )
    .run(key, value);
}

export function getWorkspaceRevision(): number {
  const raw = getMeta('workspace_revision', '1');
  const num = Number.parseInt(raw, 10);
  return Number.isFinite(num) && num >= 1 ? num : 1;
}

export function bumpWorkspaceRevision(): number {
  const next = getWorkspaceRevision() + 1;
  setMeta('workspace_revision', String(next));
  return next;
}

export function getSecuritySettings(): SecuritySettings {
  return {
    require2faAll: getMeta('require_2fa_all', 'false') === 'true',
    sessionTimeoutHours: Math.max(1, Math.min(24, Number(getMeta('session_timeout_hours', '8')) || 8)),
    maxLoginAttempts: Math.max(3, Math.min(10, Number(getMeta('max_login_attempts', '5')) || 5)),
    lockoutMinutes: Math.max(5, Math.min(120, Number(getMeta('lockout_minutes', '15')) || 15)),
    auditRetentionMonths: Math.max(12, Number(getMeta('audit_retention_months', '12')) || 12),
    demoMode: process.env.DEMO_MODE === 'true',
  };
}

export function updateSecuritySettings(patch: Partial<SecuritySettings>): SecuritySettings {
  if (typeof patch.require2faAll === 'boolean') {
    setMeta('require_2fa_all', patch.require2faAll ? 'true' : 'false');
  }
  if (typeof patch.sessionTimeoutHours === 'number' && Number.isFinite(patch.sessionTimeoutHours)) {
    setMeta('session_timeout_hours', String(Math.max(1, Math.min(24, Math.round(patch.sessionTimeoutHours)))));
  }
  if (typeof patch.maxLoginAttempts === 'number' && Number.isFinite(patch.maxLoginAttempts)) {
    setMeta('max_login_attempts', String(Math.max(3, Math.min(10, Math.round(patch.maxLoginAttempts)))));
  }
  if (typeof patch.lockoutMinutes === 'number' && Number.isFinite(patch.lockoutMinutes)) {
    setMeta('lockout_minutes', String(Math.max(5, Math.min(120, Math.round(patch.lockoutMinutes)))));
  }
  if (typeof patch.auditRetentionMonths === 'number' && Number.isFinite(patch.auditRetentionMonths)) {
    setMeta('audit_retention_months', String(Math.max(12, Math.round(patch.auditRetentionMonths))));
  }
  return getSecuritySettings();
}

export function loadPermissionMatrix(): RolePermissionMatrix {
  const rows = getDb()
    .prepare('SELECT role, matrix_json FROM role_permissions')
    .all() as Array<{ role: UserRole; matrix_json: string }>;
  const raw: Record<string, unknown> = {};
  for (const row of rows) {
    try {
      raw[row.role] = JSON.parse(row.matrix_json);
    } catch {
      // fallback to defaults
    }
  }
  return sanitizePermissionMatrix(raw);
}

export function savePermissionMatrix(matrix: RolePermissionMatrix): RolePermissionMatrix {
  const clean = sanitizePermissionMatrix(matrix);
  const now = new Date().toISOString();
  const stmt = getDb().prepare(
    'INSERT INTO role_permissions (role, matrix_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(role) DO UPDATE SET matrix_json = excluded.matrix_json, updated_at = excluded.updated_at'
  );
  const tx = getDb().transaction(() => {
    for (const role of ALL_ROLES) {
      stmt.run(role, JSON.stringify(clean[role]), now);
    }
  });
  tx();
  return clean;
}

export function toSafeUserDto(row: DbUserRow): SafeUserDto {
  let assigned: string[] = [];
  let overrides: UserPermissionOverrides = {};
  try {
    const parsed = JSON.parse(row.assigned_project_ids);
    if (Array.isArray(parsed)) assigned = parsed.filter((x) => typeof x === 'string');
  } catch {
    assigned = [];
  }
  try {
    const parsed = JSON.parse(row.permission_overrides);
    if (parsed && typeof parsed === 'object') overrides = parsed as UserPermissionOverrides;
  } catch {
    overrides = {};
  }
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    partyGroup: row.party_group,
    organization: row.organization,
    employeeId: row.employee_id,
    assignedProjectIds: assigned,
    active: row.active === 1,
    mustChangePassword: row.must_change_password === 1,
    totpEnabled: row.totp_enabled === 1,
    lockedUntil: row.locked_until,
    permissionOverrides: overrides,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    version: row.version,
  };
}

export function hasOwnerAccount(): boolean {
  const row = getDb()
    .prepare("SELECT id FROM users WHERE role = 'Chủ sở hữu' AND deleted_at IS NULL LIMIT 1")
    .get() as { id: string } | undefined;
  return Boolean(row);
}

export function getUserById(id: string): DbUserRow | undefined {
  return getDb()
    .prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL')
    .get(id) as DbUserRow | undefined;
}

export function getUserByUsername(username: string): DbUserRow | undefined {
  return getDb()
    .prepare('SELECT * FROM users WHERE lower(username) = lower(?) AND deleted_at IS NULL')
    .get(username.trim()) as DbUserRow | undefined;
}

export function getAllActiveUsers(): DbUserRow[] {
  return getDb()
    .prepare('SELECT * FROM users WHERE deleted_at IS NULL ORDER BY created_at ASC')
    .all() as DbUserRow[];
}

export function inferProjectIdForEntity(
  collection: SyncCollectionName,
  record: Record<string, unknown>,
  taskProjectMap?: Map<string, string>
): string | null {
  if (collection === 'projects') return typeof record.id === 'string' ? record.id : null;
  if (typeof record.projectId === 'string' && record.projectId) return record.projectId;
  if (collection === 'subtasks' && typeof record.taskId === 'string' && taskProjectMap) {
    return taskProjectMap.get(record.taskId) ?? null;
  }
  return null;
}

/**
 * One-time migration from legacy `.data/mpms-shared-workspace.json` into SQLite.
 * Note: Legacy plaintext passwords are NOT carried over; migrated users receive a random locked hash
 * until the Owner resets them or claims ownership on first-run setup.
 */
export async function migrateLegacyJsonIfNeeded(): Promise<{ migrated: boolean; entityCount: number }> {
  if (getMeta('legacy_migrated', 'false') === 'true') {
    return { migrated: false, entityCount: 0 };
  }
  const legacyFile = path.join(resolveDataDir(), 'mpms-shared-workspace.json');
  if (!fs.existsSync(legacyFile)) {
    setMeta('legacy_migrated', 'true');
    return { migrated: false, entityCount: 0 };
  }

  let count = 0;
  try {
    const raw = fs.readFileSync(legacyFile, 'utf8');
    const parsed = JSON.parse(raw) as { snapshot?: Record<string, unknown> | null };
    const snap = parsed?.snapshot;
    if (snap && typeof snap === 'object') {
      const db = getDb();
      const now = new Date().toISOString();
      const taskProjMap = new Map<string, string>();
      if (Array.isArray(snap.tasks)) {
        for (const t of snap.tasks) {
          if (t && typeof t === 'object' && typeof (t as { id?: unknown }).id === 'string' && typeof (t as { projectId?: unknown }).projectId === 'string') {
            taskProjMap.set((t as { id: string }).id, (t as { projectId: string }).projectId);
          }
        }
      }

      const upsertEntity = db.prepare(`
        INSERT OR IGNORE INTO entity_records
          (collection, id, project_id, data_json, version, updated_at, updated_by_id, updated_by_name, updated_by_org, deleted_at)
        VALUES (?, ?, ?, ?, 1, ?, 'system', 'Di trú dữ liệu cũ', 'Hệ thống', NULL)
      `);

      const tx = db.transaction(() => {
        for (const col of SYNC_COLLECTIONS) {
          const items = snap[col];
          if (!Array.isArray(items)) continue;
          for (const item of items) {
            if (!item || typeof item !== 'object') continue;
            const rec = item as Record<string, unknown>;
            if (typeof rec.id !== 'string' || !rec.id) continue;
            const projId = inferProjectIdForEntity(col, rec, taskProjMap);
            const enriched = {
              ...rec,
              version: typeof rec.version === 'number' ? rec.version : 1,
              updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : now,
              updatedBy: typeof rec.updatedBy === 'string' ? rec.updatedBy : 'Di trú dữ liệu cũ',
            };
            upsertEntity.run(col, rec.id, projId, JSON.stringify(enriched), now);
            count += 1;
          }
        }
      });
      tx();

      // Migrate non-Owner legacy user metadata with locked random password hash (never store plaintext)
      if (Array.isArray(snap.users)) {
        const insertUser = db.prepare(`
          INSERT OR IGNORE INTO users
            (id, username, email, password_hash, full_name, role, party_group, organization, employee_id,
             assigned_project_ids, active, must_change_password, created_at, updated_at, version)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?, 1)
        `);
        for (const u of snap.users) {
          if (!u || typeof u !== 'object') continue;
          const rec = u as Record<string, unknown>;
          const uname = typeof rec.username === 'string' ? rec.username.trim() : '';
          if (!uname) continue;
          const roleRaw = typeof rec.role === 'string' ? rec.role : 'Người xem';
          const role: UserRole =
            roleRaw === 'Quản trị viên' ||
            roleRaw === 'Quản lý dự án' ||
            roleRaw === 'Nhân viên' ||
            roleRaw === 'Người xem'
              ? roleRaw
              : 'Người xem';
          const lockedHash = await hashPassword(crypto.randomBytes(24).toString('hex'));
          insertUser.run(
            typeof rec.id === 'string' ? rec.id : `usr-${crypto.randomUUID().slice(0, 8)}`,
            uname,
            typeof rec.email === 'string' ? rec.email : '',
            lockedHash,
            typeof rec.fullName === 'string' ? rec.fullName : uname,
            role,
            typeof rec.partyGroup === 'string' ? rec.partyGroup : 'Đội ngũ triển khai',
            typeof rec.organization === 'string' ? rec.organization : '',
            typeof rec.employeeId === 'string' ? rec.employeeId : '',
            JSON.stringify(Array.isArray(rec.assignedProjectIds) ? rec.assignedProjectIds : []),
            now,
            now
          );
        }
      }
    }
    setMeta('legacy_migrated', 'true');
    console.log(`[MPMS Migration] Migrated ${count} entity records from legacy JSON to SQLite.`);
    return { migrated: true, entityCount: count };
  } catch (err) {
    console.error('[MPMS Migration] Failed to migrate legacy JSON:', err);
    setMeta('legacy_migrated', 'true');
    return { migrated: false, entityCount: 0 };
  }
}

export async function runDailySqliteBackup(keepCount = 14): Promise<string | null> {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const last = getMeta('last_daily_backup', '');
    if (last === today) return null;

    const backupDir = resolveBackupDir();
    const targetFile = path.join(backupDir, `mpms-${today}.sqlite`);
    await getDb().backup(targetFile);
    setMeta('last_daily_backup', today);

    // Prune older backups, keeping latest keepCount files
    const files = fs
      .readdirSync(backupDir)
      .filter((f) => /^mpms-\d{4}-\d{2}-\d{2}\.sqlite$/.test(f))
      .sort()
      .reverse();
    for (const oldFile of files.slice(keepCount)) {
      const fullPath = path.resolve(backupDir, oldFile);
      if (fullPath.startsWith(backupDir + path.sep)) {
        fs.unlinkSync(fullPath);
      }
    }
    return targetFile;
  } catch (err) {
    console.error('[MPMS Backup] Daily SQLite backup failed:', err);
    return null;
  }
}

export function listSqliteBackups(): Array<{ fileName: string; sizeBytes: number; createdAt: string }> {
  const backupDir = resolveBackupDir();
  return fs
    .readdirSync(backupDir)
    .filter((f) => /^mpms-\d{4}-\d{2}-\d{2}\.sqlite$/.test(f))
    .sort()
    .reverse()
    .map((fileName) => {
      const fullPath = path.resolve(backupDir, fileName);
      const stat = fs.statSync(fullPath);
      return {
        fileName,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
      };
    });
}
