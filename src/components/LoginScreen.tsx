import React, { useState } from 'react';
import { Lock, LogIn, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const LoginScreen: React.FC = () => {
  const { db, login, loginAsQuickUser } = useApp();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('123');
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!username.trim() || !password.trim()) {
      setErrorMsg('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }
    const ok = login(username, password);
    if (!ok) {
      setErrorMsg('Sai thông tin đăng nhập hoặc tài khoản đang bị khóa.');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4 py-8">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-xl border border-slate-800 bg-white shadow-2xl md:grid-cols-2">
        <div className="flex flex-col justify-between bg-[#0F1E36] p-8 text-white">
          <div>
            <p className="text-xs font-semibold tracking-wider text-blue-300 uppercase">
              Enterprise Operations
            </p>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-white">
              Multi-Project Management System
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Hệ thống quản lý tiến độ đa dự án chuyên nghiệp: điều phối lịch trình Gantt, kiểm soát
              nguồn lực dùng chung, ngân sách và báo cáo Excel 10 sheet.
            </p>
          </div>

          <div className="mt-8 space-y-3 border-t border-slate-700/70 pt-6">
            <p className="text-xs font-semibold text-slate-300">
              Đăng nhập nhanh theo nhóm quyền:
            </p>
            <div className="grid grid-cols-1 gap-2">
              {(db?.users ?? []).map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => loginAsQuickUser(u.id)}
                  className="flex items-center justify-between rounded-md border border-slate-700 bg-slate-800/70 px-3.5 py-2.5 text-left transition-colors hover:border-blue-400 hover:bg-slate-800"
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{u.fullName}</p>
                    <p className="text-xs text-slate-300">
                      {u.role} · Tài khoản: <span className="font-mono">{u.username}</span>
                    </p>
                  </div>
                  <ShieldCheck className="h-4 w-4 text-blue-400" />
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-center p-8">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900">Đăng nhập hệ thống</h2>
            <p className="mt-1 text-sm text-slate-500">
              Nhập thông tin tài khoản doanh nghiệp để tiếp tục làm việc.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-username" className="block text-sm font-medium text-slate-700">
                Tên đăng nhập
              </label>
              <input
                id="login-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none"
                placeholder="admin / quanly / nhanvien / nguoixem"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
                Mật khẩu
              </label>
              <div className="relative mt-1.5">
                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none"
                  placeholder="Nhập mật khẩu (mặc định: 123)"
                />
                <Lock className="pointer-events-none absolute top-3 right-3 h-4 w-4 text-slate-400" />
              </div>
            </div>

            {errorMsg && (
              <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
            >
              <LogIn className="h-4 w-4" />
              <span>Đăng nhập</span>
            </button>
          </form>

          <p className="mt-6 text-xs text-slate-500">
            Dữ liệu được lưu trữ bền vững cục bộ trên IndexedDB và hỗ trợ đồng bộ tệp Excel .xlsx.
          </p>
        </div>
      </div>
    </div>
  );
};
