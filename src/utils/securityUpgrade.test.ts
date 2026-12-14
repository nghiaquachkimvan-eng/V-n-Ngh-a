import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  hashPassword,
  hashRecoveryCodes,
  consumeRecoveryCode,
  validatePasswordPolicy,
  verifyPassword,
} from '../../server/auth/crypto.ts';
import {
  buildTotpUri,
  createTotpSecret,
  verifyTotpCode,
} from '../../server/auth/totp.ts';
import { generateSync } from 'otplib';
import {
  canAssignRole,
  canManageTargetRole,
  buildDefaultPermissionMatrix,
  hasEffectivePermission,
} from '../../server/permissions/matrix.ts';
import { initCustomDb, getDb } from '../../server/db/database.ts';
import {
  redactSensitiveFields,
  verifyAuditLogIntegrity,
  writeAuditLog,
} from '../../server/audit/logger.ts';
import { mergeRecordFields } from '../../server/sync/deltaSync.ts';

test('Mật khẩu: băm bcrypt cost >= 12 và kiểm tra chính sách mật khẩu mạnh', async () => {
  assert.equal(validatePasswordPolicy('123').valid, false);
  assert.equal(validatePasswordPolicy('short1A').valid, false);
  assert.equal(validatePasswordPolicy('alllowercase123').valid, false);
  assert.equal(validatePasswordPolicy('ALLUPPERCASE123').valid, false);
  assert.equal(validatePasswordPolicy('NoDigitsHereAtAll').valid, false);
  assert.equal(validatePasswordPolicy('StrongPass2026').valid, true);

  const hash = await hashPassword('StrongPass2026');
  assert.ok(hash.startsWith('$2'));
  assert.ok(hash.includes('$12$'));
  assert.equal(await verifyPassword('StrongPass2026', hash), true);
  assert.equal(await verifyPassword('WrongPass2026', hash), false);
});

test('2FA (TOTP) & AES-256-GCM: mã hóa khóa bí mật, xác minh mã 6 số và mã khôi phục', async () => {
  const secret = createTotpSecret();
  const uri = buildTotpUri('owner@mpms.vn', secret);
  assert.ok(uri.startsWith('otpauth://totp/'));

  const encrypted = encryptSecret(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(decryptSecret(encrypted), secret);

  const validToken = generateSync({ secret });
  assert.equal(verifyTotpCode(validToken, secret), true);
  assert.equal(verifyTotpCode('000000', secret), validToken === '000000');

  const codes = generateRecoveryCodes(10);
  assert.equal(codes.length, 10);
  const hashed = await hashRecoveryCodes(codes);
  const firstUse = await consumeRecoveryCode(codes[0], hashed);
  assert.equal(firstUse.matched, true);
  assert.equal(firstUse.remainingHashes.length, 9);
  const secondUse = await consumeRecoveryCode(codes[0], firstUse.remainingHashes);
  assert.equal(secondUse.matched, false);
});

test('RBAC: thứ bậc vai trò, ma trận quyền và bảo vệ bất biến nhật ký', () => {
  const matrix = buildDefaultPermissionMatrix();

  assert.equal(canManageTargetRole('Chủ sở hữu', 'Quản trị viên'), true);
  assert.equal(canManageTargetRole('Chủ sở hữu', 'Chủ sở hữu'), false);
  assert.equal(canManageTargetRole('Quản trị viên', 'Quản trị viên'), false);
  assert.equal(canManageTargetRole('Quản trị viên', 'Chủ sở hữu'), false);
  assert.equal(canManageTargetRole('Quản trị viên', 'Quản lý dự án'), true);
  assert.equal(canManageTargetRole('Quản lý dự án', 'Nhân viên'), true);
  assert.equal(canManageTargetRole('Nhân viên', 'Quản lý dự án'), false);

  assert.equal(canAssignRole('Quản trị viên', 'Quản trị viên'), false);
  assert.equal(canAssignRole('Chủ sở hữu', 'Quản trị viên'), true);
  assert.equal(canAssignRole('Chủ sở hữu', 'Chủ sở hữu'), false);

  // Người xem không được xem ngân sách/chi phí hay nhật ký
  assert.equal(hasEffectivePermission('Người xem', matrix, undefined, 'budget', 'view'), false);
  assert.equal(hasEffectivePermission('Người xem', matrix, undefined, 'audit', 'view'), false);
  assert.equal(hasEffectivePermission('Người xem', matrix, undefined, 'reports', 'view'), true);

  // Không ai (kể cả Chủ sở hữu) được sửa/xóa nhật ký kiểm toán
  assert.equal(hasEffectivePermission('Chủ sở hữu', matrix, undefined, 'audit', 'delete'), false);
  assert.equal(hasEffectivePermission('Chủ sở hữu', matrix, undefined, 'audit', 'edit'), false);
  assert.equal(hasEffectivePermission('Chủ sở hữu', matrix, undefined, 'audit', 'view'), true);

  // Ghi đè quyền theo người dùng
  assert.equal(
    hasEffectivePermission(
      'Người xem',
      matrix,
      { budget: { view: true } },
      'budget',
      'view'
    ),
    true
  );
});

test('Nhật ký kiểm toán: che trường nhạy cảm, trigger chặn sửa/xóa và phát hiện giả mạo hash chain', () => {
  const redacted = redactSensitiveFields({
    username: 'owner',
    password: 'SecretValue123',
    totpSecret: 'ABCDEF',
    fullName: 'Chủ sở hữu',
  }) as Record<string, unknown>;
  assert.equal(redacted?.password, '[ĐÃ ẨN BẢO MẬT]');
  assert.equal(redacted?.totpSecret, '[ĐÃ ẨN BẢO MẬT]');
  assert.equal(redacted?.fullName, 'Chủ sở hữu');

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpms-audit-test-'));
  const dbPath = path.join(tempDir, 'test.sqlite');
  try {
    initCustomDb(dbPath);
    writeAuditLog({
      userId: 'u1',
      userName: 'Owner',
      userRole: 'Chủ sở hữu',
      ip: '127.0.0.1',
      userAgent: 'Test',
      action: 'Tạo dự án',
      module: 'projects',
      entityType: 'project',
      entityId: 'p1',
      entityName: 'Dự án A',
      after: { name: 'Dự án A', password: 'leak' },
      result: 'success',
    });
    writeAuditLog({
      userId: 'u1',
      userName: 'Owner',
      userRole: 'Chủ sở hữu',
      ip: '127.0.0.1',
      userAgent: 'Test',
      action: 'Cập nhật dự án',
      module: 'projects',
      entityType: 'project',
      entityId: 'p1',
      entityName: 'Dự án A',
      before: { name: 'Dự án A' },
      after: { name: 'Dự án A+' },
      result: 'success',
    });

    const okCheck = verifyAuditLogIntegrity();
    assert.equal(okCheck.valid, true);
    assert.equal(okCheck.totalChecked, 2);

    // SQLite trigger phải chặn UPDATE và DELETE
    assert.throws(() => {
      getDb().prepare("UPDATE audit_logs SET action = 'Hacked' WHERE seq = 1").run();
    });
    assert.throws(() => {
      getDb().prepare('DELETE FROM audit_logs WHERE seq = 1').run();
    });

    // Mô phỏng giả mạo trực tiếp (tạm gỡ trigger trong test cô lập) để kiểm tra phát hiện đứt chuỗi
    getDb().exec('DROP TRIGGER trg_audit_no_update');
    getDb().prepare("UPDATE audit_logs SET action = 'Tampered' WHERE seq = 1").run();
    const tamperCheck = verifyAuditLogIntegrity();
    assert.equal(tamperCheck.valid, false);
    assert.equal(tamperCheck.brokenAtSeq, 1);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Đồng bộ delta: tự gộp khác trường và phát hiện xung đột khi sửa cùng trường', () => {
  const base = { id: 't1', name: 'Đào móng', progress: 20, status: 'Đang thực hiện', notes: 'Ban đầu' };
  const server = { ...base, status: 'Chờ duyệt' };
  const clientAutoMerge = { ...base, progress: 60 };

  const merged = mergeRecordFields(base, server, clientAutoMerge);
  assert.equal(merged.conflictingFields.length, 0);
  assert.equal(merged.merged.status, 'Chờ duyệt');
  assert.equal(merged.merged.progress, 60);

  const clientConflict = { ...base, status: 'Hoàn thành', progress: 100 };
  const conflictRes = mergeRecordFields(base, server, clientConflict);
  assert.deepEqual(conflictRes.conflictingFields, ['status']);
});
