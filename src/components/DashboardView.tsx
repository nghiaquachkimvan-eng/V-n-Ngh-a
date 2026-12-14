import React, { useMemo, useState } from 'react';
import { ArrowRight, CalendarRange, FolderKanban } from 'lucide-react';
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
  formatDateVN,
  formatVND,
  isTaskOverdue,
} from '../utils/scheduling';
import { StatusText } from './StatusText';

type DashboardTab = 'overview' | 'planned-vs-actual' | 'resources' | 'watchlist';

const DASHBOARD_TABS: Array<{ id: DashboardTab; label: string }> = [
  { id: 'overview', label: 'Tổng hợp điều hành' },
  { id: 'planned-vs-actual', label: 'Kế hoạch & Thực tế' },
  { id: 'resources', label: 'Phân bổ nguồn lực' },
  { id: 'watchlist', label: 'Toàn bộ dự án' },
];

export const DashboardView: React.FC = () => {
  const { db, activeUser, projectMetricsList, reportDate, navigate } = useApp();
  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');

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
        budgetUtilPct: 0,
        avgProgress: 0,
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
    const budgetUtilPct =
      totalBudget > 0 ? Math.round((totalActualCost / totalBudget) * 1000) / 10 : 0;
    const avgProgress =
      projectMetricsList.length > 0
        ? Math.round(
            (projectMetricsList.reduce((s, m) => s + m.actualProgress, 0) /
              projectMetricsList.length) *
              10
          ) / 10
        : 0;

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
      budgetUtilPct,
      avgProgress,
      taskCompletionRate: calculateCompletionRate(db.tasks),
    };
  }, [db, projectMetricsList, reportDate]);

  const projectChartData = useMemo(
    () =>
      projectMetricsList.map((m) => ({
        code: m.project.code,
        name: m.project.name,
        thucTe: m.actualProgress,
        keHoach: m.plannedProgress,
      })),
    [projectMetricsList]
  );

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
      { name: 'Đang làm', value: inProgress, color: '#1D4ED8' },
      { name: 'Chưa bắt đầu', value: notStarted, color: '#94A3B8' },
      { name: 'Quá hạn', value: overdue, color: '#DC2626' },
      { name: 'Tạm dừng', value: paused, color: '#D97706' },
    ].filter((d) => d.value > 0);
  }, [db, reportDate]);

  const resourceChartData = useMemo(() => {
    if (!db) return [];
    return db.employees.map((emp) => {
      const w = calculateEmployeeWorkload(emp, db.tasks, reportDate);
      return {
        name: emp.fullName.split(' ').slice(-2).join(' '),
        fullName: emp.fullName,
        congViec: w.activeTasksCount,
        suDungPct: w.utilizationPct,
      };
    });
  }, [db, reportDate]);

  const spotlightProjects = useMemo(() => {
    return [...projectMetricsList]
      .sort((a, b) => {
        if (a.isDelayed !== b.isDelayed) return a.isDelayed ? -1 : 1;
        return a.scheduleVariance - b.scheduleVariance;
      })
      .slice(0, 6);
  }, [projectMetricsList]);

  if (!db) return null;

  return (
    <div className="space-y-6">
      {/* Context Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Xin chào{activeUser?.fullName ? `, ${activeUser.fullName}` : ''}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Ngày đánh giá <span className="font-mono text-slate-700">{formatDateVN(reportDate)}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{stats.totalProjects} dự án trong danh mục</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{stats.totalTasks} công việc</span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate('projects')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE2EC] bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <FolderKanban className="h-3.5 w-3.5 text-slate-500" />
            <span>Dự án</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('gantt')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE2EC] bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <CalendarRange className="h-3.5 w-3.5 text-slate-500" />
            <span>Biểu đồ Gantt</span>
          </button>
        </div>
      </div>

      {/* Unified Single-Elevation 4-Column KPI Strip */}
      <section aria-label="Chỉ số trọng tâm" className="surface-card overflow-hidden">
        <div className="grid grid-cols-2 divide-x divide-y divide-[#E2E6EE] lg:grid-cols-4 lg:divide-y-0">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Dự án đang triển khai</p>
            <div className="mt-2 flex items-baseline gap-2">
              <span
                className="font-display text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums"
                data-testid="kpi-total-projects"
              >
                {stats.inProgressProjects}
              </span>
              <span className="text-xs text-slate-400 tabular-nums">/ {stats.totalProjects} tổng</span>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              {stats.completedProjects} hoàn thành · {stats.pausedProjects} tạm dừng
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Tiến độ trung bình</p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-display text-3xl font-extrabold tracking-tight text-[#1D4ED8] tabular-nums">
                {stats.avgProgress}%
              </span>
              <span className="text-xs text-slate-400 tabular-nums">
                {stats.taskCompletionRate}% xong CV
              </span>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-[#1D4ED8]"
                style={{ width: `${Math.min(100, stats.avgProgress)}%` }}
              />
            </div>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Công việc quá hạn</p>
            <div className="mt-2 flex items-baseline gap-2">
              <span
                className={`font-display text-3xl font-extrabold tracking-tight tabular-nums ${
                  stats.overdueTasks > 0 ? 'text-red-600' : 'text-emerald-700'
                }`}
              >
                {stats.overdueTasks}
              </span>
              <span className="text-xs text-slate-400 tabular-nums" data-testid="kpi-completed-tasks">
                {stats.completedTasks}/{stats.totalTasks} đã xong
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-500" data-testid="kpi-total-tasks">
              {stats.delayedProjects > 0
                ? `${stats.delayedProjects} dự án chậm kế hoạch`
                : 'Không có dự án chậm tiến độ'}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Giải ngân ngân sách</p>
            <div className="mt-2 flex items-baseline gap-2">
              <span
                className={`font-display text-3xl font-extrabold tracking-tight tabular-nums ${
                  stats.totalActualCost > stats.totalBudget ? 'text-red-600' : 'text-slate-900'
                }`}
              >
                {stats.budgetUtilPct}%
              </span>
              <span
                className="font-mono text-xs text-slate-400 tabular-nums"
                title={formatVND(stats.totalActualCost)}
              >
                {formatCompactVND(stats.totalActualCost)}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-500" title={formatVND(stats.totalBudget)}>
              Tổng dự toán {formatCompactVND(stats.totalBudget)}
            </p>
          </div>
        </div>
      </section>

      {/* Clean Underline View Switcher */}
      <div className="flex items-center justify-between border-b border-[#E2E6EE]">
        <div
          className="flex items-center gap-6 overflow-x-auto"
          role="tablist"
          aria-label="Chế độ xem tổng quan"
        >
          {DASHBOARD_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`relative border-b-2 pb-3 text-[13px] font-semibold whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#1D4ED8] text-[#1D4ED8]'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 1: Executive Overview (Bento 2-Column + Watchlist Table) */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.45fr_1fr]">
            {/* Project Progress Bar Chart */}
            <div className="surface-card p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Tiến độ thực tế theo dự án
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Tính theo trọng số từng công việc
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('multiproject')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
                >
                  <span>Đa dự án</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="h-[270px] w-full">
                {projectChartData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-slate-400">
                    Chưa có dữ liệu dự án để hiển thị biểu đồ.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={projectChartData}
                      layout="vertical"
                      margin={{ top: 4, right: 20, left: 6, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#EDF0F5" horizontal={false} />
                      <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="code" width={58} tick={{ fontSize: 11, fill: '#334155', fontFamily: 'JetBrains Mono' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        formatter={(val) => [`${val ?? 0}%`, 'Tiến độ']}
                        contentStyle={{
                          borderRadius: 10,
                          borderColor: '#E2E6EE',
                          fontSize: 12,
                          boxShadow: '0 8px 24px -8px rgba(15,23,42,0.12)',
                        }}
                      />
                      <Bar
                        dataKey="thucTe"
                        name="Thực tế (%)"
                        fill="#1D4ED8"
                        radius={[0, 6, 6, 0]}
                        barSize={18}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Task Status Donut */}
            <div className="surface-card p-5">
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Phân bổ công việc
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {stats.completedTasks}/{stats.totalTasks} hoàn thành
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('tasks')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
                >
                  <span>Công việc</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="relative h-[220px] w-full">
                {taskStatusData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-slate-400">
                    Chưa có công việc nào.
                  </div>
                ) : (
                  <>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={taskStatusData}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={62}
                          outerRadius={88}
                          paddingAngle={2}
                          stroke="none"
                          isAnimationActive={false}
                        >
                          {taskStatusData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            borderRadius: 10,
                            borderColor: '#E2E6EE',
                            fontSize: 12,
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
                        {stats.taskCompletionRate}%
                      </span>
                      <span className="text-[11px] text-slate-500">Hoàn thành</span>
                    </div>
                  </>
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
                {taskStatusData.map((item) => (
                  <span key={item.name} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span
                      className="h-2 w-2 rounded-sm"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span>{item.name}</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {item.value}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Priority Watchlist Table */}
          <div className="surface-card overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-[#E2E6EE] px-5 py-3.5">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Dự án cần theo dõi
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Ưu tiên hiển thị các dự án chậm tiến độ hoặc lệch kế hoạch lớn nhất
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('projects')}
                className="text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
              >
                Xem tất cả
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E6EE] bg-slate-50/70 text-slate-500">
                    <th className="px-5 py-2.5 font-semibold">Mã</th>
                    <th className="px-4 py-2.5 font-semibold">Tên dự án</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Kế hoạch</th>
                    <th className="px-4 py-2.5 font-semibold">Thực tế</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Lệch</th>
                    <th className="px-5 py-2.5 font-semibold">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF1F6]">
                  {spotlightProjects.map((m) => (
                    <tr
                      key={m.project.id}
                      onClick={() => navigate('project-detail', m.project.id)}
                      className="cursor-pointer hover:bg-slate-50/80"
                    >
                      <td className="px-5 py-3 font-mono font-semibold text-slate-600 whitespace-nowrap">
                        {m.project.code}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-slate-900">{m.project.name}</span>
                        <span className="ml-2 text-slate-400">
                          {m.completedTasks}/{m.totalTasks} CV
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                        {m.plannedProgress}%
                      </td>
                      <td className="px-4 py-3 min-w-[130px]">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full ${
                                m.isDelayed
                                  ? 'bg-red-500'
                                  : m.actualProgress >= 100
                                  ? 'bg-emerald-600'
                                  : 'bg-[#1D4ED8]'
                              }`}
                              style={{ width: `${Math.min(100, m.actualProgress)}%` }}
                            />
                          </div>
                          <span className="w-9 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {m.actualProgress}%
                          </span>
                        </div>
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                          m.scheduleVariance < -5
                            ? 'text-red-600'
                            : m.scheduleVariance >= 0
                            ? 'text-emerald-700'
                            : 'text-amber-600'
                        }`}
                      >
                        {m.scheduleVariance > 0 ? `+${m.scheduleVariance}%` : `${m.scheduleVariance}%`}
                      </td>
                      <td className="px-5 py-3">
                        <StatusText status={m.project.status} delayed={m.isDelayed} />
                      </td>
                    </tr>
                  ))}
                  {spotlightProjects.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-400">
                        Chưa có dự án nào được tạo.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Planned vs Actual */}
      {activeTab === 'planned-vs-actual' && (
        <div className="surface-card p-6">
          <h3 className="font-display text-base font-bold text-slate-900">
            So sánh Kế hoạch và Thực tế (%)
          </h3>
          <p className="mt-1 mb-5 text-xs text-slate-500">
            Đối chiếu tiến độ kế hoạch tại ngày {formatDateVN(reportDate)} với tiến độ thực tế từng dự án
          </p>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={projectChartData} margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDF0F5" vertical={false} />
                <XAxis dataKey="code" tick={{ fontSize: 11, fill: '#334155', fontFamily: 'JetBrains Mono' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(val) => `${val ?? 0}%`}
                  contentStyle={{ borderRadius: 10, borderColor: '#E2E6EE', fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="keHoach" name="Kế hoạch (%)" fill="#0F172A" radius={[5, 5, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="thucTe" name="Thực tế (%)" fill="#1D4ED8" radius={[5, 5, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Tab 3: Resources */}
      {activeTab === 'resources' && (
        <div className="surface-card p-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Tỷ lệ sử dụng công suất nhân sự (%)
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Xanh: ổn định · Vàng: từ 80–100% · Đỏ: quá tải (&gt;100%)
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('resources')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
            >
              <span>Chi tiết nguồn lực</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={resourceChartData} margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDF0F5" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#334155' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(val) => `${val ?? 0}%`}
                  contentStyle={{ borderRadius: 10, borderColor: '#E2E6EE', fontSize: 12 }}
                />
                <Bar dataKey="suDungPct" name="Công suất (%)" radius={[5, 5, 0, 0]} isAnimationActive={false}>
                  {resourceChartData.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={
                        entry.suDungPct > 100
                          ? '#DC2626'
                          : entry.suDungPct >= 80
                          ? '#D97706'
                          : '#16A34A'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Tab 4: Full Project Watchlist */}
      {activeTab === 'watchlist' && (
        <div className="surface-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E6EE] px-5 py-3.5">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Toàn bộ dự án ({projectMetricsList.length})
            </h3>
            <button
              type="button"
              onClick={() => navigate('projects')}
              className="text-xs font-semibold text-[#1D4ED8] hover:underline"
            >
              Quản lý dự án
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E6EE] bg-slate-50/70 text-slate-500">
                  <th className="px-5 py-2.5 font-semibold">Mã</th>
                  <th className="px-4 py-2.5 font-semibold">Tên dự án</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Kế hoạch</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Thực tế</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Chênh lệch</th>
                  <th className="px-5 py-2.5 font-semibold">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1F6]">
                {projectMetricsList.map((m) => (
                  <tr
                    key={m.project.id}
                    className="cursor-pointer hover:bg-slate-50/80"
                    onClick={() => navigate('project-detail', m.project.id)}
                  >
                    <td className="px-5 py-3 font-mono font-semibold text-slate-600">
                      {m.project.code}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{m.project.name}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                      {m.plannedProgress}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {m.actualProgress}%
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                        m.scheduleVariance < -5
                          ? 'text-red-600'
                          : m.scheduleVariance >= 0
                          ? 'text-emerald-700'
                          : 'text-amber-600'
                      }`}
                    >
                      {m.scheduleVariance > 0 ? `+${m.scheduleVariance}%` : `${m.scheduleVariance}%`}
                    </td>
                    <td className="px-5 py-3">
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
