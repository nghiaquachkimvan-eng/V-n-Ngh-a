import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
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
import { exportFullWorkbookExcel } from '../utils/excelService';
import { exportReportToPdf } from '../utils/pdfService';
import {
  calculateBudgetMetrics,
  calculateDelayDays,
  calculateDurationDays,
  calculateEmployeeWorkload,
  formatCompactVND,
  formatDateVN,
  formatVND,
  isTaskOverdue,
} from '../utils/scheduling';

type ReportType = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';

const REPORT_OPTIONS: Array<{ id: ReportType; title: string }> = [
  { id: 'A', title: 'A. Báo cáo tổng hợp tất cả dự án' },
  { id: 'B', title: 'B. Báo cáo chi tiết từng dự án' },
  { id: 'C', title: 'C. Báo cáo tiến độ công việc' },
  { id: 'D', title: 'D. Báo cáo công việc chậm tiến độ' },
  { id: 'E', title: 'E. Báo cáo nguồn lực' },
  { id: 'F', title: 'F. Báo cáo chi phí' },
  { id: 'G', title: 'G. Báo cáo kế hoạch và thực tế' },
  { id: 'H', title: 'H. Báo cáo hiệu suất nhân sự' },
];

export const ReportsView: React.FC = () => {
  const { db, projectMetricsList, reportDate, pushToast, recordExportLog } = useApp();
  const [reportType, setReportType] = useState<ReportType>('A');
  const [viewMode, setViewMode] = useState<'table' | 'chart'>('table');
  const [selectedProjId, setSelectedProjId] = useState<string>('proj-1');
  const [dateFrom, setDateFrom] = useState<string>('2026-08-01');
  const [dateTo, setDateTo] = useState<string>('2027-04-01');

  const empMap = useMemo(() => new Map((db?.employees ?? []).map((e) => [e.id, e])), [db]);
  const projMap = useMemo(() => new Map((db?.projects ?? []).map((p) => [p.id, p])), [db]);

  const reportPayload = useMemo(() => {
    if (!db) {
      return {
        title: '',
        summaryPairs: [] as Array<{ label: string; value: string }>,
        columns: [] as string[],
        rows: [] as string[][],
        chartData: [] as Array<{ label: string; v1: number; v2?: number }>,
        chartLabel1: '',
        chartLabel2: '',
        conclusion: '',
      };
    }

    const inRange = (start: string, end: string) =>
      (!dateFrom || end >= dateFrom) && (!dateTo || start <= dateTo);

    switch (reportType) {
      case 'A': {
        const list = projectMetricsList.filter((m) => inRange(m.project.startDate, m.project.endDate));
        const totalB = list.reduce((s, m) => s + m.plannedBudget, 0);
        const avgP = list.length
          ? (list.reduce((s, m) => s + m.actualProgress, 0) / list.length).toFixed(1)
          : '0';
        return {
          title: 'Báo cáo tổng hợp tất cả dự án',
          summaryPairs: [
            { label: 'Tổng dự án', value: String(list.length) },
            { label: 'Tiến độ bình quân', value: `${avgP}%` },
            { label: 'Dự án chậm tiến độ', value: String(list.filter((m) => m.isDelayed).length) },
            { label: 'Tổng ngân sách', value: formatCompactVND(totalB) },
          ],
          columns: ['Mã DA', 'Tên dự án', 'Quản lý', 'Bắt đầu', 'Kết thúc', 'Tiến độ TT', 'Trạng thái'],
          rows: list.map((m) => [
            m.project.code,
            m.project.name,
            empMap.get(m.project.managerId)?.fullName ?? '—',
            formatDateVN(m.project.startDate),
            formatDateVN(m.project.endDate),
            `${m.actualProgress}%`,
            m.isDelayed ? 'Chậm tiến độ' : m.project.status,
          ]),
          chartData: list.map((m) => ({ label: m.project.code, v1: m.actualProgress, v2: m.plannedProgress })),
          chartLabel1: 'Thực tế (%)',
          chartLabel2: 'Kế hoạch (%)',
          conclusion: `Toàn danh mục hiện có ${list.length} dự án trong giai đoạn lọc, tiến độ trung bình đạt ${avgP}%.`,
        };
      }
      case 'B': {
        const proj = db.projects.find((p) => p.id === selectedProjId) ?? db.projects[0];
        const tasks = db.tasks.filter((t) => t.projectId === proj?.id);
        const m = projectMetricsList.find((x) => x.project.id === proj?.id);
        return {
          title: `Báo cáo chi tiết dự án: ${proj?.code ?? ''} - ${proj?.name ?? ''}`,
          summaryPairs: [
            { label: 'Tiến độ thực tế', value: `${m?.actualProgress ?? 0}%` },
            { label: 'Tiến độ kế hoạch', value: `${m?.plannedProgress ?? 0}%` },
            { label: 'Công việc hoàn thành', value: `${m?.completedTasks ?? 0}/${m?.totalTasks ?? 0}` },
            { label: 'Chi phí thực tế', value: formatCompactVND(m?.actualCost ?? 0) },
          ],
          columns: ['Mã CV', 'Tên công việc', 'Thực hiện', 'Bắt đầu KH', 'Kết thúc KH', 'Thời lượng', '% HT', 'Trạng thái'],
          rows: tasks.map((t) => [
            t.code,
            t.name,
            empMap.get(t.assigneeId)?.fullName ?? 'Chưa phân công',
            formatDateVN(t.plannedStart),
            formatDateVN(t.plannedEnd),
            `${calculateDurationDays(t.plannedStart, t.plannedEnd)} ngày`,
            `${t.progress}%`,
            isTaskOverdue(t, reportDate) ? 'Quá hạn' : t.status,
          ]),
          chartData: tasks.map((t) => ({ label: t.code, v1: t.progress })),
          chartLabel1: 'Hoàn thành (%)',
          chartLabel2: '',
          conclusion: `Dự án ${proj?.name ?? ''} đạt ${m?.actualProgress ?? 0}% với ${m?.overdueTasks ?? 0} công việc quá hạn.`,
        };
      }
      case 'C': {
        const tasks = db.tasks.filter((t) => inRange(t.plannedStart, t.plannedEnd));
        const done = tasks.filter((t) => t.progress >= 100 || t.status === 'Hoàn thành').length;
        return {
          title: 'Báo cáo tiến độ công việc toàn hệ thống',
          summaryPairs: [
            { label: 'Tổng công việc', value: String(tasks.length) },
            { label: 'Đã hoàn thành', value: String(done) },
            { label: 'Tỷ lệ hoàn thành', value: `${tasks.length ? ((done / tasks.length) * 100).toFixed(1) : 0}%` },
            { label: 'Đang quá hạn', value: String(tasks.filter((t) => isTaskOverdue(t, reportDate)).length) },
          ],
          columns: ['Mã CV', 'Tên công việc', 'Dự án', 'Phụ trách', 'Hạn kết thúc', '% HT', 'Trạng thái'],
          rows: tasks.map((t) => [
            t.code,
            t.name,
            projMap.get(t.projectId)?.code ?? '—',
            empMap.get(t.assigneeId)?.fullName ?? 'Chưa phân công',
            formatDateVN(t.plannedEnd),
            `${t.progress}%`,
            isTaskOverdue(t, reportDate) ? 'Quá hạn' : t.status,
          ]),
          chartData: projectMetricsList.map((m) => ({ label: m.project.code, v1: m.completionRate })),
          chartLabel1: 'Tỷ lệ hoàn thành CV (%)',
          chartLabel2: '',
          conclusion: `Tổng cộng ${done}/${tasks.length} công việc đã hoàn tất trong kỳ báo cáo.`,
        };
      }
      case 'D': {
        const lateTasks = db.tasks.filter((t) => isTaskOverdue(t, reportDate));
        return {
          title: 'Báo cáo công việc chậm tiến độ',
          summaryPairs: [
            { label: 'Số CV quá hạn', value: String(lateTasks.length) },
            { label: 'Dự án ảnh hưởng', value: String(new Set(lateTasks.map((t) => t.projectId)).size) },
            { label: 'Ngày báo cáo', value: formatDateVN(reportDate) },
            { label: 'Mức độ rủi ro', value: lateTasks.length > 0 ? 'Cần xử lý' : 'An toàn' },
          ],
          columns: ['Mã CV', 'Tên công việc', 'Dự án', 'Người thực hiện', 'Hạn KH', 'Số ngày chậm', '% HT'],
          rows: lateTasks.map((t) => [
            t.code,
            t.name,
            projMap.get(t.projectId)?.name ?? '—',
            empMap.get(t.assigneeId)?.fullName ?? 'Chưa phân công',
            formatDateVN(t.plannedEnd),
            `${calculateDelayDays(t.plannedEnd, t.actualEnd, reportDate, t.progress, t.status)} ngày`,
            `${t.progress}%`,
          ]),
          chartData: lateTasks.map((t) => ({
            label: t.code,
            v1: calculateDelayDays(t.plannedEnd, t.actualEnd, reportDate, t.progress, t.status),
          })),
          chartLabel1: 'Số ngày chậm',
          chartLabel2: '',
          conclusion:
            lateTasks.length === 0
              ? 'Không có công việc chậm tiến độ tại ngày báo cáo.'
              : `Cần tập trung tháo gỡ ${lateTasks.length} công việc quá hạn để tránh ảnh hưởng tiến độ chung.`,
        };
      }
      case 'E': {
        const workloads = db.employees.map((e) => calculateEmployeeWorkload(e, db.tasks, reportDate));
        return {
          title: 'Báo cáo phân bổ nguồn lực',
          summaryPairs: [
            { label: 'Tổng nhân sự', value: String(workloads.length) },
            { label: 'Nhân sự quá tải', value: String(workloads.filter((w) => w.isOverloaded).length) },
            { label: 'Trùng lịch đa DA', value: String(workloads.filter((w) => w.hasScheduleConflict).length) },
            { label: 'Thiết bị / Máy móc', value: String(db.resources.length) },
          ],
          columns: ['Mã NV', 'Họ tên', 'Số dự án', 'CV Đang làm', 'Giờ phân bổ', 'Sử dụng NL', 'Tình trạng'],
          rows: workloads.map((w) => [
            w.employee.code,
            w.employee.fullName,
            String(w.projectIds.length),
            String(w.activeTasksCount),
            `${w.totalHoursAllocated} giờ`,
            `${w.utilizationPct}%`,
            w.isOverloaded ? 'Quá tải' : w.hasScheduleConflict ? 'Trùng lịch' : 'Ổn định',
          ]),
          chartData: workloads.map((w) => ({
            label: w.employee.fullName.split(' ').slice(-2).join(' '),
            v1: w.utilizationPct,
          })),
          chartLabel1: 'Tỷ lệ sử dụng (%)',
          chartLabel2: '',
          conclusion: `Phát hiện ${workloads.filter((w) => w.isOverloaded).length} nhân sự đang vượt công suất 100%.`,
        };
      }
      case 'F': {
        const bList = db.projects.map((p) => ({
          proj: p,
          m: calculateBudgetMetrics(p, db.budgets.find((b) => b.projectId === p.id), db.expenses),
        }));
        const sumP = bList.reduce((s, x) => s + x.m.plannedBudget, 0);
        const sumA = bList.reduce((s, x) => s + x.m.totalActual, 0);
        return {
          title: 'Báo cáo chi phí và ngân sách',
          summaryPairs: [
            { label: 'Ngân sách dự kiến', value: formatCompactVND(sumP) },
            { label: 'Chi phí thực tế', value: formatCompactVND(sumA) },
            { label: 'Chênh lệch', value: formatCompactVND(sumP - sumA) },
            { label: 'Tỷ lệ sử dụng', value: `${sumP > 0 ? ((sumA / sumP) * 100).toFixed(1) : 0}%` },
          ],
          columns: ['Mã DA', 'Tên dự án', 'Ngân sách DK', 'Chi phí TT', 'Chênh lệch', '% Sử dụng'],
          rows: bList.map((x) => [
            x.proj.code,
            x.proj.name,
            formatVND(x.m.plannedBudget),
            formatVND(x.m.totalActual),
            formatVND(x.m.variance),
            `${x.m.utilizationPct}%`,
          ]),
          chartData: bList.map((x) => ({
            label: x.proj.code,
            v1: Math.round(x.m.plannedBudget / 1_000_000),
            v2: Math.round(x.m.totalActual / 1_000_000),
          })),
          chartLabel1: 'Dự kiến (triệu ₫)',
          chartLabel2: 'Thực tế (triệu ₫)',
          conclusion: `Tổng chi phí thực tế toàn hệ thống đạt ${formatVND(sumA)} trên tổng ngân sách ${formatVND(sumP)}.`,
        };
      }
      case 'G': {
        return {
          title: 'Báo cáo so sánh Kế hoạch và Thực tế',
          summaryPairs: [
            { label: 'Số dự án', value: String(projectMetricsList.length) },
            { label: 'Đạt / Vượt KH', value: String(projectMetricsList.filter((m) => m.scheduleVariance >= 0).length) },
            { label: 'Chậm KH', value: String(projectMetricsList.filter((m) => m.scheduleVariance < 0).length) },
            { label: 'Ngày đánh giá', value: formatDateVN(reportDate) },
          ],
          columns: ['Mã DA', 'Tên dự án', 'Kế hoạch (%)', 'Thực tế (%)', 'Chênh lệch (%)', 'Số ngày chậm'],
          rows: projectMetricsList.map((m) => [
            m.project.code,
            m.project.name,
            `${m.plannedProgress}%`,
            `${m.actualProgress}%`,
            `${m.scheduleVariance > 0 ? '+' : ''}${m.scheduleVariance}%`,
            `${m.delayDays} ngày`,
          ]),
          chartData: projectMetricsList.map((m) => ({
            label: m.project.code,
            v1: m.plannedProgress,
            v2: m.actualProgress,
          })),
          chartLabel1: 'Tiến độ kế hoạch (%)',
          chartLabel2: 'Tiến độ thực tế (%)',
          conclusion: `Chênh lệch tiến độ được tính tự động theo thời gian trôi qua và trọng số công việc tại ngày ${formatDateVN(reportDate)}.`,
        };
      }
      case 'H': {
        const perf = db.employees.map((e) => {
          const w = calculateEmployeeWorkload(e, db.tasks, reportDate);
          const total = w.assignedTasks.length;
          const rate = total > 0 ? Math.round((w.completedTasksCount / total) * 1000) / 10 : 0;
          return { emp: e, w, total, rate };
        });
        return {
          title: 'Báo cáo hiệu suất nhân sự',
          summaryPairs: [
            { label: 'Nhân sự đánh giá', value: String(perf.length) },
            { label: 'Tổng CV đã giao', value: String(db.tasks.length) },
            { label: 'CV hoàn thành', value: String(db.tasks.filter((t) => t.progress >= 100).length) },
            { label: 'Ngày báo cáo', value: formatDateVN(reportDate) },
          ],
          columns: ['Mã NV', 'Họ và tên', 'Tổng CV', 'Đã HT', 'Đang làm', 'Tỷ lệ HT (%)', 'Sử dụng NL'],
          rows: perf.map((x) => [
            x.emp.code,
            x.emp.fullName,
            String(x.total),
            String(x.w.completedTasksCount),
            String(x.w.activeTasksCount),
            `${x.rate}%`,
            `${x.w.utilizationPct}%`,
          ]),
          chartData: perf.map((x) => ({
            label: x.emp.fullName.split(' ').slice(-2).join(' '),
            v1: x.rate,
          })),
          chartLabel1: 'Tỷ lệ hoàn thành (%)',
          chartLabel2: '',
          conclusion: `Hiệu suất được đo bằng tỷ lệ hoàn thành công việc được giao và tỷ lệ sử dụng công suất thực tế.`,
        };
      }
    }
  }, [db, reportType, selectedProjId, dateFrom, dateTo, projectMetricsList, reportDate, empMap, projMap]);

  if (!db) return null;

  const handleExportExcel = async () => {
    const fn = await exportFullWorkbookExcel(db, reportDate);
    recordExportLog(fn);
    pushToast('success', 'Đã xuất Excel 10 Sheet', fn);
  };

  const handleExportPdf = async () => {
    const fn = await exportReportToPdf({
      title: reportPayload.title,
      subtitle: `Khoảng thời gian: ${formatDateVN(dateFrom)} - ${formatDateVN(dateTo)}`,
      reportDate,
      summaryPairs: reportPayload.summaryPairs,
      columns: reportPayload.columns,
      rows: reportPayload.rows,
      fileName: `BAO_CAO_${reportType}_${reportDate.replace(/-/g, '')}.pdf`,
    });
    recordExportLog(fn);
    pushToast('success', 'Đã xuất báo cáo PDF', fn);
  };

  return (
    <div className="space-y-5">
      {/* Selector & Filters */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Chọn loại báo cáo"
            value={reportType}
            onChange={(e) => setReportType(e.target.value as ReportType)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
          >
            {REPORT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.title}
              </option>
            ))}
          </select>

          {reportType === 'B' && (
            <select
              aria-label="Chọn dự án cho báo cáo chi tiết"
              value={selectedProjId}
              onChange={(e) => setSelectedProjId(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
            >
              {db.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span>Từ:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
            />
            <span>Đến:</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-4 w-4" />
            <span>Xuất PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Xuất Excel (10 Sheet)</span>
          </button>
        </div>
      </div>

      {/* Report Document Body */}
      <div className="space-y-5 rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-col justify-between gap-2 border-b border-slate-200 pb-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold text-blue-700 uppercase">Báo cáo quản trị doanh nghiệp</p>
            <h2 className="mt-1 text-lg font-bold text-slate-900">{reportPayload.title}</h2>
          </div>
          <p className="font-mono text-xs text-slate-500">Ngày lập: {formatDateVN(reportDate)}</p>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {reportPayload.summaryPairs.map((pair) => (
            <div key={pair.label} className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
              <p className="text-xs text-slate-500">{pair.label}</p>
              <p className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums">
                {pair.value}
              </p>
            </div>
          ))}
        </div>

        {/* View Mode Switcher: 1 màn hình = 1 công cụ (Bảng số liệu hoặc Biểu đồ) */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1" role="tablist" aria-label="Chế độ xem báo cáo">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'table'}
              onClick={() => setViewMode('table')}
              className={`rounded px-3 py-1.5 text-xs font-semibold ${
                viewMode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bảng số liệu chi tiết
            </button>
            {reportPayload.chartData.length > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'chart'}
                onClick={() => setViewMode('chart')}
                className={`rounded px-3 py-1.5 text-xs font-semibold ${
                  viewMode === 'chart' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Biểu đồ trực quan
              </button>
            )}
          </div>
        </div>

        {/* Chart */}
        {viewMode === 'chart' && reportPayload.chartData.length > 0 && (
          <div className="h-80 w-full rounded-md border border-slate-100 p-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={reportPayload.chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="v1" name={reportPayload.chartLabel1} fill="#2563EB" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                {reportPayload.chartLabel2 && (
                  <Bar dataKey="v2" name={reportPayload.chartLabel2} fill="#0F172A" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Data Table */}
        {viewMode === 'table' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  {reportPayload.columns.map((col) => (
                    <th key={col} className="px-3 py-2.5 font-semibold">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportPayload.rows.length === 0 ? (
                  <tr>
                    <td colSpan={reportPayload.columns.length} className="px-4 py-6 text-center text-slate-500">
                      Không có dữ liệu trong khoảng thời gian đã chọn.
                    </td>
                  </tr>
                ) : (
                  reportPayload.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      {row.map((val, cIdx) => (
                        <td key={cIdx} className="px-3 py-2.5 text-slate-800">
                          {val}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Executive Summary */}
        <div className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
          <p>
            <span className="font-semibold text-slate-900">Tổng kết:</span> {reportPayload.conclusion}
          </p>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline shrink-0 ml-4"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Tải bản PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
};
