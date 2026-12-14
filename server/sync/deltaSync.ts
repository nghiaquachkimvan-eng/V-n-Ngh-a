import {
  bumpWorkspaceRevision,
  getDb,
  getWorkspaceRevision,
  inferProjectIdForEntity,
  loadPermissionMatrix,
} from '../db/database.ts';
import {
  canAccessProject,
  collectionToModule,
  hasEffectivePermission,
} from '../permissions/matrix.ts';
import { writeAuditLog } from '../audit/logger.ts';
import {
  SYNC_COLLECTIONS,
  type SafeUserDto,
  type SyncCollectionName,
} from '../types.ts';

export interface SyncChangeItem {
  collection: SyncCollectionName;
  id: string;
  op: 'upsert' | 'delete';
  baseVersion: number;
  baseData?: Record<string, unknown> | null;
  data?: Record<string, unknown> | null;
  forceOverwrite?: boolean;
}

export interface SyncConflictItem {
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
  key: string; // `${collection}:${id}`
  collection: SyncCollectionName;
  id: string;
  userId: string;
  userName: string;
  organization: string;
  expiresAt: string;
}

export interface OnlinePresenceInfo {
  userId: string;
  userName: string;
  role: string;
  organization: string;
  clientId: string;
  connectedAt: string;
}

const SOFT_LOCK_TTL_MS = 2 * 60 * 1000;
const softLocks = new Map<string, SoftLockInfo>();
const onlineClients = new Map<string, OnlinePresenceInfo>();

export function registerPresence(info: OnlinePresenceInfo): OnlinePresenceInfo[] {
  onlineClients.set(info.clientId, info);
  return getOnlinePresence();
}

export function unregisterPresence(clientId: string): OnlinePresenceInfo[] {
  onlineClients.delete(clientId);
  // Release soft locks owned by disconnected client? Only keep if user has no other tabs.
  return getOnlinePresence();
}

export function getOnlinePresence(): OnlinePresenceInfo[] {
  return Array.from(onlineClients.values());
}

function pruneExpiredLocks(): void {
  const now = Date.now();
  for (const [k, lock] of softLocks.entries()) {
    if (new Date(lock.expiresAt).getTime() <= now) {
      softLocks.delete(k);
    }
  }
}

export function acquireSoftLock(
  collection: SyncCollectionName,
  id: string,
  user: SafeUserDto
): { acquired: boolean; lock: SoftLockInfo } {
  pruneExpiredLocks();
  const key = `${collection}:${id}`;
  const existing = softLocks.get(key);
  if (existing && existing.userId !== user.id) {
    return { acquired: false, lock: existing };
  }
  const lock: SoftLockInfo = {
    key,
    collection,
    id,
    userId: user.id,
    userName: user.fullName,
    organization: user.organization || user.partyGroup,
    expiresAt: new Date(Date.now() + SOFT_LOCK_TTL_MS).toISOString(),
  };
  softLocks.set(key, lock);
  return { acquired: true, lock };
}

export function releaseSoftLock(
  collection: SyncCollectionName,
  id: string,
  userId: string
): boolean {
  const key = `${collection}:${id}`;
  const existing = softLocks.get(key);
  if (!existing || existing.userId !== userId) return false;
  softLocks.delete(key);
  return true;
}

export function getActiveSoftLocks(): SoftLockInfo[] {
  pruneExpiredLocks();
  return Array.from(softLocks.values());
}

const META_FIELDS = new Set([
  'version',
  'updatedAt',
  'updatedBy',
  'updatedById',
  'updatedByName',
  'updatedByOrg',
  'deletedAt',
]);

function stableEq(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function mergeRecordFields(
  base: Record<string, unknown> | null | undefined,
  local: Record<string, unknown>,
  server: Record<string, unknown>
): {
  merged: Record<string, unknown>;
  conflictingFields: string[];
} {
  const keys = new Set([...Object.keys(server), ...Object.keys(local)]);
  const merged: Record<string, unknown> = { ...server };
  const conflictingFields: string[] = [];

  for (const key of keys) {
    if (META_FIELDS.has(key)) continue;
    const lv = local[key];
    const sv = server[key];
    if (stableEq(lv, sv)) continue;

    if (!base) {
      conflictingFields.push(key);
      continue;
    }

    const bv = base[key];
    const localChanged = !stableEq(bv, lv);
    const serverChanged = !stableEq(bv, sv);

    if (localChanged && !serverChanged) {
      merged[key] = lv;
    } else if (!localChanged && serverChanged) {
      merged[key] = sv;
    } else if (localChanged && serverChanged) {
      conflictingFields.push(key);
    }
  }

  return { merged, conflictingFields };
}

export function loadScopedWorkspaceData(user: SafeUserDto): {
  revision: number;
  collections: Record<SyncCollectionName, Array<Record<string, unknown>>>;
} {
  const matrix = loadPermissionMatrix();
  const db = getDb();
  const rows = db
    .prepare('SELECT collection, id, project_id, data_json, version, updated_at, updated_by_id, updated_by_name, updated_by_org, deleted_at FROM entity_records WHERE deleted_at IS NULL')
    .all() as Array<{
    collection: SyncCollectionName;
    id: string;
    project_id: string | null;
    data_json: string;
    version: number;
    updated_at: string;
    updated_by_id: string;
    updated_by_name: string;
    updated_by_org: string;
    deleted_at: string | null;
  }>;

  const collections = {} as Record<SyncCollectionName, Array<Record<string, unknown>>>;
  for (const col of SYNC_COLLECTIONS) collections[col] = [];

  for (const row of rows) {
    if (!SYNC_COLLECTIONS.includes(row.collection)) continue;
    const mod = collectionToModule(row.collection);
    if (!hasEffectivePermission(user.role, matrix, user.permissionOverrides, mod, 'view')) {
      continue;
    }
    if (
      row.collection !== 'departments' &&
      row.collection !== 'employees' &&
      row.project_id &&
      !canAccessProject(user.role, user.assignedProjectIds, row.project_id)
    ) {
      continue;
    }
    try {
      const parsed = JSON.parse(row.data_json) as Record<string, unknown>;
      collections[row.collection].push({
        ...parsed,
        version: row.version,
        updatedAt: row.updated_at,
        updatedBy: row.updated_by_name,
        updatedByOrg: row.updated_by_org,
      });
    } catch {
      // skip corrupted JSON row
    }
  }

  return {
    revision: getWorkspaceRevision(),
    collections,
  };
}

export function applyDeltaChanges(params: {
  user: SafeUserDto;
  changes: SyncChangeItem[];
  ip: string;
  userAgent: string;
  requestId: string;
}): {
  revision: number;
  applied: Array<{
    collection: SyncCollectionName;
    id: string;
    op: 'upsert' | 'delete';
    version: number;
    updatedAt: string;
    updatedBy: string;
    updatedByOrg: string;
    data: Record<string, unknown> | null;
    deletedAt: string | null;
  }>;
  conflicts: SyncConflictItem[];
  rejected: Array<{ collection: SyncCollectionName; id: string; reason: string }>;
} {
  const { user, changes, ip, userAgent, requestId } = params;
  const db = getDb();
  const matrix = loadPermissionMatrix();

  const taskProjectMap = new Map<string, string>();
  const taskRows = db
    .prepare("SELECT id, project_id FROM entity_records WHERE collection = 'tasks'")
    .all() as Array<{ id: string; project_id: string | null }>;
  for (const t of taskRows) {
    if (t.project_id) taskProjectMap.set(t.id, t.project_id);
  }

  const applied: Array<{
    collection: SyncCollectionName;
    id: string;
    op: 'upsert' | 'delete';
    version: number;
    updatedAt: string;
    updatedBy: string;
    updatedByOrg: string;
    data: Record<string, unknown> | null;
    deletedAt: string | null;
  }> = [];
  const conflicts: SyncConflictItem[] = [];
  const rejected: Array<{ collection: SyncCollectionName; id: string; reason: string }> = [];

  const selectStmt = db.prepare(
    'SELECT * FROM entity_records WHERE collection = ? AND id = ?'
  );
  const upsertStmt = db.prepare(`
    INSERT INTO entity_records
      (collection, id, project_id, data_json, version, updated_at, updated_by_id, updated_by_name, updated_by_org, deleted_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(collection, id) DO UPDATE SET
      project_id = excluded.project_id,
      data_json = excluded.data_json,
      version = excluded.version,
      updated_at = excluded.updated_at,
      updated_by_id = excluded.updated_by_id,
      updated_by_name = excluded.updated_by_name,
      updated_by_org = excluded.updated_by_org,
      deleted_at = excluded.deleted_at
  `);

  const actorOrg = user.organization || user.partyGroup || 'Nội bộ';
  const now = new Date().toISOString();

  let deleteCount = 0;

  for (const change of changes) {
    if (!SYNC_COLLECTIONS.includes(change.collection)) {
      rejected.push({ collection: change.collection, id: change.id, reason: 'Loại dữ liệu không hợp lệ.' });
      continue;
    }

    const mod = collectionToModule(change.collection);
    const existing = selectStmt.get(change.collection, change.id) as
      | {
          collection: SyncCollectionName;
          id: string;
          project_id: string | null;
          data_json: string;
          version: number;
          updated_at: string;
          updated_by_id: string;
          updated_by_name: string;
          updated_by_org: string;
          deleted_at: string | null;
        }
      | undefined;

    const action = change.op === 'delete' ? 'delete' : existing ? 'edit' : 'create';
    if (!hasEffectivePermission(user.role, matrix, user.permissionOverrides, mod, action)) {
      rejected.push({
        collection: change.collection,
        id: change.id,
        reason: 'Không có quyền thực hiện thao tác trên mục này.',
      });
      continue;
    }

    const incomingData = change.data ?? {};
    const projectId =
      existing?.project_id ?? inferProjectIdForEntity(change.collection, incomingData, taskProjectMap);

    if (
      change.collection !== 'departments' &&
      change.collection !== 'employees' &&
      projectId &&
      !canAccessProject(user.role, user.assignedProjectIds, projectId)
    ) {
      rejected.push({
        collection: change.collection,
        id: change.id,
        reason: 'Bạn không được phân công vào dự án này.',
      });
      continue;
    }

    if (change.op === 'delete') {
      if (!existing || existing.deleted_at) continue;
      const nextVersion = existing.version + 1;
      const beforeObj = JSON.parse(existing.data_json) as Record<string, unknown>;
      upsertStmt.run(
        change.collection,
        change.id,
        projectId,
        existing.data_json,
        nextVersion,
        now,
        user.id,
        user.fullName,
        actorOrg,
        now
      );
      deleteCount += 1;
      applied.push({
        collection: change.collection,
        id: change.id,
        op: 'delete',
        version: nextVersion,
        updatedAt: now,
        updatedBy: user.fullName,
        updatedByOrg: actorOrg,
        data: null,
        deletedAt: now,
      });
      writeAuditLog({
        userId: user.id,
        userName: user.fullName,
        userRole: user.role,
        ip,
        userAgent,
        action: 'Xóa mềm',
        module: mod,
        entityType: change.collection,
        entityId: change.id,
        entityName: String(beforeObj.name ?? beforeObj.title ?? beforeObj.code ?? change.id),
        projectId,
        before: beforeObj,
        after: { deletedAt: now },
        result: 'success',
        requestId,
      });
      continue;
    }

    // UPSERT
    if (!change.data || typeof change.data !== 'object') {
      rejected.push({ collection: change.collection, id: change.id, reason: 'Thiếu nội dung bản ghi.' });
      continue;
    }

    if (existing && !change.forceOverwrite && change.baseVersion < existing.version) {
      const serverData = JSON.parse(existing.data_json) as Record<string, unknown>;
      const { merged, conflictingFields } = mergeRecordFields(
        change.baseData,
        change.data,
        serverData
      );
      if (conflictingFields.length > 0) {
        conflicts.push({
          collection: change.collection,
          id: change.id,
          projectId,
          label: String(serverData.name ?? serverData.title ?? serverData.code ?? change.id),
          conflictingFields,
          localData: change.data,
          serverData,
          serverVersion: existing.version,
          serverUpdatedAt: existing.updated_at,
          serverUpdatedBy: existing.updated_by_name,
          serverUpdatedByOrg: existing.updated_by_org,
        });
        continue;
      }

      // Auto-merged non-overlapping fields!
      const nextVersion = existing.version + 1;
      const finalRecord: Record<string, unknown> = {
        ...merged,
        id: change.id,
        version: nextVersion,
        updatedAt: now,
        updatedBy: user.fullName,
        updatedByOrg: actorOrg,
      };
      upsertStmt.run(
        change.collection,
        change.id,
        projectId,
        JSON.stringify(finalRecord),
        nextVersion,
        now,
        user.id,
        user.fullName,
        actorOrg,
        null
      );
      applied.push({
        collection: change.collection,
        id: change.id,
        op: 'upsert',
        version: nextVersion,
        updatedAt: now,
        updatedBy: user.fullName,
        updatedByOrg: actorOrg,
        data: finalRecord,
        deletedAt: null,
      });
      writeAuditLog({
        userId: user.id,
        userName: user.fullName,
        userRole: user.role,
        ip,
        userAgent,
        action: 'Cập nhật (tự động gộp)',
        module: mod,
        entityType: change.collection,
        entityId: change.id,
        entityName: String(finalRecord.name ?? finalRecord.title ?? finalRecord.code ?? change.id),
        projectId,
        before: serverData,
        after: finalRecord,
        result: 'success',
        requestId,
      });
      continue;
    }

    const beforeObj = existing ? (JSON.parse(existing.data_json) as Record<string, unknown>) : null;
    const nextVersion = existing ? existing.version + 1 : 1;
    const finalRecord: Record<string, unknown> = {
      ...change.data,
      id: change.id,
      version: nextVersion,
      updatedAt: now,
      updatedBy: user.fullName,
      updatedByOrg: actorOrg,
    };

    upsertStmt.run(
      change.collection,
      change.id,
      projectId,
      JSON.stringify(finalRecord),
      nextVersion,
      now,
      user.id,
      user.fullName,
      actorOrg,
      null
    );

    if (change.collection === 'tasks' && projectId) {
      taskProjectMap.set(change.id, projectId);
    }

    applied.push({
      collection: change.collection,
      id: change.id,
      op: 'upsert',
      version: nextVersion,
      updatedAt: now,
      updatedBy: user.fullName,
      updatedByOrg: actorOrg,
      data: finalRecord,
      deletedAt: null,
    });

    writeAuditLog({
      userId: user.id,
      userName: user.fullName,
      userRole: user.role,
      ip,
      userAgent,
      action: change.forceOverwrite
        ? 'Giải quyết xung đột'
        : existing
          ? 'Cập nhật'
          : 'Tạo mới',
      module: mod,
      entityType: change.collection,
      entityId: change.id,
      entityName: String(finalRecord.name ?? finalRecord.title ?? finalRecord.code ?? change.id),
      projectId,
      before: beforeObj,
      after: finalRecord,
      result: 'success',
      requestId,
    });
  }

  const revision = applied.length > 0 ? bumpWorkspaceRevision() : getWorkspaceRevision();

  if (deleteCount >= 5) {
    // Emit bulk deletion security alert inside logger table
    import('../audit/logger.ts')
      .then(({ createSecurityAlert }) => {
        createSecurityAlert({
          severity: 'critical',
          category: 'Xóa hàng loạt',
          title: 'Phát hiện xóa nhiều dữ liệu cùng lúc',
          message: `${user.fullName} (${user.role}) vừa xóa ${deleteCount} bản ghi trong một lần đồng bộ.`,
          userId: user.id,
          ip,
        });
      })
      .catch(() => {});
  }

  return { revision, applied, conflicts, rejected };
}
