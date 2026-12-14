import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  DatabaseBackup,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { StakeholderParty, UserAccount, UserRole } from '../types/pm';
import { apiRequest } from '../utils/apiClient';
import {
  getPartyMetadata,
  groupUsersByParty,
  resolveUserOrganization,
  resolveUserParty,
  STAKEHOLDER_PARTIES,
} from '../utils/partyAuth';
import {
  canManageUserRole,
  evaluatePasswordStrength,
  formatVietnamTime,
  getAssignableRoles,
} from '../utils/security';
import { ReAuthModal } from './ReAuthModal';

const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  'Chủ sở hữu': 'Vai trò cao nhất (duy nhất 1 tài khoản). Toàn quyền tạo/xóa Admin, chuyển quyền sở hữu, cấu hình bảo mật và xóa toàn bộ dữ liệu.',
  'Quản trị viên': 'Quản lý người dùng cấp dưới, phân quyền, dự án, nguồn lực, ngân sách và báo cáo.',
  'Quản lý dự án': 'Quản lý dự án được gán, điều phối công việc, mốc tiến độ và chi phí trong phạm vi được giao.',
  'Nhân viên': 'Cập nhật tiến độ (%) và thông tin công việc được phân công trong dự án được gán.',
  'Người xem': 'Chỉ xem báo cáo, tiến độ tổng hợp (mặc định không xem Ngân sách/Chi phí hoặc quản trị).',
};

type ReAuthTask =
  | { type: 'delete'; user: UserAccount }
  | { type: 'resetPassword'; user: UserAccount; tempPassword: string }
  | { type: 'saveUser'; payload: Record<string, unknown>; isEdit: boolean }
  | null;

export const UsersView: React.FC = () => {
  const {
    db,
    activeUser,
    serverMode,
    canManageAll,
    saveUserAccount,
    deleteUserAccount,
    refreshAuthContext,
    pushToast,
    setBackupModalOpen,
    navigate,
  } = useApp();

  const [serverUsers, setServerUsers] = useState<UserAccount[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [activeTool, setActiveTool] = useState<'accounts' | 'roles'>('accounts');
  const [partyFilter, setPartyFilter] = useState<'Tất cả' | StakeholderParty>('Tất cả');

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState<{
    id?: string;
    username: string;
    email: string;
    password: string;
    fullName: string;
    role: UserRole;
    partyGroup: StakeholderParty;
    organization: string;
    employeeId: string;
    assignedProjectIds: string[];
    active: boolean;
  }>({
    username: '',
    email: '',
    password: '',
    fullName: '',
    role: 'Quản lý dự án',
    partyGroup: 'Đối tác & Nhà thầu',
    organization: getPartyMetadata('Đối tác & Nhà thầu').defaultOrganization,
    employeeId: '',
    assignedProjectIds: [],
    active: true,
  });

  // Temp password reset modal
  const [resetTarget, setResetTarget] = useState<UserAccount | null>(null);
  const [tempPassword, setTempPassword] = useState('');

  // Re-auth modal
  const [reAuthTask, setReAuthTask] = useState<ReAuthTask>(null);

  const loadServerUsers = async () => {
    if (!serverMode) return;
    setLoadingUsers(true);
    const res = await apiRequest<{ ok: boolean; users: UserAccount[] }>('/api/users', {
      method: 'GET',
    });
    setLoadingUsers(false);
    if (res.ok && Array.isArray(res.data.users)) {
      setServerUsers(res.data.users);
    }
  };

  useEffect(() => {
    if (serverMode) {
      void loadServerUsers();
    }
  }, [serverMode]);

  const users = serverMode ? serverUsers : db?.users ?? [];
  const groupedUsers = useMemo(() => groupUsersByParty(users), [users]);
  const assignableRoles = useMemo(
    () => getAssignableRoles(activeUser?.role),
    [activeUser?.role]
  );

  const visibleUsers = useMemo(() => {
    if (partyFilter === 'Tất cả') return users;
    return users.filter((u) => resolveUserParty(u) === partyFilter);
  }, [users, partyFilter]);

  if (!db) return null;

  const isOwner = activeUser?.role === 'Chủ sở hữu';
  const projectCodeById = new Map(db.projects.map((p) => [p.id, p.code]));

  const openCreate = () => {
    const initialParty: StakeholderParty =
      partyFilter === 'Tất cả' ? 'Đối tác & Nhà thầu' : partyFilter;
    const meta = getPartyMetadata(initialParty);
    const safeRole = assignableRoles.includes(meta.defaultRole)
      ? meta.defaultRole
      : assignableRoles[0] || 'Người xem';
    setFormError('');
    setShowPassword(false);
    setForm({
      id: undefined,
      username: '',
      email: '',
      password: '',
      fullName: '',
      role: safeRole,
      partyGroup: initialParty,
      organization: meta.defaultOrganization,
      employeeId: '',
      assignedProjectIds: db.projects[0]?.id ? [db.projects[0].id] : [],
      active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (u: UserAccount) => {
    const party = resolveUserParty(u);
    setFormError('');
    setShowPassword(false);
    setForm({
      id: u.id,
      username: u.username,
      email: u.email || '',
      password: '',
      fullName: u.fullName,
      role: u.role,
      partyGroup: party,
      organization: resolveUserOrganization(u),
      employeeId: u.employeeId,
      assignedProjectIds: u.assignedProjectIds,
      active: u.active,
    });
    setModalOpen(true);
  };

  const handlePartyChange = (nextParty: StakeholderParty) => {
    const prevDefaultOrg = getPartyMetadata(form.partyGroup).defaultOrganization;
    const nextMeta = getPartyMetadata(nextParty);
    const shouldReplaceOrg = !form.organization.trim() || form.organization === prevDefaultOrg;
    const nextRole =
      !form.id && assignableRoles.includes(nextMeta.defaultRole)
        ? nextMeta.defaultRole
        : form.role;
    setForm((prev) => ({
      ...prev,
      partyGroup: nextParty,
      role: nextRole,
      organization: shouldReplaceOrg ? nextMeta.defaultOrganization : prev.organization,
    }));
  };

  const toggleProjectAssignment = (projectId: string) => {
    setForm((prev) => {
      const exists = prev.assignedProjectIds.includes(projectId);
      return {
        ...prev,
        assignedProjectIds: exists
          ? prev.assignedProjectIds.filter((id) => id !== projectId)
          : [...prev.assignedProjectIds, projectId],
      };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!form.username.trim() || !form.fullName.trim()) {
      setFormError('Vui lòng nhập đầy đủ tên đăng nhập và họ tên.');
      return;
    }

    if (!serverMode) {
      const ok = saveUserAccount({
        id: form.id,
        username: form.username.trim(),
        password: form.password || 'TempPass123',
        fullName: form.fullName.trim(),
        role: form.role,
        partyGroup: form.partyGroup,
        organization: form.organization.trim(),
        employeeId: form.employeeId,
        assignedProjectIds: form.assignedProjectIds,
        active: form.active,
      });
      if (ok) setModalOpen(false);
      return;
    }

    if (!form.id) {
      const check = evaluatePasswordStrength(form.password);
      if (!check.valid) {
        setFormError(check.error || 'Mật khẩu khởi tạo chưa đạt chuẩn bảo mật.');
        return;
      }
      setReAuthTask({
        type: 'saveUser',
        isEdit: false,
        payload: {
          username: form.username.trim(),
          email: form.email.trim(),
          password: form.password,
          fullName: form.fullName.trim(),
          role: form.role,
          partyGroup: form.partyGroup,
          organization: form.organization.trim() || getPartyMetadata(form.partyGroup).defaultOrganization,
          employeeId: form.employeeId,
          assignedProjectIds: form.assignedProjectIds,
          active: form.active,
        },
      });
    } else {
      setReAuthTask({
        type: 'saveUser',
        isEdit: true,
        payload: {
          id: form.id,
          email: form.email.trim(),
          fullName: form.fullName.trim(),
          role: form.role,
          partyGroup: form.partyGroup,
          organization: form.organization.trim(),
          employeeId: form.employeeId,
          assignedProjectIds: form.assignedProjectIds,
          active: form.active,
        },
      });
    }
  };

  const handleConfirmReAuth = async (
    reAuthPassword: string,
    reAuthTotpCode: string
  ): Promise<string | null> => {
    if (!reAuthTask) return null;

    if (reAuthTask.type === 'saveUser') {
      const isEdit = reAuthTask.isEdit;
      const targetId = String(reAuthTask.payload.id || '');
      const res = await apiRequest(
        isEdit ? `/api/users/${encodeURIComponent(targetId)}` : '/api/users',
        {
          method: isEdit ? 'PATCH' : 'POST',
          body: JSON.stringify({
            ...reAuthTask.payload,
            reAuthPassword,
            reAuthTotpCode,
          }),
        }
      );
      if (!res.ok) return res.error || 'Không thể lưu tài khoản.';
      pushToast('success', isEdit ? 'Đã cập nhật tài khoản' : 'Đã tạo tài khoản mới');
      setReAuthTask(null);
      setModalOpen(false);
      await loadServerUsers();
      await refreshAuthContext();
      return null;
    }

    if (reAuthTask.type === 'delete') {
      const res = await apiRequest(`/api/users/${encodeURIComponent(reAuthTask.user.id)}`, {
        method: 'DELETE',
        body: JSON.stringify({ reAuthPassword, reAuthTotpCode }),
      });
      if (!res.ok) return res.error || 'Không thể xóa tài khoản.';
      pushToast('success', 'Đã xóa mềm tài khoản', reAuthTask.user.username);
      setReAuthTask(null);
      await loadServerUsers();
      return null;
    }

    if (reAuthTask.type === 'resetPassword') {
      const res = await apiRequest(
        `/api/users/${encodeURIComponent(reAuthTask.user.id)}/reset-password`,
        {
          method: 'POST',
          body: JSON.stringify({
            tempPassword: reAuthTask.tempPassword,
            reAuthPassword,
            reAuthTotpCode,
          }),
        }
      );
      if (!res.ok) return res.error || 'Không thể đặt lại mật khẩu tạm.';
      pushToast(
        'success',
        'Đã đặt lại mật khẩu tạm',
        `${reAuthTask.user.username} sẽ phải đổi mật khẩu ở lần đăng nhập tới.`
      );
      setReAuthTask(null);
      setResetTarget(null);
      setTempPassword('');
      await loadServerUsers();
      return null;
    }

    return null;
  };

  const reAuthMeta = (() => {
    if (!reAuthTask) return { title: '', desc: '', danger: false };
    if (reAuthTask.type === 'delete') {
      return {
        title: `Xóa tài khoản ${reAuthTask.user.username}`,
        desc: `Tài khoản "${reAuthTask.user.fullName}" sẽ bị xóa mềm và thu hồi toàn bộ phiên đăng nhập. Xác nhận lại danh tính của bạn.`,
        danger: true,
      };
    }
    if (reAuthTask.type === 'resetPassword') {
      return {
        title: `Đặt lại mật khẩu tạm cho ${reAuthTask.user.username}`,
        desc: 'Tất cả phiên đăng nhập cũ của tài khoản này sẽ bị buộc đăng xuất và yêu cầu đổi mật khẩu mới.',
        danger: false,
      };
    }
    return {
      title: reAuthTask.isEdit ? 'Xác nhận cập nhật tài khoản' : 'Xác nhận tạo tài khoản mới',
      desc: 'Vì đây là thao tác phân quyền nhạy cảm, vui lòng nhập lại mật khẩu để xác nhận.',
      danger: false,
    };
  })();

  const isEditingSelf = Boolean(form.id && form.id === activeUser?.id);
  const needsProjectScope = form.role === 'Quản lý dự án' || form.role === 'Nhân viên';

  return (
    <div className="space-y-5">
      {/* Tool Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTool === 'accounts'}
            onClick={() => setActiveTool('accounts')}
            className={`rounded px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
              activeTool === 'accounts'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tài khoản các bên ({users.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTool === 'roles'}
            onClick={() => setActiveTool('roles')}
            className={`rounded px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
              activeTool === 'roles'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Thứ bậc vai trò & Đơn vị
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageAll && (
            <button
              type="button"
              onClick={() => navigate('permissions')}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <KeyRound className="h-3.5 w-3.5 text-blue-600" />
              <span>Ma trận phân quyền</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setBackupModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <DatabaseBackup className="h-3.5 w-3.5 text-blue-600" />
            <span>Sao lưu & Phục hồi</span>
          </button>
          {canManageAll && serverMode && (
            <button
              type="button"
              onClick={() => void loadServerUsers()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingUsers ? 'animate-spin' : ''}`} />
              <span>Tải lại</span>
            </button>
          )}
          {canManageAll && assignableRoles.length > 0 && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>Tạo tài khoản</span>
            </button>
          )}
        </div>
      </div>

      {/* Tool 1: Accounts Table */}
      {activeTool === 'accounts' && (
        <div className="rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Danh sách tài khoản ({visibleUsers.length}/{users.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Thứ bậc: Chủ sở hữu &gt; Quản trị viên &gt; Quản lý dự án &gt; Nhân viên &gt; Người xem. Chỉ được quản lý tài khoản cấp thấp hơn.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={partyFilter === 'Tất cả'}
                onClick={() => setPartyFilter('Tất cả')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                  partyFilter === 'Tất cả'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Tất cả ({users.length})
              </button>
              {STAKEHOLDER_PARTIES.map((party) => (
                <button
                  key={party.id}
                  type="button"
                  role="tab"
                  aria-selected={partyFilter === party.id}
                  onClick={() => setPartyFilter(party.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                    partyFilter === party.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {party.label} ({groupedUsers[party.id].length})
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Tài khoản</th>
                  <th className="px-4 py-3 font-semibold">Họ tên & Đơn vị</th>
                  <th className="px-4 py-3 font-semibold">Vai trò</th>
                  <th className="px-4 py-3 font-semibold">Phạm vi dự án</th>
                  <th className="px-4 py-3 font-semibold">Trạng thái</th>
                  <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleUsers.map((u) => {
                  const isCurrent = u.id === activeUser?.id;
                  const canManageTarget =
                    canManageAll && !isCurrent && canManageUserRole(activeUser?.role, u.role);
                  const assignedCodes = (u.assignedProjectIds || [])
                    .map((pid) => projectCodeById.get(pid))
                    .filter((c): c is string => Boolean(c));
                  const isLockedTemp = Boolean(
                    u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now()
                  );

                  return (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-slate-900">{u.username}</p>
                        {u.email && <p className="text-[11px] text-slate-500">{u.email}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{u.fullName}</p>
                        <p className="text-[11px] text-slate-500">
                          {resolveUserParty(u)} · {resolveUserOrganization(u)}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-semibold text-blue-700 whitespace-nowrap">
                        {u.role}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 tabular-nums">
                        {u.role === 'Chủ sở hữu' || u.role === 'Quản trị viên' || u.role === 'Người xem'
                          ? 'Toàn bộ hệ thống'
                          : assignedCodes.length > 0
                            ? assignedCodes.join(', ')
                            : 'Chưa gán dự án'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {!u.active ? (
                          <span className="inline-flex items-center gap-1 font-medium text-red-700">
                            <Lock className="h-3.5 w-3.5" />
                            <span>Tạm khóa</span>
                          </span>
                        ) : isLockedTemp ? (
                          <span
                            className="inline-flex items-center gap-1 font-medium text-amber-700"
                            title={`Tự khóa đến ${formatVietnamTime(u.lockedUntil)}`}
                          >
                            <Lock className="h-3.5 w-3.5" />
                            <span>Khóa tạm</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Hoạt động</span>
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isCurrent && (
                            <span className="text-[11px] font-semibold text-emerald-700 mr-1">
                              Bạn
                            </span>
                          )}
                          {canManageTarget && serverMode && (
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget(u);
                                setTempPassword('');
                              }}
                              title="Đặt lại mật khẩu tạm"
                              className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                            >
                              Đặt MK tạm
                            </button>
                          )}
                          {canManageTarget && (
                            <button
                              type="button"
                              onClick={() => openEdit(u)}
                              aria-label={`Sửa tài khoản ${u.username}`}
                              className="rounded p-1.5 text-slate-400 hover:text-blue-600"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canManageTarget && (
                            <button
                              type="button"
                              onClick={() => {
                                if (serverMode) {
                                  setReAuthTask({ type: 'delete', user: u });
                                } else {
                                  deleteUserAccount(u.id);
                                }
                              }}
                              aria-label={`Xóa tài khoản ${u.username}`}
                              className="rounded p-1.5 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tool 2: Roles & Hierarchy */}
      {activeTool === 'roles' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {STAKEHOLDER_PARTIES.map((party) => (
              <div key={party.id} className="rounded-lg border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Building2 className="h-4 w-4 text-blue-600" />
                    <span>{party.label}</span>
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                    {groupedUsers[party.id].length} tài khoản
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{party.description}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {(Object.keys(ROLE_DESCRIPTIONS) as UserRole[]).map((role) => (
              <div key={role} className="rounded-lg border border-slate-200 bg-white p-5">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Shield className="h-4 w-4 text-blue-600" />
                  <span>{role}</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  {ROLE_DESCRIPTIONS[role]}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Create/Edit User Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {form.id ? 'Chỉnh sửa tài khoản' : 'Tạo tài khoản mới'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Đóng">
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Bên tham gia *</label>
                  <select
                    value={form.partyGroup}
                    onChange={(e) => handlePartyChange(e.target.value as StakeholderParty)}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {STAKEHOLDER_PARTIES.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Đơn vị / Công ty</label>
                  <input
                    type="text"
                    value={form.organization}
                    onChange={(e) => setForm({ ...form, organization: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Tên đăng nhập *</label>
                  <input
                    required
                    disabled={Boolean(form.id)}
                    type="text"
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-sm disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {!form.id && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Mật khẩu tạm khởi tạo * (≥ 10 ký tự, có chữ hoa, thường, số)
                  </label>
                  <div className="relative mt-1">
                    <input
                      required
                      type={showPassword ? 'text' : 'password'}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      className="w-full rounded border border-slate-300 px-3 py-2 pr-9 text-sm"
                      placeholder="Người dùng sẽ phải đổi ở lần đăng nhập đầu"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute top-2.5 right-2.5 text-slate-400"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700">Họ và tên *</label>
                <input
                  required
                  type="text"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Vai trò</label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {assignableRoles.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Nhân sự nội bộ</label>
                  <select
                    value={form.employeeId}
                    onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Không gắn nhân sự nội bộ</option>
                    {db.employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {needsProjectScope && (
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                  <span className="text-xs font-semibold text-slate-800">
                    Dự án được phân công ({form.assignedProjectIds.length}/{db.projects.length})
                  </span>
                  <div className="mt-2 max-h-32 space-y-1.5 overflow-y-auto pr-1">
                    {db.projects.map((p) => (
                      <label
                        key={p.id}
                        className="flex cursor-pointer items-center gap-2 rounded bg-white px-2.5 py-1.5 text-xs text-slate-700"
                      >
                        <input
                          type="checkbox"
                          checked={form.assignedProjectIds.includes(p.id)}
                          onChange={() => toggleProjectAssignment(p.id)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                        />
                        <span className="font-mono font-semibold text-slate-800">{p.code}</span>
                        <span className="truncate">{p.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={isEditingSelf ? true : form.active}
                  disabled={isEditingSelf}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>Cho phép đăng nhập vào hệ thống</span>
              </label>

              {formError && (
                <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="rounded bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  {form.id ? 'Lưu thay đổi' : 'Tạo tài khoản'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Temp Password Reset Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Đặt lại mật khẩu tạm — {resetTarget.username}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Nhập mật khẩu tạm mạnh (≥ 10 ký tự, chữ hoa, thường, số). Người dùng sẽ bắt buộc đổi ngay ở lần đăng nhập kế tiếp.
            </p>
            <input
              type="text"
              value={tempPassword}
              onChange={(e) => setTempPassword(e.target.value)}
              placeholder="VD: TempPass2026"
              className="mt-3 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  const check = evaluatePasswordStrength(tempPassword);
                  if (!check.valid) {
                    pushToast('error', 'Mật khẩu tạm chưa hợp lệ', check.error);
                    return;
                  }
                  setReAuthTask({
                    type: 'resetPassword',
                    user: resetTarget,
                    tempPassword,
                  });
                }}
                className="rounded bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Tiếp tục xác thực
              </button>
            </div>
          </div>
        </div>
      )}

      <ReAuthModal
        open={Boolean(reAuthTask)}
        title={reAuthMeta.title}
        description={reAuthMeta.desc}
        requireTotp={Boolean(activeUser?.totpEnabled)}
        danger={reAuthMeta.danger}
        confirmLabel="Xác nhận"
        onCancel={() => setReAuthTask(null)}
        onConfirm={handleConfirmReAuth}
      />
    </div>
  );
};
