import React, { useMemo, useState } from 'react';
import { CheckCircle2, Edit3, Flag, Plus, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Milestone, MilestoneStatus } from '../types/pm';
import { formatDateVN, parseISODate } from '../utils/scheduling';
import { StatusText } from './StatusText';

export const MilestonesView: React.FC = () => {
  const {
    db,
    reportDate,
    saveMilestone,
    deleteMilestone,
    requestConfirm,
    canManageProject,
  } = useApp();

  const [projectFilter, setProjectFilter] = useState('Tất cả');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<{
    id?: string;
    code?: string;
    name: string;
    projectId: string;
    dueDate: string;
    actualDate: string;
    status: MilestoneStatus;
    ownerId: string;
    description: string;
  }>({
    name: '',
    projectId: '',
    dueDate: '2026-12-30',
    actualDate: '',
    status: 'Đang theo dõi',
    ownerId: '',
    description: '',
  });

  const milestones = useMemo(() => {
    if (!db) return [];
    return db.milestones
      .filter((m) => (projectFilter === 'Tất cả' ? true : m.projectId === projectFilter))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [db, projectFilter]);

  if (!db) return null;

  const projMap = new Map(db.projects.map((p) => [p.id, p]));
  const empMap = new Map(db.employees.map((e) => [e.id, e]));
  const repMs = parseISODate(reportDate).getTime();
  const canCreateAny = db.projects.some((p) => canManageProject(p.id));

  const openCreate = () => {
    const defaultProj =
      projectFilter !== 'Tất cả'
        ? projectFilter
        : db.projects.find((p) => canManageProject(p.id))?.id ?? db.projects[0]?.id ?? '';
    setForm({
      name: '',
      projectId: defaultProj,
      dueDate: '2026-12-30',
      actualDate: '',
      status: 'Đang theo dõi',
      ownerId: db.employees[0]?.id ?? '',
      description: '',
    });
    setModalOpen(true);
  };

  const openEdit = (ms: Milestone) => {
    setForm({
      id: ms.id,
      code: ms.code,
      name: ms.name,
      projectId: ms.projectId,
      dueDate: ms.dueDate,
      actualDate: ms.actualDate,
      status: ms.status,
      ownerId: ms.ownerId,
      description: ms.description,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.projectId) return;
    saveMilestone({
      id: form.id,
      code: form.code,
      name: form.name.trim(),
      projectId: form.projectId,
      dueDate: form.dueDate,
      actualDate: form.actualDate,
      status: form.status,
      ownerId: form.ownerId,
      description: form.description.trim(),
    });
    setModalOpen(false);
  };

  const completedCount = milestones.filter((m) => m.status === 'Hoàn thành').length;
  const lateCount = milestones.filter(
    (m) => m.status !== 'Hoàn thành' && (m.status === 'Trễ hạn' || repMs > parseISODate(m.dueDate).getTime())
  ).length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Tổng số mốc tiến độ</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">{milestones.length}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Mốc đã hoàn thành</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">{completedCount}</p>
        </div>
        <div className="rounded-lg border border-red-200 bg-red-50/40 p-4">
          <p className="text-xs text-red-700">Mốc bị trễ hạn</p>
          <p className="mt-1 font-mono text-2xl font-bold text-red-600 tabular-nums">{lateCount}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <select
          aria-label="Lọc mốc tiến độ theo dự án"
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="Tất cả">Tất cả dự án</option>
          {db.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} · {p.name}
            </option>
          ))}
        </select>

        {canCreateAny && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            <span>Tạo mốc tiến độ</span>
          </button>
        )}
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Mã mốc</th>
                <th className="px-4 py-3 font-semibold">Tên mốc tiến độ</th>
                <th className="px-4 py-3 font-semibold">Dự án</th>
                <th className="px-4 py-3 font-semibold">Phụ trách</th>
                <th className="px-4 py-3 font-semibold">Thời hạn KH</th>
                <th className="px-4 py-3 font-semibold">Ngày đạt TT</th>
                <th className="px-4 py-3 font-semibold">Trạng thái</th>
                <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {milestones.map((ms) => {
                const isLate =
                  ms.status !== 'Hoàn thành' &&
                  (ms.status === 'Trễ hạn' || repMs > parseISODate(ms.dueDate).getTime());
                const editable = canManageProject(ms.projectId);
                return (
                  <tr key={ms.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-700">
                      <span className="inline-flex items-center gap-1.5">
                        <Flag className="h-3.5 w-3.5 text-amber-600" />
                        {ms.code}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{ms.name}</p>
                      <p className="text-[11px] text-slate-500">{ms.description}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {projMap.get(ms.projectId)?.code} · {projMap.get(ms.projectId)?.name}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {empMap.get(ms.ownerId)?.fullName ?? '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700">{formatDateVN(ms.dueDate)}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      {formatDateVN(ms.actualDate)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={isLate ? 'Trễ hạn' : ms.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {editable && (
                        <div className="inline-flex items-center gap-1">
                          {ms.status !== 'Hoàn thành' && (
                            <button
                              type="button"
                              onClick={() =>
                                saveMilestone({
                                  ...ms,
                                  status: 'Hoàn thành',
                                  actualDate: reportDate,
                                })
                              }
                              aria-label={`Đánh dấu hoàn thành mốc ${ms.name}`}
                              className="rounded p-1.5 text-emerald-600 hover:bg-emerald-50"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEdit(ms)}
                            aria-label={`Sửa mốc ${ms.name}`}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              requestConfirm('Xóa mốc tiến độ', `Xóa mốc "${ms.code} - ${ms.name}"?`, () =>
                                deleteMilestone(ms.id)
                              )
                            }
                            aria-label={`Xóa mốc ${ms.name}`}
                            className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {form.id ? `Chỉnh sửa mốc ${form.code}` : 'Tạo mốc tiến độ mới'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Đóng">
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Tên mốc tiến độ *</label>
                <input
                  required
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Dự án</label>
                  <select
                    value={form.projectId}
                    onChange={(e) => setForm({ ...form, projectId: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {db.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} · {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Người phụ trách</label>
                  <select
                    value={form.ownerId}
                    onChange={(e) => setForm({ ...form, ownerId: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {db.employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Thời hạn KH</label>
                  <input
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Ngày đạt TT</label>
                  <input
                    type="date"
                    value={form.actualDate}
                    onChange={(e) => setForm({ ...form, actualDate: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Trạng thái</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as MilestoneStatus })}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="Chưa đạt">Chưa đạt</option>
                    <option value="Đang theo dõi">Đang theo dõi</option>
                    <option value="Hoàn thành">Hoàn thành</option>
                    <option value="Trễ hạn">Trễ hạn</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Mô tả</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded border border-slate-300 px-4 py-2 text-xs font-medium">
                  Hủy
                </button>
                <button type="submit" className="rounded bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
                  Lưu mốc
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
