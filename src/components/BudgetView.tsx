import React, { useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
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
import type { ExpenseCategory } from '../types/pm';
import { calculateBudgetMetrics, formatCompactVND, formatDateVN, formatVND } from '../utils/scheduling';

type BudgetTool = 'chart' | 'breakdown' | 'ledger';

export const BudgetView: React.FC = () => {
  const {
    db,
    reportDate,
    addExpense,
    deleteExpense,
    requestConfirm,
    canManageProject,
  } = useApp();

  const [activeTool, setActiveTool] = useState<BudgetTool>('breakdown');
  const [selectedProjFilter, setSelectedProjFilter] = useState<string>('Tất cả');
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expForm, setExpForm] = useState<{
    projectId: string;
    category: ExpenseCategory;
    description: string;
    amount: string;
    date: string;
  }>({
    projectId: '',
    category: 'Nhân công',
    description: '',
    amount: '25000000',
    date: reportDate,
  });

  const rows = useMemo(() => {
    if (!db) return [];
    return db.projects.map((p) => {
      const alloc = db.budgets.find((b) => b.projectId === p.id);
      const metrics = calculateBudgetMetrics(p, alloc, db.expenses);
      return { project: p, ...metrics };
    });
  }, [db]);

  const chartData = useMemo(
    () =>
      rows.map((r) => ({
        code: r.project.code,
        duKien: Math.round(r.plannedBudget / 1_000_000),
        thucTe: Math.round(r.totalActual / 1_000_000),
      })),
    [rows]
  );

  const filteredExpenses = useMemo(() => {
    if (!db) return [];
    return db.expenses
      .filter((e) => (selectedProjFilter === 'Tất cả' ? true : e.projectId === selectedProjFilter))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [db, selectedProjFilter]);

  if (!db) return null;

  const projMap = new Map(db.projects.map((p) => [p.id, p]));
  const totalPlanned = rows.reduce((s, r) => s + r.plannedBudget, 0);
  const totalActual = rows.reduce((s, r) => s + r.totalActual, 0);
  const totalVariance = totalPlanned - totalActual;
  const totalUtilPct = totalPlanned > 0 ? Math.round((totalActual / totalPlanned) * 1000) / 10 : 0;
  const canAddExpense = db.projects.some((p) => canManageProject(p.id));

  const openExpenseModal = () => {
    const defaultProj =
      selectedProjFilter !== 'Tất cả'
        ? selectedProjFilter
        : db.projects.find((p) => canManageProject(p.id))?.id ?? db.projects[0]?.id ?? '';
    setExpForm({
      projectId: defaultProj,
      category: 'Nhân công',
      description: '',
      amount: '25000000',
      date: reportDate,
    });
    setExpenseModalOpen(true);
  };

  const handleSubmitExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(expForm.amount);
    if (!expForm.description.trim() || !expForm.projectId || !Number.isFinite(amt) || amt <= 0) {
      return;
    }
    addExpense({
      projectId: expForm.projectId,
      category: expForm.category,
      description: expForm.description.trim(),
      amount: amt,
      date: expForm.date,
    });
    setExpenseModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Portfolio Budget Summary */}
      <section aria-label="Tổng hợp ngân sách" className="surface-card overflow-hidden">
        <div className="grid grid-cols-1 divide-y divide-[#E2E6EE] sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Tổng ngân sách dự kiến</p>
            <p className="font-display mt-2 text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
              {formatCompactVND(totalPlanned)}
            </p>
            <p className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">{formatVND(totalPlanned)}</p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Tổng chi phí thực tế</p>
            <p className="font-display mt-2 text-2xl font-extrabold tracking-tight text-[#1D4ED8] tabular-nums">
              {formatCompactVND(totalActual)}
            </p>
            <p className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">{formatVND(totalActual)}</p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Chênh lệch ngân sách</p>
            <p
              className={`font-display mt-2 text-2xl font-extrabold tracking-tight tabular-nums ${
                totalVariance < 0 ? 'text-red-600' : 'text-emerald-700'
              }`}
            >
              {formatCompactVND(totalVariance)}
            </p>
            <p className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">{formatVND(totalVariance)}</p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Tỷ lệ giải ngân</p>
            <p className="font-display mt-2 text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums">
              {totalUtilPct}%
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full ${totalUtilPct > 100 ? 'bg-red-500' : 'bg-[#1D4ED8]'}`}
                style={{ width: `${Math.min(100, totalUtilPct)}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Tool Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1" role="tablist" aria-label="Công cụ chi phí và ngân sách">
          <button
            type="button"
            role="tab"
            aria-selected={activeTool === 'breakdown'}
            onClick={() => setActiveTool('breakdown')}
            className={`rounded px-3 py-1.5 text-xs font-semibold ${
              activeTool === 'breakdown' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Chi tiết ngân sách dự án
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTool === 'chart'}
            onClick={() => setActiveTool('chart')}
            className={`rounded px-3 py-1.5 text-xs font-semibold ${
              activeTool === 'chart' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Biểu đồ Ngân sách vs Thực tế
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTool === 'ledger'}
            onClick={() => setActiveTool('ledger')}
            className={`rounded px-3 py-1.5 text-xs font-semibold ${
              activeTool === 'ledger' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sổ chi tiết khoản chi ({db.expenses.length})
          </button>
        </div>
        {canAddExpense && (
          <button
            type="button"
            onClick={openExpenseModal}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            <span>Ghi nhận chi phí</span>
          </button>
        )}
      </div>

      {/* Tool 1: Budget Chart */}
      {activeTool === 'chart' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-bold text-slate-900">
            Biểu đồ Ngân sách dự kiến vs Chi phí thực tế theo dự án (triệu VNĐ)
          </h2>
          <div className="mt-4 h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => `${Number(v ?? 0).toLocaleString('vi-VN')} triệu ₫`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="duKien" name="Ngân sách dự kiến" fill="#0F172A" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="thucTe" name="Chi phí thực tế" fill="#2563EB" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Tool 2: Detailed Project Budget Breakdown Table */}
      {activeTool === 'breakdown' && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-bold text-slate-900">Chi tiết ngân sách và chi phí từng dự án</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Dự án</th>
                  <th className="px-4 py-3 text-right font-semibold">Ngân sách DK</th>
                  <th className="px-4 py-3 text-right font-semibold">Nhân công</th>
                  <th className="px-4 py-3 text-right font-semibold">Thiết bị</th>
                  <th className="px-4 py-3 text-right font-semibold">Vật tư</th>
                  <th className="px-4 py-3 text-right font-semibold">Phát sinh</th>
                  <th className="px-4 py-3 text-right font-semibold">Tổng thực tế</th>
                  <th className="px-4 py-3 text-right font-semibold">Chênh lệch</th>
                  <th className="px-4 py-3 text-right font-semibold">% Sử dụng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.project.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <span className="font-mono font-semibold text-slate-700">{r.project.code}</span> ·{' '}
                      <span className="font-medium text-slate-900">{r.project.name}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatCompactVND(r.plannedBudget)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatCompactVND(r.laborActual)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatCompactVND(r.equipmentActual)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatCompactVND(r.materialActual)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatCompactVND(r.incidentalActual)}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {formatCompactVND(r.totalActual)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-bold tabular-nums ${
                        r.variance < 0 ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {formatCompactVND(r.variance)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-bold tabular-nums ${
                        r.utilizationPct > 100
                          ? 'text-red-600'
                          : r.utilizationPct >= 85
                          ? 'text-amber-600'
                          : 'text-slate-800'
                      }`}
                    >
                      {r.utilizationPct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tool 3: Expense Ledger */}
      {activeTool === 'ledger' && (
        <div className="rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <h2 className="text-sm font-bold text-slate-900">Sổ chi tiết khoản chi ({filteredExpenses.length})</h2>
              <select
                aria-label="Lọc khoản chi theo dự án"
                value={selectedProjFilter}
                onChange={(e) => setSelectedProjFilter(e.target.value)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="Tất cả">Tất cả dự án</option>
                {db.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Ngày chi</th>
                  <th className="px-4 py-2.5 font-semibold">Dự án</th>
                  <th className="px-4 py-2.5 font-semibold">Hạng mục</th>
                  <th className="px-4 py-2.5 font-semibold">Nội dung chi</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Số tiền</th>
                  <th className="px-4 py-2.5 font-semibold">Người ghi nhận</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Xóa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredExpenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-slate-600">{formatDateVN(exp.date)}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {projMap.get(exp.projectId)?.code} · {projMap.get(exp.projectId)?.name}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{exp.category}</td>
                    <td className="px-4 py-2.5 text-slate-700">{exp.description}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {formatVND(exp.amount)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{exp.recordedBy}</td>
                    <td className="px-4 py-2.5 text-right">
                      {canManageProject(exp.projectId) && (
                        <button
                          type="button"
                          onClick={() =>
                            requestConfirm('Xóa khoản chi', `Xóa khoản chi "${exp.description}"?`, () =>
                              deleteExpense(exp.id)
                            )
                          }
                          aria-label={`Xóa khoản chi ${exp.description}`}
                          className="rounded p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Expense Modal */}
      {expenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">Ghi nhận chi phí dự án</h2>
              <button type="button" onClick={() => setExpenseModalOpen(false)} aria-label="Đóng">
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSubmitExpense} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Dự án</label>
                <select
                  value={expForm.projectId}
                  onChange={(e) => setExpForm({ ...expForm, projectId: e.target.value })}
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {db.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Loại chi phí</label>
                  <select
                    value={expForm.category}
                    onChange={(e) => setExpForm({ ...expForm, category: e.target.value as ExpenseCategory })}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="Nhân công">Nhân công</option>
                    <option value="Thiết bị">Thiết bị</option>
                    <option value="Vật tư">Vật tư</option>
                    <option value="Phát sinh">Phát sinh</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Ngày ghi nhận</label>
                  <input
                    type="date"
                    value={expForm.date}
                    onChange={(e) => setExpForm({ ...expForm, date: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 font-mono text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Số tiền (VNĐ)</label>
                <input
                  required
                  type="number"
                  min={1000}
                  step={100000}
                  value={expForm.amount}
                  onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Nội dung chi phí *</label>
                <input
                  required
                  type="text"
                  value={expForm.description}
                  onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  placeholder="Ví dụ: Thanh toán đợt 2 thiết bị mạng"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setExpenseModalOpen(false)} className="rounded border border-slate-300 px-4 py-2 text-xs font-medium">
                  Hủy
                </button>
                <button type="submit" className="rounded bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
                  Lưu chi phí
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
