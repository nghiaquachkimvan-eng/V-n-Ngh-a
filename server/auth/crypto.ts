import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { UserRole } from '../types.ts';

const BCRYPT_COST = 12;

let cachedJwtSecret: string | null = null;
let cachedAppSecretKey: Buffer | null = null;

export function getJwtSecret(): string {
  const fromEnv = process.env.JWT_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  if (!cachedJwtSecret) {
    cachedJwtSecret = crypto.randomBytes(32).toString('hex');
    console.warn(
      '[MPMS Security] JWT_SECRET chưa được cấu hình. Đang dùng khóa tạm trong bộ nhớ (mọi phiên sẽ hết hạn khi khởi động lại server).'
    );
  }
  return cachedJwtSecret;
}

export function getAppEncryptionKey(): Buffer {
  const fromEnv = process.env.APP_SECRET_KEY?.trim();
  if (fromEnv && fromEnv.length >= 16) {
    return crypto.createHash('sha256').update(fromEnv, 'utf8').digest();
  }
  if (!cachedAppSecretKey) {
    cachedAppSecretKey = crypto.randomBytes(32);
    console.warn(
      '[MPMS Security] APP_SECRET_KEY chưa được cấu hình. Đang dùng khóa mã hóa tạm trong bộ nhớ (hãy thiết lập APP_SECRET_KEY cố định khi triển khai thật).'
    );
  }
  return cachedAppSecretKey;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_COST);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  if (!plain || !hash) return false;
  return bcrypt.compare(plain, hash);
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export function encryptSecret(plaintext: string): string {
  const key = getAppEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return JSON.stringify({
    v: 1,
    iv: iv.toString('base64'),
    tag: authTag.toString('base64'),
    ct: encrypted.toString('base64'),
  });
}

export function decryptSecret(payload: string): string {
  const key = getAppEncryptionKey();
  const parsed = JSON.parse(payload) as { v: number; iv: string; tag: string; ct: string };
  const iv = Buffer.from(parsed.iv, 'base64');
  const tag = Buffer.from(parsed.tag, 'base64');
  const ct = Buffer.from(parsed.ct, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ct), decipher.final()]);
  return decrypted.toString('utf8');
}

export interface PasswordPolicyResult {
  valid: boolean;
  error?: string;
}

export function validatePasswordPolicy(password: string): PasswordPolicyResult {
  if (typeof password !== 'string' || password.length < 10) {
    return { valid: false, error: 'Mật khẩu phải có tối thiểu 10 ký tự.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, error: 'Mật khẩu phải chứa ít nhất 1 chữ cái viết hoa (A-Z).' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, error: 'Mật khẩu phải chứa ít nhất 1 chữ cái viết thường (a-z).' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, error: 'Mật khẩu phải chứa ít nhất 1 chữ số (0-9).' };
  }
  return { valid: true };
}

export function generateRecoveryCodes(count = 10): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

export async function hashRecoveryCodes(codes: string[]): Promise<string[]> {
  const hashes: string[] = [];
  for (const code of codes) {
    const normalized = code.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    hashes.push(await bcrypt.hash(normalized, 10));
  }
  return hashes;
}

export async function consumeRecoveryCode(
  inputCode: string,
  hashes: string[]
): Promise<{ matched: boolean; remainingHashes: string[] }> {
  const normalized = inputCode.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  if (!normalized || hashes.length === 0) {
    return { matched: false, remainingHashes: hashes };
  }
  for (let i = 0; i < hashes.length; i++) {
    const ok = await bcrypt.compare(normalized, hashes[i]);
    if (ok) {
      return {
        matched: true,
        remainingHashes: hashes.filter((_, idx) => idx !== i),
      };
    }
  }
  return { matched: false, remainingHashes: hashes };
}

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  role: UserRole;
  typ: 'access';
}

export interface Pending2faTokenPayload {
  sub: string;
  typ: '2fa_pending';
  mode: 'verify' | 'enroll';
}

export function signAccessToken(
  userId: string,
  sessionId: string,
  role: UserRole,
  expiresInHours = 8
): string {
  const payload: AccessTokenPayload = { sub: userId, sid: sessionId, role, typ: 'access' };
  return jwt.sign(payload, getJwtSecret(), { expiresIn: `${expiresInHours}h` });
}

export function signPending2faToken(userId: string, mode: 'verify' | 'enroll'): string {
  const payload: Pending2faTokenPayload = { sub: userId, typ: '2fa_pending', mode };
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '10m' });
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as Partial<AccessTokenPayload>;
    if (decoded.typ !== 'access' || !decoded.sub || !decoded.sid || !decoded.role) {
      return null;
    }
    return decoded as AccessTokenPayload;
  } catch {
    return null;
  }
}

export function verifyPending2faToken(token: string): Pending2faTokenPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as Partial<Pending2faTokenPayload>;
    if (decoded.typ !== '2fa_pending' || !decoded.sub || !decoded.mode) {
      return null;
    }
    return decoded as Pending2faTokenPayload;
  } catch {
    return null;
  }
}
