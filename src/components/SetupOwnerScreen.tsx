import React, { useState } from 'react';
import { Check, Eye, EyeOff } from 'lucide-react';
import { apiRequest, setAccessToken } from '../utils/apiClient';
import { evaluatePasswordStrength } from '../utils/security';
import type { RolePermissionMatrix, SecuritySettings, UserAccount } from '../types/pm';

interface SetupOwnerScreenProps {
  onSetupComplete: (payload: {
    user: UserAccount;
    permissionMatrix: RolePermissionMatrix;
    securitySettings: SecuritySettings;
    accessToken: string;
  }) => void;
}

const AuthBrandMark: React.FC = () => (
  <svg viewBox="0 0 32 32" className="h-8 w-8 shrink-0" aria-hidden="true">
    <rect x="0" y="0" width="32" height="32" rx="8" fill="#1D4ED8" />
    <rect x="6" y="8" width="14" height="3.5" rx="1.75" fill="#FFFFFF" />
    <rect x="10" y="14.25" width="16" height="3.5" rx="1.75" fill="#93C5FD" />
    <rect x="6" y="20.5" width="11" height="3.5" rx="1.75" fill="#FFFFFF" opacity="0.85" />
    <polygon points="22.5,19.7 25,22.2 22.5,24.7 20,22.2" fill="#FBBF24" />
  </svg>
);

export const SetupOwnerScreen: React.FC<SetupOwnerScreenProps> = ({ onSetupComplete }) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('owner');
  const [organization, setOrganization] = useState('Ban Điều hành / Chủ sở hữu');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loadSampleData, setLoadSampleData] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const strength = evaluatePasswordStrength(password);

  const handleCreateOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!strength.valid) {
      setError(strength.error || 'Mật khẩu chưa đạt chuẩn bảo mật.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }
    setLoading(true);
    const res = await apiRequest<{
      ok: boolean;
      accessToken: string;
      user: UserAccount;
      permissionMatrix: RolePermissionMatrix;
      securitySettings: SecuritySettings;
    }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({
        fullName: fullName.trim(),
        email: email.trim(),
        username: username.trim(),
        organization: organization.trim(),
        password,
        loadSampleData,
      }),
    });
    setLoading(false);
    if (!res.ok) {
      setError(res.error || 'Không thể khởi tạo tài khoản Chủ sở hữu.');
      return;
    }
    setAccessToken(res.data.accessToken);
    onSetupComplete({
      user: res.data.user,
      permissionMatrix: res.data.permissionMatrix,
      securitySettings: res.data.securitySettings,
      accessToken: res.data.accessToken,
    });
  };

  const ruleItems = [
    { ok: strength.checks.length, label: 'Từ 10 ký tự trở lên' },
    { ok: strength.checks.upper, label: 'Có chữ in hoa (A-Z)' },
    { ok: strength.checks.lower, label: 'Có chữ thường (a-z)' },
    { ok: strength.checks.digit, label: 'Có chữ số (0-9)' },
  ];

  return (
    <div className="grid min-h-screen w-full bg-white lg:grid-cols-[0.95fr_1.05fr]">
      {/* Left Architectural Panel */}
      <aside className="bg-arch-grid flex min-w-0 flex-col justify-between bg-[#0B1220] px-6 py-8 text-white sm:px-10 sm:py-10 lg:px-14 lg:py-12">
        <div>
          <div className="flex items-center gap-3">
            <AuthBrandMark />
            <span className="font-display text-lg font-bold tracking-tight text-white">MPMS</span>
          </div>
          <div className="mt-10 max-w-md lg:mt-14">
            <p className="text-xs font-medium tracking-wide text-blue-300">
              Thiết lập lần đầu
            </p>
            <h1 className="font-display mt-3 text-3xl font-extrabold leading-[1.15] tracking-tight text-white [text-wrap:balance]">
              Khởi tạo tài khoản Chủ sở hữu hệ thống.
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-slate-300">
              Hệ thống chỉ cho phép duy nhất một tài khoản Chủ sở hữu với toàn quyền cấu hình phân quyền, bảo mật và quản lý các đơn vị tham gia. Sau khi tạo xong, màn hình thiết lập sẽ tự động khóa.
            </p>
          </div>
        </div>

        <div className="mt-10 border-t border-white/10 pt-5 text-xs text-slate-400">
          Mật khẩu được băm bằng bcrypt và toàn bộ thao tác khởi tạo được ghi vào nhật ký kiểm toán.
        </div>
      </aside>

      {/* Right Setup Form */}
      <main className="flex min-w-0 items-center justify-center bg-white px-6 py-10 sm:px-12 lg:px-16">
        <div className="animate-ui-in w-full max-w-lg">
          <div>
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-slate-900">
              Thông tin Chủ sở hữu
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              Điền thông tin để tạo tài khoản và vào ngay không gian làm việc.
            </p>
          </div>

          <form onSubmit={handleCreateOwner} className="mt-7 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="owner-fullname" className="block text-xs font-semibold text-slate-700">
                  Họ và tên *
                </label>
                <input
                  id="owner-fullname"
                  required
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="VD: Nguyễn Văn Nghĩa"
                  className="mt-1.5 w-full rounded-lg border border-[#DCE2EC] bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="owner-username" className="block text-xs font-semibold text-slate-700">
                  Tên đăng nhập *
                </label>
                <input
                  id="owner-username"
                  required
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="owner"
                  className="mt-1.5 w-full rounded-lg border border-[#DCE2EC] bg-slate-50/60 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="owner-email" className="block text-xs font-semibold text-slate-700">
                  Email liên hệ *
                </label>
                <input
                  id="owner-email"
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@company.vn"
                  className="mt-1.5 w-full rounded-lg border border-[#DCE2EC] bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="owner-org" className="block text-xs font-semibold text-slate-700">
                  Đơn vị / Công ty
                </label>
                <input
                  id="owner-org"
                  type="text"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE2EC] bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="owner-password" className="block text-xs font-semibold text-slate-700">
                  Mật khẩu mạnh *
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="owner-password"
                    required
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Tối thiểu 10 ký tự"
                    className="w-full rounded-lg border border-[#DCE2EC] bg-slate-50/60 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute top-3 right-3 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="owner-password-confirm" className="block text-xs font-semibold text-slate-700">
                  Nhập lại mật khẩu *
                </label>
                <input
                  id="owner-password-confirm"
                  required
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#DCE2EC] bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-1 text-xs">
              {ruleItems.map((rule) => (
                <span
                  key={rule.label}
                  className={`inline-flex items-center gap-1.5 ${
                    rule.ok ? 'font-medium text-emerald-700' : 'text-slate-400'
                  }`}
                >
                  <Check className={`h-3.5 w-3.5 shrink-0 ${rule.ok ? 'opacity-100' : 'opacity-30'}`} />
                  <span>{rule.label}</span>
                </span>
              ))}
            </div>

            <label className="flex items-center gap-2.5 rounded-lg border border-[#E2E6EE] bg-slate-50/70 px-3.5 py-3 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={loadSampleData}
                onChange={(e) => setLoadSampleData(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#1D4ED8]"
              />
              <span>Nạp sẵn 5 dự án mẫu để bắt đầu nhanh (có thể xóa sau)</span>
            </label>

            {error && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {loading ? 'Đang khởi tạo...' : 'Tạo tài khoản Chủ sở hữu & bắt đầu'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
