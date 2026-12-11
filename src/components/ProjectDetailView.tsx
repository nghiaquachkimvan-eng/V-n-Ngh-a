import React, { useMemo, useState } from 'react';
import { ArrowLeft, CalendarRange, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  calculateBudgetMetrics,
  calculateDurationDays,
  formatDateVN,
  formatVND,
  isTaskOverdue,
} from '../utils/scheduling';
import { PriorityText, StatusText } from './StatusText';

type DetailTool = 'phases' | 'milestones' | 'cost';

export const ProjectDetailView: React.FC = () => {
  const {
    db,
    selectedProjectId,
    projectMetricsList,
    reportDate,
    navigate,
    addPhase,
    updateTaskProgress,
    canManageProject,
    canEditTask,
  } = useApp();

  const [newPhaseName, setNewPhaseName] = useState('');
  const [activeTool, setActiveTool] = useState<DetailTool>('phases');

  const projectId = selectedProjectId ?? db?.projects[0]?.id ?? null;
  const metric = projectMetricsList.find((m) => m.project.id === projectId);

  const phases = useMemo(
    () =>
      (db?.phases ?? [])
        .filter((ph) => ph.projectId === projectId)
        .sort((a, b) => a.order - b.order),
    [db, projectId]
  );

  const tasks = useMemo(
    () => (db?.tasks ?? []).filter((t) => t.projectId === projectId),
    [db, projectId]
  );

  const milestones = useMemo(
    () => (db?.milestones ?? []).filter((m) => m.projectId === projectId),
    [db, projectId]
  );

  if (!db || !metric) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Chưa chọn dự án để hiển thị chi tiết.</p>
        <button
          type="button"
          onClick={() => navigate('projects')}
          className="mt-4 rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
        >
          Quay lại danh sách dự án
        </button>
      </div>
    );
  }

  const p = metric.project;
  const empMap = new Map(db.employees.map((e) => [e.id, e]));
  const deptMap = new Map(db.departments.map((d) => [d.id, d]));
  const alloc = db.budgets.find((b) => b.projectId === p.id);
  const budgetMetrics = calculateBudgetMetrics(p, alloc, db.expenses);
  const canManage = canManageProject(p.id);

  const handleAddPhase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPhaseName.trim()) return;
    addPhase(p.id, newPhaseName);
    setNewPhaseName('');
  };

  return (
    <div className="space-y-6">
      {/* Header & Navigation */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <button
              type="button"
              onClick={() => navigate('multiproject')}
              className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Tiến độ Đa dự án</span>
            </button>
            <span aria-hidden="true">/</span>
            <span className="font-mono font-semibold text-slate-700">{p.code}</span>
            <span aria-hidden="true">·</span>
            <span>{deptMap.get(p.departmentId)?.name ?? '—'}</span>
          </div>
          <h2 className="mt-1.5 text-xl font-bold text-slate-900">{p.name}</h2>
          <p className="mt-1 text-sm text-slate-600">{p.description}</p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => navigate('gantt')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <CalendarRange className="h-4 w-4" />
            <span>Mở Gantt</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('tasks')}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <span>Quản lý công việc</span>
          </button>
        </div>
      </div>

      {/* Project KPI strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Tiến độ thực tế</p>
          <p className="mt-1 font-mono text-2xl font-bold text-blue-700 tabular-nums">
            {metric.actualProgress}%
          </p>
          <p className="mt-1 text-xs text-slate-500">Kế hoạch: {metric.plannedProgress}%</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Chênh lệch tiến độ</p>
          <p
            className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
              metric.scheduleVariance < -5 ? 'text-red-600' : 'text-emerald-700'
            }`}
          >
            {metric.scheduleVariance > 0 ? `+${metric.scheduleVariance}%` : `${metric.scheduleVariance}%`}
          </p>
          <div className="mt-1">
            <StatusText status={p.status} delayed={metric.isDelayed} />
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Công việc hoàn thành</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {metric.completedTasks}/{metric.totalTasks}
          </p>
          <p className="mt-1 text-xs text-slate-500">Tỷ lệ: {metric.completionRate}%</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Thời gian kế hoạch</p>
          <p className="mt-1 font-mono text-sm font-bold text-slate-900">
            {formatDateVN(p.startDate)}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-500">
            → {formatDateVN(p.endDate)} ({metric.durationDays} ngày)
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Ngân sách dự kiến</p>
          <p className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums">
            {formatVND(budgetMetrics.plannedBudget)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Đã dùng: {budgetMetrics.utilizationPct}%
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Chênh lệch ngân sách</p>
          <p
            className={`mt-1 font-mono text-sm font-bold tabular-nums ${
              budgetMetrics.variance < 0 ? 'text-red-600' : 'text-emerald-700'
            }`}
          >
            {formatVND(budgetMetrics.variance)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Thực tế: {formatVND(budgetMetrics.totalActual)}
          </p>
        </div>
      </div>

      {/* Tool Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1" role="tablist" aria-label="Công cụ chi tiết dự án">
          <button
            type="button"
            role="tab"
            aria-selected={activeTool === 'phases'}
            onClick={() => setActiveTool('phases')}
            className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTool === 'phases' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Giai đoạn & Công việc ({phases.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTool === 'milestones'}
            onClick={() => setActiveTool('milestones')}
            className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTool === 'milestones' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Mốc tiến độ ({milestones.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTool === 'cost'}
            onClick={() => setActiveTool('cost')}
            className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTool === 'cost' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Phân tích chi phí thực tế
          </button>
        </div>
      </div>

      {/* Tool 1: Phases and Tasks Hierarchy */}
      {activeTool === 'phases' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Cấu trúc Giai đoạn & Công việc ({phases.length} giai đoạn · {tasks.length} công việc)
              </h3>
              <p className="text-xs text-slate-500">
                Cập nhật % hoàn thành trực tiếp để đồng bộ tiến độ dự án và Dashboard
              </p>
            </div>
            {canManage && (
              <form onSubmit={handleAddPhase} className="flex items-center gap-2">
                <input
                  type="text"
                  value={newPhaseName}
                  onChange={(e) => setNewPhaseName(e.target.value)}
                  placeholder="Tên giai đoạn mới..."
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm giai đoạn</span>
                </button>
              </form>
            )}
          </div>

          <div className="space-y-4">
            {phases.map((phase) => {
              const phaseTasks = tasks.filter((t) => t.phaseId === phase.id);
              return (
                <div key={phase.id} className="rounded-md border border-slate-200">
                  <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-blue-700">{phase.code}</span>
                      <span className="text-sm font-semibold text-slate-900">{phase.name}</span>
                    </div>
                    <span className="text-xs text-slate-500">{phaseTasks.length} công việc</span>
                  </div>

                  {phaseTasks.length === 0 ? (
                    <p className="px-4 py-3 text-xs text-slate-500">Chưa có công việc trong giai đoạn này.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-100 text-slate-500">
                            <th className="px-4 py-2 font-semibold">Mã CV</th>
                            <th className="px-4 py-2 font-semibold">Tên công việc</th>
                            <th className="px-4 py-2 font-semibold">Thực hiện</th>
                            <th className="px-4 py-2 font-semibold">Thời gian KH</th>
                            <th className="px-4 py-2 text-right font-semibold">Thời lượng</th>
                            <th className="px-4 py-2 font-semibold">Ưu tiên</th>
                            <th className="px-4 py-2 font-semibold">Hoàn thành</th>
                            <th className="px-4 py-2 font-semibold">Trạng thái</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {phaseTasks.map((t) => {
                            const overdue = isTaskOverdue(t, reportDate);
                            const editable = canEditTask(t);
                            return (
                              <tr key={t.id} className="hover:bg-slate-50">
                                <td className="px-4 py-2.5 font-mono font-semibold text-slate-700">
                                  {t.code}
                                </td>
                                <td className="px-4 py-2.5 font-medium text-slate-900">{t.name}</td>
                                <td className="px-4 py-2.5 text-slate-700">
                                  {empMap.get(t.assigneeId)?.fullName ?? 'Chưa phân công'}
                                </td>
                                <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                                  {formatDateVN(t.plannedStart)} → {formatDateVN(t.plannedEnd)}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                                  {calculateDurationDays(t.plannedStart, t.plannedEnd)} ngày
                                </td>
                                <td className="px-4 py-2.5">
                                  <PriorityText priority={t.priority} />
                                </td>
                                <td className="px-4 py-2.5 min-w-[140px]">
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="range"
                                      min={0}
                                      max={100}
                                      step={5}
                                      disabled={!editable}
                                      value={t.progress}
                                      aria-label={`Cập nhật phần trăm ${t.name}`}
                                      onChange={(e) => updateTaskProgress(t.id, Number(e.target.value))}
                                      className="w-20 accent-blue-600"
                                    />
                                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                                      {t.progress}%
                                    </span>
                                  </div>
                                </td>
                                <td className="px-4 py-2.5">
                                  <StatusText status={overdue ? 'Quá hạn' : t.status} />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tool 2: Milestones */}
      {activeTool === 'milestones' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-sm font-bold text-slate-900">
            Mốc tiến độ dự án ({milestones.length})
          </h3>
          {milestones.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">Chưa có mốc tiến độ nào cho dự án này.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {milestones.map((ms) => (
                <div key={ms.id} className="flex items-center justify-between py-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">
                      <span className="font-mono text-slate-500">{ms.code}</span> · {ms.name}
                    </p>
                    <p className="mt-0.5 text-slate-500">
                      Thời hạn: {formatDateVN(ms.dueDate)} · Phụ trách:{' '}
                      {empMap.get(ms.ownerId)?.fullName ?? '—'}
                    </p>
                  </div>
                  <StatusText status={ms.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tool 3: Cost Breakdown */}
      {activeTool === 'cost' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="mb-4 text-sm font-bold text-slate-900">Phân tích chi phí thực tế theo hạng mục</h3>
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="text-slate-600">Chi phí nhân công</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatVND(budgetMetrics.laborActual)}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="text-slate-600">Chi phí thiết bị</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatVND(budgetMetrics.equipmentActual)}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="text-slate-600">Chi phí vật tư</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatVND(budgetMetrics.materialActual)}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="text-slate-600">Chi phí phát sinh</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatVND(budgetMetrics.incidentalActual)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1 font-semibold">
              <span className="text-slate-900">Tổng chi phí thực tế</span>
              <span className="font-mono text-sm text-blue-700 tabular-nums">
                {formatVND(budgetMetrics.totalActual)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
