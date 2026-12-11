import React, { useState } from 'react';
import { DatabaseBackup, Pencil, Plus, RotateCcw, Shield, Trash2, UserCheck, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { UserAccount, UserRole } from '../types/pm';

const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  'Quản trị viên': 'Toàn quyền quản lý dự án, công việc, nhân sự, ngân sách, báo cáo và phân quyền.',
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
    saveUserAccount,
    deleteUserAccount,
    requestConfirm,
    resetDemoData,
    setBackupModalOpen,
  } = useApp();

  const [activeTool, setActiveTool] = useState<'accounts' | 'roles'>('accounts');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<{
    id?: string;
    username: string;
    password: string;
    fullName: string;
    role: UserRole;
    employeeId: string;
    assignedProjectIds: string[];
    active: boolean;
  }>({
    username: '',
    password: '123',
    fullName: '',
    role: 'Nhân viên',
    employeeId: '',
    assignedProjectIds: [],
    active: true,
  });

  if (!db) return null;

  const openCreate = () => {
    setForm({
      id: undefined,
      username: '',
      password: '123',
      fullName: '',
      role: 'Nhân viên',
      employeeId: db.employees[0]?.id ?? '',
      assignedProjectIds: [db.projects[0]?.id ?? ''],
      active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (u: UserAccount) => {
    setForm({
      id: u.id,
      username: u.username,
      password: u.password,
      fullName: u.fullName,
      role: u.role,
      employeeId: u.employeeId,
      assignedProjectIds: u.assignedProjectIds,
      active: u.active,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.username.trim() || !form.fullName.trim()) return;
    saveUserAccount({
      id: form.id,
      username: form.username.trim(),
      password: form.password || '123',
      fullName: form.fullName.trim(),
      role: form.role,
      employeeId: form.employeeId,
      assignedProjectIds: form.assignedProjectIds,
      active: form.active,
    });
    setModalOpen(false);
  };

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
            className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTool === 'accounts' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Danh sách tài khoản ({db.users.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTool === 'roles'}
            onClick={() => setActiveTool('roles')}
            className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTool === 'roles' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Ma trận phân quyền (4 vai trò)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setBackupModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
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
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Khôi phục dữ liệu mẫu</span>
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                <span>Tạo tài khoản</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Tool 1: Accounts Table */}
      {activeTool === 'accounts' && (
        <div className="rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-base font-bold text-slate-900">
              Danh sách tài khoản & Phân quyền ({db.users.length})
            </h2>
            <p className="text-xs text-slate-500">
              Đang đăng nhập: <span className="font-semibold text-slate-800">{activeUser?.fullName}</span> ({activeUser?.role})
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Tên đăng nhập</th>
                  <th className="px-4 py-3 font-semibold">Họ và tên</th>
                  <th className="px-4 py-3 font-semibold">Nhóm quyền</th>
                  <th className="px-4 py-3 font-semibold">Dự án được giao</th>
                  <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.users.map((u) => {
                  const isCurrent = u.id === activeUser?.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-semibold text-slate-800">{u.username}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{u.fullName}</td>
                      <td className="px-4 py-3 font-medium text-blue-700">{u.role}</td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {u.role === 'Quản trị viên' || u.role === 'Người xem'
                          ? 'Toàn bộ hệ thống'
                          : `${u.assignedProjectIds.length} dự án`}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {!isCurrent ? (
                            <button
                              type="button"
                              onClick={() => loginAsQuickUser(u.id)}
                              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <UserCheck className="h-3.5 w-3.5 text-blue-600" />
                              <span>Chuyển phiên</span>
                            </button>
                          ) : (
                            <span className="text-xs font-semibold text-emerald-700">Đang hoạt động</span>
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
                                requestConfirm('Xóa tài khoản', `Xóa tài khoản "${u.username}"?`, () =>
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
        </div>
      )}

      {/* Tool 2: Role matrix */}
      {activeTool === 'roles' && (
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
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {form.id ? 'Chỉnh sửa tài khoản' : 'Tạo tài khoản mới'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Đóng">
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Tên đăng nhập *</label>
                  <input
                    required
                    type="text"
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Mật khẩu *</label>
                  <input
                    required
                    type="password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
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
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Nhóm quyền</label>
                  <select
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
                  <label className="block text-xs font-semibold text-slate-700">Liên kết nhân sự</label>
                  <select
                    value={form.employeeId}
                    onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {db.employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded border border-slate-300 px-4 py-2 text-xs font-medium">
                  Hủy
                </button>
                <button type="submit" className="rounded bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700">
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
