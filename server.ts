import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  bumpWorkspaceRevision,
  getAllActiveUsers,
  getDb,
  getSecuritySettings,
  getUserById,
  getUserByUsername,
  getWorkspaceRevision,
  hasOwnerAccount,
  inferProjectIdForEntity,
  listSqliteBackups,
  loadPermissionMatrix,
  migrateLegacyJsonIfNeeded,
  runDailySqliteBackup,
  savePermissionMatrix,
  toSafeUserDto,
  updateSecuritySettings,
} from './server/db/database.ts';
import {
  consumeRecoveryCode,
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  hashPassword,
  hashRecoveryCodes,
  hashToken,
  signAccessToken,
  signPending2faToken,
  validatePasswordPolicy,
  verifyPassword,
  verifyPending2faToken,
} from './server/auth/crypto.ts';
import {
  buildTotpUri,
  createTotpSecret,
  generateTotpQrDataUrl,
  verifyTotpCode,
} from './server/auth/totp.ts';
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  apiRateLimiter,
  attachRequestId,
  authRateLimiter,
  getClientIp,
  getDeviceLabel,
  requireAuth,
  requirePermission,
  verifyReAuth,
  type AuthedRequest,
} from './server/auth/middleware.ts';
import {
  canAssignRole,
  canManageTargetRole,
  hasEffectivePermission,
  sanitizePermissionMatrix,
} from './server/permissions/matrix.ts';
import {
  createSecurityAlert,
  verifyAuditLogIntegrity,
  writeAuditLog,
} from './server/audit/logger.ts';
import {
  acquireSoftLock,
  applyDeltaChanges,
  getActiveSoftLocks,
  getOnlinePresence,
  loadScopedWorkspaceData,
  registerPresence,
  releaseSoftLock,
  unregisterPresence,
  type SyncChangeItem,
} from './server/sync/deltaSync.ts';
import {
  SYNC_COLLECTIONS,
  type DbUserRow,
  type SafeUserDto,
  type SyncCollectionName,
  type UserRole,
} from './server/types.ts';
import { createSeedData } from './src/data/seedData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const USER_ROLE_ENUM = z.enum([
  'Chủ sở hữu',
  'Quản trị viên',
  'Quản lý dự án',
  'Nhân viên',
  'Người xem',
]);

const SYNC_COL_ENUM = z.enum(SYNC_COLLECTIONS);

interface SseClient {
  res: express.Response;
  userId: string;
  clientId: string;
}

const sseClients = new Set<SseClient>();

function broadcastSse(eventName: string, payload: unknown, excludeClientId?: string): void {
  const line = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    if (excludeClientId && client.clientId === excludeClientId) continue;
    try {
      client.res.write(line);
    } catch {
      sseClients.delete(client);
    }
  }
}

function getCookieOptions(req: express.Request, maxAgeMs: number): express.CookieOptions {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: Boolean(isHttps),
    path: '/',
    maxAge: maxAgeMs,
  };
}

function issueUserSession(
  req: express.Request,
  res: express.Response,
  userRow: DbUserRow
): { accessToken: string; sessionId: string; expiresAt: string } {
  const settings = getSecuritySettings();
  const timeoutHours = settings.sessionTimeoutHours || 8;
  const sessionId = `ses-${crypto.randomUUID()}`;
  const rawRefresh = crypto.randomBytes(32).toString('hex');
  const refreshHash = hashToken(rawRefresh);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + timeoutHours * 3600 * 1000).toISOString();
  const ip = getClientIp(req);
  const ua = String(req.headers['user-agent'] ?? '');
  const deviceLabel = getDeviceLabel(ua);

  // Detect unfamiliar IP / device for this user
  const prevSameIp = getDb()
    .prepare('SELECT id FROM sessions WHERE user_id = ? AND ip = ? LIMIT 1')
    .get(userRow.id, ip);
  const totalPrevSessions = getDb()
    .prepare('SELECT COUNT(*) as c FROM sessions WHERE user_id = ?')
    .get(userRow.id) as { c: number };
  if (totalPrevSessions.c > 0 && !prevSameIp) {
    createSecurityAlert({
      severity: 'warning',
      category: 'Thiết bị / IP lạ',
      title: 'Đăng nhập từ địa chỉ IP mới',
      message: `Tài khoản ${userRow.full_name} (${userRow.username}) vừa đăng nhập từ IP ${ip} (${deviceLabel}).`,
      userId: userRow.id,
      ip,
    });
  }

  getDb()
    .prepare(
      `INSERT INTO sessions (id, user_id, refresh_token_hash, ip, user_agent, device_label, created_at, last_seen_at, expires_at, revoked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
    )
    .run(sessionId, userRow.id, refreshHash, ip, ua.slice(0, 260), deviceLabel, now.toISOString(), now.toISOString(), expiresAt);

  const accessToken = signAccessToken(userRow.id, sessionId, userRow.role, timeoutHours);
  const maxAgeMs = timeoutHours * 3600 * 1000;
  res.cookie(ACCESS_COOKIE_NAME, accessToken, getCookieOptions(req, maxAgeMs));
  res.cookie(REFRESH_COOKIE_NAME, `${sessionId}.${rawRefresh}`, getCookieOptions(req, maxAgeMs * 2));

  return { accessToken, sessionId, expiresAt };
}

function userNeeds2fa(userRow: DbUserRow): boolean {
  return userRow.totp_enabled === 1;
}

function seedSampleWorkspaceEntitiesIfEmpty(actorName: string): void {
  const existing = getDb()
    .prepare('SELECT COUNT(*) as c FROM entity_records')
    .get() as { c: number };
  if (existing.c > 0) return;

  const seed = createSeedData();
  const now = new Date().toISOString();
  const taskProjMap = new Map<string, string>();
  for (const t of seed.tasks) {
    taskProjMap.set(t.id, t.projectId);
  }

  const insert = getDb().prepare(`
    INSERT OR IGNORE INTO entity_records
      (collection, id, project_id, data_json, version, updated_at, updated_by_id, updated_by_name, updated_by_org, deleted_at)
    VALUES (?, ?, ?, ?, 1, ?, 'system', ?, 'Hệ thống khởi tạo', NULL)
  `);

  const tx = getDb().transaction(() => {
    for (const col of SYNC_COLLECTIONS) {
      const items = seed[col] as unknown as Array<Record<string, unknown>>;
      for (const item of items) {
        if (typeof item.id !== 'string') continue;
        const projId = inferProjectIdForEntity(col, item, taskProjMap);
        const enriched = {
          ...item,
          version: 1,
          updatedAt: now,
          updatedBy: actorName,
          updatedByOrg: 'Hệ thống khởi tạo',
        };
        insert.run(col, item.id, projId, JSON.stringify(enriched), now, actorName);
      }
    }
  });
  tx();
}

function listUsersSafeForClient(viewer: SafeUserDto): SafeUserDto[] {
  const rows = getAllActiveUsers().map(toSafeUserDto);
  if (viewer.role === 'Chủ sở hữu' || viewer.role === 'Quản trị viên') {
    return rows;
  }
  // Other roles see lightweight metadata without email/overrides/locked details
  return rows.map((u) => ({
    ...u,
    email: u.id === viewer.id ? u.email : '',
    permissionOverrides: u.id === viewer.id ? u.permissionOverrides : {},
    lockedUntil: u.id === viewer.id ? u.lockedUntil : null,
  }));
}

async function startServer(): Promise<void> {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProduction = process.env.NODE_ENV === 'production';

  // Ensure SQLite initialized & migrate legacy JSON once
  getDb();
  await migrateLegacyJsonIfNeeded();
  void runDailySqliteBackup(14);
  setInterval(() => {
    void runDailySqliteBackup(14);
  }, 6 * 3600 * 1000);

  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    })
  );

  const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (allowedOrigins.length === 0) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new Error('Nguồn truy cập (CORS) không được phép.'));
      },
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '15mb' }));
  app.use(attachRequestId as express.RequestHandler);
  app.use('/api', apiRateLimiter);

  // ==================== HEALTH & SETUP ====================
  app.get('/api/health', (_req, res) => {
    const settings = getSecuritySettings();
    res.json({
      ok: true,
      needsSetup: !hasOwnerAccount(),
      demoMode: settings.demoMode,
      revision: getWorkspaceRevision(),
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/auth/setup', authRateLimiter, async (req: AuthedRequest, res) => {
    if (hasOwnerAccount()) {
      res.status(409).json({
        ok: false,
        error: 'Hệ thống đã có tài khoản Chủ sở hữu. Thiết lập lần đầu đã bị khóa vĩnh viễn.',
      });
      return;
    }

    const schema = z.object({
      fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự.').max(120),
      email: z.string().trim().email('Địa chỉ email không hợp lệ.').max(160),
      username: z
        .string()
        .trim()
        .min(3, 'Tên đăng nhập tối thiểu 3 ký tự.')
        .max(60)
        .regex(/^[a-zA-Z0-9._-]+$/, 'Tên đăng nhập chỉ được gồm chữ cái, số, dấu chấm, gạch nối hoặc gạch dưới.'),
      password: z.string(),
      organization: z.string().trim().max(160).optional(),
      loadSampleData: z.boolean().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message || 'Dữ liệu không hợp lệ.' });
      return;
    }

    const policy = validatePasswordPolicy(parsed.data.password);
    if (!policy.valid) {
      res.status(400).json({ ok: false, error: policy.error });
      return;
    }

    if (getUserByUsername(parsed.data.username)) {
      res.status(409).json({ ok: false, error: 'Tên đăng nhập đã tồn tại trong dữ liệu cũ.' });
      return;
    }

    const ownerId = `usr-owner-${crypto.randomUUID().slice(0, 8)}`;
    const passwordHash = await hashPassword(parsed.data.password);
    const now = new Date().toISOString();

    getDb()
      .prepare(
        `INSERT INTO users (
          id, username, email, password_hash, full_name, role, party_group, organization,
          employee_id, assigned_project_ids, active, must_change_password,
          totp_enabled, totp_pending_enc, created_at, updated_at, version
        ) VALUES (?, ?, ?, ?, ?, 'Chủ sở hữu', 'Ban điều hành', ?, '', '[]', 1, 0, 0, NULL, ?, ?, 1)`
      )
      .run(
        ownerId,
        parsed.data.username,
        parsed.data.email,
        passwordHash,
        parsed.data.fullName,
        parsed.data.organization || 'Ban Điều hành / Chủ sở hữu',
        now,
        now
      );

    if (parsed.data.loadSampleData !== false) {
      seedSampleWorkspaceEntitiesIfEmpty(parsed.data.fullName);
    }

    const ownerRow = getUserById(ownerId)!;
    const session = issueUserSession(req, res, ownerRow);

    writeAuditLog({
      userId: ownerId,
      userName: parsed.data.fullName,
      userRole: 'Chủ sở hữu',
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: 'Thiết lập Chủ sở hữu lần đầu',
      module: 'security',
      entityType: 'users',
      entityId: ownerId,
      entityName: parsed.data.username,
      after: { role: 'Chủ sở hữu', email: parsed.data.email },
      result: 'success',
      requestId: req.requestId,
    });

    res.status(201).json({
      ok: true,
      accessToken: session.accessToken,
      expiresAt: session.expiresAt,
      user: toSafeUserDto(ownerRow),
      permissionMatrix: loadPermissionMatrix(),
      securitySettings: getSecuritySettings(),
    });
  });

  // ==================== AUTHENTICATION ====================
  app.get('/api/auth/demo-accounts', (_req, res) => {
    const settings = getSecuritySettings();
    if (!settings.demoMode) {
      res.json({ ok: true, demoMode: false, accounts: [] });
      return;
    }
    const rows = getAllActiveUsers()
      .filter((u) => u.active === 1)
      .map((u) => ({
        username: u.username,
        fullName: u.full_name,
        role: u.role,
        partyGroup: u.party_group,
        organization: u.organization,
      }));
    res.json({ ok: true, demoMode: true, accounts: rows });
  });

  app.post('/api/auth/login', authRateLimiter, async (req: AuthedRequest, res) => {
    const schema = z.object({
      username: z.string().trim().min(1).max(80),
      password: z.string().min(1).max(200),
    });
    const parsed = schema.safeParse(req.body);
    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] ?? '');

    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.' });
      return;
    }

    const userRow = getUserByUsername(parsed.data.username);
    const genericError = 'Thông tin đăng nhập không chính xác hoặc tài khoản đang bị khóa.';

    if (!userRow) {
      writeAuditLog({
        userId: 'unknown',
        userName: parsed.data.username,
        userRole: 'Khách',
        ip,
        userAgent: ua,
        action: 'Đăng nhập thất bại',
        module: 'auth',
        entityType: 'session',
        entityName: parsed.data.username,
        result: 'failure',
        requestId: req.requestId,
      });
      res.status(401).json({ ok: false, error: genericError });
      return;
    }

    if (userRow.active !== 1) {
      res.status(401).json({ ok: false, error: genericError });
      return;
    }

    const settings = getSecuritySettings();
    if (userRow.locked_until && new Date(userRow.locked_until).getTime() > Date.now()) {
      const remainingMin = Math.ceil(
        (new Date(userRow.locked_until).getTime() - Date.now()) / 60000
      );
      writeAuditLog({
        userId: userRow.id,
        userName: userRow.full_name,
        userRole: userRow.role,
        ip,
        userAgent: ua,
        action: 'Đăng nhập khi tài khoản đang khóa',
        module: 'auth',
        entityType: 'users',
        entityId: userRow.id,
        entityName: userRow.username,
        result: 'failure',
        requestId: req.requestId,
      });
      res.status(423).json({
        ok: false,
        error: `Tài khoản đang tạm khóa do nhập sai nhiều lần. Vui lòng thử lại sau ${remainingMin} phút.`,
      });
      return;
    }

    const passOk = await verifyPassword(parsed.data.password, userRow.password_hash);
    if (!passOk) {
      const nextAttempts = userRow.failed_attempts + 1;
      const shouldLock = nextAttempts >= settings.maxLoginAttempts;
      const lockedUntil = shouldLock
        ? new Date(Date.now() + settings.lockoutMinutes * 60 * 1000).toISOString()
        : null;

      getDb()
        .prepare(
          'UPDATE users SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?'
        )
        .run(shouldLock ? 0 : nextAttempts, lockedUntil, new Date().toISOString(), userRow.id);

      writeAuditLog({
        userId: userRow.id,
        userName: userRow.full_name,
        userRole: userRow.role,
        ip,
        userAgent: ua,
        action: shouldLock ? 'Khóa tài khoản do sai mật khẩu' : 'Đăng nhập thất bại',
        module: 'auth',
        entityType: 'users',
        entityId: userRow.id,
        entityName: userRow.username,
        after: { failedAttempts: nextAttempts, lockedUntil },
        result: 'failure',
        requestId: req.requestId,
      });

      if (shouldLock) {
        createSecurityAlert({
          severity: 'critical',
          category: 'Đăng nhập sai nhiều lần',
          title: `Tạm khóa tài khoản ${userRow.username}`,
          message: `Phát hiện ${settings.maxLoginAttempts} lần nhập sai mật khẩu liên tiếp từ IP ${ip}. Tài khoản đã tự khóa ${settings.lockoutMinutes} phút.`,
          userId: userRow.id,
          ip,
        });
        res.status(423).json({
          ok: false,
          error: `Tài khoản đã bị tạm khóa ${settings.lockoutMinutes} phút do nhập sai mật khẩu quá ${settings.maxLoginAttempts} lần.`,
        });
        return;
      }

      res.status(401).json({ ok: false, error: genericError });
      return;
    }

    // Reset failed password attempts
    getDb()
      .prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?')
      .run(userRow.id);

    // Check 2FA requirement
    if (userNeeds2fa(userRow)) {
      if (userRow.totp_enabled === 1 && userRow.totp_secret_enc) {
        const pendingToken = signPending2faToken(userRow.id, 'verify');
        res.json({
          ok: true,
          requires2fa: true,
          mode: 'verify',
          pendingToken,
          username: userRow.username,
          fullName: userRow.full_name,
        });
        return;
      }
      // Mandatory 2FA enrollment before full session
      const secret = createTotpSecret();
      getDb()
        .prepare('UPDATE users SET totp_pending_enc = ? WHERE id = ?')
        .run(encryptSecret(secret), userRow.id);
      const uri = buildTotpUri(userRow.email || userRow.username, secret);
      const qrDataUrl = await generateTotpQrDataUrl(uri);
      const pendingToken = signPending2faToken(userRow.id, 'enroll');
      res.json({
        ok: true,
        requires2fa: true,
        mode: 'enroll',
        pendingToken,
        qrDataUrl,
        manualKey: secret,
        username: userRow.username,
        fullName: userRow.full_name,
      });
      return;
    }

    const session = issueUserSession(req, res, userRow);
    writeAuditLog({
      userId: userRow.id,
      userName: userRow.full_name,
      userRole: userRow.role,
      ip,
      userAgent: ua,
      action: 'Đăng nhập thành công',
      module: 'auth',
      entityType: 'session',
      entityId: session.sessionId,
      entityName: `${userRow.username} (${getDeviceLabel(ua)})`,
      result: 'success',
      requestId: req.requestId,
    });

    res.json({
      ok: true,
      requires2fa: false,
      accessToken: session.accessToken,
      expiresAt: session.expiresAt,
      user: toSafeUserDto(userRow),
      permissionMatrix: loadPermissionMatrix(),
      securitySettings: settings,
    });
  });

  app.post('/api/auth/2fa/verify', authRateLimiter, async (req: AuthedRequest, res) => {
    const schema = z.object({
      pendingToken: z.string().min(10),
      code: z.string().trim().min(6).max(20),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Vui lòng nhập mã xác thực 6 số hoặc mã khôi phục.' });
      return;
    }

    const pending = verifyPending2faToken(parsed.data.pendingToken);
    if (!pending || pending.mode !== 'verify') {
      res.status(401).json({ ok: false, error: 'Phiên xác thực bước 2 đã hết hạn. Vui lòng đăng nhập lại.' });
      return;
    }

    const userRow = getUserById(pending.sub);
    if (!userRow || userRow.active !== 1 || !userRow.totp_secret_enc) {
      res.status(401).json({ ok: false, error: 'Không thể xác thực tài khoản.' });
      return;
    }

    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] ?? '');

    if (userRow.totp_locked_until && new Date(userRow.totp_locked_until).getTime() > Date.now()) {
      res.status(423).json({
        ok: false,
        error: 'Bạn đã nhập sai mã 2FA quá 5 lần. Vui lòng đợi 15 phút rồi thử lại.',
      });
      return;
    }

    const secret = decryptSecret(userRow.totp_secret_enc);
    let verified = verifyTotpCode(parsed.data.code, secret);
    let usedRecovery = false;

    if (!verified) {
      let hashes: string[] = [];
      try {
        hashes = JSON.parse(userRow.recovery_codes_hash) as string[];
      } catch {
        hashes = [];
      }
      const recovery = await consumeRecoveryCode(parsed.data.code, hashes);
      if (recovery.matched) {
        verified = true;
        usedRecovery = true;
        getDb()
          .prepare('UPDATE users SET recovery_codes_hash = ?, updated_at = ? WHERE id = ?')
          .run(JSON.stringify(recovery.remainingHashes), new Date().toISOString(), userRow.id);
      }
    }

    if (!verified) {
      const nextFails = userRow.totp_failed_attempts + 1;
      const shouldLock = nextFails >= 5;
      const lockedUntil = shouldLock
        ? new Date(Date.now() + 15 * 60 * 1000).toISOString()
        : null;
      getDb()
        .prepare('UPDATE users SET totp_failed_attempts = ?, totp_locked_until = ? WHERE id = ?')
        .run(shouldLock ? 0 : nextFails, lockedUntil, userRow.id);

      writeAuditLog({
        userId: userRow.id,
        userName: userRow.full_name,
        userRole: userRow.role,
        ip,
        userAgent: ua,
        action: 'Xác thực 2FA thất bại',
        module: 'auth',
        entityType: 'users',
        entityId: userRow.id,
        entityName: userRow.username,
        result: 'failure',
        requestId: req.requestId,
      });

      res.status(401).json({
        ok: false,
        error: shouldLock
          ? 'Nhập sai mã 2FA quá 5 lần. Tạm khóa xác thực 15 phút.'
          : 'Mã xác thực 2FA không chính xác.',
      });
      return;
    }

    getDb()
      .prepare('UPDATE users SET totp_failed_attempts = 0, totp_locked_until = NULL WHERE id = ?')
      .run(userRow.id);

    const session = issueUserSession(req, res, userRow);
    writeAuditLog({
      userId: userRow.id,
      userName: userRow.full_name,
      userRole: userRow.role,
      ip,
      userAgent: ua,
      action: usedRecovery ? 'Đăng nhập bằng mã khôi phục 2FA' : 'Đăng nhập 2FA thành công',
      module: 'auth',
      entityType: 'session',
      entityId: session.sessionId,
      entityName: `${userRow.username} (${getDeviceLabel(ua)})`,
      result: 'success',
      requestId: req.requestId,
    });

    res.json({
      ok: true,
      accessToken: session.accessToken,
      expiresAt: session.expiresAt,
      user: toSafeUserDto(userRow),
      permissionMatrix: loadPermissionMatrix(),
      securitySettings: getSecuritySettings(),
      usedRecoveryCode: usedRecovery,
    });
  });

  app.post('/api/auth/2fa/enroll-confirm', authRateLimiter, async (req: AuthedRequest, res) => {
    const schema = z.object({
      pendingToken: z.string().optional(),
      code: z.string().trim().regex(/^\d{6}$/, 'Mã xác thực phải gồm đúng 6 chữ số.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message || 'Mã 2FA không hợp lệ.' });
      return;
    }

    let targetUserId: string | null = null;
    let issueNewSession = false;

    if (parsed.data.pendingToken) {
      const pending = verifyPending2faToken(parsed.data.pendingToken);
      if (!pending || pending.mode !== 'enroll') {
        res.status(401).json({ ok: false, error: 'Phiên kích hoạt 2FA đã hết hạn.' });
        return;
      }
      targetUserId = pending.sub;
      issueNewSession = true;
    } else {
      // Authenticated enrollment
      const authHeader = req.headers.authorization;
      const token = authHeader?.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : req.cookies?.[ACCESS_COOKIE_NAME];
      const verified = token ? verifyPending2faToken(token) : null;
      void verified;
      // Fallback to requireAuth inline
      let resolved = false;
      requireAuth(req, res, () => {
        resolved = true;
      });
      if (!resolved || !req.authUser) return;
      targetUserId = req.authUser.id;
    }

    const userRow = getUserById(targetUserId);
    if (!userRow || !userRow.totp_pending_enc) {
      res.status(400).json({ ok: false, error: 'Không có yêu cầu kích hoạt 2FA nào đang chờ.' });
      return;
    }

    const secret = decryptSecret(userRow.totp_pending_enc);
    if (!verifyTotpCode(parsed.data.code, secret)) {
      res.status(400).json({ ok: false, error: 'Mã 6 số chưa khớp. Vui lòng kiểm tra đồng hồ thiết bị và thử lại.' });
      return;
    }

    const recoveryCodes = generateRecoveryCodes(10);
    const recoveryHashes = await hashRecoveryCodes(recoveryCodes);

    getDb()
      .prepare(
        `UPDATE users
         SET totp_enabled = 1, totp_secret_enc = ?, totp_pending_enc = NULL,
             recovery_codes_hash = ?, totp_failed_attempts = 0, totp_locked_until = NULL,
             updated_at = ?
         WHERE id = ?`
      )
      .run(encryptSecret(secret), JSON.stringify(recoveryHashes), new Date().toISOString(), userRow.id);

    const updatedRow = getUserById(userRow.id)!;
    writeAuditLog({
      userId: userRow.id,
      userName: userRow.full_name,
      userRole: userRow.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: 'Bật xác thực 2 lớp (2FA)',
      module: 'security',
      entityType: 'users',
      entityId: userRow.id,
      entityName: userRow.username,
      after: { totpEnabled: true },
      result: 'success',
      requestId: req.requestId,
    });

    if (issueNewSession) {
      const session = issueUserSession(req, res, updatedRow);
      res.json({
        ok: true,
        recoveryCodes,
        accessToken: session.accessToken,
        expiresAt: session.expiresAt,
        user: toSafeUserDto(updatedRow),
        permissionMatrix: loadPermissionMatrix(),
        securitySettings: getSecuritySettings(),
      });
      return;
    }

    res.json({
      ok: true,
      recoveryCodes,
      user: toSafeUserDto(updatedRow),
    });
  });

  app.post('/api/auth/2fa/enroll-start', requireAuth, async (req: AuthedRequest, res) => {
    const userRow = req.authUserRow!;
    const secret = createTotpSecret();
    getDb()
      .prepare('UPDATE users SET totp_pending_enc = ? WHERE id = ?')
      .run(encryptSecret(secret), userRow.id);
    const uri = buildTotpUri(userRow.email || userRow.username, secret);
    const qrDataUrl = await generateTotpQrDataUrl(uri);
    res.json({ ok: true, qrDataUrl, manualKey: secret });
  });

  app.post('/api/auth/2fa/disable', requireAuth, async (req: AuthedRequest, res) => {
    const userRow = req.authUserRow!;
    const reAuth = await verifyReAuth(
      userRow,
      req.body?.reAuthPassword,
      req.body?.reAuthTotpCode
    );
    if (!reAuth.ok) {
      res.status(403).json({ ok: false, error: reAuth.error });
      return;
    }

    getDb()
      .prepare(
        "UPDATE users SET totp_enabled = 0, totp_secret_enc = NULL, totp_pending_enc = NULL, recovery_codes_hash = '[]', updated_at = ? WHERE id = ?"
      )
      .run(new Date().toISOString(), userRow.id);

    createSecurityAlert({
      severity: 'warning',
      category: 'Tắt 2FA',
      title: `Tài khoản ${userRow.username} đã tắt 2FA`,
      message: `${userRow.full_name} vừa vô hiệu hóa xác thực 2 lớp từ IP ${getClientIp(req)}.`,
      userId: userRow.id,
      ip: getClientIp(req),
    });

    writeAuditLog({
      userId: userRow.id,
      userName: userRow.full_name,
      userRole: userRow.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: 'Tắt xác thực 2 lớp (2FA)',
      module: 'security',
      entityType: 'users',
      entityId: userRow.id,
      entityName: userRow.username,
      after: { totpEnabled: false },
      result: 'success',
      requestId: req.requestId,
    });

    res.json({ ok: true, user: toSafeUserDto(getUserById(userRow.id)!) });
  });

  app.post('/api/auth/2fa/reset/:userId', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role !== 'Chủ sở hữu') {
      res.status(403).json({ ok: false, error: 'Chỉ Chủ sở hữu mới được đặt lại 2FA cho người dùng khác.' });
      return;
    }
    const reAuth = await verifyReAuth(
      req.authUserRow!,
      req.body?.reAuthPassword,
      req.body?.reAuthTotpCode
    );
    if (!reAuth.ok) {
      res.status(403).json({ ok: false, error: reAuth.error });
      return;
    }
    const target = getUserById(req.params.userId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
      return;
    }
    getDb()
      .prepare(
        "UPDATE users SET totp_enabled = 0, totp_secret_enc = NULL, totp_pending_enc = NULL, recovery_codes_hash = '[]', totp_failed_attempts = 0, totp_locked_until = NULL, updated_at = ? WHERE id = ?"
      )
      .run(new Date().toISOString(), target.id);

    writeAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: 'Đặt lại 2FA người dùng',
      module: 'security',
      entityType: 'users',
      entityId: target.id,
      entityName: target.username,
      after: { totpEnabled: false },
      result: 'success',
      requestId: req.requestId,
    });

    res.json({ ok: true });
  });

  app.post('/api/auth/refresh', (req: AuthedRequest, res) => {
    const cookieVal = req.cookies?.[REFRESH_COOKIE_NAME];
    if (typeof cookieVal !== 'string' || !cookieVal.includes('.')) {
      res.status(401).json({ ok: false, error: 'Không tìm thấy phiên làm mới.' });
      return;
    }
    const [sessionId, rawToken] = cookieVal.split('.');
    const session = getDb()
      .prepare('SELECT * FROM sessions WHERE id = ?')
      .get(sessionId) as
      | { id: string; user_id: string; refresh_token_hash: string; expires_at: string; revoked_at: string | null }
      | undefined;

    if (
      !session ||
      session.revoked_at ||
      new Date(session.expires_at).getTime() <= Date.now() ||
      session.refresh_token_hash !== hashToken(rawToken)
    ) {
      res.status(401).json({ ok: false, error: 'Phiên làm mới không hợp lệ hoặc đã hết hạn.' });
      return;
    }

    const userRow = getUserById(session.user_id);
    if (!userRow || userRow.active !== 1) {
      res.status(401).json({ ok: false, error: 'Tài khoản không khả dụng.' });
      return;
    }

    const settings = getSecuritySettings();
    const timeoutHours = settings.sessionTimeoutHours || 8;
    const newAccess = signAccessToken(userRow.id, session.id, userRow.role, timeoutHours);
    const newExpires = new Date(Date.now() + timeoutHours * 3600 * 1000).toISOString();
    getDb()
      .prepare('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?')
      .run(new Date().toISOString(), newExpires, session.id);

    res.cookie(ACCESS_COOKIE_NAME, newAccess, getCookieOptions(req, timeoutHours * 3600 * 1000));
    res.json({
      ok: true,
      accessToken: newAccess,
      expiresAt: newExpires,
      user: toSafeUserDto(userRow),
      permissionMatrix: loadPermissionMatrix(),
      securitySettings: settings,
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (req.sessionId) {
      getDb()
        .prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?')
        .run(new Date().toISOString(), req.sessionId);
    }
    res.clearCookie(ACCESS_COOKIE_NAME, { path: '/' });
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/' });
    writeAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: 'Đăng xuất',
      module: 'auth',
      entityType: 'session',
      entityId: req.sessionId || '',
      entityName: actor.username,
      result: 'success',
      requestId: req.requestId,
    });
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({
      ok: true,
      user: req.authUser,
      permissionMatrix: loadPermissionMatrix(),
      securitySettings: getSecuritySettings(),
      onlineUsers: getOnlinePresence(),
      softLocks: getActiveSoftLocks(),
    });
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthedRequest, res) => {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.' });
      return;
    }
    const userRow = req.authUserRow!;
    const ok = await verifyPassword(parsed.data.currentPassword, userRow.password_hash);
    if (!ok) {
      res.status(403).json({ ok: false, error: 'Mật khẩu hiện tại không chính xác.' });
      return;
    }
    const policy = validatePasswordPolicy(parsed.data.newPassword);
    if (!policy.valid) {
      res.status(400).json({ ok: false, error: policy.error });
      return;
    }
    const nextHash = await hashPassword(parsed.data.newPassword);
    getDb()
      .prepare('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ?, version = version + 1 WHERE id = ?')
      .run(nextHash, new Date().toISOString(), userRow.id);

    writeAuditLog({
      userId: userRow.id,
      userName: userRow.full_name,
      userRole: userRow.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: 'Đổi mật khẩu',
      module: 'security',
      entityType: 'users',
      entityId: userRow.id,
      entityName: userRow.username,
      result: 'success',
      requestId: req.requestId,
    });

    res.json({ ok: true, user: toSafeUserDto(getUserById(userRow.id)!) });
  });

  // ==================== USERS & OWNERSHIP ====================
  app.get('/api/users', requireAuth, (req: AuthedRequest, res) => {
    res.json({
      ok: true,
      users: listUsersSafeForClient(req.authUser!),
    });
  });

  app.post('/api/users', requireAuth, requirePermission('users', 'create'), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const schema = z.object({
      username: z
        .string()
        .trim()
        .min(3)
        .max(60)
        .regex(/^[a-zA-Z0-9._-]+$/, 'Tên đăng nhập không được có dấu hoặc khoảng trắng.'),
      email: z.string().trim().email().or(z.literal('')).optional(),
      password: z.string(),
      fullName: z.string().trim().min(2).max(120),
      role: USER_ROLE_ENUM,
      partyGroup: z.string().trim().max(80).optional(),
      organization: z.string().trim().max(160).optional(),
      employeeId: z.string().trim().max(80).optional(),
      assignedProjectIds: z.array(z.string()).default([]),
      active: z.boolean().default(true),
      mustChangePassword: z.boolean().default(true),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message || 'Dữ liệu tài khoản không hợp lệ.' });
      return;
    }

    if (!canAssignRole(actor.role, parsed.data.role)) {
      res.status(403).json({
        ok: false,
        error: 'Bạn không có quyền cấp vai trò bằng hoặc cao hơn quyền của mình.',
      });
      return;
    }

    const policy = validatePasswordPolicy(parsed.data.password);
    if (!policy.valid) {
      res.status(400).json({ ok: false, error: policy.error });
      return;
    }

    if (getUserByUsername(parsed.data.username)) {
      res.status(409).json({ ok: false, error: 'Tên đăng nhập đã tồn tại.' });
      return;
    }

    const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
    const hash = await hashPassword(parsed.data.password);
    const now = new Date().toISOString();

    getDb()
      .prepare(
        `INSERT INTO users (
          id, username, email, password_hash, full_name, role, party_group, organization,
          employee_id, assigned_project_ids, active, must_change_password, created_at, updated_at, version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        id,
        parsed.data.username,
        parsed.data.email || '',
        hash,
        parsed.data.fullName,
        parsed.data.role,
        parsed.data.partyGroup || 'Đội ngũ triển khai',
        parsed.data.organization || '',
        parsed.data.employeeId || '',
        JSON.stringify(parsed.data.assignedProjectIds),
        parsed.data.active ? 1 : 0,
        parsed.data.mustChangePassword ? 1 : 0,
        now,
        now
      );

    const created = toSafeUserDto(getUserById(id)!);
    writeAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: 'Tạo tài khoản',
      module: 'users',
      entityType: 'users',
      entityId: created.id,
      entityName: `${created.username} (${created.role})`,
      after: created,
      result: 'success',
      requestId: req.requestId,
    });

    res.status(201).json({ ok: true, user: created });
  });

  app.patch('/api/users/:id', requireAuth, requirePermission('users', 'edit'), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const target = getUserById(req.params.id);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
      return;
    }

    const isSelf = actor.id === target.id;
    if (!isSelf && !canManageTargetRole(actor.role, target.role)) {
      res.status(403).json({
        ok: false,
        error: 'Không được chỉnh sửa tài khoản cùng cấp hoặc cao hơn bạn.',
      });
      return;
    }

    const schema = z.object({
      fullName: z.string().trim().min(2).max(120).optional(),
      email: z.string().trim().email().or(z.literal('')).optional(),
      role: USER_ROLE_ENUM.optional(),
      partyGroup: z.string().trim().max(80).optional(),
      organization: z.string().trim().max(160).optional(),
      employeeId: z.string().trim().max(80).optional(),
      assignedProjectIds: z.array(z.string()).optional(),
      active: z.boolean().optional(),
      permissionOverrides: z.record(z.string(), z.record(z.string(), z.boolean())).optional(),
      reAuthPassword: z.string().optional(),
      reAuthTotpCode: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message || 'Dữ liệu không hợp lệ.' });
      return;
    }

    // Re-auth required for changing roles, locking/unlocking, or modifying overrides
    const sensitiveChange =
      (parsed.data.role && parsed.data.role !== target.role) ||
      (typeof parsed.data.active === 'boolean' && (parsed.data.active ? 1 : 0) !== target.active) ||
      Boolean(parsed.data.permissionOverrides);

    if (sensitiveChange) {
      const reAuth = await verifyReAuth(
        req.authUserRow!,
        parsed.data.reAuthPassword,
        parsed.data.reAuthTotpCode
      );
      if (!reAuth.ok) {
        res.status(403).json({ ok: false, error: reAuth.error });
        return;
      }
    }

    if (parsed.data.role && parsed.data.role !== target.role) {
      if (isSelf) {
        res.status(403).json({ ok: false, error: 'Không thể tự thay đổi vai trò của chính mình.' });
        return;
      }
      if (!canAssignRole(actor.role, parsed.data.role)) {
        res.status(403).json({ ok: false, error: 'Không thể cấp vai trò ngang bằng hoặc cao hơn bạn.' });
        return;
      }
      createSecurityAlert({
        severity: 'warning',
        category: 'Thay đổi quyền',
        title: `Đổi vai trò tài khoản ${target.username}`,
        message: `${actor.fullName} đã đổi vai trò của ${target.full_name} từ "${target.role}" sang "${parsed.data.role}".`,
        userId: actor.id,
        ip: getClientIp(req),
      });
    }

    if (isSelf && parsed.data.active === false) {
      res.status(400).json({ ok: false, error: 'Không thể tự khóa tài khoản đang đăng nhập.' });
      return;
    }

    const beforeDto = toSafeUserDto(target);
    const now = new Date().toISOString();
    getDb()
      .prepare(
        `UPDATE users SET
          full_name = ?, email = ?, role = ?, party_group = ?, organization = ?,
          employee_id = ?, assigned_project_ids = ?, active = ?, permission_overrides = ?,
          updated_at = ?, version = version + 1
         WHERE id = ?`
      )
      .run(
        parsed.data.fullName ?? target.full_name,
        parsed.data.email ?? target.email,
        parsed.data.role ?? target.role,
        parsed.data.partyGroup ?? target.party_group,
        parsed.data.organization ?? target.organization,
        parsed.data.employeeId ?? target.employee_id,
        JSON.stringify(parsed.data.assignedProjectIds ?? beforeDto.assignedProjectIds),
        parsed.data.active === undefined ? target.active : parsed.data.active ? 1 : 0,
        JSON.stringify(parsed.data.permissionOverrides ?? beforeDto.permissionOverrides),
        now,
        target.id
      );

    if (parsed.data.active === false) {
      getDb()
        .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
        .run(now, target.id);
    }

    const afterDto = toSafeUserDto(getUserById(target.id)!);
    writeAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: parsed.data.active === false
        ? 'Khóa tài khoản'
        : parsed.data.active === true && target.active === 0
          ? 'Mở khóa tài khoản'
          : parsed.data.role && parsed.data.role !== target.role
            ? 'Thay đổi vai trò'
            : 'Cập nhật tài khoản',
      module: 'users',
      entityType: 'users',
      entityId: target.id,
      entityName: target.username,
      before: beforeDto,
      after: afterDto,
      result: 'success',
      requestId: req.requestId,
    });

    res.json({ ok: true, user: afterDto });
  });

  app.post('/api/users/:id/reset-password', requireAuth, requirePermission('users', 'edit'), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const target = getUserById(req.params.id);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
      return;
    }
    if (!canManageTargetRole(actor.role, target.role)) {
      res.status(403).json({ ok: false, error: 'Không được đặt lại mật khẩu tài khoản cùng hoặc cao cấp hơn.' });
      return;
    }
    const reAuth = await verifyReAuth(
      req.authUserRow!,
      req.body?.reAuthPassword,
      req.body?.reAuthTotpCode
    );
    if (!reAuth.ok) {
      res.status(403).json({ ok: false, error: reAuth.error });
      return;
    }

    const tempPassword = String(req.body?.tempPassword ?? '');
    const policy = validatePasswordPolicy(tempPassword);
    if (!policy.valid) {
      res.status(400).json({ ok: false, error: policy.error });
      return;
    }

    const now = new Date().toISOString();
    getDb()
      .prepare(
        'UPDATE users SET password_hash = ?, must_change_password = 1, failed_attempts = 0, locked_until = NULL, active = 1, updated_at = ?, version = version + 1 WHERE id = ?'
      )
      .run(await hashPassword(tempPassword), now, target.id);

    getDb()
      .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .run(now, target.id);

    writeAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: 'Đặt lại mật khẩu tạm',
      module: 'security',
      entityType: 'users',
      entityId: target.id,
      entityName: target.username,
      after: { mustChangePassword: true },
      result: 'success',
      requestId: req.requestId,
    });

    res.json({ ok: true });
  });

  app.delete('/api/users/:id', requireAuth, requirePermission('users', 'delete'), async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const target = getUserById(req.params.id);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
      return;
    }
    if (actor.id === target.id || target.role === 'Chủ sở hữu') {
      res.status(403).json({ ok: false, error: 'Không thể xóa tài khoản Chủ sở hữu hoặc chính mình.' });
      return;
    }
    if (!canManageTargetRole(actor.role, target.role)) {
      res.status(403).json({ ok: false, error: 'Không được xóa tài khoản cùng hoặc cao cấp hơn.' });
      return;
    }
    const reAuth = await verifyReAuth(
      req.authUserRow!,
      req.body?.reAuthPassword,
      req.body?.reAuthTotpCode
    );
    if (!reAuth.ok) {
      res.status(403).json({ ok: false, error: reAuth.error });
      return;
    }

    const now = new Date().toISOString();
    const beforeDto = toSafeUserDto(target);
    getDb()
      .prepare('UPDATE users SET deleted_at = ?, active = 0, updated_at = ? WHERE id = ?')
      .run(now, now, target.id);
    getDb()
      .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .run(now, target.id);

    writeAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: 'Xóa tài khoản',
      module: 'users',
      entityType: 'users',
      entityId: target.id,
      entityName: target.username,
      before: beforeDto,
      after: { deletedAt: now },
      result: 'success',
      requestId: req.requestId,
    });

    res.json({ ok: true });
  });

  app.post('/api/users/transfer-ownership', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role !== 'Chủ sở hữu') {
      res.status(403).json({ ok: false, error: 'Chỉ Chủ sở hữu hiện tại mới được chuyển quyền sở hữu.' });
      return;
    }
    const targetId = String(req.body?.targetUserId ?? '');
    const target = getUserById(targetId);
    if (!target || target.active !== 1 || target.id === actor.id) {
      res.status(400).json({ ok: false, error: 'Tài khoản nhận chuyển giao không hợp lệ.' });
      return;
    }
    const reAuth = await verifyReAuth(
      req.authUserRow!,
      req.body?.reAuthPassword,
      req.body?.reAuthTotpCode
    );
    if (!reAuth.ok) {
      res.status(403).json({ ok: false, error: reAuth.error });
      return;
    }

    const now = new Date().toISOString();
    const tx = getDb().transaction(() => {
      getDb()
        .prepare("UPDATE users SET role = 'Quản trị viên', updated_at = ?, version = version + 1 WHERE id = ?")
        .run(now, actor.id);
      getDb()
        .prepare("UPDATE users SET role = 'Chủ sở hữu', updated_at = ?, version = version + 1 WHERE id = ?")
        .run(now, target.id);
    });
    tx();

    createSecurityAlert({
      severity: 'critical',
      category: 'Chuyển quyền sở hữu',
      title: 'Quyền Chủ sở hữu hệ thống đã được chuyển giao',
      message: `${actor.fullName} đã chuyển quyền Chủ sở hữu cho ${target.full_name} (${target.username}).`,
      userId: actor.id,
      ip: getClientIp(req),
    });

    writeAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: 'Chủ sở hữu',
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: 'Chuyển quyền sở hữu',
      module: 'security',
      entityType: 'users',
      entityId: target.id,
      entityName: target.username,
      before: { owner: actor.username },
      after: { owner: target.username },
      result: 'success',
      requestId: req.requestId,
    });

    res.json({ ok: true, user: toSafeUserDto(getUserById(actor.id)!) });
  });

  // ==================== SESSIONS ====================
  app.get('/api/sessions', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const rows =
      actor.role === 'Chủ sở hữu'
        ? (getDb()
            .prepare(
              `SELECT s.id, s.user_id, u.username, u.full_name, u.role, s.ip, s.device_label, s.created_at, s.last_seen_at, s.expires_at
               FROM sessions s JOIN users u ON u.id = s.user_id
               WHERE s.revoked_at IS NULL AND s.expires_at > ?
               ORDER BY s.last_seen_at DESC`
            )
            .all(new Date().toISOString()) as Array<Record<string, unknown>>)
        : (getDb()
            .prepare(
              `SELECT s.id, s.user_id, u.username, u.full_name, u.role, s.ip, s.device_label, s.created_at, s.last_seen_at, s.expires_at
               FROM sessions s JOIN users u ON u.id = s.user_id
               WHERE s.user_id = ? AND s.revoked_at IS NULL AND s.expires_at > ?
               ORDER BY s.last_seen_at DESC`
            )
            .all(actor.id, new Date().toISOString()) as Array<Record<string, unknown>>);

    res.json({
      ok: true,
      currentSessionId: req.sessionId,
      sessions: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        username: r.username,
        fullName: r.full_name,
        role: r.role,
        ip: r.ip,
        deviceLabel: r.device_label,
        createdAt: r.created_at,
        lastSeenAt: r.last_seen_at,
        expiresAt: r.expires_at,
        isCurrent: r.id === req.sessionId,
      })),
    });
  });

  app.delete('/api/sessions/:id', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const session = getDb()
      .prepare('SELECT id, user_id FROM sessions WHERE id = ?')
      .get(req.params.id) as { id: string; user_id: string } | undefined;
    if (!session) {
      res.status(404).json({ ok: false, error: 'Không tìm thấy phiên đăng nhập.' });
      return;
    }
    if (session.user_id !== actor.id && actor.role !== 'Chủ sở hữu') {
      res.status(403).json({ ok: false, error: 'Bạn chỉ được phép đăng xuất thiết bị của mình.' });
      return;
    }
    getDb()
      .prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?')
      .run(new Date().toISOString(), session.id);

    writeAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: session.user_id === actor.id ? 'Đăng xuất thiết bị từ xa' : 'Buộc đăng xuất người dùng',
      module: 'security',
      entityType: 'session',
      entityId: session.id,
      entityName: session.user_id,
      result: 'success',
      requestId: req.requestId,
    });

    res.json({ ok: true });
  });

  // ==================== PERMISSIONS MATRIX ====================
  app.get('/api/permissions', requireAuth, (_req, res) => {
    res.json({ ok: true, matrix: loadPermissionMatrix() });
  });

  app.put('/api/permissions', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role !== 'Chủ sở hữu' && actor.role !== 'Quản trị viên') {
      res.status(403).json({ ok: false, error: 'Chỉ Chủ sở hữu hoặc Quản trị viên mới được chỉnh ma trận quyền.' });
      return;
    }
    const reAuth = await verifyReAuth(
      req.authUserRow!,
      req.body?.reAuthPassword,
      req.body?.reAuthTotpCode
    );
    if (!reAuth.ok) {
      res.status(403).json({ ok: false, error: reAuth.error });
      return;
    }

    const before = loadPermissionMatrix();
    const cleaned = sanitizePermissionMatrix(req.body?.matrix);
    // Admin cannot modify Admin permissions
    if (actor.role === 'Quản trị viên') {
      cleaned['Quản trị viên'] = before['Quản trị viên'];
    }
    const saved = savePermissionMatrix(cleaned);

    writeAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: 'Cập nhật ma trận phân quyền',
      module: 'security',
      entityType: 'role_permissions',
      entityName: 'Ma trận quyền hệ thống',
      before,
      after: saved,
      result: 'success',
      requestId: req.requestId,
    });

    res.json({ ok: true, matrix: saved });
  });

  // ==================== SECURITY SETTINGS & ALERTS ====================
  app.get('/api/security/settings', requireAuth, (_req, res) => {
    res.json({ ok: true, settings: getSecuritySettings() });
  });

  app.put('/api/security/settings', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role !== 'Chủ sở hữu') {
      res.status(403).json({ ok: false, error: 'Chỉ Chủ sở hữu mới được thay đổi cấu hình bảo mật toàn hệ thống.' });
      return;
    }
    const reAuth = await verifyReAuth(
      req.authUserRow!,
      req.body?.reAuthPassword,
      req.body?.reAuthTotpCode
    );
    if (!reAuth.ok) {
      res.status(403).json({ ok: false, error: reAuth.error });
      return;
    }

    const before = getSecuritySettings();
    const saved = updateSecuritySettings({
      require2faAll: typeof req.body?.require2faAll === 'boolean' ? req.body.require2faAll : undefined,
      sessionTimeoutHours:
        typeof req.body?.sessionTimeoutHours === 'number' ? req.body.sessionTimeoutHours : undefined,
      maxLoginAttempts:
        typeof req.body?.maxLoginAttempts === 'number' ? req.body.maxLoginAttempts : undefined,
      lockoutMinutes:
        typeof req.body?.lockoutMinutes === 'number' ? req.body.lockoutMinutes : undefined,
      auditRetentionMonths:
        typeof req.body?.auditRetentionMonths === 'number' ? req.body.auditRetentionMonths : undefined,
    });

    writeAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: 'Cập nhật cài đặt bảo mật',
      module: 'security',
      entityType: 'security_settings',
      entityName: 'Chính sách bảo mật',
      before,
      after: saved,
      result: 'success',
      requestId: req.requestId,
    });

    res.json({ ok: true, settings: saved });
  });

  app.get('/api/security/alerts', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role !== 'Chủ sở hữu' && actor.role !== 'Quản trị viên') {
      res.json({ ok: true, alerts: [] });
      return;
    }
    const rows = getDb()
      .prepare('SELECT * FROM security_alerts ORDER BY created_at DESC LIMIT 100')
      .all() as Array<{
      id: string;
      severity: string;
      category: string;
      title: string;
      message: string;
      user_id: string | null;
      ip: string | null;
      created_at: string;
      read_by_json: string;
    }>;
    res.json({
      ok: true,
      alerts: rows.map((r) => {
        let readBy: string[] = [];
        try {
          readBy = JSON.parse(r.read_by_json) as string[];
        } catch {
          readBy = [];
        }
        return {
          id: r.id,
          severity: r.severity,
          category: r.category,
          title: r.title,
          message: r.message,
          userId: r.user_id,
          ip: r.ip,
          createdAt: r.created_at,
          read: readBy.includes(actor.id),
        };
      }),
    });
  });

  app.post('/api/security/alerts/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const row = getDb()
      .prepare('SELECT read_by_json FROM security_alerts WHERE id = ?')
      .get(req.params.id) as { read_by_json: string } | undefined;
    if (row) {
      let readBy: string[] = [];
      try {
        readBy = JSON.parse(row.read_by_json) as string[];
      } catch {
        readBy = [];
      }
      if (!readBy.includes(actor.id)) {
        readBy.push(actor.id);
        getDb()
          .prepare('UPDATE security_alerts SET read_by_json = ? WHERE id = ?')
          .run(JSON.stringify(readBy), req.params.id);
      }
    }
    res.json({ ok: true });
  });

  app.post('/api/security/wipe', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role !== 'Chủ sở hữu') {
      res.status(403).json({ ok: false, error: 'Chỉ Chủ sở hữu mới được phép xóa toàn bộ dữ liệu.' });
      return;
    }
    const reAuth = await verifyReAuth(
      req.authUserRow!,
      req.body?.reAuthPassword,
      req.body?.reAuthTotpCode
    );
    if (!reAuth.ok) {
      res.status(403).json({ ok: false, error: reAuth.error });
      return;
    }

    const now = new Date().toISOString();
    const info = getDb()
      .prepare('UPDATE entity_records SET deleted_at = ?, updated_at = ?, updated_by_id = ?, updated_by_name = ? WHERE deleted_at IS NULL')
      .run(now, now, actor.id, actor.fullName);

    const rev = bumpWorkspaceRevision();
    createSecurityAlert({
      severity: 'critical',
      category: 'Xóa toàn bộ dữ liệu',
      title: 'Chủ sở hữu đã xóa mềm toàn bộ dữ liệu dự án',
      message: `${actor.fullName} đã đánh dấu xóa ${info.changes} bản ghi (có thể khôi phục từ thùng rác hoặc bản sao lưu).`,
      userId: actor.id,
      ip: getClientIp(req),
    });

    writeAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: 'Xóa toàn bộ dữ liệu dự án',
      module: 'security',
      entityType: 'workspace',
      entityName: 'Toàn bộ dự án',
      after: { softDeletedCount: info.changes },
      result: 'success',
      requestId: req.requestId,
    });

    broadcastSse('sync', { revision: rev, updatedAt: now, updatedBy: actor.fullName });
    res.json({ ok: true, softDeletedCount: info.changes, revision: rev });
  });

  // ==================== AUDIT LOG (APPEND-ONLY) ====================
  app.get('/api/audit', requireAuth, requirePermission('audit', 'view'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(10, Number(req.query.pageSize) || 25));
    const offset = (page - 1) * pageSize;

    const clauses: string[] = [];
    const params: unknown[] = [];

    // Role-based scoping
    if (actor.role === 'Chủ sở hữu') {
      // Full visibility
    } else if (actor.role === 'Quản trị viên') {
      clauses.push("NOT (user_role = 'Chủ sở hữu' AND module = 'security')");
    } else if (actor.role === 'Quản lý dự án') {
      if (actor.assignedProjectIds.length === 0) {
        clauses.push('user_id = ?');
        params.push(actor.id);
      } else {
        const placeholders = actor.assignedProjectIds.map(() => '?').join(',');
        clauses.push(`(project_id IN (${placeholders}) OR user_id = ?)`);
        params.push(...actor.assignedProjectIds, actor.id);
      }
    } else {
      clauses.push('user_id = ?');
      params.push(actor.id);
    }

    if (typeof req.query.userId === 'string' && req.query.userId.trim()) {
      clauses.push('user_id = ?');
      params.push(req.query.userId.trim());
    }
    if (typeof req.query.action === 'string' && req.query.action.trim()) {
      clauses.push('action LIKE ?');
      params.push(`%${req.query.action.trim()}%`);
    }
    if (typeof req.query.entityType === 'string' && req.query.entityType.trim()) {
      clauses.push('entity_type = ?');
      params.push(req.query.entityType.trim());
    }
    if (typeof req.query.projectId === 'string' && req.query.projectId.trim()) {
      clauses.push('project_id = ?');
      params.push(req.query.projectId.trim());
    }
    if (typeof req.query.result === 'string' && (req.query.result === 'success' || req.query.result === 'failure')) {
      clauses.push('result = ?');
      params.push(req.query.result);
    }
    if (typeof req.query.from === 'string' && req.query.from.trim()) {
      clauses.push('timestamp_utc >= ?');
      params.push(req.query.from.trim());
    }
    if (typeof req.query.to === 'string' && req.query.to.trim()) {
      clauses.push('timestamp_utc <= ?');
      params.push(`${req.query.to.trim()}T23:59:59.999Z`);
    }
    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const like = `%${req.query.q.trim()}%`;
      clauses.push('(user_name LIKE ? OR action LIKE ? OR entity_name LIKE ? OR ip LIKE ? OR request_id LIKE ?)');
      params.push(like, like, like, like, like);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const totalRow = getDb()
      .prepare(`SELECT COUNT(*) as c FROM audit_logs ${where}`)
      .get(...params) as { c: number };

    const rows = getDb()
      .prepare(`SELECT * FROM audit_logs ${where} ORDER BY seq DESC LIMIT ? OFFSET ?`)
      .all(...params, pageSize, offset) as Array<Record<string, unknown>>;

    res.json({
      ok: true,
      total: totalRow.c,
      page,
      pageSize,
      logs: rows.map((r) => ({
        seq: r.seq,
        id: r.id,
        timestampUtc: r.timestamp_utc,
        userId: r.user_id,
        userName: r.user_name,
        userRole: r.user_role,
        ip: r.ip,
        userAgent: r.user_agent,
        action: r.action,
        module: r.module,
        entityType: r.entity_type,
        entityId: r.entity_id,
        entityName: r.entity_name,
        projectId: r.project_id,
        before: r.before_json ? JSON.parse(String(r.before_json)) : null,
        after: r.after_json ? JSON.parse(String(r.after_json)) : null,
        diff: r.diff_json ? JSON.parse(String(r.diff_json)) : [],
        result: r.result,
        requestId: r.request_id,
        prevHash: r.prev_hash,
        hash: r.hash,
      })),
    });
  });

  app.get('/api/audit/verify', requireAuth, requirePermission('audit', 'view'), (_req, res) => {
    const report = verifyAuditLogIntegrity();
    res.json({ ok: true, report });
  });

  app.post('/api/audit/export-log', requireAuth, requirePermission('audit', 'export'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const format = req.body?.format === 'csv' ? 'CSV' : 'Excel';
    const count = Number(req.body?.count) || 0;
    writeAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: `Xuất nhật ký (${format})`,
      module: 'audit',
      entityType: 'audit_logs',
      entityName: `${count} dòng`,
      result: 'success',
      requestId: req.requestId,
    });
    res.json({ ok: true });
  });

  // ==================== DELTA SYNC & PRESENCE ====================
  app.get('/api/sync/state', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const scoped = loadScopedWorkspaceData(actor);
    res.json({
      ok: true,
      revision: scoped.revision,
      collections: scoped.collections,
      users: listUsersSafeForClient(actor),
      onlineUsers: getOnlinePresence(),
      softLocks: getActiveSoftLocks(),
      updatedAt: new Date().toISOString(),
    });
  });

  app.post('/api/sync/delta', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const changeSchema = z.object({
      collection: SYNC_COL_ENUM,
      id: z.string().min(1).max(120),
      op: z.enum(['upsert', 'delete']),
      baseVersion: z.number().int().min(0).default(0),
      baseData: z.record(z.string(), z.unknown()).nullable().optional(),
      data: z.record(z.string(), z.unknown()).nullable().optional(),
      forceOverwrite: z.boolean().optional(),
    });
    const schema = z.object({
      clientId: z.string().max(120).optional(),
      changes: z.array(changeSchema).min(1).max(500),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message || 'Dữ liệu đồng bộ không hợp lệ.' });
      return;
    }

    const outcome = applyDeltaChanges({
      user: actor,
      changes: parsed.data.changes as SyncChangeItem[],
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      requestId: req.requestId || 'sync',
    });

    if (outcome.applied.length > 0) {
      broadcastSse(
        'delta',
        {
          revision: outcome.revision,
          updatedAt: new Date().toISOString(),
          updatedBy: actor.fullName,
          updatedByOrg: actor.organization || actor.partyGroup,
          changes: outcome.applied,
        },
        parsed.data.clientId
      );
    }

    res.json({
      ok: true,
      ...outcome,
    });
  });

  app.post('/api/sync/lock', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      collection: SYNC_COL_ENUM,
      id: z.string().min(1).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Thông tin khóa không hợp lệ.' });
      return;
    }
    const result = acquireSoftLock(parsed.data.collection, parsed.data.id, req.authUser!);
    broadcastSse('locks', { locks: getActiveSoftLocks() });
    res.json({ ok: true, ...result });
  });

  app.post('/api/sync/unlock', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      collection: SYNC_COL_ENUM,
      id: z.string().min(1).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (parsed.success) {
      releaseSoftLock(parsed.data.collection, parsed.data.id, req.authUser!.id);
      broadcastSse('locks', { locks: getActiveSoftLocks() });
    }
    res.json({ ok: true });
  });

  app.get('/api/sync/soft-deleted', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role !== 'Chủ sở hữu' && actor.role !== 'Quản trị viên' && actor.role !== 'Quản lý dự án') {
      res.json({ ok: true, items: [] });
      return;
    }
    const rows = getDb()
      .prepare(
        'SELECT collection, id, project_id, data_json, version, deleted_at, updated_by_name FROM entity_records WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 200'
      )
      .all() as Array<{
      collection: SyncCollectionName;
      id: string;
      project_id: string | null;
      data_json: string;
      version: number;
      deleted_at: string;
      updated_by_name: string;
    }>;
    res.json({
      ok: true,
      items: rows
        .filter((r) =>
          actor.role === 'Quản lý dự án'
            ? r.project_id && actor.assignedProjectIds.includes(r.project_id)
            : true
        )
        .map((r) => {
          const parsed = JSON.parse(r.data_json) as Record<string, unknown>;
          return {
            collection: r.collection,
            id: r.id,
            projectId: r.project_id,
            name: String(parsed.name ?? parsed.title ?? parsed.code ?? r.id),
            deletedAt: r.deleted_at,
            deletedBy: r.updated_by_name,
            version: r.version,
          };
        }),
    });
  });

  app.post('/api/sync/restore-record', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role !== 'Chủ sở hữu' && actor.role !== 'Quản trị viên' && actor.role !== 'Quản lý dự án') {
      res.status(403).json({ ok: false, error: 'Bạn không có quyền khôi phục bản ghi.' });
      return;
    }
    const schema = z.object({
      collection: SYNC_COL_ENUM,
      id: z.string().min(1).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Thông tin bản ghi không hợp lệ.' });
      return;
    }
    const row = getDb()
      .prepare('SELECT * FROM entity_records WHERE collection = ? AND id = ? AND deleted_at IS NOT NULL')
      .get(parsed.data.collection, parsed.data.id) as
      | { project_id: string | null; data_json: string; version: number }
      | undefined;
    if (!row) {
      res.status(404).json({ ok: false, error: 'Không tìm thấy bản ghi đã xóa.' });
      return;
    }
    const now = new Date().toISOString();
    const nextVersion = row.version + 1;
    getDb()
      .prepare('UPDATE entity_records SET deleted_at = NULL, version = ?, updated_at = ?, updated_by_id = ?, updated_by_name = ? WHERE collection = ? AND id = ?')
      .run(nextVersion, now, actor.id, actor.fullName, parsed.data.collection, parsed.data.id);
    const rev = bumpWorkspaceRevision();
    const restoredData = JSON.parse(row.data_json) as Record<string, unknown>;
    writeAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: 'Khôi phục bản ghi đã xóa',
      module: 'sync',
      entityType: parsed.data.collection,
      entityId: parsed.data.id,
      entityName: String(restoredData.name ?? restoredData.title ?? parsed.data.id),
      projectId: row.project_id,
      result: 'success',
      requestId: req.requestId,
    });
    broadcastSse('sync', { revision: rev, updatedAt: now, updatedBy: actor.fullName });
    res.json({ ok: true, revision: rev });
  });

  app.get('/api/sync/stream', (req: AuthedRequest, res) => {
    // Allow auth via cookie OR ?token=... for EventSource compatibility
    let token = '';
    if (typeof req.query.token === 'string' && req.query.token.trim()) {
      token = req.query.token.trim();
    } else if (req.cookies?.[ACCESS_COOKIE_NAME]) {
      token = String(req.cookies[ACCESS_COOKIE_NAME]);
    }
    if (!token) {
      res.status(401).end();
      return;
    }
    // Reuse requireAuth logic via temporary header
    req.headers.authorization = `Bearer ${token}`;
    requireAuth(req, res, () => {
      const actor = req.authUser!;
      const clientId =
        typeof req.query.clientId === 'string' && req.query.clientId.trim()
          ? req.query.clientId.trim()
          : crypto.randomUUID().slice(0, 10);

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const client: SseClient = { res, userId: actor.id, clientId };
      sseClients.add(client);

      const online = registerPresence({
        userId: actor.id,
        userName: actor.fullName,
        role: actor.role,
        organization: actor.organization || actor.partyGroup,
        clientId,
        connectedAt: new Date().toISOString(),
      });

      res.write(
        `event: init\ndata: ${JSON.stringify({
          revision: getWorkspaceRevision(),
          onlineUsers: online,
          locks: getActiveSoftLocks(),
        })}\n\n`
      );
      broadcastSse('presence', { onlineUsers: online }, clientId);

      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(keepAlive);
          sseClients.delete(client);
          broadcastSse('presence', { onlineUsers: unregisterPresence(clientId) });
        }
      }, 25000);

      req.on('close', () => {
        clearInterval(keepAlive);
        sseClients.delete(client);
        broadcastSse('presence', { onlineUsers: unregisterPresence(clientId) });
      });
    });
  });

  // ==================== BACKUP & AUDITABLE RESTORE ====================
  app.get('/api/backup/list', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role !== 'Chủ sở hữu' && actor.role !== 'Quản trị viên') {
      res.status(403).json({ ok: false, error: 'Chỉ Chủ sở hữu hoặc Quản trị viên mới xem danh sách sao lưu máy chủ.' });
      return;
    }
    res.json({ ok: true, backups: listSqliteBackups() });
  });

  app.post('/api/backup/run', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (actor.role !== 'Chủ sở hữu' && actor.role !== 'Quản trị viên') {
      res.status(403).json({ ok: false, error: 'Bạn không có quyền chạy sao lưu máy chủ.' });
      return;
    }
    const matrix = loadPermissionMatrix();
    if (!hasEffectivePermission(actor.role, matrix, actor.permissionOverrides, 'projects', 'backup')) {
      res.status(403).json({ ok: false, error: 'Không có quyền sao lưu.' });
      return;
    }
    const file = await runDailySqliteBackup(14);
    writeAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: 'Sao lưu máy chủ SQLite',
      module: 'backup',
      entityType: 'database',
      entityName: file ? path.basename(file) : 'Đã sao lưu hôm nay',
      result: 'success',
      requestId: req.requestId,
    });
    res.json({ ok: true, fileName: file ? path.basename(file) : null, backups: listSqliteBackups() });
  });

  app.post('/api/backup/restore', requireAuth, async (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const matrix = loadPermissionMatrix();
    if (!hasEffectivePermission(actor.role, matrix, actor.permissionOverrides, 'projects', 'restore')) {
      res.status(403).json({ ok: false, error: 'Bạn không có quyền phục hồi dữ liệu.' });
      return;
    }
    const reAuth = await verifyReAuth(
      req.authUserRow!,
      req.body?.reAuthPassword,
      req.body?.reAuthTotpCode
    );
    if (!reAuth.ok) {
      res.status(403).json({ ok: false, error: reAuth.error });
      return;
    }

    const snapshot = req.body?.snapshot as Record<string, unknown> | undefined;
    if (!snapshot || typeof snapshot !== 'object') {
      res.status(400).json({ ok: false, error: 'Dữ liệu phục hồi không hợp lệ.' });
      return;
    }

    const now = new Date().toISOString();
    const taskProjMap = new Map<string, string>();
    if (Array.isArray(snapshot.tasks)) {
      for (const t of snapshot.tasks) {
        if (t && typeof t === 'object' && typeof (t as { id?: unknown }).id === 'string' && typeof (t as { projectId?: unknown }).projectId === 'string') {
          taskProjMap.set((t as { id: string }).id, (t as { projectId: string }).projectId);
        }
      }
    }

    const upsert = getDb().prepare(`
      INSERT INTO entity_records
        (collection, id, project_id, data_json, version, updated_at, updated_by_id, updated_by_name, updated_by_org, deleted_at)
      VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, NULL)
      ON CONFLICT(collection, id) DO UPDATE SET
        project_id = excluded.project_id,
        data_json = excluded.data_json,
        version = entity_records.version + 1,
        updated_at = excluded.updated_at,
        updated_by_id = excluded.updated_by_id,
        updated_by_name = excluded.updated_by_name,
        updated_by_org = excluded.updated_by_org,
        deleted_at = NULL
    `);

    let restoredCount = 0;
    const tx = getDb().transaction(() => {
      for (const col of SYNC_COLLECTIONS) {
        const items = snapshot[col];
        if (!Array.isArray(items)) continue;
        for (const item of items) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          if (typeof rec.id !== 'string' || !rec.id) continue;
          const projId = inferProjectIdForEntity(col, rec, taskProjMap);
          upsert.run(col, rec.id, projId, JSON.stringify(rec), now, actor.id, actor.fullName, actor.organization || actor.partyGroup);
          restoredCount += 1;
        }
      }
    });
    tx();
    const rev = bumpWorkspaceRevision();

    writeAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: 'Phục hồi dữ liệu từ tệp sao lưu',
      module: 'backup',
      entityType: 'database',
      entityName: `${restoredCount} bản ghi`,
      result: 'success',
      requestId: req.requestId,
    });

    broadcastSse('sync', { revision: rev, updatedAt: now, updatedBy: actor.fullName });
    res.json({ ok: true, revision: rev, restoredCount });
  });

  // Explicitly block any edit/delete attempt on audit logs
  app.all('/api/audit/:id', (req, res, next) => {
    if (req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE') {
      res.status(405).json({
        ok: false,
        error: 'Nhật ký hoạt động là bất biến (append-only). Không cho phép sửa hoặc xóa.',
      });
      return;
    }
    next();
  });

  // Log client Excel/PDF export events
  app.post('/api/events/export', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const format = String(req.body?.format ?? 'Excel').slice(0, 20);
    const fileName = String(req.body?.fileName ?? '').slice(0, 180);
    writeAuditLog({
      userId: actor.id,
      userName: actor.fullName,
      userRole: actor.role,
      ip: getClientIp(req),
      userAgent: String(req.headers['user-agent'] ?? ''),
      action: `Xuất báo cáo (${format})`,
      module: 'reports',
      entityType: 'report',
      entityName: fileName,
      result: 'success',
      requestId: req.requestId,
    });
    res.json({ ok: true });
  });

  // Explicit error handler
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err?.message?.includes('CORS')) {
      res.status(403).json({ ok: false, error: err.message });
      return;
    }
    console.error('[MPMS Server Error]', err);
    res.status(500).json({ ok: false, error: 'Lỗi hệ thống nội bộ.' });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`MPMS Secure Server running on http://0.0.0.0:${port}`);
  });
}

void startServer();
