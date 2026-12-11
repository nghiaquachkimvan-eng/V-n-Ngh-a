import React, { useMemo, useState } from 'react';
import { Building2, Edit3, Plus, Trash2, Users, Wrench, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Employee, ResourceItem, ResourceType } from '../types/pm';
import { calculateEmployeeWorkload, formatVND } from '../utils/scheduling';
import { StatusText } from './StatusText';

type ResourceTab = 'employees' | 'departments' | 'equipment';

export const ResourcesView: React.FC = () => {
  const {
    db,
    reportDate,
    canManageAll,
    isViewerOnly,
    activeUser,
    saveEmployee,
    deleteEmployee,
    saveResource,
    deleteResource,
    requestConfirm,
  } = useApp();

  const [tab, setTab] = useState<ResourceTab>('employees');
  const [deptFilter, setDeptFilter] = useState<string>('Tất cả');

  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [empForm, setEmpForm] = useState<{
    id?: string;
    code?: string;
    fullName: string;
    position: string;
    departmentId: string;
    teamName: string;
    skillsText: string;
    dailyCapacityHours: number;
    hourlyRate: number;
    email: string;
  }>({
    fullName: '',
    position: '',
    departmentId: '',
    teamName: '',
    skillsText: '',
    dailyCapacityHours: 8,
    hourlyRate: 350000,
    email: '',
  });

  const [resModalOpen, setResModalOpen] = useState(false);
  const [resForm, setResForm] = useState<{
    id?: string;
    code?: string;
    name: string;
    type: ResourceType;
    departmentId: string;
    projectId: string;
    quantity: number;
    unit: string;
    unitCost: number;
    status: ResourceItem['status'];
  }>({
    name: '',
    type: 'Thiết bị',
    departmentId: '',
    projectId: '',
    quantity: 1,
    unit: 'Thiết bị',
    unitCost: 10000000,
    status: 'Sẵn sàng',
  });

  const workloads = useMemo(() => {
    if (!db) return [];
    return db.employees
      .filter((e) => (deptFilter === 'Tất cả' ? true : e.departmentId === deptFilter))
      .map((e) => calculateEmployeeWorkload(e, db.tasks, reportDate));
  }, [db, deptFilter, reportDate]);

  if (!db) return null;

  const deptMap = new Map(db.departments.map((d) => [d.id, d]));
  const projMap = new Map(db.projects.map((p) => [p.id, p]));
  const empMap = new Map(db.employees.map((e) => [e.id, e]));

  const openCreateEmp = () => {
    setEmpForm({
      fullName: '',
      position: 'Chuyên viên Dự án',
      departmentId: db.departments[0]?.id ?? '',
      teamName: 'Đội Triển khai',
      skillsText: 'Quản lý tiến độ, Phân tích nghiệp vụ',
      dailyCapacityHours: 8,
      hourlyRate: 350000,
      email: '',
    });
    setEmpModalOpen(true);
  };

  const openEditEmp = (emp: Employee) => {
    setEmpForm({
      id: emp.id,
      code: emp.code,
      fullName: emp.fullName,
      position: emp.position,
      departmentId: emp.departmentId,
      teamName: emp.teamName,
      skillsText: emp.skills.join(', '),
      dailyCapacityHours: emp.dailyCapacityHours,
      hourlyRate: emp.hourlyRate,
      email: emp.email,
    });
    setEmpModalOpen(true);
  };

  const handleEmpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empForm.fullName.trim()) return;
    saveEmployee({
      id: empForm.id,
      code: empForm.code,
      fullName: empForm.fullName.trim(),
      position: empForm.position.trim(),
      departmentId: empForm.departmentId,
      teamName: empForm.teamName.trim(),
      skills: empForm.skillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      dailyCapacityHours: Number(empForm.dailyCapacityHours) || 8,
      hourlyRate: Number(empForm.hourlyRate) || 300000,
      email: empForm.email.trim() || 'staff@enterprise.vn',
    });
    setEmpModalOpen(false);
  };

  const openCreateRes = () => {
    setResForm({
      name: '',
      type: 'Thiết bị',
      departmentId: db.departments[0]?.id ?? '',
      projectId: db.projects[0]?.id ?? '',
      quantity: 1,
      unit: 'Bộ',
      unitCost: 25000000,
      status: 'Sẵn sàng',
    });
    setResModalOpen(true);
  };

  const handleResSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resForm.name.trim()) return;
    saveResource({
      id: resForm.id,
      code: resForm.code,
      name: resForm.name.trim(),
      type: resForm.type,
      departmentId: resForm.departmentId,
      projectId: resForm.projectId || null,
      quantity: Number(resForm.quantity) || 1,
      unit: resForm.unit.trim() || 'Đơn vị',
      unitCost: Number(resForm.unitCost) || 0,
      status: resForm.status,
    });
    setResModalOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Tabs & Actions */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setTab('employees')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold ${
                tab === 'employees' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Nhân sự & Khối lượng ({db.employees.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('departments')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold ${
                tab === 'departments' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>Phòng ban & Nhóm ({db.departments.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('equipment')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold ${
                tab === 'equipment' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              <span>Máy móc, Thiết bị & Tài chính ({db.resources.length})</span>
            </button>
          </div>

          {tab === 'employees' && (
            <select
              aria-label="Lọc nhân sự theo phòng ban"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
            >
              <option value="Tất cả">Tất cả phòng ban</option>
              {db.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {tab === 'employees' && canManageAll && (
            <button
              type="button"
              onClick={openCreateEmp}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm nhân sự</span>
            </button>
          )}
          {tab === 'equipment' && !isViewerOnly && activeUser?.role !== 'Nhân viên' && (
            <button
              type="button"
              onClick={openCreateRes}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm thiết bị / nguồn lực</span>
            </button>
          )}
        </div>
      </div>

      {/* Tab 1: Employees & Workload */}
      {tab === 'employees' && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Mã NV</th>
                  <th className="px-4 py-3 font-semibold">Họ và tên · Chức vụ</th>
                  <th className="px-4 py-3 font-semibold">Phòng ban · Nhóm</th>
                  <th className="px-4 py-3 font-semibold">Kỹ năng</th>
                  <th className="px-4 py-3 font-semibold">Dự án tham gia</th>
                  <th className="px-4 py-3 text-right font-semibold">CV Đang làm</th>
                  <th className="px-4 py-3 text-right font-semibold">Giờ làm việc</th>
                  <th className="px-4 py-3 text-right font-semibold">Sử dụng NL</th>
                  <th className="px-4 py-3 font-semibold">Cảnh báo tải</th>
                  {canManageAll && <th className="px-4 py-3 text-right font-semibold">Thao tác</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workloads.map((w) => {
                  const e = w.employee;
                  return (
                    <tr key={e.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-mono font-semibold text-slate-700">{e.code}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{e.fullName}</p>
                        <p className="text-[11px] text-slate-500">{e.position}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <p>{deptMap.get(e.departmentId)?.name ?? '—'}</p>
                        <p className="text-[11px] text-slate-500">{e.teamName}</p>
                      </td>
                      <td className="px-4 py-3 max-w-[180px] text-[11px] text-slate-600">
                        {e.skills.join(' · ')}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">
                        {w.projectIds.length
                          ? w.projectIds.map((pid) => projMap.get(pid)?.code ?? pid).join(', ')
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {w.activeTasksCount} / {w.assignedTasks.length}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        {w.totalHoursAllocated} giờ
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">
                        <span
                          className={
                            w.utilizationPct > 100
                              ? 'text-red-600'
                              : w.utilizationPct >= 80
                              ? 'text-amber-600'
                              : 'text-emerald-700'
                          }
                        >
                          {w.utilizationPct}%
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {w.isOverloaded ? (
                          <StatusText status="Quá tải" />
                        ) : w.hasScheduleConflict ? (
                          <StatusText status="Trùng lịch" />
                        ) : (
                          <StatusText status="Đang thực hiện" />
                        )}
                      </td>
                      {canManageAll && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditEmp(e)}
                            aria-label={`Sửa nhân sự ${e.fullName}`}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              requestConfirm(
                                'Xóa nhân sự',
                                `Xóa nhân sự "${e.fullName}" khỏi hệ thống? Các công việc đang gán sẽ chuyển sang trạng thái chưa phân công.`,
                                () => deleteEmployee(e.id)
                              )
                            }
                            aria-label={`Xóa nhân sự ${e.fullName}`}
                            className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Departments */}
      {tab === 'departments' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {db.departments.map((d) => {
            const members = db.employees.filter((e) => e.departmentId === d.id);
            const deptProjects = db.projects.filter((p) => p.departmentId === d.id);
            const teams = Array.from(new Set(members.map((m) => m.teamName)));
            return (
              <div key={d.id} className="rounded-lg border border-slate-200 bg-white p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-mono text-xs font-semibold text-blue-700">{d.code}</p>
                    <h3 className="mt-0.5 text-base font-bold text-slate-900">{d.name}</h3>
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-600">
                    {members.length} nhân sự · {deptProjects.length} dự án
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-600">{d.description}</p>
                <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-700">
                  <p>
                    Trưởng bộ phận:{' '}
                    <span className="font-semibold">
                      {empMap.get(d.headEmployeeId)?.fullName ?? '—'}
                    </span>
                  </p>
                  <p className="mt-1 text-slate-500">
                    Nhóm thực hiện: {teams.length ? teams.join(' · ') : 'Chưa có nhóm'}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 3: Machinery, Equipment, Software, Financial */}
      {tab === 'equipment' && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Mã NL</th>
                  <th className="px-4 py-3 font-semibold">Tên nguồn lực / Thiết bị</th>
                  <th className="px-4 py-3 font-semibold">Phân loại</th>
                  <th className="px-4 py-3 font-semibold">Phòng ban</th>
                  <th className="px-4 py-3 font-semibold">Dự án sử dụng</th>
                  <th className="px-4 py-3 text-right font-semibold">Số lượng</th>
                  <th className="px-4 py-3 text-right font-semibold">Tổng giá trị</th>
                  <th className="px-4 py-3 font-semibold">Trạng thái</th>
                  {canManageAll && <th className="px-4 py-3 text-right font-semibold">Thao tác</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.resources.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-700">{r.code}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{r.name}</td>
                    <td className="px-4 py-3 text-slate-700">{r.type}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {deptMap.get(r.departmentId)?.name ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {r.projectId ? projMap.get(r.projectId)?.name ?? '—' : 'Dùng chung'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                      {r.quantity} {r.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {formatVND(r.quantity * r.unitCost)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={r.status} />
                    </td>
                    {canManageAll && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            requestConfirm('Xóa nguồn lực', `Xác nhận xóa "${r.name}"?`, () =>
                              deleteResource(r.id)
                            )
                          }
                          aria-label={`Xóa nguồn lực ${r.name}`}
                          className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Employee Modal */}
      {empModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {empForm.id ? `Sửa nhân sự ${empForm.code}` : 'Thêm nhân sự mới'}
              </h2>
              <button type="button" onClick={() => setEmpModalOpen(false)} aria-label="Đóng">
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleEmpSubmit} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Họ và tên *</label>
                  <input
                    required
                    type="text"
                    value={empForm.fullName}
                    onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Chức vụ</label>
                  <input
                    type="text"
                    value={empForm.position}
                    onChange={(e) => setEmpForm({ ...empForm, position: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Phòng ban</label>
                  <select
                    value={empForm.departmentId}
                    onChange={(e) => setEmpForm({ ...empForm, departmentId: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {db.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Nhóm thực hiện</label>
                  <input
                    type="text"
                    value={empForm.teamName}
                    onChange={(e) => setEmpForm({ ...empForm, teamName: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Kỹ năng (phân cách bằng dấu phẩy)
                </label>
                <input
                  type="text"
                  value={empForm.skillsText}
                  onChange={(e) => setEmpForm({ ...empForm, skillsText: e.target.value })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Công suất (giờ/ngày)</label>
                  <input
                    type="number"
                    min={1}
                    max={16}
                    value={empForm.dailyCapacityHours}
                    onChange={(e) => setEmpForm({ ...empForm, dailyCapacityHours: Number(e.target.value) })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Email</label>
                  <input
                    type="email"
                    value={empForm.email}
                    onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setEmpModalOpen(false)} className="rounded border border-slate-300 px-4 py-2 text-xs font-medium">
                  Hủy
                </button>
                <button type="submit" className="rounded bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
                  Lưu nhân sự
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Equipment/Resource Modal */}
      {resModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">Thêm thiết bị / nguồn lực</h2>
              <button type="button" onClick={() => setResModalOpen(false)} aria-label="Đóng">
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleResSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Tên nguồn lực *</label>
                <input
                  required
                  type="text"
                  value={resForm.name}
                  onChange={(e) => setResForm({ ...resForm, name: e.target.value })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Loại</label>
                  <select
                    value={resForm.type}
                    onChange={(e) => setResForm({ ...resForm, type: e.target.value as ResourceType })}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="Máy móc">Máy móc</option>
                    <option value="Thiết bị">Thiết bị</option>
                    <option value="Phần mềm">Phần mềm</option>
                    <option value="Tài chính">Tài chính</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Dự án phân bổ</label>
                  <select
                    value={resForm.projectId}
                    onChange={(e) => setResForm({ ...resForm, projectId: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Dùng chung</option>
                    {db.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} · {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Số lượng</label>
                  <input
                    type="number"
                    min={1}
                    value={resForm.quantity}
                    onChange={(e) => setResForm({ ...resForm, quantity: Number(e.target.value) })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Đơn vị</label>
                  <input
                    type="text"
                    value={resForm.unit}
                    onChange={(e) => setResForm({ ...resForm, unit: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Đơn giá (VNĐ)</label>
                  <input
                    type="number"
                    min={0}
                    step={100000}
                    value={resForm.unitCost}
                    onChange={(e) => setResForm({ ...resForm, unitCost: Number(e.target.value) })}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setResModalOpen(false)} className="rounded border border-slate-300 px-4 py-2 text-xs font-medium">
                  Hủy
                </button>
                <button type="submit" className="rounded bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
                  Lưu nguồn lực
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
