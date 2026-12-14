import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  Plus,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { PriorityLevel, Task, TaskStatus } from '../types/pm';
import { calculateDurationDays, formatDateVN, isTaskOverdue } from '../utils/scheduling';
import { PriorityText, StatusText } from './StatusText';

interface TaskFormState {
  id?: string;
  code?: string;
  name: string;
  projectId: string;
  phaseId: string;
  assigneeId: string;
  supervisorId: string;
  plannedStart: string;
  plannedEnd: string;
  actualStart: string;
  actualEnd: string;
  weight: number;
  predecessorIds: string[];
  priority: PriorityLevel;
  status: TaskStatus;
  progress: number;
  notes: string;
}

export const TasksView: React.FC = () => {
  const {
    db,
    reportDate,
    saveTask,
    duplicateTask,
    deleteTask,
    updateTaskProgress,
    saveSubtask,
    toggleSubtask,
    deleteSubtask,
    requestConfirm,
    canManageProject,
    canEditTask,
    isViewerOnly,
  } = useApp();

  const [projectFilter, setProjectFilter] = useState<string>('Tất cả');
  const [statusFilter, setStatusFilter] = useState<string>('Tất cả');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('Tất cả');
  const [search, setSearch] = useState('');
  const [expandedSubtasks, setExpandedSubtasks] = useState<Set<string>>(new Set());
  const [newSubtaskText, setNewSubtaskText] = useState<Record<string, string>>({});

  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState<TaskFormState>({
    name: '',
    projectId: '',
    phaseId: '',
    assigneeId: '',
    supervisorId: '',
    plannedStart: '2026-12-10',
    plannedEnd: '2026-12-20',
    actualStart: '',
    actualEnd: '',
    weight: 2,
    predecessorIds: [],
    priority: 'Trung bình',
    status: 'Chưa bắt đầu',
    progress: 0,
    notes: '',
  });

  const projMap = useMemo(() => new Map((db?.projects ?? []).map((p) => [p.id, p])), [db]);
  const phaseMap = useMemo(() => new Map((db?.phases ?? []).map((ph) => [ph.id, ph])), [db]);
  const empMap = useMemo(() => new Map((db?.employees ?? []).map((e) => [e.id, e])), [db]);
  const taskMap = useMemo(() => new Map((db?.tasks ?? []).map((t) => [t.id, t])), [db]);

  const filteredTasks = useMemo(() => {
    if (!db) return [];
    const q = search.trim().toLowerCase();
    return db.tasks.filter((t) => {
      if (projectFilter !== 'Tất cả' && t.projectId !== projectFilter) return false;
      if (assigneeFilter !== 'Tất cả' && t.assigneeId !== assigneeFilter) return false;
      const overdue = isTaskOverdue(t, reportDate);
      if (statusFilter === 'Quá hạn') {
        if (!overdue) return false;
      } else if (statusFilter !== 'Tất cả' && t.status !== statusFilter) {
        return false;
      }
      if (q) {
        const hit =
          t.code.toLowerCase().includes(q) ||
          t.name.toLowerCase().includes(q) ||
          (projMap.get(t.projectId)?.name.toLowerCase().includes(q) ?? false);
        if (!hit) return false;
      }
      return true;
    });
  }, [db, projectFilter, statusFilter, assigneeFilter, search, reportDate, projMap]);

  if (!db) return null;

  const canCreateAny = db.projects.some((p) => canManageProject(p.id));

  const openCreateModal = () => {
    const defaultProjId =
      projectFilter !== 'Tất cả'
        ? projectFilter
        : db.projects.find((p) => canManageProject(p.id))?.id ?? db.projects[0]?.id ?? '';
    const defaultPhases = db.phases.filter((ph) => ph.projectId === defaultProjId);
    setFormError('');
    setForm({
      name: '',
      projectId: defaultProjId,
      phaseId: defaultPhases[0]?.id ?? '',
      assigneeId: db.employees[0]?.id ?? '',
      supervisorId: db.employees[0]?.id ?? '',
      plannedStart: '2026-12-11',
      plannedEnd: '2026-12-22',
      actualStart: '',
      actualEnd: '',
      weight: 2,
      predecessorIds: [],
      priority: 'Trung bình',
      status: 'Chưa bắt đầu',
      progress: 0,
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (t: Task) => {
    setFormError('');
    setForm({
      id: t.id,
      code: t.code,
      name: t.name,
      projectId: t.projectId,
      phaseId: t.phaseId,
      assigneeId: t.assigneeId,
      supervisorId: t.supervisorId,
      plannedStart: t.plannedStart,
      plannedEnd: t.plannedEnd,
      actualStart: t.actualStart,
      actualEnd: t.actualEnd,
      weight: t.weight,
      predecessorIds: t.predecessorIds,
      priority: t.priority,
      status: t.status,
      progress: t.progress,
      notes: t.notes,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!form.name.trim()) {
      setFormError('Vui lòng nhập tên công việc.');
      return;
    }
    if (!form.projectId || !form.phaseId) {
      setFormError('Vui lòng chọn dự án và giai đoạn.');
      return;
    }
    if (!form.plannedStart || !form.plannedEnd || form.plannedEnd < form.plannedStart) {
      setFormError('Ngày kết thúc kế hoạch phải lớn hơn hoặc bằng ngày bắt đầu.');
      return;
    }
    const saved = saveTask({
      id: form.id,
      code: form.code,
      name: form.name,
      projectId: form.projectId,
      phaseId: form.phaseId,
      assigneeId: form.assigneeId,
      supervisorId: form.supervisorId,
      plannedStart: form.plannedStart,
      plannedEnd: form.plannedEnd,
      actualStart: form.actualStart,
      actualEnd: form.actualEnd,
      weight: Number(form.weight) || 1,
      predecessorIds: form.predecessorIds,
      priority: form.priority,
      status: form.status,
      progress: Number(form.progress) || 0,
      notes: form.notes,
    });
    if (saved) setModalOpen(false);
  };

  const toggleExpandSubtasks = (taskId: string) => {
    setExpandedSubtasks((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const handleAddSubtask = (task: Task) => {
    const title = (newSubtaskText[task.id] || '').trim();
    if (!title) return;
    saveSubtask({
      taskId: task.id,
      title,
      assigneeId: task.assigneeId,
      completed: false,
      dueDate: task.plannedEnd,
    });
    setNewSubtaskText((prev) => ({ ...prev, [task.id]: '' }));
  };

  const availablePhasesForForm = db.phases.filter((ph) => ph.projectId === form.projectId);
  const availablePredecessors = db.tasks.filter(
    (t) => t.projectId === form.projectId && t.id !== form.id
  );

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="surface-card flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Tìm kiếm công việc"
              placeholder="Tìm mã hoặc tên công việc..."
              className="w-full rounded-lg border border-[#DCE2EC] bg-slate-50/60 py-2 pr-3 pl-9 text-sm placeholder:text-slate-400 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            aria-label="Lọc theo dự án"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="rounded-lg border border-[#DCE2EC] bg-slate-50/60 px-3 py-2 text-sm text-slate-700 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
          >
            <option value="Tất cả">Tất cả dự án</option>
            {db.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo nhân viên"
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="rounded-lg border border-[#DCE2EC] bg-slate-50/60 px-3 py-2 text-sm text-slate-700 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
          >
            <option value="Tất cả">Tất cả nhân sự</option>
            {db.employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.fullName}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo trạng thái công việc"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-[#DCE2EC] bg-slate-50/60 px-3 py-2 text-sm text-slate-700 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
          >
            <option value="Tất cả">Tất cả trạng thái</option>
            <option value="Đang thực hiện">Đang thực hiện</option>
            <option value="Hoàn thành">Hoàn thành</option>
            <option value="Quá hạn">Quá hạn</option>
            <option value="Chưa bắt đầu">Chưa bắt đầu</option>
            <option value="Tạm dừng">Tạm dừng</option>
          </select>
        </div>

        {canCreateAny && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Tạo công việc mới</span>
          </button>
        )}
      </div>

      {/* Hierarchical Task Table */}
      <div className="surface-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E2E6EE] bg-slate-50/70 text-slate-500">
              <tr>
                <th className="px-3 py-3 font-semibold">Công việc con</th>
                <th className="px-3 py-3 font-semibold">Mã CV</th>
                <th className="px-3 py-3 font-semibold">Tên công việc · Dự án / Giai đoạn</th>
                <th className="px-3 py-3 font-semibold">Phụ trách</th>
                <th className="px-3 py-3 font-semibold">Lịch kế hoạch</th>
                <th className="px-3 py-3 font-semibold">Tiền nhiệm</th>
                <th className="px-3 py-3 font-semibold">Ưu tiên</th>
                <th className="px-3 py-3 font-semibold">Hoàn thành</th>
                <th className="px-3 py-3 font-semibold">Trạng thái</th>
                <th className="px-3 py-3 text-right font-semibold">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTasks.map((t) => {
                const proj = projMap.get(t.projectId);
                const phase = phaseMap.get(t.phaseId);
                const emp = empMap.get(t.assigneeId);
                const subs = db.subtasks.filter((s) => s.taskId === t.id);
                const isExpanded = expandedSubtasks.has(t.id);
                const overdue = isTaskOverdue(t, reportDate);
                const editable = canEditTask(t);
                const manageable = canManageProject(t.projectId);

                return (
                  <React.Fragment key={t.id}>
                    <tr className="hover:bg-slate-50/80">
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => toggleExpandSubtasks(t.id)}
                          aria-label={`Mở công việc con của ${t.name}`}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-slate-600 hover:bg-slate-200/70"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                          <span className="font-mono">{subs.length}</span>
                        </button>
                      </td>
                      <td className="px-3 py-3 font-mono font-semibold text-slate-700">
                        {t.code}
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-900">{t.name}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {proj?.code} · {proj?.name} / {phase?.name ?? '—'} · Trọng số: {t.weight}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        <p className="font-medium text-slate-900">
                          {emp?.fullName ?? <span className="text-amber-600">Chưa phân công</span>}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          GS: {empMap.get(t.supervisorId)?.fullName ?? '—'}
                        </p>
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-600 whitespace-nowrap">
                        <p>
                          {formatDateVN(t.plannedStart)} → {formatDateVN(t.plannedEnd)}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {calculateDurationDays(t.plannedStart, t.plannedEnd)} ngày
                        </p>
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-600">
                        {t.predecessorIds.length
                          ? t.predecessorIds.map((pid) => taskMap.get(pid)?.code ?? pid).join(', ')
                          : '—'}
                      </td>
                      <td className="px-3 py-3">
                        <PriorityText priority={t.priority} />
                      </td>
                      <td className="px-3 py-3 min-w-[140px]">
                        <div className="flex items-center gap-2">
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={5}
                            disabled={!editable}
                            value={t.progress}
                            aria-label={`Tiến độ công việc ${t.code}`}
                            onChange={(e) => updateTaskProgress(t.id, Number(e.target.value))}
                            className="w-20 accent-blue-600"
                          />
                          <span className="font-mono font-semibold tabular-nums text-slate-900">
                            {t.progress}%
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <StatusText status={overdue ? 'Quá hạn' : t.status} />
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {(editable || manageable) && (
                            <button
                              type="button"
                              onClick={() => openEditModal(t)}
                              aria-label={`Sửa công việc ${t.name}`}
                              className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {manageable && (
                            <>
                              <button
                                type="button"
                                onClick={() => duplicateTask(t.id)}
                                aria-label={`Sao chép công việc ${t.name}`}
                                className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  requestConfirm(
                                    'Xóa công việc',
                                    `Xác nhận xóa công việc "${t.code} - ${t.name}"?`,
                                    () => deleteTask(t.id)
                                  )
                                }
                                aria-label={`Xóa công việc ${t.name}`}
                                className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* Expanded Subtasks Row */}
                    {isExpanded && (
                      <tr className="bg-slate-50/70">
                        <td colSpan={10} className="px-8 py-3">
                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-slate-700">
                              Danh sách công việc con ({subs.length})
                            </p>
                            {subs.map((sub) => (
                              <div
                                key={sub.id}
                                className="flex items-center justify-between rounded border border-slate-200 bg-white px-3 py-2"
                              >
                                <button
                                  type="button"
                                  disabled={isViewerOnly}
                                  onClick={() => toggleSubtask(sub.id)}
                                  className="flex items-center gap-2 text-left text-xs text-slate-800"
                                >
                                  {sub.completed ? (
                                    <CheckSquare className="h-4 w-4 text-emerald-600" />
                                  ) : (
                                    <Square className="h-4 w-4 text-slate-400" />
                                  )}
                                  <span className={sub.completed ? 'line-through text-slate-400' : ''}>
                                    {sub.title}
                                  </span>
                                </button>
                                <div className="flex items-center gap-3">
                                  <span className="font-mono text-[11px] text-slate-500">
                                    Hạn: {formatDateVN(sub.dueDate)}
                                  </span>
                                  {!isViewerOnly && (
                                    <button
                                      type="button"
                                      onClick={() => deleteSubtask(sub.id)}
                                      aria-label={`Xóa công việc con ${sub.title}`}
                                      className="text-slate-400 hover:text-red-600"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}

                            {!isViewerOnly && (
                              <div className="flex items-center gap-2 pt-1">
                                <input
                                  type="text"
                                  value={newSubtaskText[t.id] || ''}
                                  onChange={(e) =>
                                    setNewSubtaskText((prev) => ({
                                      ...prev,
                                      [t.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Nhập tên công việc con mới..."
                                  className="flex-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleAddSubtask(t)}
                                  className="rounded bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                                >
                                  Thêm việc con
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create/Edit Task Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-modal-title"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 id="task-modal-title" className="text-lg font-bold text-slate-900">
                {form.id ? `Chỉnh sửa công việc ${form.code}` : 'Tạo công việc mới'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Đóng biểu mẫu công việc"
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="task-name" className="block text-xs font-semibold text-slate-700">
                  Tên công việc *
                </label>
                <input
                  id="task-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="task-proj" className="block text-xs font-semibold text-slate-700">
                    Dự án *
                  </label>
                  <select
                    id="task-proj"
                    value={form.projectId}
                    disabled={Boolean(form.id)}
                    onChange={(e) => {
                      const nextProj = e.target.value;
                      const nextPhases = db.phases.filter((ph) => ph.projectId === nextProj);
                      setForm({
                        ...form,
                        projectId: nextProj,
                        phaseId: nextPhases[0]?.id ?? '',
                        predecessorIds: [],
                      });
                    }}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {db.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} · {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="task-phase" className="block text-xs font-semibold text-slate-700">
                    Giai đoạn *
                  </label>
                  <select
                    id="task-phase"
                    value={form.phaseId}
                    onChange={(e) => setForm({ ...form, phaseId: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {availablePhasesForForm.map((ph) => (
                      <option key={ph.id} value={ph.id}>
                        {ph.code} · {ph.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="task-assignee" className="block text-xs font-semibold text-slate-700">
                    Người thực hiện
                  </label>
                  <select
                    id="task-assignee"
                    value={form.assigneeId}
                    onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">-- Chưa phân công --</option>
                    {db.employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.code} · {e.fullName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="task-supervisor" className="block text-xs font-semibold text-slate-700">
                    Người giám sát
                  </label>
                  <select
                    id="task-supervisor"
                    value={form.supervisorId}
                    onChange={(e) => setForm({ ...form, supervisorId: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {db.employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.code} · {e.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <label htmlFor="task-pstart" className="block text-xs font-semibold text-slate-700">
                    Bắt đầu KH *
                  </label>
                  <input
                    id="task-pstart"
                    type="date"
                    value={form.plannedStart}
                    onChange={(e) => setForm({ ...form, plannedStart: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="task-pend" className="block text-xs font-semibold text-slate-700">
                    Kết thúc KH *
                  </label>
                  <input
                    id="task-pend"
                    type="date"
                    value={form.plannedEnd}
                    onChange={(e) => setForm({ ...form, plannedEnd: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="task-astart" className="block text-xs font-semibold text-slate-700">
                    Bắt đầu TT
                  </label>
                  <input
                    id="task-astart"
                    type="date"
                    value={form.actualStart}
                    onChange={(e) => setForm({ ...form, actualStart: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="task-aend" className="block text-xs font-semibold text-slate-700">
                    Kết thúc TT
                  </label>
                  <input
                    id="task-aend"
                    type="date"
                    value={form.actualEnd}
                    onChange={(e) => setForm({ ...form, actualEnd: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <label htmlFor="task-weight" className="block text-xs font-semibold text-slate-700">
                    Trọng số (1-10)
                  </label>
                  <input
                    id="task-weight"
                    type="number"
                    min={1}
                    max={10}
                    value={form.weight}
                    onChange={(e) => setForm({ ...form, weight: Number(e.target.value) })}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="task-prio" className="block text-xs font-semibold text-slate-700">
                    Ưu tiên
                  </label>
                  <select
                    id="task-prio"
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value as PriorityLevel })}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm"
                  >
                    <option value="Cao">Cao</option>
                    <option value="Trung bình">Trung bình</option>
                    <option value="Thấp">Thấp</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="task-status" className="block text-xs font-semibold text-slate-700">
                    Trạng thái
                  </label>
                  <select
                    id="task-status"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as TaskStatus })}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm"
                  >
                    <option value="Chưa bắt đầu">Chưa bắt đầu</option>
                    <option value="Đang thực hiện">Đang thực hiện</option>
                    <option value="Hoàn thành">Hoàn thành</option>
                    <option value="Tạm dừng">Tạm dừng</option>
                    <option value="Quá hạn">Quá hạn</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="task-pct" className="block text-xs font-semibold text-slate-700">
                    % Hoàn thành
                  </label>
                  <input
                    id="task-pct"
                    type="number"
                    min={0}
                    max={100}
                    value={form.progress}
                    onChange={(e) => setForm({ ...form, progress: Number(e.target.value) })}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-700">Công việc tiền nhiệm (phụ thuộc)</p>
                <div className="mt-1.5 flex max-h-28 flex-wrap gap-2 overflow-y-auto rounded-md border border-slate-200 p-2.5">
                  {availablePredecessors.length === 0 ? (
                    <span className="text-xs text-slate-400">Chưa có công việc khác trong dự án này.</span>
                  ) : (
                    availablePredecessors.map((pred) => {
                      const checked = form.predecessorIds.includes(pred.id);
                      return (
                        <label
                          key={pred.id}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...form.predecessorIds, pred.id]
                                : form.predecessorIds.filter((id) => id !== pred.id);
                              setForm({ ...form, predecessorIds: next });
                            }}
                          />
                          <span className="font-mono font-semibold">{pred.code}</span>
                          <span className="max-w-[160px] truncate">{pred.name}</span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="task-notes" className="block text-xs font-semibold text-slate-700">
                  Ghi chú
                </label>
                <textarea
                  id="task-notes"
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {formError && (
                <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  {form.id ? 'Lưu công việc' : 'Tạo công việc'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
