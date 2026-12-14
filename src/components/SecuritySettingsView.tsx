import React, { useEffect, useState } from 'react';
import {
  DatabaseBackup,
  KeyRound,
  Laptop,
  LogOut,
  Save,
  Server,
  Trash2,
  UserCog,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { SecuritySettings, Session } from '../types/pm';
import {
  apiRequest,
  getConfiguredServerUrl,
  setConfiguredServerUrl,
} from '../utils/apiClient';
import { evaluatePasswordStrength, formatVietnamTime } from '../utils/security';
import { ReAuthModal } from './ReAuthModal';

export const SecuritySettingsView: React.FC = () => {
  const {
    activeUser,
    db,
    securitySettings,
    refreshAuthContext,
    pushToast,
    logout,
    serverMode,
  } = useApp();

  const [sessions, setSessions] = useState<Session[]>([]);
  const [backups, setBackups] = useState<Array<{ fileName: string; sizeBytes: number; createdAt: string }>>([]);
  const [settingsDraft, setSettingsDraft] = useState<SecuritySettings | null>(securitySettings);
  const [transferTargetId, setTransferTargetId] = useState('');

  // Change password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Electron remote server URL
  const [serverUrl, setServerUrl] = useState(getConfiguredServerUrl());

  // Modals
  const [reAuthOpen, setReAuthOpen] = useState(false);
  const [reAuthAction, setReAuthAction] = useState<
    'saveSettings' | 'transfer' | 'wipe' | null
  >(null);

  const isOwner = activeUser?.role === 'Chủ sở hữu';
  const isAdminOrOwner = isOwner || activeUser?.role === 'Quản trị viên';

  const loadSessionsAndBackups = async () => {
    if (!serverMode) return;
    const sesRes = await apiRequest<{ ok: boolean; sessions: Session[] }>('/api/sessions');
    if (sesRes.ok) setSessions(sesRes.data.sessions || []);
    if (isAdminOrOwner) {
      const bRes = await apiRequest<{
        ok: boolean;
        backups: Array<{ fileName: string; sizeBytes: number; createdAt: string }>;
      }>('/api/backup/list');
      if (bRes.ok) setBackups(bRes.data.backups || []);
    }
  };

  useEffect(() => {
    setSettingsDraft(securitySettings);
  }, [securitySettings]);

  useEffect(() => {
    void loadSessionsAndBackups();
  }, [serverMode, isAdminOrOwner]);

  const strength = evaluatePasswordStrength(newPassword);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!strength.valid) {
      pushToast('error', 'Mật khẩu chưa đạt chuẩn', strength.error);
      return;
    }
    if (newPassword !== confirmPassword) {
      pushToast('error', 'Mật khẩu xác nhận không khớp');
      return;
    }
    const res = await apiRequest('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (!res.ok) {
      pushToast('error', 'Không thể đổi mật khẩu', res.error);
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    pushToast('success', 'Đã đổi mật khẩu thành công');
    await refreshAuthContext();
  };

  const handleRevokeSession = async (sessionId: string, isCurrent: boolean) => {
    const res = await apiRequest(`/api/sessions/${sessionId}`, { method: 'DELETE' });
    if (!res.ok) {
      pushToast('error', 'Không thể đăng xuất thiết bị', res.error);
      return;
    }
    if (isCurrent) {
      logout();
      return;
    }
    pushToast('success', 'Đã thu hồi phiên đăng nhập');
    void loadSessionsAndBackups();
  };

  const handleRunBackup = async () => {
    const res = await apiRequest<{ ok: boolean; fileName: string | null }>('/api/backup/run', {
      method: 'POST',
    });
    if (!res.ok) {
      pushToast('error', 'Sao lưu máy chủ thất bại', res.error);
      return;
    }
    pushToast(
      'success',
      'Đã sao lưu máy chủ SQLite',
      res.data.fileName ? `Tệp: ${res.data.fileName}` : 'Bản sao lưu ngày hôm nay đã sẵn sàng.'
    );
    void loadSessionsAndBackups();
  };

  const handleSaveServerUrl = () => {
    setConfiguredServerUrl(serverUrl);
    pushToast(
      'success',
      'Đã lưu địa chỉ máy chủ',
      serverUrl.trim()
        ? `Ứng dụng sẽ kết nối tới ${serverUrl.trim()} khi tải lại.`
        : 'Đã chuyển về chế độ mặc định cục bộ.'
    );
  };

  const handleReAuthConfirm = async (password: string, totpCode: string): Promise<string | null> => {
    if (reAuthAction === 'saveSettings' && settingsDraft) {
      const res = await apiRequest('/api/security/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...settingsDraft,
          reAuthPassword: password,
          reAuthTotpCode: totpCode,
        }),
      });
      if (!res.ok) return res.error || 'Không thể lưu cấu hình bảo mật.';
      pushToast('success', 'Đã cập nhật chính sách bảo mật hệ thống');
      await refreshAuthContext();
    } else if (reAuthAction === 'transfer' && transferTargetId) {
      const res = await apiRequest('/api/users/transfer-ownership', {
        method: 'POST',
        body: JSON.stringify({
          targetUserId: transferTargetId,
          reAuthPassword: password,
          reAuthTotpCode: totpCode,
        }),
      });
      if (!res.ok) return res.error || 'Không thể chuyển quyền sở hữu.';
      pushToast('success', 'Đã chuyển giao quyền Chủ sở hữu');
      await refreshAuthContext();
    } else if (reAuthAction === 'wipe') {
      const res = await apiRequest('/api/security/wipe', {
        method: 'POST',
        body: JSON.stringify({ reAuthPassword: password, reAuthTotpCode: totpCode }),
      });
      if (!res.ok) return res.error || 'Không thể xóa dữ liệu.';
      pushToast('info', 'Đã xóa mềm toàn bộ dữ liệu dự án (có thể phục hồi)');
      await refreshAuthContext();
    }
    setReAuthOpen(false);
    setReAuthAction(null);
    return null;
  };

  const transferCandidates = (db?.users ?? []).filter(
    (u) => u.id !== activeUser?.id && u.active
  );

  return (
    <div className="space-y-5">
      {activeUser?.mustChangePassword && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
          Tài khoản của bạn đang dùng mật khẩu tạm. Vui lòng đổi sang mật khẩu mạnh mới ngay bên dưới để bảo đảm an toàn.
        </div>
      )}

      {/* Row 1: Change Password */}
      <div>
        <form onSubmit={handleChangePassword} className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <KeyRound className="h-4 w-4 text-blue-600" />
            <span>Đổi mật khẩu tài khoản</span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="sec-cur-pw" className="block text-[11px] font-semibold text-slate-600">
                Mật khẩu hiện tại
              </label>
              <input
                id="sec-cur-pw"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label htmlFor="sec-new-pw" className="block text-[11px] font-semibold text-slate-600">
                Mật khẩu mới
              </label>
              <input
                id="sec-new-pw"
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label htmlFor="sec-cfm-pw" className="block text-[11px] font-semibold text-slate-600">
                Nhập lại mật khẩu mới
              </label>
              <input
                id="sec-cfm-pw"
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-slate-500">
              Tối thiểu 10 ký tự · Chữ hoa · Chữ thường · Chữ số
            </p>
            <button
              type="submit"
              disabled={!serverMode}
              className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Cập nhật mật khẩu
            </button>
          </div>
        </form>
      </div>

      {/* Row 2: Active Sessions */}
      {serverMode && (
        <div className="rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Laptop className="h-4 w-4 text-blue-600" />
              <span>
                {isOwner ? 'Tất cả phiên đang đăng nhập' : 'Thiết bị đang đăng nhập của bạn'} ({sessions.length})
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Người dùng</th>
                  <th className="px-4 py-2.5 font-semibold">Thiết bị</th>
                  <th className="px-4 py-2.5 font-semibold">Địa chỉ IP</th>
                  <th className="px-4 py-2.5 font-semibold">Hoạt động gần nhất</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Hành động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <span className="font-semibold text-slate-900">{s.fullName}</span> ·{' '}
                      <span className="text-slate-500">{s.role}</span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {s.deviceLabel}
                      {s.isCurrent && <span className="ml-1.5 font-semibold text-emerald-700">(Thiết bị này)</span>}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-600">{s.ip}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-500 tabular-nums">
                      {formatVietnamTime(s.lastSeenAt)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => void handleRevokeSession(s.id, s.isCurrent)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-red-50 hover:text-red-700"
                      >
                        <LogOut className="h-3 w-3" />
                        <span>{s.isCurrent ? 'Đăng xuất' : 'Buộc đăng xuất'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Row 3: Owner Global Settings + Ownership Transfer + SQLite Backups */}
      {isOwner && settingsDraft && serverMode && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <UserCog className="h-4 w-4 text-blue-600" />
                <span>Chính sách bảo mật toàn hệ thống</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReAuthAction('saveSettings');
                  setReAuthOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Lưu chính sách</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600">Thời hạn phiên (giờ)</label>
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={settingsDraft.sessionTimeoutHours}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      sessionTimeoutHours: Number(e.target.value) || 8,
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600">Số lần sai trước khi khóa</label>
                <input
                  type="number"
                  min={3}
                  max={10}
                  value={settingsDraft.maxLoginAttempts}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      maxLoginAttempts: Number(e.target.value) || 5,
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600">Thời gian khóa (phút)</label>
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={settingsDraft.lockoutMinutes}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      lockoutMinutes: Number(e.target.value) || 15,
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600">Lưu giữ nhật ký (tháng)</label>
                <input
                  type="number"
                  min={12}
                  max={60}
                  value={settingsDraft.auditRetentionMonths}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      auditRetentionMonths: Number(e.target.value) || 12,
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Chuyển giao quyền Chủ sở hữu</h3>
              <p className="text-xs text-slate-600">
                Chuyển quyền cao nhất cho một thành viên tin cậy. Bạn sẽ trở thành Quản trị viên sau khi hoàn tất.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={transferTargetId}
                  onChange={(e) => setTransferTargetId(e.target.value)}
                  className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="">Chọn người nhận quyền...</option>
                  {transferCandidates.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} (@{u.username}) · {u.role}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!transferTargetId}
                  onClick={() => {
                    setReAuthAction('transfer');
                    setReAuthOpen(true);
                  }}
                  className="rounded bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  Chuyển quyền
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-red-200 bg-red-50/40 p-5 space-y-2.5">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-red-800">
                <Trash2 className="h-4 w-4" />
                <span>Xóa mềm toàn bộ dữ liệu dự án</span>
              </h3>
              <p className="text-xs text-red-700">
                Đánh dấu xóa toàn bộ dự án, công việc và chi phí hiện tại. Vẫn có thể khôi phục từ bản sao lưu SQLite hoặc JSON.
              </p>
              <button
                type="button"
                onClick={() => {
                  setReAuthAction('wipe');
                  setReAuthOpen(true);
                }}
                className="rounded bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Xóa toàn bộ dữ liệu (Cần nhập lại mật khẩu)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Row 4: Server SQLite Daily Backups + Electron Server URL */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {isAdminOrOwner && serverMode && (
          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <DatabaseBackup className="h-4 w-4 text-blue-600" />
                <span>Sao lưu SQLite tự động (Giữ 14 bản)</span>
              </div>
              <button
                type="button"
                onClick={() => void handleRunBackup()}
                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Chạy sao lưu ngay
              </button>
            </div>
            {backups.length === 0 ? (
              <p className="text-xs text-slate-500">Chưa có bản sao lưu tự động nào trên máy chủ.</p>
            ) : (
              <ul className="max-h-40 divide-y divide-slate-100 overflow-y-auto text-xs">
                {backups.map((b) => (
                  <li key={b.fileName} className="flex items-center justify-between py-2">
                    <span className="font-mono text-slate-800">{b.fileName}</span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {(b.sizeBytes / 1024).toFixed(0)} KB
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Server className="h-4 w-4 text-blue-600" />
            <span>Địa chỉ máy chủ đồng bộ (Dành cho bản Desktop .exe)</span>
          </div>
          <p className="text-xs text-slate-600">
            Để trống nếu dùng cùng máy chủ web. Trên bản cài đặt Windows (.exe), nhập địa chỉ HTTPS máy chủ công ty để đồng bộ trực tuyến.
          </p>
          <div className="flex items-center gap-2">
            <input
              type="url"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="https://mpms.congty.vn"
              className="min-w-0 flex-1 rounded border border-slate-300 px-3 py-2 font-mono text-xs"
            />
            <button
              type="button"
              onClick={handleSaveServerUrl}
              className="rounded bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
            >
              Lưu địa chỉ
            </button>
          </div>
        </div>
      </div>

      <ReAuthModal
        open={reAuthOpen}
        title={
          reAuthAction === 'wipe'
            ? 'Xác nhận xóa toàn bộ dữ liệu'
            : reAuthAction === 'transfer'
              ? 'Xác nhận chuyển quyền Chủ sở hữu'
              : 'Xác nhận thay đổi chính sách bảo mật'
        }
        description="Hành động nhạy cảm này yêu cầu nhập lại mật khẩu hiện tại của bạn."
        requireTotp={Boolean(activeUser?.totpEnabled)}
        danger={reAuthAction === 'wipe'}
        onCancel={() => {
          setReAuthOpen(false);
          setReAuthAction(null);
        }}
        onConfirm={handleReAuthConfirm}
      />
    </div>
  );
};
