import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  DatabaseBackup,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Pencil,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { StakeholderParty, UserAccount, UserRole } from '../types/pm';
import {
  getPartyMetadata,
  groupUsersByParty,
  resolveUserOrganization,
  resolveUserParty,
  STAKEHOLDER_PARTIES,
  validateUserAccountInput,
} from '../utils/partyAuth';

const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  'Quản trị viên': 'Toàn quyền quản lý dự án, công việc, nhân sự, ngân sách, báo cáo và tạo tài khoản các bên.',
  'Quản lý dự án': 'Quản lý dự án được giao, điều phối công việc, mốc tiến độ và chi phí trong phạm vi.',
  'Nhân viên': 'Cập nhật tiến độ (%) và lịch trình các công việc được phân công.',
  'Người xem': 'Chỉ được xem Dashboard, tiến độ và báo cáo thống kê (không chỉnh sửa dữ liệu).',
};

export const UsersView: React.FC = () => {
  const {
    db,
    activeUser,
    canManageAll,
    loginAsQuickUser,
    logout,
    saveUserAccount,
    deleteUserAccount,
    requestConfirm,
    resetDemoData,
    setBackupModalOpen,
  } = useApp();

  const [activeTool, setActiveTool] = useState<'accounts' | 'roles'>('accounts');
  const [partyFilter, setPartyFilter] = useState<'Tất cả' | StakeholderParty>('Tất cả');
  const [modalOpen, setModalOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState<{
    id?: string;
    username: string;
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
    password: '123',
    fullName: '',
    role: 'Quản lý dự án',
    partyGroup: 'Đối tác & Nhà thầu',
    organization: getPartyMetadata('Đối tác & Nhà thầu').defaultOrganization,
    employeeId: '',
    assignedProjectIds: [],
    active: true,
  });

  const groupedUsers = useMemo(
    () => groupUsersByParty(db?.users ?? []),
    [db?.users]
  );

  const visibleUsers = useMemo(() => {
    if (!db) return [];
    if (partyFilter === 'Tất cả') return db.users;
    return db.users.filter((u) => resolveUserParty(u) === partyFilter);
  }, [db, partyFilter]);

  if (!db) return null;

  const projectCodeById = new Map(db.projects.map((p) => [p.id, p.code]));

  const openCreate = () => {
    const initialParty: StakeholderParty =
      partyFilter === 'Tất cả' ? 'Đối tác & Nhà thầu' : partyFilter;
    const meta = getPartyMetadata(initialParty);
    setFormError('');
    setShowPassword(false);
    setForm({
      id: undefined,
      username: '',
      password: '123',
      fullName: '',
      role: meta.defaultRole,
      partyGroup: initialParty,
      organization: meta.defaultOrganization,
      employeeId: initialParty === 'Đối tác & Nhà thầu' || initialParty === 'Chủ đầu tư & Giám sát'
        ? ''
        : (db.employees[0]?.id ?? ''),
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
      password: u.password,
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
    setForm((prev) => ({
      ...prev,
      partyGroup: nextParty,
      role: prev.id ? prev.role : nextMeta.defaultRole,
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
    const validation = validateUserAccountInput(
      {
        id: form.id,
        username: form.username,
        password: form.password,
        fullName: form.fullName,
      },
      db.users
    );
    if (!validation.valid) {
      setFormError(validation.error ?? 'Thông tin tài khoản chưa hợp lệ.');
      return;
    }

    const ok = saveUserAccount({
      id: form.id,
      username: form.username.trim(),
      password: form.password,
      fullName: form.fullName.trim(),
      role: form.role,
      partyGroup: form.partyGroup,
      organization: form.organization.trim() || getPartyMetadata(form.partyGroup).defaultOrganization,
      employeeId: form.employeeId,
      assignedProjectIds: form.assignedProjectIds,
      active: form.active,
    });
    if (ok) {
      setModalOpen(false);
    }
  };

  const isEditingSelf = Boolean(form.id && form.id === activeUser?.id);
  const needsProjectScope = form.role === 'Quản lý dự án' || form.role === 'Nhân viên';

  return (
    <div className="space-y-5">
      {/* Tool Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1" role="tablist" aria-label="Công cụ quản trị hệ thống">
          <button
            type="button"
            role="tab"
            aria-selected={activeTool === 'accounts'}
            onClick={() => setActiveTool('accounts')}
            className={`rounded px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
              activeTool === 'accounts' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tài khoản các bên ({db.users.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTool === 'roles'}
            onClick={() => setActiveTool('roles')}
            className={`rounded px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
              activeTool === 'roles' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Vai trò & Cổng đăng nhập
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <LogIn className="h-3.5 w-3.5 text-blue-600" />
            <span>Mở cổng đăng nhập các bên</span>
          </button>
          <button
            type="button"
            onClick={() => setBackupModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <DatabaseBackup className="h-3.5 w-3.5 text-blue-600" />
            <span>Sao lưu & Phục hồi</span>
          </button>
          {canManageAll && (
            <>
              <button
                type="button"
                onClick={() =>
                  requestConfirm(
                    'Khôi phục dữ liệu mẫu',
                    'Thao tác này sẽ đưa toàn bộ dự án, công việc và ngân sách về 5 dự án mẫu ban đầu. Bạn có chắc chắn?',
                    () => {
                      void resetDemoData();
                    },
                    'Khôi phục'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Khôi phục dữ liệu mẫu</span>
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>Tạo tài khoản</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Tool 1: Party Accounts Directory & Creation */}
      {activeTool === 'accounts' && (
        <div className="rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Quản lý tài khoản các bên ({visibleUsers.length}/{db.users.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Đang đăng nhập: <span className="font-semibold text-slate-800">{activeUser?.fullName}</span>
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                  <span>{activeUser ? resolveUserParty(activeUser) : ''}</span>
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                  <span>{activeUser?.role}</span>
                </p>
              </div>
              {!canManageAll && (
                <p className="text-xs font-medium text-amber-700">
                  Chỉ Quản trị viên mới có quyền tạo, sửa hoặc khóa tài khoản các bên.
                </p>
              )}
            </div>

            {/* Stakeholder Party Filter Tabs */}
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Lọc theo bên tham gia">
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
                Tất cả các bên ({db.users.length})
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

          {visibleUsers.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm font-semibold text-slate-700">
                Chưa có tài khoản nào thuộc nhóm "{partyFilter}".
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Tài khoản được tạo cho bên này sẽ hiển thị ngay tại Cổng đăng nhập các bên.
              </p>
              {canManageAll && (
                <button
                  type="button"
                  onClick={openCreate}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Plus className="h-4 w-4" />
                  <span>Tạo tài khoản cho bên này</span>
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Tên đăng nhập</th>
                    <th className="px-4 py-3 font-semibold">Họ tên & Đơn vị</th>
                    <th className="px-4 py-3 font-semibold">Bên tham gia</th>
                    <th className="px-4 py-3 font-semibold">Nhóm quyền</th>
                    <th className="px-4 py-3 font-semibold">Phạm vi dự án</th>
                    <th className="px-4 py-3 font-semibold">Trạng thái</th>
                    <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleUsers.map((u) => {
                    const isCurrent = u.id === activeUser?.id;
                    const party = resolveUserParty(u);
                    const org = resolveUserOrganization(u);
                    const assignedCodes = u.assignedProjectIds
                      .map((pid) => projectCodeById.get(pid))
                      .filter((c): c is string => Boolean(c));

                    return (
                      <tr key={u.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-semibold text-slate-800">{u.username}</td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{u.fullName}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">{org}</p>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">{party}</td>
                        <td className="px-4 py-3 font-medium text-blue-700 whitespace-nowrap">{u.role}</td>
                        <td className="px-4 py-3 font-mono text-slate-600 tabular-nums">
                          {u.role === 'Quản trị viên' || u.role === 'Người xem'
                            ? 'Toàn bộ hệ thống'
                            : assignedCodes.length > 0
                              ? assignedCodes.join(', ')
                              : 'Chưa gán dự án'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {u.active ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Hoạt động</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium text-red-700">
                              <Lock className="h-3.5 w-3.5" />
                              <span>Tạm khóa</span>
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {!isCurrent && u.active ? (
                              <button
                                type="button"
                                onClick={() => loginAsQuickUser(u.id)}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <UserCheck className="h-3.5 w-3.5 text-blue-600" />
                                <span>Chuyển phiên</span>
                              </button>
                            ) : isCurrent ? (
                              <span className="text-xs font-semibold text-emerald-700">Đang hoạt động</span>
                            ) : (
                              <span className="text-xs text-slate-400">Không khả dụng</span>
                            )}
                            {canManageAll && (
                              <button
                                type="button"
                                onClick={() => openEdit(u)}
                                aria-label={`Sửa tài khoản ${u.username}`}
                                title="Sửa tài khoản"
                                className="rounded p-1.5 text-slate-400 hover:text-blue-600"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canManageAll && !isCurrent && (
                              <button
                                type="button"
                                onClick={() =>
                                  requestConfirm('Xóa tài khoản', `Xóa tài khoản "${u.username}" (${u.fullName})?`, () =>
                                    deleteUserAccount(u.id)
                                  )
                                }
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
          )}
        </div>
      )}

      {/* Tool 2: Roles & Party Portal Overview */}
      {activeTool === 'roles' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {STAKEHOLDER_PARTIES.map((party) => {
              const count = groupedUsers[party.id].length;
              return (
                <div key={party.id} className="rounded-lg border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <Building2 className="h-4 w-4 text-blue-600" />
                      <span>{party.label}</span>
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                      {count} tài khoản
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{party.description}</p>
                  <p className="mt-3 text-[11px] text-slate-500">
                    Quyền mặc định: <span className="font-semibold text-slate-800">{party.defaultRole}</span>
                  </p>
                </div>
              );
            })}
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

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="account-modal-title">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 id="account-modal-title" className="text-base font-bold text-slate-900">
                  {form.id ? 'Chỉnh sửa tài khoản bên tham gia' : 'Tạo tài khoản mới cho các bên'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Tài khoản lưu xong sẽ hiển thị ngay tại Cổng đăng nhập theo nhóm bên đã chọn.
                </p>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Đóng">
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="user-party-select" className="block text-xs font-semibold text-slate-700">
                    Bên tham gia *
                  </label>
                  <select
                    id="user-party-select"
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
                  <label htmlFor="user-org-input" className="block text-xs font-semibold text-slate-700">
                    Đơn vị / Công ty / Bộ phận
                  </label>
                  <input
                    id="user-org-input"
                    type="text"
                    value={form.organization}
                    onChange={(e) => setForm({ ...form, organization: e.target.value })}
                    placeholder="VD: Nhà thầu Cơ điện ABC"
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="user-username-input" className="block text-xs font-semibold text-slate-700">
                    Tên đăng nhập *
                  </label>
                  <input
                    id="user-username-input"
                    required
                    type="text"
                    value={form.username}
                    onChange={(e) => {
                      setFormError('');
                      setForm({ ...form, username: e.target.value });
                    }}
                    placeholder="VD: nhathau_abc"
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="user-password-input" className="block text-xs font-semibold text-slate-700">
                    Mật khẩu đăng nhập *
                  </label>
                  <div className="relative mt-1">
                    <input
                      id="user-password-input"
                      required
                      type={showPassword ? 'text' : 'password'}
                      value={form.password}
                      onChange={(e) => {
                        setFormError('');
                        setForm({ ...form, password: e.target.value });
                      }}
                      className="w-full rounded border border-slate-300 px-3 py-2 pr-9 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="absolute top-2.5 right-2.5 text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="user-fullname-input" className="block text-xs font-semibold text-slate-700">
                  Họ và tên / Tên đại diện bên *
                </label>
                <input
                  id="user-fullname-input"
                  required
                  type="text"
                  value={form.fullName}
                  onChange={(e) => {
                    setFormError('');
                    setForm({ ...form, fullName: e.target.value });
                  }}
                  placeholder="VD: Trần Văn Hùng - Đại diện Nhà thầu"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="user-role-select" className="block text-xs font-semibold text-slate-700">
                    Nhóm quyền
                  </label>
                  <select
                    id="user-role-select"
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="Quản trị viên">Quản trị viên</option>
                    <option value="Quản lý dự án">Quản lý dự án</option>
                    <option value="Nhân viên">Nhân viên</option>
                    <option value="Người xem">Người xem</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="user-employee-select" className="block text-xs font-semibold text-slate-700">
                    Liên kết nhân sự nội bộ
                  </label>
                  <select
                    id="user-employee-select"
                    value={form.employeeId}
                    onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Không gắn nhân sự nội bộ (Bên ngoài)</option>
                    {db.employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Assigned Projects Scope */}
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Phạm vi dự án được truy cập ({needsProjectScope ? `${form.assignedProjectIds.length}/${db.projects.length}` : 'Toàn bộ'})
                  </span>
                  {needsProjectScope && db.projects.length > 0 && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            assignedProjectIds: db.projects.map((p) => p.id),
                          }))
                        }
                        className="font-semibold text-blue-600 hover:underline"
                      >
                        Chọn tất cả
                      </button>
                      <span className="text-slate-300" aria-hidden="true">|</span>
                      <button
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, assignedProjectIds: [] }))}
                        className="font-semibold text-slate-600 hover:underline"
                      >
                        Bỏ chọn
                      </button>
                    </div>
                  )}
                </div>

                {needsProjectScope ? (
                  <div className="mt-2 max-h-32 space-y-1.5 overflow-y-auto pr-1">
                    {db.projects.map((p) => {
                      const checked = form.assignedProjectIds.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className="flex cursor-pointer items-center gap-2 rounded bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleProjectAssignment(p.id)}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                          />
                          <span className="font-mono font-semibold text-slate-800">{p.code}</span>
                          <span className="truncate">{p.name}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Nhóm quyền "{form.role}" mặc định được xem dữ liệu của toàn bộ dự án trong hệ thống.
                  </p>
                )}
              </div>

              {/* Active Status Toggle */}
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={isEditingSelf ? true : form.active}
                  disabled={isEditingSelf}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 disabled:opacity-50"
                />
                <span className="font-medium">
                  Cho phép tài khoản này đăng nhập ở cổng các bên
                  {isEditingSelf && ' (Không thể tự khóa tài khoản đang đăng nhập)'}
                </span>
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
                  className="rounded border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
    </div>
  );
};
