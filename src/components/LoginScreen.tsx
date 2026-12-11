import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Search,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { StakeholderParty, UserAccount } from '../types/pm';
import {
  getPartyMetadata,
  groupUsersByParty,
  resolveUserOrganization,
  resolveUserParty,
  STAKEHOLDER_PARTIES,
} from '../utils/partyAuth';

export const LoginScreen: React.FC = () => {
  const { db, login, loginAsQuickUser } = useApp();

  const [selectedParty, setSelectedParty] = useState<'Tất cả' | StakeholderParty>('Tất cả');
  const [searchTerm, setSearchTerm] = useState('');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('123');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const users = db?.users ?? [];
  const groupedUsers = useMemo(() => groupUsersByParty(users), [users]);

  const filteredUsers = useMemo(() => {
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

  const matchedAccount = useMemo(() => {
    const q = username.trim().toLowerCase();
    if (!q) return null;
    return users.find((u) => u.username.trim().toLowerCase() === q) ?? null;
  }, [users, username]);

  const handleSelectAccount = (u: UserAccount) => {
    setErrorMsg('');
    setUsername(u.username);
    setPassword('');
    setSelectedParty(resolveUserParty(u));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setErrorMsg('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }

    const found = users.find(
      (u) => u.username.trim().toLowerCase() === trimmedUser.toLowerCase() && u.password === password
    );
    if (!found) {
      setErrorMsg('Tên đăng nhập hoặc mật khẩu không chính xác.');
      return;
    }
    if (!found.active) {
      setErrorMsg(`Tài khoản "${found.username}" hiện đang bị tạm khóa. Vui lòng liên hệ Quản trị viên.`);
      return;
    }

    login(trimmedUser, password);
  };

  const activePartyMeta =
    selectedParty === 'Tất cả' ? null : getPartyMetadata(selectedParty);

  const projectCountLabel = (u: UserAccount) => {
    if (u.role === 'Quản trị viên' || u.role === 'Người xem') {
      return 'Toàn bộ dự án';
    }
    return `${u.assignedProjectIds.length} dự án`;
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-3 py-6 sm:px-4 sm:py-8">
      <div className="grid w-full max-w-5xl items-stretch overflow-hidden rounded-xl border border-slate-800 bg-white shadow-2xl md:grid-cols-[1.15fr_0.85fr]">
        {/* Left Column: Multi-Party Directory */}
        <div className="flex min-w-0 flex-col justify-between bg-[#0F1E36] p-5 text-white sm:p-8">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-wider text-blue-300">
              Cổng truy cập đa đơn vị
            </p>
            <h1 className="mt-2 text-xl font-bold tracking-tight text-white sm:text-2xl">
              Multi-Project Management System
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
              Chọn nhóm bên tham gia và tài khoản tương ứng được Quản trị viên cấp quyền để vào làm việc hoặc theo dõi tiến độ dự án.
            </p>

            {/* Stakeholder Party Tabs */}
            <div className="mt-5">
              <div
                className="flex flex-wrap gap-1.5"
                role="tablist"
                aria-label="Chọn bên đăng nhập"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedParty === 'Tất cả'}
                  onClick={() => setSelectedParty('Tất cả')}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                    selectedParty === 'Tất cả'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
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
                      className={`rounded-md px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {party.label} ({count})
                    </button>
                  );
                })}
              </div>

              {activePartyMeta && (
                <p className="mt-2.5 text-xs text-slate-300">
                  <span className="font-semibold text-white">{activePartyMeta.label}:</span>{' '}
                  {activePartyMeta.description}
                </p>
              )}
            </div>

            {/* Search Party Accounts */}
            <div className="relative mt-4">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                aria-label="Tìm tài khoản theo tên, đơn vị hoặc tên đăng nhập"
                placeholder="Tìm theo tên, đơn vị hoặc tài khoản..."
                className="w-full rounded-md border border-slate-700 bg-slate-900/70 py-2 pr-3 pl-8 text-xs text-white placeholder:text-slate-400 focus:border-blue-400 focus:outline-none"
              />
            </div>

            {/* Account Directory List */}
            <div className="mt-3 max-h-[300px] space-y-2 overflow-y-auto pr-1">
              {filteredUsers.length === 0 ? (
                <div className="rounded-md border border-slate-700/80 bg-slate-900/50 px-4 py-6 text-center">
                  <p className="text-xs font-semibold text-slate-200">
                    Chưa có tài khoản nào cho mục "{selectedParty}".
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Quản trị viên có thể tạo tài khoản mới trong mục Phân quyền & Tài khoản.
                  </p>
                </div>
              ) : (
                filteredUsers.map((u) => {
                  const party = resolveUserParty(u);
                  const org = resolveUserOrganization(u);
                  const isSelected =
                    username.trim().toLowerCase() === u.username.trim().toLowerCase();

                  return (
                    <div
                      key={u.id}
                      className={`flex min-w-0 items-center justify-between gap-2.5 rounded-md border px-3 py-2.5 sm:gap-3 sm:px-3.5 ${
                        isSelected
                          ? 'border-blue-400 bg-slate-800'
                          : 'border-slate-700/90 bg-slate-800/55 hover:border-slate-500'
                      } ${!u.active ? 'opacity-60' : ''}`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectAccount(u)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-sm font-semibold text-white">
                          {u.fullName}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-300">
                          <span>{party}</span>
                          <span className="mx-1 text-slate-500" aria-hidden="true">·</span>
                          <span>{org}</span>
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-400">
                          <span>TK: <span className="font-mono text-slate-200">{u.username}</span></span>
                          <span className="mx-1 text-slate-500" aria-hidden="true">·</span>
                          <span>{u.role}</span>
                          <span className="mx-1 text-slate-500" aria-hidden="true">·</span>
                          <span className="tabular-nums">{projectCountLabel(u)}</span>
                        </p>
                      </button>

                      {u.active ? (
                        <button
                          type="button"
                          onClick={() => loginAsQuickUser(u.id)}
                          aria-label={`Vào nhanh với ${u.fullName}`}
                          className="inline-flex items-center gap-1 rounded border border-slate-600 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-semibold text-blue-300 hover:border-blue-400 hover:text-white whitespace-nowrap shrink-0"
                        >
                          <span>Vào nhanh</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-300 whitespace-nowrap shrink-0">
                          <Lock className="h-3 w-3" />
                          <span>Tạm khóa</span>
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <p className="mt-5 border-t border-slate-700/70 pt-3 text-[11px] text-slate-400">
            Mọi lượt đăng nhập từ các bên đều được lưu vết thời gian & tài khoản trong Nhật ký hoạt động.
          </p>
        </div>

        {/* Right Column: Credential Form */}
        <div className="flex min-w-0 flex-col justify-center p-5 sm:p-8">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900">Đăng nhập tài khoản</h2>
            <p className="mt-1 text-sm text-slate-500">
              Chọn nhanh bên trái để điền sẵn tài khoản hoặc nhập trực tiếp tên đăng nhập và mật khẩu được cấp.
            </p>
          </div>

          {matchedAccount && (
            <div className="mb-5 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <Building2 className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                <span className="truncate">
                  {resolveUserParty(matchedAccount)} · {resolveUserOrganization(matchedAccount)}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Đại diện: <span className="font-semibold text-slate-800">{matchedAccount.fullName}</span>
                <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                <span>{matchedAccount.role}</span>
                <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                <span className="tabular-nums">{projectCountLabel(matchedAccount)}</span>
              </p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-username" className="block text-sm font-medium text-slate-700">
                Tên đăng nhập
              </label>
              <input
                id="login-username"
                type="text"
                value={username}
                onChange={(e) => {
                  setErrorMsg('');
                  setUsername(e.target.value);
                }}
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none"
                placeholder="admin / quanly / nhanvien / nhathau / nguoixem"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
                Mật khẩu
              </label>
              <div className="relative mt-1.5">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setErrorMsg('');
                    setPassword(e.target.value);
                  }}
                  className="w-full rounded-md border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none"
                  placeholder="Nhập mật khẩu tài khoản"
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
              <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <LogIn className="h-4 w-4" />
              <span>Đăng nhập hệ thống</span>
            </button>
          </form>

          <div className="mt-6 space-y-1.5 border-t border-slate-100 pt-4 text-xs text-slate-500">
            <p className="flex items-center gap-1.5 font-medium text-slate-700">
              <UserCheck className="h-3.5 w-3.5 text-blue-600 shrink-0" />
              <span>Liên kết trực tiếp với tài khoản Quản trị viên tạo</span>
            </p>
            <p>
              Sau khi đăng nhập bằng tài khoản <span className="font-mono font-semibold text-slate-700">admin</span>, bạn vào mục <span className="font-semibold text-slate-700">Phân quyền & Tài khoản</span> để tạo, sửa tên, phân công dự án hoặc khóa tài khoản cho từng bên.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
