import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCheck, History, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AlertCategory } from '../types/pm';
import { formatVietnamTime } from '../utils/security';
import { AuditLogView } from './AuditLogView';

const CATEGORIES: Array<'Tất cả' | AlertCategory> = [
  'Tất cả',
  'Công việc quá hạn',
  'Công việc sắp đến hạn',
  'Dự án chậm tiến độ',
  'Mốc tiến độ bị trễ',
  'Nhân sự quá tải',
  'Ngân sách vượt mức',
  'Công việc chưa phân công',
];

export const AlertsLogsView: React.FC = () => {
  const {
    db,
    activeUser,
    alerts,
    securityAlerts,
    readAlertIds,
    markAlertRead,
    markAllAlertsRead,
    markSecurityAlertRead,
    navigate,
    serverMode,
    hasPermission,
  } = useApp();
  const [activeTool, setActiveTool] = useState<'alerts' | 'security' | 'logs'>('alerts');
  const [catFilter, setCatFilter] = useState<'Tất cả' | AlertCategory>('Tất cả');

  const filteredAlerts = useMemo(
    () => alerts.filter((a) => (catFilter === 'Tất cả' ? true : a.category === catFilter)),
    [alerts, catFilter]
  );

  if (!db) return null;

  const isPrivileged =
    activeUser?.role === 'Chủ sở hữu' || activeUser?.role === 'Quản trị viên';
  const unreadSecCount = securityAlerts.filter((a) => !a.read).length;

  return (
    <div className="space-y-5">
      {/* Tool Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div
          className="flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1"
          role="tablist"
          aria-label="Công cụ cảnh báo và nhật ký"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTool === 'alerts'}
            onClick={() => setActiveTool('alerts')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTool === 'alerts'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>Cảnh báo dự án ({alerts.length})</span>
          </button>

          {isPrivileged && serverMode && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTool === 'security'}
              onClick={() => setActiveTool('security')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTool === 'security'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5 text-red-600" />
              <span className="tabular-nums">
                Cảnh báo bảo mật ({unreadSecCount}/{securityAlerts.length})
              </span>
            </button>
          )}

          {hasPermission('audit', 'view') && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTool === 'logs'}
              onClick={() => setActiveTool('logs')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTool === 'logs'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              <span>Nhật ký hoạt động</span>
            </button>
          )}
        </div>

        {activeTool === 'alerts' && (
          <button
            type="button"
            onClick={markAllAlertsRead}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            <span>Đánh dấu đã đọc tất cả</span>
          </button>
        )}
      </div>

      {/* Tool 1: Automatic Project Alerts */}
      {activeTool === 'alerts' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="border-b border-slate-200 pb-4">
            <h2 className="text-base font-bold text-slate-900">
              Cảnh báo hệ thống tự động ({filteredAlerts.length})
            </h2>
            <p className="text-xs text-slate-500">
              Tự động phân tích tiến độ, mốc quan trọng, quá tải nhân sự và vượt ngân sách
            </p>
          </div>

          <div className="mt-4 flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  catFilter === cat
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="mt-4 divide-y divide-slate-100">
            {filteredAlerts.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                Không có cảnh báo thuộc nhóm này.
              </p>
            ) : (
              filteredAlerts.map((alert) => {
                const isRead = readAlertIds.has(alert.id);
                return (
                  <div
                    key={alert.id}
                    className={`flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between ${
                      isRead ? 'opacity-65' : ''
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <AlertTriangle
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          alert.severity === 'critical' ? 'text-red-600' : 'text-amber-600'
                        }`}
                      />
                      <div>
                        <p className="text-xs font-bold text-slate-900">
                          {alert.title} ·{' '}
                          <span className="font-normal text-slate-500">{alert.category}</span>
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">{alert.message}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {alert.projectId && (
                        <button
                          type="button"
                          onClick={() => navigate('project-detail', alert.projectId!)}
                          className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Mở dự án
                        </button>
                      )}
                      {!isRead && (
                        <button
                          type="button"
                          onClick={() => markAlertRead(alert.id)}
                          className="text-xs font-semibold text-blue-600 hover:underline"
                        >
                          Đã xem
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Tool 2: Server Security Alerts (Owner/Admin) */}
      {activeTool === 'security' && isPrivileged && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="border-b border-slate-200 pb-4">
            <h2 className="text-base font-bold text-slate-900">
              Cảnh báo bảo mật hệ thống ({securityAlerts.length})
            </h2>
            <p className="text-xs text-slate-500">
              Phát hiện đăng nhập sai liên tiếp, khóa tài khoản, xóa hàng loạt, đặt lại 2FA hoặc thay đổi quyền nhạy cảm.
            </p>
          </div>
          <div className="mt-4 divide-y divide-slate-100">
            {securityAlerts.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                Chưa có cảnh báo bảo mật nào.
              </p>
            ) : (
              securityAlerts.map((sa) => (
                <div
                  key={sa.id}
                  className={`flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between ${
                    sa.read ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <ShieldAlert
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        sa.severity === 'critical'
                          ? 'text-red-600'
                          : sa.severity === 'warning'
                            ? 'text-amber-600'
                            : 'text-blue-600'
                      }`}
                    />
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        {sa.title} · <span className="font-normal text-slate-500">{sa.category}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">{sa.message}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                        {formatVietnamTime(sa.createdAt)}
                        {sa.ip ? ` · IP ${sa.ip}` : ''}
                      </p>
                    </div>
                  </div>
                  {!sa.read && (
                    <button
                      type="button"
                      onClick={() => void markSecurityAlertRead(sa.id)}
                      className="text-xs font-semibold text-blue-600 hover:underline shrink-0"
                    >
                      Đánh dấu đã xem
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tool 3: Audit Logs */}
      {activeTool === 'logs' && (
        serverMode ? (
          <AuditLogView />
        ) : (
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <History className="h-4 w-4 text-slate-500" />
              <h2 className="text-base font-bold text-slate-900">
                Nhật ký hoạt động cục bộ ({db.activityLogs.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Thời gian</th>
                    <th className="px-3 py-2.5 font-semibold">Người thực hiện</th>
                    <th className="px-3 py-2.5 font-semibold">Hành động</th>
                    <th className="px-3 py-2.5 font-semibold">Đối tượng</th>
                    <th className="px-3 py-2.5 font-semibold">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {db.activityLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                        {log.timestamp}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="font-semibold text-slate-900">{log.userName}</span> ·{' '}
                        <span className="text-slate-500">{log.userRole}</span>
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-blue-700">{log.action}</td>
                      <td className="px-3 py-2.5 font-medium text-slate-800">
                        {log.entityType}: {log.entityName}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
    </div>
  );
};
