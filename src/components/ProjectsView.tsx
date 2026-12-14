import React, { useMemo, useState } from 'react';
import { Copy, Edit3, Eye, Plus, Search, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { PriorityLevel, Project, ProjectStatus } from '../types/pm';
import { calculateDurationDays, formatDateVN, formatVND } from '../utils/scheduling';
import { PriorityText, StatusText } from './StatusText';

interface ProjectFormState {
  id?: string;
  code?: string;
  name: string;
  managerId: string;
  departmentId: string;
  startDate: string;
  endDate: string;
  budget: string;
  priority: PriorityLevel;
  status: ProjectStatus;
  description: string;
}

export const ProjectsView: React.FC = () => {
  const {
    db,
    projectMetricsList,
    navigate,
    saveProject,
    duplicateProject,
    deleteProject,
    requestConfirm,
    canManageAll,
    canManageProject,
    isViewerOnly,
    activeUser,
  } = useApp();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('Tất cả');
  const [priorityFilter, setPriorityFilter] = useState<string>('Tất cả');
  const [sortBy, setSortBy] = useState<'code' | 'progress' | 'endDate' | 'budget'>('code');
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState('');

  const [form, setForm] = useState<ProjectFormState>({
    name: '',
    managerId: '',
    departmentId: '',
    startDate: '2026-12-10',
    endDate: '2027-02-10',
    budget: '1000000000',
    priority: 'Trung bình',
    status: 'Chưa bắt đầu',
    description: '',
  });

  const empMap = useMemo(() => new Map((db?.employees ?? []).map((e) => [e.id, e])), [db]);
  const deptMap = useMemo(() => new Map((db?.departments ?? []).map((d) => [d.id, d])), [db]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projectMetricsList
      .filter((m) => {
        if (q) {
          const mgrName = empMap.get(m.project.managerId)?.fullName.toLowerCase() ?? '';
          const hit =
            m.project.code.toLowerCase().includes(q) ||
            m.project.name.toLowerCase().includes(q) ||
            mgrName.includes(q);
          if (!hit) return false;
        }
        if (statusFilter === 'Chậm tiến độ') {
          if (!m.isDelayed) return false;
        } else if (statusFilter !== 'Tất cả' && m.project.status !== statusFilter) {
          return false;
        }
        if (priorityFilter !== 'Tất cả' && m.project.priority !== priorityFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'progress') return b.actualProgress - a.actualProgress;
        if (sortBy === 'endDate') return a.project.endDate.localeCompare(b.project.endDate);
        if (sortBy === 'budget') return b.plannedBudget - a.plannedBudget;
        return a.project.code.localeCompare(b.project.code);
      });
  }, [projectMetricsList, search, statusFilter, priorityFilter, sortBy, empMap]);

  if (!db) return null;

  const canCreate = !isViewerOnly && activeUser?.role !== 'Nhân viên';

  const openCreateModal = () => {
    setFormError('');
    setForm({
      name: '',
      managerId: db.employees[0]?.id ?? '',
      departmentId: db.departments[0]?.id ?? '',
      startDate: '2026-12-10',
      endDate: '2027-02-15',
      budget: '1000000000',
      priority: 'Trung bình',
      status: 'Chưa bắt đầu',
      description: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (proj: Project) => {
    setFormError('');
    setForm({
      id: proj.id,
      code: proj.code,
      name: proj.name,
      managerId: proj.managerId,
      departmentId: proj.departmentId,
      startDate: proj.startDate,
      endDate: proj.endDate,
      budget: String(proj.budget),
      priority: proj.priority,
      status: proj.status,
      description: proj.description,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!form.name.trim()) {
      setFormError('Vui lòng nhập tên dự án.');
      return;
    }
    if (!form.startDate || !form.endDate || form.endDate < form.startDate) {
      setFormError('Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.');
      return;
    }
    const budgetNum = Number(form.budget);
    if (!Number.isFinite(budgetNum) || budgetNum < 0) {
      setFormError('Ngân sách phải là số không âm.');
      return;
    }

    const res = saveProject({
      id: form.id,
      code: form.code,
      name: form.name,
      managerId: form.managerId,
      departmentId: form.departmentId,
      startDate: form.startDate,
      endDate: form.endDate,
      budget: budgetNum,
      priority: form.priority,
      status: form.status,
      description: form.description,
    });
    if (res) {
      setModalOpen(false);
    }
  };

  const previewDuration =
    form.startDate && form.endDate && form.endDate >= form.startDate
      ? calculateDurationDays(form.startDate, form.endDate)
      : 0;

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="surface-card flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Tìm kiếm dự án"
              placeholder="Tìm mã, tên dự án, quản lý..."
              className="w-full rounded-lg border border-[#DCE2EC] bg-slate-50/60 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            aria-label="Lọc theo trạng thái dự án"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-[#DCE2EC] bg-slate-50/60 px-3 py-2 text-sm text-slate-700 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
          >
            <option value="Tất cả">Tất cả trạng thái</option>
            <option value="Đang thực hiện">Đang thực hiện</option>
            <option value="Chậm tiến độ">Chậm tiến độ</option>
            <option value="Hoàn thành">Hoàn thành</option>
            <option value="Chưa bắt đầu">Chưa bắt đầu</option>
            <option value="Tạm dừng">Tạm dừng</option>
          </select>

          <select
            aria-label="Lọc theo mức độ ưu tiên"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="rounded-lg border border-[#DCE2EC] bg-slate-50/60 px-3 py-2 text-sm text-slate-700 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
          >
            <option value="Tất cả">Mọi ưu tiên</option>
            <option value="Cao">Ưu tiên Cao</option>
            <option value="Trung bình">Ưu tiên Trung bình</option>
            <option value="Thấp">Ưu tiên Thấp</option>
          </select>

          <select
            aria-label="Sắp xếp dự án"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="rounded-lg border border-[#DCE2EC] bg-slate-50/60 px-3 py-2 text-sm text-slate-700 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
          >
            <option value="code">Sắp xếp: Mã dự án</option>
            <option value="progress">Sắp xếp: Tiến độ</option>
            <option value="endDate">Sắp xếp: Ngày kết thúc</option>
            <option value="budget">Sắp xếp: Ngân sách</option>
          </select>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Thêm dự án mới</span>
          </button>
        )}
      </div>

      {/* Table */}
      <div className="surface-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#E2E6EE] bg-slate-50/70 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Mã DA</th>
                <th className="px-4 py-3 font-semibold">Tên dự án</th>
                <th className="px-4 py-3 font-semibold">Quản lý · Phòng ban</th>
                <th className="px-4 py-3 font-semibold">Thời gian</th>
                <th className="px-4 py-3 text-right font-semibold">Thời lượng</th>
                <th className="px-4 py-3 text-right font-semibold">Ngân sách</th>
                <th className="px-4 py-3 font-semibold">Ưu tiên</th>
                <th className="px-4 py-3 font-semibold">Tiến độ</th>
                <th className="px-4 py-3 font-semibold">Trạng thái</th>
                <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1F6]">
              {filteredList.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-sm text-slate-500">
                    Không tìm thấy dự án phù hợp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                filteredList.map((m) => {
                  const p = m.project;
                  const mgr = empMap.get(p.managerId);
                  const dept = deptMap.get(p.departmentId);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                        {p.code}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => navigate('project-detail', p.id)}
                          className="text-left font-semibold text-slate-900 hover:text-blue-600 hover:underline"
                        >
                          {p.name}
                        </button>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {m.completedTasks}/{m.totalTasks} công việc · {m.overdueTasks > 0 ? `${m.overdueTasks} quá hạn` : 'Ổn định'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <p className="font-medium text-slate-900">{mgr?.fullName ?? '—'}</p>
                        <p className="text-slate-500">{dept?.name ?? '—'}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {formatDateVN(p.startDate)} → {formatDateVN(p.endDate)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {m.durationDays} ngày
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        {formatVND(m.plannedBudget)}
                      </td>
                      <td className="px-4 py-3">
                        <PriorityText priority={p.priority} />
                      </td>
                      <td className="px-4 py-3 min-w-[130px]">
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
                          <span className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                            {m.actualProgress}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusText status={p.status} delayed={m.isDelayed} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => navigate('project-detail', p.id)}
                            aria-label={`Xem chi tiết dự án ${p.name}`}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          {canManageProject(p.id) && (
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              aria-label={`Chỉnh sửa dự án ${p.name}`}
                              className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                          )}
                          {canManageAll && (
                            <>
                              <button
                                type="button"
                                onClick={() => duplicateProject(p.id)}
                                aria-label={`Sao chép dự án ${p.name}`}
                                className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                              >
                                <Copy className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  requestConfirm(
                                    'Xóa dự án',
                                    `Bạn có chắc muốn xóa dự án "${p.code} - ${p.name}" cùng toàn bộ công việc, mốc tiến độ và chi phí liên quan?`,
                                    () => deleteProject(p.id)
                                  )
                                }
                                aria-label={`Xóa dự án ${p.name}`}
                                className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Project Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="project-modal-title"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 id="project-modal-title" className="text-lg font-bold text-slate-900">
                {form.id ? `Chỉnh sửa dự án ${form.code}` : 'Tạo dự án mới'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Đóng biểu mẫu dự án"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="proj-name" className="block text-xs font-semibold text-slate-700">
                  Tên dự án *
                </label>
                <input
                  id="proj-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  placeholder="Ví dụ: Xây dựng hệ thống quản lý kho lạnh"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="proj-mgr" className="block text-xs font-semibold text-slate-700">
                    Người quản lý
                  </label>
                  <select
                    id="proj-mgr"
                    value={form.managerId}
                    onChange={(e) => setForm({ ...form, managerId: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    {db.employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.code} · {emp.fullName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="proj-dept" className="block text-xs font-semibold text-slate-700">
                    Phòng ban phụ trách
                  </label>
                  <select
                    id="proj-dept"
                    value={form.departmentId}
                    onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    {db.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="proj-start" className="block text-xs font-semibold text-slate-700">
                    Ngày bắt đầu *
                  </label>
                  <input
                    id="proj-start"
                    type="date"
                    value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="proj-end" className="block text-xs font-semibold text-slate-700">
                    Ngày kết thúc *
                  </label>
                  <input
                    id="proj-end"
                    type="date"
                    value={form.endDate}
                    onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Thời lượng tự động
                  </label>
                  <div className="mt-1 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm font-semibold text-slate-700">
                    {previewDuration} ngày làm việc
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="proj-budget" className="block text-xs font-semibold text-slate-700">
                    Ngân sách dự kiến (VNĐ)
                  </label>
                  <input
                    id="proj-budget"
                    type="number"
                    min={0}
                    step={1000000}
                    value={form.budget}
                    onChange={(e) => setForm({ ...form, budget: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="proj-prio" className="block text-xs font-semibold text-slate-700">
                    Mức độ ưu tiên
                  </label>
                  <select
                    id="proj-prio"
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value as PriorityLevel })}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option value="Cao">Cao</option>
                    <option value="Trung bình">Trung bình</option>
                    <option value="Thấp">Thấp</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="proj-status" className="block text-xs font-semibold text-slate-700">
                    Trạng thái
                  </label>
                  <select
                    id="proj-status"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as ProjectStatus })}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option value="Chưa bắt đầu">Chưa bắt đầu</option>
                    <option value="Đang thực hiện">Đang thực hiện</option>
                    <option value="Hoàn thành">Hoàn thành</option>
                    <option value="Tạm dừng">Tạm dừng</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="proj-desc" className="block text-xs font-semibold text-slate-700">
                  Mô tả phạm vi và mục tiêu dự án
                </label>
                <textarea
                  id="proj-desc"
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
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
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  {form.id ? 'Lưu thay đổi' : 'Tạo dự án'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
