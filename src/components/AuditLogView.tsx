import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  History,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AuditLogEntry } from '../types/pm';
import { apiRequest } from '../utils/apiClient';
import { formatVietnamTime } from '../utils/security';

export const AuditLogView: React.FC = () => {
  const { db, pushToast, serverMode } = useApp();
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [loading, setLoading] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [userFilter, setUserFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [resultFilter, setResultFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Inspector & integrity check
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);
  const [integrityReport, setIntegrityReport] = useState<{
    valid: boolean;
    totalChecked: number;
    brokenAtSeq?: number;
    reason?: string;
    checkedAt: string;
  } | null>(null);

  const loadLogs = async (targetPage = page) => {
    if (!serverMode) return;
    setLoading(true);
    const params = new URLSearchParams({
      page: String(targetPage),
      pageSize: String(pageSize),
    });
    if (search.trim()) params.set('q', search.trim());
    if (userFilter) params.set('userId', userFilter);
    if (projectFilter) params.set('projectId', projectFilter);
    if (resultFilter) params.set('result', resultFilter);
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);

    const res = await apiRequest<{
      ok: boolean;
      total: number;
      logs: AuditLogEntry[];
    }>(`/api/audit?${params.toString()}`);
    setLoading(false);
    if (res.ok) {
      setLogs(res.data.logs || []);
      setTotal(res.data.total || 0);
    } else {
      pushToast('error', 'Không thể tải nhật ký', res.error);
    }
  };

  useEffect(() => {
    void loadLogs(page);
  }, [page, userFilter, projectFilter, resultFilter, fromDate, toDate, serverMode]);

  const handleVerifyChain = async () => {
    const res = await apiRequest<{
      ok: boolean;
      report: {
        valid: boolean;
        totalChecked: number;
        brokenAtSeq?: number;
        reason?: string;
        checkedAt: string;
      };
    }>('/api/audit/verify');
    if (!res.ok) {
      pushToast('error', 'Lỗi kiểm tra toàn vẹn', res.error);
      return;
    }
    setIntegrityReport(res.data.report);
    if (res.data.report.valid) {
      pushToast(
        'success',
        'Chuỗi nhật ký toàn vẹn 100%',
        `Đã xác minh ${res.data.report.totalChecked} dòng SHA-256.`
      );
    } else {
      pushToast('error', 'CẢNH BÁO: Phát hiện sai lệch nhật ký!', res.data.report.reason);
    }
  };

  const handleExportCsv = async () => {
    if (logs.length === 0) return;
    const header = [
      'Thoi gian (VN)',
      'Nguoi thuc hien',
      'Vai tro',
      'IP',
      'Hanh dong',
      'Module',
      'Doi tuong',
      'Ket qua',
      'Ma yeu cau',
      'SHA-256',
    ];
    const rows = logs.map((l) => [
      formatVietnamTime(l.timestampUtc),
      l.userName,
      l.userRole,
      l.ip,
      l.action,
      l.module,
      l.entityName,
      l.result === 'success' ? 'Thanh cong' : 'That bai',
      l.requestId,
      l.hash,
    ]);
    const csv =
      '\uFEFF' +
      [header, ...rows]
        .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MPMS_AUDIT_LOG_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    await apiRequest('/api/audit/export-log', {
      method: 'POST',
      body: JSON.stringify({ format: 'csv', count: logs.length }),
    });
    pushToast('success', 'Đã xuất tệp CSV nhật ký hoạt động');
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  if (!serverMode) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Nhật ký kiểm toán bất biến (SHA-256) chỉ hoạt động khi kết nối tới máy chủ MPMS.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-5 py-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <History className="h-4 w-4 text-blue-600" />
            <span>Nhật ký kiểm toán bất biến ({total.toLocaleString('vi-VN')})</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Chỉ ghi thêm (append-only) · Chuỗi băm SHA-256 chống chỉnh sửa/xóa · Lưu giữ tối thiểu 12 tháng
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleVerifyChain()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>Kiểm tra toàn vẹn nhật ký</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Xuất CSV</span>
          </button>
        </div>
      </div>

      {integrityReport && (
        <div
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
            integrityReport.valid
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {integrityReport.valid ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-red-600 shrink-0" />
            )}
            <span>
              {integrityReport.valid
                ? `Toàn vẹn chuỗi băm SHA-256 hợp lệ (${integrityReport.totalChecked} dòng kiểm tra lúc ${formatVietnamTime(integrityReport.checkedAt)}).`
                : `Cảnh báo can thiệp tại dòng #${integrityReport.brokenAtSeq}: ${integrityReport.reason}`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIntegrityReport(null)}
            aria-label="Đóng thông báo"
            className="text-slate-500 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="grid grid-cols-1 gap-2.5 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setPage(1);
                void loadLogs(1);
              }
            }}
            placeholder="Tìm theo tên, hành động, IP, mã YC..."
            className="w-full rounded border border-slate-300 py-1.5 pr-3 pl-8 text-xs"
          />
        </div>
        <select
          value={userFilter}
          onChange={(e) => {
            setPage(1);
            setUserFilter(e.target.value);
          }}
          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">Tất cả người dùng</option>
          {(db?.users ?? []).map((u) => (
            <option key={u.id} value={u.id}>
              {u.fullName}
            </option>
          ))}
        </select>
        <select
          value={projectFilter}
          onChange={(e) => {
            setPage(1);
            setProjectFilter(e.target.value);
          }}
          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">Tất cả dự án</option>
          {(db?.projects ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} - {p.name}
            </option>
          ))}
        </select>
        <select
          value={resultFilter}
          onChange={(e) => {
            setPage(1);
            setResultFilter(e.target.value);
          }}
          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">Mọi kết quả</option>
          <option value="success">Thành công</option>
          <option value="failure">Thất bại</option>
        </select>
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setPage(1);
              setFromDate(e.target.value);
            }}
            aria-label="Từ ngày"
            className="w-1/2 rounded border border-slate-300 px-1.5 py-1.5 font-mono text-[11px]"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setPage(1);
              setToDate(e.target.value);
            }}
            aria-label="Đến ngày"
            className="w-1/2 rounded border border-slate-300 px-1.5 py-1.5 font-mono text-[11px]"
          />
        </div>
      </div>

      {/* Table */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold whitespace-nowrap">Thời gian (VN)</th>
                <th className="px-4 py-3 font-semibold whitespace-nowrap">Người thực hiện</th>
                <th className="px-4 py-3 font-semibold whitespace-nowrap">Hành động</th>
                <th className="px-4 py-3 font-semibold whitespace-nowrap">Đối tượng</th>
                <th className="px-4 py-3 font-semibold whitespace-nowrap">IP</th>
                <th className="px-4 py-3 font-semibold whitespace-nowrap">Kết quả</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Đang tải nhật ký...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Không tìm thấy dòng nhật ký phù hợp bộ lọc.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr
                    key={log.id}
                    onClick={() => setSelectedLog(log)}
                    className="cursor-pointer hover:bg-blue-50/50"
                  >
                    <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap tabular-nums">
                      {formatVietnamTime(log.timestampUtc)}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="font-semibold text-slate-900">{log.userName}</span> ·{' '}
                      <span className="text-slate-500">{log.userRole}</span>
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-blue-700 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      <span className="font-mono text-[11px] text-slate-400">{log.entityType}</span>{' '}
                      {log.entityName}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                      {log.ip}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          log.result === 'success' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {log.result === 'success' ? 'Thành công' : 'Thất bại'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
          <span className="tabular-nums">
            Trang {page}/{totalPages} · Tổng {total} bản ghi
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded border border-slate-300 p-1.5 hover:bg-slate-50 disabled:opacity-40"
              aria-label="Trang trước"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded border border-slate-300 p-1.5 hover:bg-slate-50 disabled:opacity-40"
              aria-label="Trang sau"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Diff Inspector Modal */}
      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">{selectedLog.action}</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {formatVietnamTime(selectedLog.timestampUtc)} · {selectedLog.userName} ({selectedLog.userRole})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                aria-label="Đóng"
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
                <p><strong>Đối tượng:</strong> {selectedLog.entityType} · {selectedLog.entityName}</p>
                <p><strong>IP:</strong> <span className="font-mono">{selectedLog.ip}</span></p>
                <p><strong>Mã yêu cầu:</strong> <span className="font-mono">{selectedLog.requestId}</span></p>
                <p className="truncate"><strong>Thiết bị:</strong> {selectedLog.userAgent}</p>
              </div>

              {selectedLog.diff && selectedLog.diff.length > 0 ? (
                <div className="overflow-x-auto rounded border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Trường</th>
                        <th className="px-3 py-2 font-semibold text-red-700">Giá trị TRƯỚC</th>
                        <th className="px-3 py-2 font-semibold text-emerald-700">Giá trị SAU</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedLog.diff.map((d) => (
                        <tr key={d.field}>
                          <td className="px-3 py-2 font-mono font-semibold text-slate-800">{d.field}</td>
                          <td className="px-3 py-2 font-mono text-slate-600">
                            {d.before === null ? '(trống)' : JSON.stringify(d.before)}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-900">
                            {d.after === null ? '(trống)' : JSON.stringify(d.after)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-slate-500">Không có thay đổi trường dữ liệu (diff) cho sự kiện này.</p>
              )}

              <div className="rounded border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-600 break-all">
                <p><strong>prevHash:</strong> {selectedLog.prevHash}</p>
                <p className="mt-1"><strong>hash:</strong> {selectedLog.hash}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
