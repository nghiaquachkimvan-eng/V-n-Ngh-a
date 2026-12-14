import React, { useEffect, useState } from 'react';
import { Lock, RotateCcw, Save, Shield } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type {
  PermissionAction,
  PermissionModule,
  RolePermissionMatrix,
  UserPermissionOverrides,
  UserRole,
} from '../types/pm';
import { apiRequest } from '../utils/apiClient';
import {
  ACTION_LABELS,
  ALL_USER_ROLES,
  MODULE_LABELS,
  canManageUserRole,
} from '../utils/security';
import { ReAuthModal } from './ReAuthModal';

export const PermissionMatrixView: React.FC = () => {
  const { activeUser, db, permissionMatrix, refreshAuthContext, pushToast } = useApp();
  const [tab, setTab] = useState<'roles' | 'users'>('roles');
  const [selectedRole, setSelectedRole] = useState<UserRole>('Quản lý dự án');
  const [draftMatrix, setDraftMatrix] = useState<RolePermissionMatrix | null>(permissionMatrix);

  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [draftOverrides, setDraftOverrides] = useState<UserPermissionOverrides>({});

  const [reAuthOpen, setReAuthOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<'matrix' | 'override' | null>(null);

  useEffect(() => {
    setDraftMatrix(permissionMatrix);
  }, [permissionMatrix]);

  const canEdit =
    activeUser?.role === 'Chủ sở hữu' || activeUser?.role === 'Quản trị viên';

  const editableUsers = (db?.users ?? []).filter((u) =>
    canManageUserRole(activeUser?.role, u.role)
  );

  useEffect(() => {
    if (!selectedUserId && editableUsers.length > 0) {
      setSelectedUserId(editableUsers[0].id);
      setDraftOverrides(editableUsers[0].permissionOverrides || {});
    }
  }, [editableUsers, selectedUserId]);

  const handleSelectUser = (userId: string) => {
    setSelectedUserId(userId);
    const found = editableUsers.find((u) => u.id === userId);
    setDraftOverrides(found?.permissionOverrides ? { ...found.permissionOverrides } : {});
  };

  const isRoleLocked =
    !canEdit ||
    selectedRole === 'Chủ sở hữu' ||
    (activeUser?.role === 'Quản trị viên' && selectedRole === 'Quản trị viên');

  const isAuditImmutable = (mod: PermissionModule, act: PermissionAction) =>
    mod === 'audit' && ['create', 'edit', 'delete', 'restore', 'importExcel'].includes(act);

  const toggleMatrixCell = (mod: PermissionModule, act: PermissionAction) => {
    if (!draftMatrix || isRoleLocked || isAuditImmutable(mod, act)) return;
    setDraftMatrix({
      ...draftMatrix,
      [selectedRole]: {
        ...draftMatrix[selectedRole],
        [mod]: {
          ...draftMatrix[selectedRole][mod],
          [act]: !draftMatrix[selectedRole][mod][act],
        },
      },
    });
  };

  const cycleOverride = (mod: PermissionModule, act: PermissionAction) => {
    if (!canEdit || isAuditImmutable(mod, act)) return;
    const current = draftOverrides[mod]?.[act];
    // inherit (undefined) -> allow (true) -> deny (false) -> inherit (undefined)
    const nextVal = current === undefined ? true : current === true ? false : undefined;
    const nextMod = { ...(draftOverrides[mod] || {}) };
    if (nextVal === undefined) {
      delete nextMod[act];
    } else {
      nextMod[act] = nextVal;
    }
    const nextOverrides = { ...draftOverrides };
    if (Object.keys(nextMod).length === 0) {
      delete nextOverrides[mod];
    } else {
      nextOverrides[mod] = nextMod;
    }
    setDraftOverrides(nextOverrides);
  };

  const handleSaveReAuth = async (password: string, totpCode: string): Promise<string | null> => {
    if (pendingAction === 'matrix' && draftMatrix) {
      const res = await apiRequest('/api/permissions', {
        method: 'PUT',
        body: JSON.stringify({
          matrix: draftMatrix,
          reAuthPassword: password,
          reAuthTotpCode: totpCode,
        }),
      });
      if (!res.ok) return res.error || 'Không thể lưu ma trận phân quyền.';
      pushToast('success', 'Đã lưu ma trận phân quyền', 'Quyền mới có hiệu lực ngay trên máy chủ.');
      await refreshAuthContext();
    } else if (pendingAction === 'override' && selectedUserId) {
      const res = await apiRequest(`/api/users/${selectedUserId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          permissionOverrides: draftOverrides,
          reAuthPassword: password,
          reAuthTotpCode: totpCode,
        }),
      });
      if (!res.ok) return res.error || 'Không thể lưu quyền ghi đè.';
      pushToast('success', 'Đã cập nhật quyền riêng cho tài khoản');
      await refreshAuthContext();
    }
    setReAuthOpen(false);
    setPendingAction(null);
    return null;
  };

  if (!draftMatrix) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Đang tải ma trận phân quyền từ máy chủ...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1" role="tablist" aria-label="Chế độ phân quyền">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'roles'}
            onClick={() => setTab('roles')}
            className={`rounded px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
              tab === 'roles' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Ma trận theo vai trò
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'users'}
            onClick={() => setTab('users')}
            className={`rounded px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
              tab === 'users' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Ghi đè theo người dùng
          </button>
        </div>

        {canEdit && (
          <div className="flex items-center gap-2">
            {tab === 'roles' && !isRoleLocked && (
              <>
                <button
                  type="button"
                  onClick={() => setDraftMatrix(permissionMatrix)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Hoàn tác</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingAction('matrix');
                    setReAuthOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Lưu ma trận quyền</span>
                </button>
              </>
            )}
            {tab === 'users' && selectedUserId && (
              <button
                type="button"
                onClick={() => {
                  setPendingAction('override');
                  setReAuthOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Lưu quyền ghi đè</span>
              </button>
            )}
          </div>
        )}
      </div>

      {!canEdit && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Bạn đang ở chế độ chỉ xem ma trận quyền. Chỉ Chủ sở hữu hoặc Quản trị viên mới được phép chỉnh sửa.
        </div>
      )}

      {tab === 'roles' && (
        <div className="rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Chọn vai trò">
              {ALL_USER_ROLES.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="tab"
                  aria-selected={selectedRole === r}
                  onClick={() => setSelectedRole(r)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                    selectedRole === r
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            {isRoleLocked && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                <Lock className="h-3.5 w-3.5" />
                <span>
                  {selectedRole === 'Chủ sở hữu'
                    ? 'Chủ sở hữu luôn giữ toàn quyền'
                    : 'Không được chỉnh vai trò cùng hoặc cao cấp hơn'}
                </span>
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Module chức năng</th>
                  {ACTION_LABELS.map((a) => (
                    <th key={a.id} className="px-3 py-3 text-center font-semibold whitespace-nowrap">
                      {a.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {MODULE_LABELS.map((mod) => (
                  <tr key={mod.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                      {mod.label}
                    </td>
                    {ACTION_LABELS.map((act) => {
                      const checked = Boolean(draftMatrix[selectedRole]?.[mod.id]?.[act.id]);
                      const locked = isRoleLocked || isAuditImmutable(mod.id, act.id);
                      return (
                        <td key={act.id} className="px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={locked}
                            aria-label={`${selectedRole} - ${mod.label} - ${act.label}`}
                            onChange={() => toggleMatrixCell(mod.id, act.id)}
                            className="h-4 w-4 rounded border-slate-300 text-blue-600 disabled:opacity-40"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-slate-100 px-5 py-3 text-[11px] text-slate-500">
            Lưu ý: Nhật ký hoạt động là bất biến (append-only) nên các quyền Tạo / Sửa / Xóa / Phục hồi nhật ký bị khóa với mọi vai trò, kể cả Chủ sở hữu.
          </p>
        </div>
      )}

      {tab === 'users' && (
        <div className="rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-blue-600" />
              <label htmlFor="override-user-select" className="text-xs font-semibold text-slate-700">
                Chọn người dùng cấp dưới:
              </label>
              <select
                id="override-user-select"
                value={selectedUserId}
                onChange={(e) => handleSelectUser(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
              >
                {editableUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} (@{u.username}) · {u.role}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-[11px] text-slate-500">
              Nhấn vào ô để chuyển: Kế thừa → Cho phép → Từ chối
            </p>
          </div>

          {editableUsers.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-slate-500">
              Chưa có tài khoản cấp dưới nào để ghi đè quyền riêng.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Module chức năng</th>
                    {ACTION_LABELS.map((a) => (
                      <th key={a.id} className="px-2 py-3 text-center font-semibold whitespace-nowrap">
                        {a.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {MODULE_LABELS.map((mod) => (
                    <tr key={mod.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                        {mod.label}
                      </td>
                      {ACTION_LABELS.map((act) => {
                        const ov = draftOverrides[mod.id]?.[act.id];
                        const locked = !canEdit || isAuditImmutable(mod.id, act.id);
                        return (
                          <td key={act.id} className="px-2 py-2.5 text-center">
                            <button
                              type="button"
                              disabled={locked}
                              onClick={() => cycleOverride(mod.id, act.id)}
                              className={`rounded border px-2 py-1 text-[11px] font-semibold disabled:opacity-40 whitespace-nowrap ${
                                ov === true
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                                  : ov === false
                                    ? 'border-red-300 bg-red-50 text-red-700'
                                    : 'border-slate-200 bg-white text-slate-500'
                              }`}
                            >
                              {ov === true ? 'Cho phép' : ov === false ? 'Từ chối' : 'Mặc định'}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <ReAuthModal
        open={reAuthOpen}
        title="Xác thực lại để thay đổi phân quyền"
        description="Thay đổi ma trận quyền ảnh hưởng trực tiếp tới kiểm soát truy cập trên máy chủ. Vui lòng xác nhận lại mật khẩu và mã 2FA."
        requireTotp={Boolean(activeUser?.totpEnabled)}
        confirmLabel="Xác nhận lưu quyền"
        onCancel={() => {
          setReAuthOpen(false);
          setPendingAction(null);
        }}
        onConfirm={handleSaveReAuth}
      />
    </div>
  );
};
