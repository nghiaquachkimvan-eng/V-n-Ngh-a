import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FolderKanban,
  PauseCircle,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import {
  calculateCompletionRate,
  calculateEmployeeWorkload,
  formatCompactVND,
  formatVND,
  isTaskOverdue,
} from '../utils/scheduling';
import { StatusText } from './StatusText';

type DashboardTool =
  | 'progress'
  | 'planned-vs-actual'
  | 'completion'
  | 'task-status'
  | 'resources'
  | 'watchlist';

const DASHBOARD_TOOLS: Array<{ id: DashboardTool; label: string }> = [
  { id: 'progress', label: 'Tiến độ dự án' },
  { id: 'planned-vs-actual', label: 'Kế hoạch & Thực tế' },
  { id: 'completion', label: 'Tỷ lệ hoàn thành' },
  { id: 'task-status', label: 'Trạng thái công việc' },
  { id: 'resources', label: 'Phân bổ nguồn lực' },
  { id: 'watchlist', label: 'Bảng theo dõi dự án' },
];

export const DashboardView: React.FC = () => {
  const { db, projectMetricsList, reportDate, navigate } = useApp();
  const [activeTool, setActiveTool] = React.useState<DashboardTool>('progress');

  const stats = useMemo(() => {
    if (!db) {
      return {
        totalProjects: 0,
        inProgressProjects: 0,
        completedProjects: 0,
        pausedProjects: 0,
        delayedProjects: 0,
        totalTasks: 0,
        completedTasks: 0,
        inProgressTasks: 0,
        overdueTasks: 0,
        totalBudget: 0,
        totalActualCost: 0,
        taskCompletionRate: 0,
      };
    }

    const totalProjects = db.projects.length;
    const inProgressProjects = db.projects.filter((p) => p.status === 'Đang thực hiện').length;
    const completedProjects = db.projects.filter((p) => p.status === 'Hoàn thành').length;
    const pausedProjects = db.projects.filter((p) => p.status === 'Tạm dừng').length;
    const delayedProjects = projectMetricsList.filter((m) => m.isDelayed).length;

    const totalTasks = db.tasks.length;
    const completedTasks = db.tasks.filter(
      (t) => t.status === 'Hoàn thành' || t.progress >= 100
    ).length;
    const overdueTasks = db.tasks.filter((t) => isTaskOverdue(t, reportDate)).length;
    const inProgressTasks = db.tasks.filter(
      (t) => t.status === 'Đang thực hiện' && !isTaskOverdue(t, reportDate)
    ).length;

    const totalBudget = projectMetricsList.reduce((s, m) => s + m.plannedBudget, 0);
    const totalActualCost = projectMetricsList.reduce((s, m) => s + m.actualCost, 0);

    return {
      totalProjects,
      inProgressProjects,
      completedProjects,
      pausedProjects,
      delayedProjects,
      totalTasks,
      completedTasks,
      inProgressTasks,
      overdueTasks,
      totalBudget,
      totalActualCost,
      taskCompletionRate: calculateCompletionRate(db.tasks),
    };
  }, [db, projectMetricsList, reportDate]);

  // 1. Project progress chart data & 3. Planned vs Actual data
  const projectChartData = useMemo(() => {
    return projectMetricsList.map((m) => ({
      code: m.project.code,
      name: m.project.name.length > 22 ? `${m.project.name.slice(0, 22)}…` : m.project.name,
      thucTe: m.actualProgress,
      keHoach: m.plannedProgress,
      tyLeHoanThanhCV: m.completionRate,
    }));
  }, [projectMetricsList]);

  // 2. Overall completion donut
  const completionDonutData = useMemo(() => {
    const remaining = Math.max(0, stats.totalTasks - stats.completedTasks);
    return [
      { name: 'Đã hoàn thành', value: stats.completedTasks, color: '#16A34A' },
      { name: 'Còn lại', value: remaining, color: '#CBD5E1' },
    ];
  }, [stats]);

  // 4. Resource allocation bar chart
  const resourceChartData = useMemo(() => {
    if (!db) return [];
    return db.employees.map((emp) => {
      const w = calculateEmployeeWorkload(emp, db.tasks, reportDate);
      return {
        name: emp.fullName.split(' ').slice(-2).join(' '),
        congViec: w.activeTasksCount,
        suDungPct: w.utilizationPct,
      };
    });
  }, [db, reportDate]);

  // 5. Task status pie chart
  const taskStatusData = useMemo(() => {
    if (!db) return [];
    const overdue = db.tasks.filter((t) => isTaskOverdue(t, reportDate)).length;
    const completed = db.tasks.filter(
      (t) => t.status === 'Hoàn thành' || t.progress >= 100
    ).length;
    const inProgress = db.tasks.filter(
      (t) => t.status === 'Đang thực hiện' && !isTaskOverdue(t, reportDate)
    ).length;
    const notStarted = db.tasks.filter(
      (t) => t.status === 'Chưa bắt đầu' && !isTaskOverdue(t, reportDate)
    ).length;
    const paused = db.tasks.filter((t) => t.status === 'Tạm dừng').length;

    return [
      { name: 'Hoàn thành', value: completed, color: '#16A34A' },
      { name: 'Đang thực hiện', value: inProgress, color: '#2563EB' },
      { name: 'Chưa bắt đầu', value: notStarted, color: '#64748B' },
      { name: 'Quá hạn', value: overdue, color: '#DC2626' },
      { name: 'Tạm dừng', value: paused, color: '#D97706' },
    ].filter((d) => d.value > 0);
  }, [db, reportDate]);

  if (!db) return null;

  return (
    <div className="space-y-6">
      {/* Row 1: Project KPI Cards */}
      <section aria-label="Chỉ số tổng quan dự án">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Tổng số dự án</span>
              <FolderKanban className="h-4 w-4 text-slate-400" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums" data-testid="kpi-total-projects">
              {stats.totalProjects}
            </p>
            <p className="mt-1 text-xs text-slate-500">Toàn danh mục doanh nghiệp</p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Đang thực hiện</span>
              <Clock className="h-4 w-4 text-blue-600" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-blue-700 tabular-nums">
              {stats.inProgressProjects}
            </p>
            <p className="mt-1 text-xs text-slate-500">Dự án đang triển khai</p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Hoàn thành</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
              {stats.completedProjects}
            </p>
            <p className="mt-1 text-xs text-slate-500">Đã nghiệm thu 100%</p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Tạm dừng</span>
              <PauseCircle className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-amber-600 tabular-nums">
              {stats.pausedProjects}
            </p>
            <p className="mt-1 text-xs text-slate-500">Chờ phê duyệt / tạm ngưng</p>
          </div>

          <div className="col-span-2 rounded-lg border border-red-200 bg-red-50/40 p-4 sm:col-span-1">
            <div className="flex items-center justify-between text-xs font-medium text-red-700">
              <span>Chậm tiến độ</span>
              <AlertTriangle className="h-4 w-4 text-red-600" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-red-600 tabular-nums">
              {stats.delayedProjects}
            </p>
            <p className="mt-1 text-xs text-red-600">Cần điều phối ngay</p>
          </div>
        </div>
      </section>

      {/* Row 2: Task & Financial KPIs */}
      <section aria-label="Chỉ số công việc và ngân sách">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Tổng công việc</p>
            <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums" data-testid="kpi-total-tasks">
              {stats.totalTasks}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">CV Hoàn thành</p>
            <p className="mt-1.5 font-mono text-xl font-bold text-emerald-700 tabular-nums" data-testid="kpi-completed-tasks">
              {stats.completedTasks}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">CV Đang thực hiện</p>
            <p className="mt-1.5 font-mono text-xl font-bold text-blue-700 tabular-nums">
              {stats.inProgressTasks}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">CV Quá hạn</p>
            <p className="mt-1.5 font-mono text-xl font-bold text-red-600 tabular-nums">
              {stats.overdueTasks}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">Tổng ngân sách</p>
              <Wallet className="h-3.5 w-3.5 text-slate-400" />
            </div>
            <p className="mt-1.5 font-mono text-lg font-bold text-slate-900 tabular-nums" title={formatVND(stats.totalBudget)}>
              {formatCompactVND(stats.totalBudget)}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Chi phí thực tế</p>
            <p
              className={`mt-1.5 font-mono text-lg font-bold tabular-nums ${
                stats.totalActualCost > stats.totalBudget ? 'text-red-600' : 'text-slate-900'
              }`}
              title={formatVND(stats.totalActualCost)}
            >
              {formatCompactVND(stats.totalActualCost)}
            </p>
          </div>
        </div>
      </section>

      {/* Tool Switcher Bar: 1 màn hình = 1 công cụ */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1" role="tablist" aria-label="Công cụ phân tích tổng quan">
          {DASHBOARD_TOOLS.map((tool) => (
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
        <span className="font-mono text-xs text-slate-500">Ngày đánh giá: {reportDate}</span>
      </div>

      {/* Single Active Tool Surface */}
      {activeTool === 'progress' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Biểu đồ tiến độ các dự án (%)</h2>
              <p className="text-xs text-slate-500">Tính theo trọng số công việc và mức hoàn thành</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('multiproject')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
            >
              <span>Mở điều phối đa dự án</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={projectChartData} layout="vertical" margin={{ top: 4, right: 24, left: 10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="code" width={64} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => `${val ?? 0}%`} />
                <Bar dataKey="thucTe" name="Tiến độ thực tế (%)" fill="#2563EB" radius={[0, 4, 4, 0]} barSize={24} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {activeTool === 'planned-vs-actual' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-bold text-slate-900">So sánh Kế hoạch và Thực tế (%)</h2>
          <p className="mb-4 text-xs text-slate-500">
            Đối chiếu tiến độ kế hoạch tại ngày báo cáo với tiến độ thực tế từng dự án
          </p>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={projectChartData} margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => `${val ?? 0}%`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="keHoach" name="Kế hoạch (%)" fill="#0F172A" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="thucTe" name="Thực tế (%)" fill="#2563EB" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {activeTool === 'completion' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Tỷ lệ hoàn thành chung</h2>
              <p className="text-xs text-slate-500">
                {stats.completedTasks}/{stats.totalTasks} công việc đã hoàn thành trên toàn hệ thống
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('tasks')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
            >
              <span>Xem danh sách công việc</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="relative h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={completionDonutData}
                  dataKey="value"
                  innerRadius={74}
                  outerRadius={106}
                  paddingAngle={2}
                  startAngle={90}
                  endAngle={-270}
                  isAnimationActive={false}
                >
                  {completionDonutData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-6">
              <span className="font-mono text-3xl font-bold text-slate-900 tabular-nums">
                {stats.taskCompletionRate}%
              </span>
              <span className="text-xs text-slate-500">Hoàn thành</span>
            </div>
          </div>
        </div>
      )}

      {activeTool === 'task-status' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Trạng thái công việc</h2>
              <p className="text-xs text-slate-500">Phân bổ số lượng công việc theo thời điểm {reportDate}</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('tasks')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
            >
              <span>Quản lý công việc</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="h-80 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={taskStatusData} dataKey="value" nameKey="name" cx="50%" cy="46%" outerRadius={96} label isAnimationActive={false}>
                  {taskStatusData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {activeTool === 'resources' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Phân bổ nguồn lực nhân sự (%)</h2>
              <p className="text-xs text-slate-500">Tỷ lệ sử dụng công suất và cảnh báo quá tải (&gt;100%)</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('resources')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
            >
              <span>Chi tiết nguồn lực</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={resourceChartData} margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => `${val ?? 0}%`} />
                <Bar dataKey="suDungPct" name="Tỷ lệ sử dụng (%)" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                  {resourceChartData.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.suDungPct > 100 ? '#DC2626' : entry.suDungPct >= 80 ? '#D97706' : '#16A34A'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {activeTool === 'watchlist' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Bảng theo dõi tiến độ các dự án</h2>
              <button
                type="button"
                onClick={() => navigate('projects')}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                Quản lý dự án
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-semibold">Mã</th>
                    <th className="py-2 pr-3 font-semibold">Tên dự án</th>
                    <th className="py-2 pr-3 text-right font-semibold">Kế hoạch</th>
                    <th className="py-2 pr-3 text-right font-semibold">Thực tế</th>
                    <th className="py-2 pr-3 text-right font-semibold">Chênh lệch</th>
                    <th className="py-2 font-semibold">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {projectMetricsList.map((m) => (
                    <tr
                      key={m.project.id}
                      className="cursor-pointer hover:bg-slate-50"
                      onClick={() => navigate('project-detail', m.project.id)}
                    >
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-700">
                        {m.project.code}
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">{m.project.name}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-600">
                        {m.plannedProgress}%
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {m.actualProgress}%
                      </td>
                      <td
                        className={`py-2.5 pr-3 text-right font-mono font-semibold tabular-nums ${
                          m.scheduleVariance < -5
                            ? 'text-red-600'
                            : m.scheduleVariance >= 0
                            ? 'text-emerald-700'
                            : 'text-amber-600'
                        }`}
                      >
                        {m.scheduleVariance > 0 ? `+${m.scheduleVariance}%` : `${m.scheduleVariance}%`}
                      </td>
                      <td className="py-2.5">
                        <StatusText status={m.project.status} delayed={m.isDelayed} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
        </div>
      )}
    </div>
  );
};
