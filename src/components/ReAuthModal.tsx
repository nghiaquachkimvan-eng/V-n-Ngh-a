import React, { useState } from 'react';
import { Lock, X } from 'lucide-react';

interface ReAuthModalProps {
  open: boolean;
  title: string;
  description: string;
  requireTotp: boolean;
  confirmLabel?: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: (password: string, totpCode: string) => Promise<string | null> | void;
}

export const ReAuthModal: React.FC<ReAuthModalProps> = ({
  open,
  title,
  description,
  requireTotp,
  confirmLabel = 'Xác nhận thực hiện',
  danger = false,
  onCancel,
  onConfirm,
}) => {
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (open) {
      setPassword('');
      setTotpCode('');
      setError('');
      setSubmitting(false);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!password) {
      setError('Vui lòng nhập mật khẩu hiện tại của bạn.');
      return;
    }
    if (requireTotp && !totpCode.trim()) {
      setError('Vui lòng nhập mã 2FA (6 số hoặc mã khôi phục).');
      return;
    }
    setSubmitting(true);
    try {
      const result = await onConfirm(password, totpCode.trim());
      if (typeof result === 'string' && result) {
        setError(result);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reauth-modal-title"
    >
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <Lock className={`h-5 w-5 shrink-0 ${danger ? 'text-red-600' : 'text-blue-600'}`} />
            <h2 id="reauth-modal-title" className="text-base font-bold text-slate-900">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Hủy"
            className="rounded p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <p className="text-xs leading-relaxed text-slate-600">{description}</p>

          <div>
            <label htmlFor="reauth-password" className="block text-xs font-semibold text-slate-700">
              Mật khẩu xác nhận
            </label>
            <input
              id="reauth-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setError('');
                setPassword(e.target.value);
              }}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              placeholder="Nhập lại mật khẩu hiện tại"
            />
          </div>

          {requireTotp && (
            <div>
              <label htmlFor="reauth-totp" className="block text-xs font-semibold text-slate-700">
                Mã xác thực 2FA (6 số hoặc mã khôi phục)
              </label>
              <input
                id="reauth-totp"
                type="text"
                autoComplete="one-time-code"
                value={totpCode}
                onChange={(e) => {
                  setError('');
                  setTotpCode(e.target.value);
                }}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tracking-widest focus:border-blue-600 focus:outline-none"
                placeholder="123456 hoặc XXXX-XXXX"
              />
            </div>
          )}

          {error && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-md border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`rounded-md px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 ${
                danger ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {submitting ? 'Đang xác minh...' : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
