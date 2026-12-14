import crypto from 'node:crypto';
import { getDb } from '../db/database.ts';
import { sha256Hex } from '../auth/crypto.ts';
import type { PermissionModule, UserRole } from '../types.ts';

const SENSITIVE_KEYS = new Set([
  'password',
  'password_hash',
  'passwordHash',
  'currentPassword',
  'newPassword',
  'tempPassword',
  'totpSecret',
  'totp_secret_enc',
  'totpPending',
  'totp_pending_enc',
  'totpCode',
  'recoveryCode',
  'recovery_codes_hash',
  'recoveryCodes',
  'refreshToken',
  'refresh_token_hash',
  'accessToken',
  'secret',
]);

export function redactSensitiveFields(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveFields(item));
  }
  const src = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) {
    if (SENSITIVE_KEYS.has(k)) {
      out[k] = '[ĐÃ ẨN BẢO MẬT]';
    } else if (v && typeof v === 'object') {
      out[k] = redactSensitiveFields(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export interface FieldDiffEntry {
  field: string;
  before: unknown;
  after: unknown;
}

export function computeFieldDiff(
  beforeObj: unknown,
  afterObj: unknown
): FieldDiffEntry[] {
  const b = (beforeObj && typeof beforeObj === 'object' && !Array.isArray(beforeObj)
    ? redactSensitiveFields(beforeObj)
    : {}) as Record<string, unknown>;
  const a = (afterObj && typeof afterObj === 'object' && !Array.isArray(afterObj)
    ? redactSensitiveFields(afterObj)
    : {}) as Record<string, unknown>;
  const keys = Array.from(new Set([...Object.keys(b), ...Object.keys(a)])).sort();
  const diffs: FieldDiffEntry[] = [];
  for (const key of keys) {
    const bv = b[key];
    const av = a[key];
    if (JSON.stringify(bv) !== JSON.stringify(av)) {
      diffs.push({ field: key, before: bv ?? null, after: av ?? null });
    }
  }
  return diffs;
}

export interface AuditHashInput {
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
  beforeJson: string | null;
  afterJson: string | null;
  diffJson: string | null;
  result: 'success' | 'failure';
  requestId: string;
  prevHash: string;
}

export function computeAuditHash(entry: AuditHashInput): string {
  const canonical = JSON.stringify({
    id: entry.id,
    timestampUtc: entry.timestampUtc,
    userId: entry.userId,
    userName: entry.userName,
    userRole: entry.userRole,
    ip: entry.ip,
    userAgent: entry.userAgent,
    action: entry.action,
    module: entry.module,
    entityType: entry.entityType,
    entityId: entry.entityId,
    entityName: entry.entityName,
    projectId: entry.projectId,
    beforeJson: entry.beforeJson,
    afterJson: entry.afterJson,
    diffJson: entry.diffJson,
    result: entry.result,
    requestId: entry.requestId,
    prevHash: entry.prevHash,
  });
  return sha256Hex(canonical);
}

export interface WriteAuditParams {
  userId: string;
  userName: string;
  userRole: UserRole | 'Hệ thống' | 'Khách';
  ip?: string;
  userAgent?: string;
  action: string;
  module: PermissionModule | 'auth' | 'sync' | 'backup';
  entityType: string;
  entityId?: string;
  entityName?: string;
  projectId?: string | null;
  before?: unknown;
  after?: unknown;
  result: 'success' | 'failure';
  requestId?: string;
}

export function writeAuditLog(params: WriteAuditParams): string {
  const db = getDb();
  const id = `aud-${crypto.randomUUID()}`;
  const timestampUtc = new Date().toISOString();
  const requestId = params.requestId || crypto.randomUUID().slice(0, 12);

  const safeBefore = params.before !== undefined ? redactSensitiveFields(params.before) : null;
  const safeAfter = params.after !== undefined ? redactSensitiveFields(params.after) : null;
  const diff =
    safeBefore !== null || safeAfter !== null
      ? computeFieldDiff(safeBefore, safeAfter)
      : [];

  const beforeJson = safeBefore !== null ? JSON.stringify(safeBefore) : null;
  const afterJson = safeAfter !== null ? JSON.stringify(safeAfter) : null;
  const diffJson = diff.length > 0 ? JSON.stringify(diff) : null;

  const insertTx = db.transaction(() => {
    const last = db
      .prepare('SELECT hash FROM audit_logs ORDER BY seq DESC LIMIT 1')
      .get() as { hash: string } | undefined;
    const prevHash = last?.hash ?? 'GENESIS';

    const payload: AuditHashInput = {
      id,
      timestampUtc,
      userId: params.userId,
      userName: params.userName,
      userRole: params.userRole,
      ip: params.ip ?? '',
      userAgent: (params.userAgent ?? '').slice(0, 260),
      action: params.action,
      module: params.module,
      entityType: params.entityType,
      entityId: params.entityId ?? '',
      entityName: params.entityName ?? '',
      projectId: params.projectId ?? null,
      beforeJson,
      afterJson,
      diffJson,
      result: params.result,
      requestId,
      prevHash,
    };
    const hash = computeAuditHash(payload);

    db.prepare(`
      INSERT INTO audit_logs (
        id, timestamp_utc, user_id, user_name, user_role, ip, user_agent,
        action, module, entity_type, entity_id, entity_name, project_id,
        before_json, after_json, diff_json, result, request_id, prev_hash, hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      payload.id,
      payload.timestampUtc,
      payload.userId,
      payload.userName,
      payload.userRole,
      payload.ip,
      payload.userAgent,
      payload.action,
      payload.module,
      payload.entityType,
      payload.entityId,
      payload.entityName,
      payload.projectId,
      payload.beforeJson,
      payload.afterJson,
      payload.diffJson,
      payload.result,
      payload.requestId,
      payload.prevHash,
      hash
    );

    return id;
  });

  return insertTx();
}

export interface AuditIntegrityReport {
  valid: boolean;
  totalChecked: number;
  brokenAtSeq?: number;
  brokenId?: string;
  reason?: string;
  checkedAt: string;
}

export function verifyAuditLogIntegrity(): AuditIntegrityReport {
  const rows = getDb()
    .prepare('SELECT * FROM audit_logs ORDER BY seq ASC')
    .all() as Array<{
    seq: number;
    id: string;
    timestamp_utc: string;
    user_id: string;
    user_name: string;
    user_role: string;
    ip: string;
    user_agent: string;
    action: string;
    module: string;
    entity_type: string;
    entity_id: string;
    entity_name: string;
    project_id: string | null;
    before_json: string | null;
    after_json: string | null;
    diff_json: string | null;
    result: 'success' | 'failure';
    request_id: string;
    prev_hash: string;
    hash: string;
  }>;

  let expectedPrevHash = 'GENESIS';
  for (const row of rows) {
    if (row.prev_hash !== expectedPrevHash) {
      return {
        valid: false,
        totalChecked: rows.length,
        brokenAtSeq: row.seq,
        brokenId: row.id,
        reason: 'Chuỗi liên kết prev_hash bị đứt gãy (nghi ngờ xóa hoặc chèn bản ghi).',
        checkedAt: new Date().toISOString(),
      };
    }
    const recomputed = computeAuditHash({
      id: row.id,
      timestampUtc: row.timestamp_utc,
      userId: row.user_id,
      userName: row.user_name,
      userRole: row.user_role,
      ip: row.ip,
      userAgent: row.user_agent,
      action: row.action,
      module: row.module,
      entityType: row.entity_type,
      entityId: row.entity_id,
      entityName: row.entity_name,
      projectId: row.project_id,
      beforeJson: row.before_json,
      afterJson: row.after_json,
      diffJson: row.diff_json,
      result: row.result,
      requestId: row.request_id,
      prevHash: row.prev_hash,
    });
    if (recomputed !== row.hash) {
      return {
        valid: false,
        totalChecked: rows.length,
        brokenAtSeq: row.seq,
        brokenId: row.id,
        reason: 'Mã băm SHA-256 không khớp với nội dung dòng nhật ký (nghi ngờ bị chỉnh sửa).',
        checkedAt: new Date().toISOString(),
      };
    }
    expectedPrevHash = row.hash;
  }

  return {
    valid: true,
    totalChecked: rows.length,
    checkedAt: new Date().toISOString(),
  };
}

export function createSecurityAlert(params: {
  severity: 'critical' | 'warning' | 'info';
  category: string;
  title: string;
  message: string;
  userId?: string | null;
  ip?: string | null;
}): void {
  const id = `sec-${crypto.randomUUID().slice(0, 12)}`;
  getDb()
    .prepare(
      `INSERT INTO security_alerts (id, severity, category, title, message, user_id, ip, created_at, read_by_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]')`
    )
    .run(
      id,
      params.severity,
      params.category,
      params.title,
      params.message,
      params.userId ?? null,
      params.ip ?? null,
      new Date().toISOString()
    );
}
