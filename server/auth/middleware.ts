import type express from 'express';
import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { getDb, getUserById, loadPermissionMatrix, toSafeUserDto } from '../db/database.ts';
import { consumeRecoveryCode, decryptSecret, verifyAccessToken, verifyPassword } from './crypto.ts';
import { verifyTotpCode } from './totp.ts';
import { hasEffectivePermission } from '../permissions/matrix.ts';
import type {
  DbUserRow,
  PermissionAction,
  PermissionModule,
  SafeUserDto,
} from '../types.ts';

export interface AuthedRequest extends express.Request {
  authUser?: SafeUserDto;
  authUserRow?: DbUserRow;
  sessionId?: string;
  requestId?: string;
}

export const ACCESS_COOKIE_NAME = 'mpms_access';
export const REFRESH_COOKIE_NAME = 'mpms_refresh';

export function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || req.ip || 'unknown';
}

export function getDeviceLabel(ua: string): string {
  if (!ua) return 'Không rõ thiết bị';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : /Electron\//.test(ua)
            ? 'MPMS Desktop'
            : 'Trình duyệt';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Mac OS/.test(ua)
      ? 'macOS'
      : /Android/.test(ua)
        ? 'Android'
        : /iPhone|iPad/.test(ua)
          ? 'iOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'Thiết bị';
  return `${browser} trên ${os}`;
}

export function attachRequestId(
  req: AuthedRequest,
  res: express.Response,
  next: express.NextFunction
): void {
  const id = crypto.randomUUID().slice(0, 12);
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    ok: false,
    error: 'Quá nhiều yêu cầu xác thực từ địa chỉ IP này. Vui lòng thử lại sau 15 phút.',
  },
});

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    ok: false,
    error: 'Quá nhiều yêu cầu trong thời gian ngắn. Vui lòng chậm lại.',
  },
});

function isCookieCsrfSafe(req: express.Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.headers['x-requested-with'] === 'MPMS') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host === host.split(',')[0].trim();
  } catch {
    return false;
  }
}

export function requireAuth(
  req: AuthedRequest,
  res: express.Response,
  next: express.NextFunction
): void {
  const authHeader = req.headers.authorization;
  let token = '';
  let usedCookie = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else if (req.cookies && typeof req.cookies[ACCESS_COOKIE_NAME] === 'string') {
    token = req.cookies[ACCESS_COOKIE_NAME];
    usedCookie = true;
  }

  if (!token) {
    res.status(401).json({ ok: false, error: 'Vui lòng đăng nhập để tiếp tục.' });
    return;
  }

  if (usedCookie && !isCookieCsrfSafe(req)) {
    res.status(403).json({ ok: false, error: 'Yêu cầu bị từ chối do kiểm tra bảo mật nguồn gốc (CSRF).' });
    return;
  }

  const payload = verifyAccessToken(token);
  if (!payload) {
    res.status(401).json({ ok: false, error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
    return;
  }

  const session = getDb()
    .prepare('SELECT id, user_id, expires_at, revoked_at FROM sessions WHERE id = ?')
    .get(payload.sid) as
    | { id: string; user_id: string; expires_at: string; revoked_at: string | null }
    | undefined;

  if (!session || session.revoked_at || new Date(session.expires_at).getTime() <= Date.now()) {
    res.status(401).json({ ok: false, error: 'Phiên làm việc đã bị thu hồi hoặc hết hạn.' });
    return;
  }

  const userRow = getUserById(payload.sub);
  if (!userRow || userRow.active !== 1) {
    res.status(401).json({ ok: false, error: 'Tài khoản không tồn tại hoặc đang bị tạm khóa.' });
    return;
  }

  getDb()
    .prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?')
    .run(new Date().toISOString(), session.id);

  req.authUserRow = userRow;
  req.authUser = toSafeUserDto(userRow);
  req.sessionId = session.id;
  next();
}

export function requirePermission(module: PermissionModule, action: PermissionAction) {
  return (req: AuthedRequest, res: express.Response, next: express.NextFunction): void => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ ok: false, error: 'Chưa xác thực.' });
      return;
    }
    const matrix = loadPermissionMatrix();
    const allowed = hasEffectivePermission(user.role, matrix, user.permissionOverrides, module, action);
    if (!allowed) {
      res.status(403).json({
        ok: false,
        error: 'Bạn không có quyền thực hiện thao tác này.',
      });
      return;
    }
    next();
  };
}

export async function verifyReAuth(
  userRow: DbUserRow,
  reAuthPassword: string | undefined,
  reAuthTotpCode: string | undefined
): Promise<{ ok: boolean; error?: string }> {
  if (!reAuthPassword) {
    return { ok: false, error: 'Hành động nhạy cảm yêu cầu nhập lại mật khẩu xác nhận.' };
  }
  const passOk = await verifyPassword(reAuthPassword, userRow.password_hash);
  if (!passOk) {
    return { ok: false, error: 'Mật khẩu xác nhận không chính xác.' };
  }

  if (userRow.totp_enabled === 1 && userRow.totp_secret_enc) {
    const code = (reAuthTotpCode ?? '').trim();
    if (!code) {
      return { ok: false, error: 'Hành động nhạy cảm yêu cầu mã 2FA (6 số hoặc mã khôi phục).' };
    }
    const secret = decryptSecret(userRow.totp_secret_enc);
    if (verifyTotpCode(code, secret)) {
      return { ok: true };
    }
    let recoveryHashes: string[] = [];
    try {
      recoveryHashes = JSON.parse(userRow.recovery_codes_hash) as string[];
    } catch {
      recoveryHashes = [];
    }
    const recovery = await consumeRecoveryCode(code, recoveryHashes);
    if (recovery.matched) {
      getDb()
        .prepare('UPDATE users SET recovery_codes_hash = ?, updated_at = ? WHERE id = ?')
        .run(JSON.stringify(recovery.remainingHashes), new Date().toISOString(), userRow.id);
      return { ok: true };
    }
    return { ok: false, error: 'Mã 2FA xác nhận không hợp lệ.' };
  }

  return { ok: true };
}
