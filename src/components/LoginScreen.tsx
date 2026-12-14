import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Search,
  Server,
  WifiOff,
} from 'lucide-react';
import { useApp, type ServerAuthPayload } from '../context/AppContext';
import type { StakeholderParty, UserAccount } from '../types/pm';
import {
  apiRequest,
  getConfiguredServerUrl,
  setConfiguredServerUrl,
} from '../utils/apiClient';
import {
  getPartyMetadata,
  groupUsersByParty,
  resolveUserOrganization,
  resolveUserParty,
  STAKEHOLDER_PARTIES,
} from '../utils/partyAuth';

interface DemoAccountItem {
  id: string;
  username: string;
  fullName: string;
  role: string;
  partyGroup: string;
  organization: string;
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

export const LoginScreen: React.FC = () => {
  const {
    db,
    serverMode,
    demoMode,
    login,
    loginAsQuickUser,
    completeServerLogin,
    enterOfflineMode,
    pushToast,
  } = useApp();

  const [selectedParty, setSelectedParty] = useState<'Tất cả' | StakeholderParty>('Tất cả');
  const [searchTerm, setSearchTerm] = useState('');

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [step, setStep] = useState<'credentials' | 'totp-verify'>('credentials');
  const [pendingToken, setPendingToken] = useState('');
  const [pendingFullName, setPendingFullName] = useState('');
  const [totpCode, setTotpCode] = useState('');

  const [demoAccounts, setDemoAccounts] = useState<DemoAccountItem[]>([]);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrlDraft, setServerUrlDraft] = useState(getConfiguredServerUrl());

  useEffect(() => {
    if (!serverMode || !demoMode) return;
    void apiRequest<{ ok: boolean; accounts?: DemoAccountItem[] }>(
      '/api/auth/demo-accounts',
      { method: 'GET' },
      false
    ).then((res) => {
      if (res.ok && Array.isArray(res.data.accounts)) {
        setDemoAccounts(res.data.accounts);
      }
    });
  }, [serverMode, demoMode]);

  const users = db?.users ?? [];
  const groupedUsers = useMemo(() => groupUsersByParty(users), [users]);

  const filteredOfflineUsers = useMemo(() => {
    const base =
      selectedParty === 'Tất cả' ? users : groupedUsers[selectedParty] ?? [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return base;
    return base.filter((u) => {
      const org = resolveUserOrganization(u).toLowerCase();
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        org.includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [users, groupedUsers, selectedParty, searchTerm]);

  const handleSelectOfflineAccount = (u: UserAccount) => {
    setErrorMsg('');
    setUsername(u.username);
    setPassword('');
    setSelectedParty(resolveUserParty(u));
  };

  const handleServerCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setErrorMsg('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }

    if (!serverMode) {
      const ok = login(trimmedUser, password);
      if (!ok) {
        setErrorMsg('Tên đăng nhập hoặc mật khẩu không chính xác.');
      }
      return;
    }

    setSubmitting(true);
    const res = await apiRequest<{
      ok: boolean;
      requires2fa?: boolean;
      mode?: 'verify' | 'enroll';
      pendingToken?: string;
      fullName?: string;
      accessToken?: string;
      user?: UserAccount;
      permissionMatrix?: ServerAuthPayload['permissionMatrix'];
      securitySettings?: ServerAuthPayload['securitySettings'];
    }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ username: trimmedUser, password }),
      },
      false
    );
    setSubmitting(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Tên đăng nhập hoặc mật khẩu không chính xác.');
      return;
    }

    if (res.data.requires2fa && res.data.mode === 'verify') {
      setPendingToken(res.data.pendingToken || '');
      setPendingFullName(res.data.fullName || trimmedUser);
      setTotpCode('');
      setStep('totp-verify');
      return;
    }

    if (res.data.accessToken && res.data.user && res.data.permissionMatrix && res.data.securitySettings) {
      await completeServerLogin({
        accessToken: res.data.accessToken,
        user: res.data.user,
        permissionMatrix: res.data.permissionMatrix,
        securitySettings: res.data.securitySettings,
      });
      pushToast('success', 'Đăng nhập thành công', res.data.user.fullName);
    }
  };

  const handleVerifyTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleaned = totpCode.trim();
    if (cleaned.length < 6) {
      setErrorMsg('Vui lòng nhập mã xác thực 6 số hoặc mã khôi phục.');
      return;
    }
    setSubmitting(true);
    const res = await apiRequest<{
      ok: boolean;
      accessToken?: string;
      user?: UserAccount;
      permissionMatrix?: ServerAuthPayload['permissionMatrix'];
      securitySettings?: ServerAuthPayload['securitySettings'];
      usedRecoveryCode?: boolean;
    }>(
      '/api/auth/2fa/verify',
      {
        method: 'POST',
        body: JSON.stringify({ pendingToken, code: cleaned }),
      },
      false
    );
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Mã xác thực không chính xác.');
      return;
    }
    if (res.data.accessToken && res.data.user && res.data.permissionMatrix && res.data.securitySettings) {
      await completeServerLogin({
        accessToken: res.data.accessToken,
        user: res.data.user,
        permissionMatrix: res.data.permissionMatrix,
        securitySettings: res.data.securitySettings,
      });
      pushToast(
        res.data.usedRecoveryCode ? 'info' : 'success',
        res.data.usedRecoveryCode ? 'Đăng nhập bằng mã khôi phục' : 'Đăng nhập thành công',
        res.data.user.fullName
      );
    }
  };

  const handleSaveServerUrl = () => {
    setConfiguredServerUrl(serverUrlDraft);
    window.location.reload();
  };

  const activePartyMeta =
    selectedParty === 'Tất cả' ? null : getPartyMetadata(selectedParty);

  const showOfflineDirectory = !serverMode;
  const showDemoDirectory = serverMode && demoMode && demoAccounts.length > 0;

  return (
    <div className="grid min-h-screen w-full bg-white lg:grid-cols-[1.08fr_0.92fr]">
      {/* Left Column: Architectural Navy Brand Canvas */}
      <aside className="bg-arch-grid relative flex min-w-0 flex-col justify-between bg-[#0B1220] px-6 py-8 text-white sm:px-10 sm:py-10 lg:px-14 lg:py-12">
        <div className="min-w-0">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <AuthBrandMark />
            <span className="font-display text-lg font-bold tracking-tight text-white">
              MPMS
            </span>
          </div>

          <div className="mt-10 max-w-lg lg:mt-14">
            <p className="text-xs font-medium tracking-wide text-blue-300">
              {serverMode ? 'Hệ thống điều phối đa dự án' : 'Chế độ làm việc ngoại tuyến'}
            </p>
            <h1 className="font-display mt-3 text-3xl font-extrabold leading-[1.15] tracking-tight text-white [text-wrap:balance] sm:text-4xl">
              Kiểm soát tiến độ, nguồn lực và chi phí trên một nền tảng.
            </h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-300">
              {serverMode
                ? 'Phân quyền chặt chẽ cho từng đơn vị, đồng bộ dữ liệu thời gian thực và ghi nhận lịch sử thao tác minh bạch.'
                : 'Dữ liệu đang lưu trữ cục bộ bằng IndexedDB. Bạn có thể chọn tài khoản nội bộ hoặc kết nối máy chủ đồng bộ.'}
            </p>
          </div>

          {/* Production Overview: Unboxed Hairline List */}
          {serverMode && !showDemoDirectory && (
            <div className="mt-10 max-w-lg border-t border-white/10 pt-6">
              <p className="text-xs font-medium text-slate-400">Các bên tham gia trên hệ thống</p>
              <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
                {STAKEHOLDER_PARTIES.map((party) => (
                  <div key={party.id} className="min-w-0">
                    <dt className="text-[13px] font-semibold text-white">{party.label}</dt>
                    <dd className="mt-0.5 text-xs leading-relaxed text-slate-400">
                      {party.description}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {/* Demo directory ONLY when DEMO_MODE=true */}
          {showDemoDirectory && (
            <div className="mt-8 max-w-lg">
              <p className="text-xs font-semibold text-amber-300">
                Chế độ thử nghiệm — chọn nhanh tài khoản
              </p>
              <div className="mt-3 max-h-[280px] divide-y divide-white/10 overflow-y-auto rounded-xl border border-white/10 bg-white/[0.03]">
                {demoAccounts.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setUsername(u.username);
                      setStep('credentials');
                    }}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-white/[0.06]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">{u.fullName}</p>
                      <p className="mt-0.5 truncate text-xs text-slate-400">
                        {u.partyGroup} · {u.role}
                      </p>
                    </div>
                    <span className="font-mono text-xs text-blue-300 shrink-0">{u.username}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Offline directory */}
          {showOfflineDirectory && (
            <div className="mt-8 max-w-lg">
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Chọn bên đăng nhập">
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedParty === 'Tất cả'}
                  onClick={() => setSelectedParty('Tất cả')}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap ${
                    selectedParty === 'Tất cả'
                      ? 'bg-blue-600 text-white'
                      : 'bg-white/[0.06] text-slate-300 hover:bg-white/10'
                  }`}
                >
                  Tất cả ({users.length})
                </button>
                {STAKEHOLDER_PARTIES.map((party) => {
                  const count = groupedUsers[party.id].length;
                  const active = selectedParty === party.id;
                  return (
                    <button
                      key={party.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedParty(party.id)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'bg-white/[0.06] text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {party.label} ({count})
                    </button>
                  );
                })}
              </div>
              {activePartyMeta && (
                <p className="mt-2.5 text-xs text-slate-400">{activePartyMeta.description}</p>
              )}

              <div className="relative mt-3.5">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Tìm theo tên, đơn vị hoặc tài khoản..."
                  className="w-full rounded-lg border border-white/15 bg-white/[0.05] py-2 pr-3 pl-9 text-xs text-white placeholder:text-slate-400 focus:border-blue-400 focus:outline-none"
                />
              </div>

              <div className="mt-3 max-h-[250px] divide-y divide-white/10 overflow-y-auto rounded-xl border border-white/10 bg-white/[0.03]">
                {filteredOfflineUsers.map((u) => (
                  <div
                    key={u.id}
                    className={`flex min-w-0 items-center justify-between gap-2.5 px-4 py-2.5 ${
                      username.trim().toLowerCase() === u.username.trim().toLowerCase()
                        ? 'bg-blue-600/20'
                        : 'hover:bg-white/[0.05]'
                    } ${!u.active ? 'opacity-60' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectOfflineAccount(u)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-sm font-semibold text-white">{u.fullName}</p>
                      <p className="truncate text-xs text-slate-400">
                        {resolveUserParty(u)} · {resolveUserOrganization(u)} · {u.role}
                      </p>
                    </button>
                    {u.active ? (
                      <button
                        type="button"
                        onClick={() => loginAsQuickUser(u.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-600 whitespace-nowrap shrink-0"
                      >
                        <span>Vào nhanh</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-red-300 shrink-0">
                        <Lock className="h-3 w-3" />
                        <span>Tạm khóa</span>
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mt-10 border-t border-white/10 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
            <span>Lịch sử truy cập được lưu bất biến tại máy chủ.</span>
            <button
              type="button"
              onClick={() => setShowServerConfig((v) => !v)}
              className="inline-flex items-center gap-1.5 font-medium text-slate-200 hover:text-white"
            >
              <Server className="h-3.5 w-3.5" />
              <span>Máy chủ đồng bộ</span>
            </button>
          </div>
          {showServerConfig && (
            <div className="animate-ui-in mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={serverUrlDraft}
                onChange={(e) => setServerUrlDraft(e.target.value)}
                placeholder="https://mpms-server.onrender.com"
                className="flex-1 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-2 font-mono text-xs text-white placeholder:text-slate-400 focus:border-blue-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSaveServerUrl}
                className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
              >
                Kết nối
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Right Column: Clean Spacious Login Form */}
      <main className="flex min-w-0 items-center justify-center bg-white px-6 py-10 sm:px-12 lg:px-16">
        <div className="animate-ui-in w-full max-w-[400px]">
          {step === 'credentials' && (
            <>
              <div>
                <h2 className="font-display text-2xl font-extrabold tracking-tight text-slate-900">
                  Đăng nhập
                </h2>
                <p className="mt-1.5 text-sm text-slate-500">
                  Sử dụng tài khoản được Chủ sở hữu hoặc Quản trị viên cấp.
                </p>
              </div>

              <form onSubmit={handleServerCredentialsSubmit} className="mt-8 space-y-5">
                <div>
                  <label htmlFor="login-username" className="block text-xs font-semibold text-slate-700">
                    Tên đăng nhập
                  </label>
                  <input
                    id="login-username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => {
                      setErrorMsg('');
                      setUsername(e.target.value);
                    }}
                    className="mt-1.5 w-full rounded-lg border border-[#DCE2EC] bg-slate-50/60 px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                    placeholder="VD: nguyen.an"
                  />
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700">
                    Mật khẩu
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setErrorMsg('');
                        setPassword(e.target.value);
                      }}
                      className="w-full rounded-lg border border-[#DCE2EC] bg-slate-50/60 px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                      placeholder="Nhập mật khẩu"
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

                {errorMsg && (
                  <p className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
                >
                  <LogIn className="h-4 w-4" />
                  <span>{submitting ? 'Đang xác thực...' : 'Đăng nhập hệ thống'}</span>
                </button>
              </form>

              <div className="mt-8 space-y-2.5 border-t border-[#EEF1F6] pt-5 text-xs leading-relaxed text-slate-500">
                <p>
                  Quên mật khẩu? Liên hệ <strong className="text-slate-700">Chủ sở hữu</strong> hoặc{' '}
                  <strong className="text-slate-700">Quản trị viên</strong> để đặt lại mật khẩu tạm.
                </p>
                {serverMode && window.electronAPI?.isElectron && (
                  <button
                    type="button"
                    onClick={enterOfflineMode}
                    className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-900"
                  >
                    <WifiOff className="h-3.5 w-3.5" />
                    <span>Làm việc ngoại tuyến</span>
                  </button>
                )}
              </div>
            </>
          )}

          {step === 'totp-verify' && (
            <form onSubmit={handleVerifyTotp} className="space-y-5">
              <button
                type="button"
                onClick={() => {
                  setStep('credentials');
                  setErrorMsg('');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Quay lại</span>
              </button>
              <div>
                <div className="flex items-center gap-2 text-[#1D4ED8]">
                  <KeyRound className="h-4 w-4" />
                  <span className="text-xs font-semibold">Xác thực bổ sung</span>
                </div>
                <h2 className="font-display mt-2 text-2xl font-extrabold tracking-tight text-slate-900">
                  Nhập mã xác thực
                </h2>
                <p className="mt-1.5 text-sm text-slate-500">
                  Tài khoản <strong className="text-slate-800">{pendingFullName}</strong>. Nhập mã 6 số hoặc mã khôi phục.
                </p>
              </div>
              <input
                type="text"
                autoFocus
                autoComplete="one-time-code"
                value={totpCode}
                onChange={(e) => {
                  setErrorMsg('');
                  setTotpCode(e.target.value);
                }}
                placeholder="123456"
                className="w-full rounded-lg border border-[#DCE2EC] bg-slate-50/60 px-4 py-3 text-center font-mono text-xl font-bold tracking-[0.28em] text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              />
              {errorMsg && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {errorMsg}
                </p>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
              >
                {submitting ? 'Đang kiểm tra...' : 'Xác nhận đăng nhập'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
