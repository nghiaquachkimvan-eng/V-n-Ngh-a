import React, { useMemo } from 'react';
import { AlertTriangle, CalendarClock, Layers, Users } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import {
  calculateCalendarSpanDays,
  calculateEmployeeWorkload,
  detectScheduleConflicts,
  formatDateVN,
  parseISODate,
} from '../utils/scheduling';
import { PriorityText, StatusText } from './StatusText';

type MultiProjectTool = 'table' | 'gantt' | 'performance' | 'conflicts' | 'shared-resources';

const MULTI_TOOLS: Array<{ id: MultiProjectTool; label: string }> = [
  { id: 'table', label: 'Bảng tổng hợp dự án' },
  { id: 'gantt', label: 'Gantt tổng hợp danh mục' },
  { id: 'performance', label: 'So sánh hiệu suất' },
  { id: 'conflicts', label: 'Phát hiện xung đột' },
  { id: 'shared-resources', label: 'Nguồn lực dùng chung' },
];

export const MultiProjectView: React.FC = () => {
  const { db, projectMetricsList, reportDate, navigate } = useApp();
  const [activeTool, setActiveTool] = React.useState<MultiProjectTool>('table');

  const conflicts = useMemo(() => {
    if (!db) return [];
    return detectScheduleConflicts(db.projects, db.tasks, db.employees, reportDate);
  }, [db, reportDate]);

  const sharedResourceUsers = useMemo(() => {
    if (!db) return [];
    return db.employees
      .map((emp) => calculateEmployeeWorkload(emp, db.tasks, reportDate))
      .filter((w) => w.projectIds.length > 1);
  }, [db, reportDate]);

  const dueSoonProjects = useMemo(() => {
    const repMs = parseISODate(reportDate).getTime();
    return projectMetricsList.filter((m) => {
      if (m.project.status === 'Hoàn thành') return false;
      const endMs = parseISODate(m.project.endDate).getTime();
      const daysLeft = Math.round((endMs - repMs) / (24 * 60 * 60 * 1000));
      return daysLeft >= 0 && daysLeft <= 20;
    });
  }, [projectMetricsList, reportDate]);

  const delayedProjects = useMemo(
    () => projectMetricsList.filter((m) => m.isDelayed),
    [projectMetricsList]
  );

  const comparisonData = useMemo(
    () =>
      projectMetricsList.map((m) => ({
        code: m.project.code,
        keHoach: m.plannedProgress,
        thucTe: m.actualProgress,
        hoanThanhCV: m.completionRate,
      })),
    [projectMetricsList]
  );

  // Portfolio Gantt range
  const { minDate, totalSpan } = useMemo(() => {
    if (!db || db.projects.length === 0) return { minDate: reportDate, totalSpan: 60 };
    const dates = db.projects.flatMap((p) => [p.startDate, p.endDate]).sort();
    const minD = dates[0];
    const maxD = dates[dates.length - 1];
    return {
      minDate: minD,
      totalSpan: Math.max(30, calculateCalendarSpanDays(minD, maxD)),
    };
  }, [db, reportDate]);

  if (!db) return null;

  const empMap = new Map(db.employees.map((e) => [e.id, e]));
  const projMap = new Map(db.projects.map((p) => [p.id, p]));

  return (
    <div className="space-y-6">
      {/* Portfolio Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Tổng dự án điều phối</span>
            <Layers className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {projectMetricsList.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Nhấn vào dự án để mở trang quản lý chi tiết
          </p>
        </div>

        <div className="rounded-lg border border-red-200 bg-red-50/40 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-red-700">
            <span>Dự án chậm tiến độ</span>
            <AlertTriangle className="h-4 w-4 text-red-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-red-600 tabular-nums">
            {delayedProjects.length}
          </p>
          <p className="mt-1 text-xs text-red-600">Chậm hơn kế hoạch hoặc quá hạn</p>
        </div>

        <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-amber-700">
            <span>Dự án sắp đến hạn</span>
            <CalendarClock className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {dueSoonProjects.length}
          </p>
          <p className="mt-1 text-xs text-amber-700">Hạn kết thúc trong 20 ngày tới</p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Xung đột lịch trình</span>
            <Users className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {conflicts.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {sharedResourceUsers.length} nhân sự dùng chung nhiều dự án
          </p>
        </div>
      </div>

      {/* Tool Switcher Bar: 1 màn hình = 1 công cụ */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1" role="tablist" aria-label="Công cụ điều phối đa dự án">
          {MULTI_TOOLS.map((tool) => (
            <button
              key={tool.id}
              type="button"
              role="tab"
              aria-selected={activeTool === tool.id}
              onClick={() => setActiveTool(tool.id)}
              className={`rounded px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                activeTool === tool.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tool.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tool 1: Master Portfolio Table */}
      {activeTool === 'table' && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-bold text-slate-900">
              Bảng tổng hợp tiến độ đa dự án (Nhấn vào dự án để xem chi tiết)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Mã dự án</th>
                  <th className="px-4 py-3 font-semibold">Tên dự án</th>
                  <th className="px-4 py-3 font-semibold">Người quản lý</th>
                  <th className="px-4 py-3 font-semibold">Ngày bắt đầu</th>
                  <th className="px-4 py-3 font-semibold">Ngày kết thúc</th>
                  <th className="px-4 py-3 font-semibold">Tiến độ</th>
                  <th className="px-4 py-3 font-semibold">Trạng thái</th>
                  <th className="px-4 py-3 font-semibold">Mức độ ưu tiên</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {projectMetricsList.map((m) => (
                  <tr
                    key={m.project.id}
                    onClick={() => navigate('project-detail', m.project.id)}
                    className="cursor-pointer hover:bg-blue-50/50"
                  >
                    <td className="px-4 py-3 font-mono font-semibold text-blue-700">
                      {m.project.code}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{m.project.name}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {empMap.get(m.project.managerId)?.fullName ?? '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      {formatDateVN(m.project.startDate)}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      {formatDateVN(m.project.endDate)}
                    </td>
                    <td className="px-4 py-3 min-w-[150px]">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full rounded-full ${
                              m.isDelayed
                                ? 'bg-red-600'
                                : m.actualProgress >= 100
                                ? 'bg-emerald-600'
                                : 'bg-blue-600'
                            }`}
                            style={{ width: `${Math.min(100, m.actualProgress)}%` }}
                          />
                        </div>
                        <span className="font-mono font-bold tabular-nums text-slate-900">
                          {m.actualProgress}%
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={m.project.status} delayed={m.isDelayed} />
                    </td>
                    <td className="px-4 py-3">
                      <PriorityText priority={m.project.priority} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tool 2: Multi-Project Gantt */}
      {activeTool === 'gantt' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Biểu đồ Gantt tổng hợp nhiều dự án</h3>
              <p className="text-xs text-slate-500">
                Trục thời gian từ {formatDateVN(minDate)} ({totalSpan} ngày lịch)
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('gantt')}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Mở Gantt chi tiết công việc
            </button>
          </div>
          <div className="space-y-3.5">
            {projectMetricsList.map((m) => {
              const startDiff =
                (parseISODate(m.project.startDate).getTime() - parseISODate(minDate).getTime()) /
                (24 * 60 * 60 * 1000);
              const span = calculateCalendarSpanDays(m.project.startDate, m.project.endDate);
              const leftPct = Math.max(0, (startDiff / totalSpan) * 100);
              const widthPct = Math.max(6, Math.min(100 - leftPct, (span / totalSpan) * 100));

              return (
                <div key={m.project.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => navigate('project-detail', m.project.id)}
                      className="font-semibold text-slate-900 hover:text-blue-600 hover:underline"
                    >
                      {m.project.code} · {m.project.name}
                    </button>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {formatDateVN(m.project.startDate)} → {formatDateVN(m.project.endDate)} ({m.actualProgress}%)
                    </span>
                  </div>
                  <div className="relative h-7 w-full overflow-hidden rounded bg-slate-100">
                    <div
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      className={`absolute top-1 bottom-1 overflow-hidden rounded ${
                        m.isDelayed
                          ? 'bg-red-100 border border-red-400'
                          : m.actualProgress >= 100
                          ? 'bg-emerald-100 border border-emerald-500'
                          : 'bg-blue-100 border border-blue-500'
                      }`}
                    >
                      <div
                        className={`h-full ${
                          m.isDelayed
                            ? 'bg-red-600'
                            : m.actualProgress >= 100
                            ? 'bg-emerald-600'
                            : 'bg-blue-600'
                        }`}
                        style={{ width: `${m.actualProgress}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tool 3: Comparison Chart */}
      {activeTool === 'performance' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-bold text-slate-900">So sánh hiệu suất các dự án (%)</h3>
          <p className="mb-4 text-xs text-slate-500">
            Tiến độ kế hoạch vs Tiến độ thực tế vs Tỷ lệ hoàn thành công việc
          </p>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => `${v ?? 0}%`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="keHoach" name="Kế hoạch" fill="#0F172A" isAnimationActive={false} />
                <Bar dataKey="thucTe" name="Thực tế" fill="#2563EB" isAnimationActive={false} />
                <Bar dataKey="hoanThanhCV" name="Hoàn thành CV" fill="#16A34A" isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Tool 4: Schedule Conflicts */}
      {activeTool === 'conflicts' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-sm font-bold text-slate-900">
            Phát hiện xung đột lịch trình ({conflicts.length})
          </h3>
          {conflicts.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              Không phát hiện xung đột lịch trình giữa các dự án.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {conflicts.map((c) => (
                <div key={c.id} className="py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-semibold ${
                        c.severity === 'critical' ? 'text-red-700' : 'text-amber-700'
                      }`}
                    >
                      {c.title}
                    </span>
                    <span className="shrink-0 text-[11px] text-slate-400">{c.type}</span>
                  </div>
                  <p className="mt-1 text-slate-600">{c.detail}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tool 5: Shared Resources */}
      {activeTool === 'shared-resources' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-sm font-bold text-slate-900">
            Dự án sử dụng chung nguồn lực nhân sự ({sharedResourceUsers.length})
          </h3>
          {sharedResourceUsers.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              Chưa có nhân sự tham gia đồng thời nhiều dự án.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {sharedResourceUsers.map((w) => (
                <div key={w.employee.id} className="flex items-center justify-between py-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {w.employee.fullName} ·{' '}
                      <span className="font-normal text-slate-500">{w.employee.position}</span>
                    </p>
                    <p className="mt-0.5 text-slate-600">
                      Tham gia:{' '}
                      {w.projectIds.map((pid) => projMap.get(pid)?.code ?? pid).join(', ')} ·{' '}
                      {w.activeTasksCount} việc đang làm
                    </p>
                  </div>
                  <div className="text-right">
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        w.isOverloaded ? 'text-red-600' : 'text-blue-700'
                      }`}
                    >
                      {w.utilizationPct}%
                    </span>
                    <p className="text-[11px] text-slate-500">
                      {w.hasScheduleConflict ? 'Trùng lịch' : 'Phối hợp ổn'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
