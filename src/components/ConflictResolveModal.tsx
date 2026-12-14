import React, { useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type { SyncConflict } from '../types/pm';
import { formatVietnamTime } from '../utils/security';

interface ConflictResolveModalProps {
  conflicts: SyncConflict[];
  onResolve: (
    conflict: SyncConflict,
    choice: 'local' | 'server'
  ) => Promise<void>;
  onClose: () => void;
}

const FIELD_LABELS: Record<string, string> = {
  name: 'Tên',
  title: 'Tiêu đề',
  status: 'Trạng thái',
  progress: 'Tiến độ (%)',
  plannedStart: 'Bắt đầu KH',
  plannedEnd: 'Kết thúc KH',
  actualStart: 'Bắt đầu TT',
  actualEnd: 'Kết thúc TT',
  priority: 'Ưu tiên',
  notes: 'Ghi chú',
  amount: 'Số tiền',
  budget: 'Ngân sách',
  description: 'Mô tả',
  assigneeId: 'Người thực hiện',
  dueDate: 'Hạn hoàn thành',
};

function renderVal(v: unknown): string {
  if (v === null || v === undefined || v === '') return '(trống)';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export const ConflictResolveModal: React.FC<ConflictResolveModalProps> = ({
  conflicts,
  onResolve,
  onClose,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);

  if (conflicts.length === 0) return null;

  const handlePick = async (conflict: SyncConflict, choice: 'local' | 'server') => {
    setBusyId(`${conflict.collection}:${conflict.id}`);
    try {
      await onResolve(conflict, choice);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conflict-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
            <div>
              <h2 id="conflict-modal-title" className="text-base font-bold text-slate-900">
                Giải quyết xung đột dữ liệu ({conflicts.length})
              </h2>
              <p className="text-xs text-slate-500">
                Một người khác vừa cập nhật cùng trường dữ liệu trước bạn. Vui lòng chọn bản muốn giữ lại.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {conflicts.map((c) => {
            const key = `${c.collection}:${c.id}`;
            const isBusy = busyId === key;
            return (
              <div key={key} className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-900">
                    {c.label} <span className="font-mono text-xs font-normal text-slate-500">({c.collection})</span>
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Bản máy chủ v{c.serverVersion} · Nhập bởi{' '}
                    <strong>{c.serverUpdatedBy || 'Thành viên'}</strong>
                    {c.serverUpdatedByOrg ? ` - ${c.serverUpdatedByOrg}` : ''} lúc{' '}
                    <span className="font-mono tabular-nums">{formatVietnamTime(c.serverUpdatedAt)}</span>
                  </p>
                </div>

                <div className="mt-3 overflow-x-auto rounded border border-slate-200 bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Trường dữ liệu</th>
                        <th className="px-3 py-2 font-semibold text-blue-700">Thay đổi của bạn</th>
                        <th className="px-3 py-2 font-semibold text-emerald-700">Bản trên máy chủ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {c.conflictingFields.map((field) => (
                        <tr key={field}>
                          <td className="px-3 py-2 font-medium text-slate-700">
                            {FIELD_LABELS[field] || field}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-900">
                            {renderVal(c.localData[field])}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-900">
                            {renderVal(c.serverData[field])}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-3 flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handlePick(c, 'server')}
                    className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    Giữ bản máy chủ
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handlePick(c, 'local')}
                    className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    Giữ bản của tôi
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
