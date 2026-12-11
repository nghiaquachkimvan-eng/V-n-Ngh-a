import ExcelJS from 'exceljs';
import type {
  AppDatabaseSnapshot,
  Employee,
  PriorityLevel,
  Project,
  ProjectStatus,
  Task,
  TaskStatus,
} from '../types/pm';
import {
  calculateBudgetMetrics,
  calculateCompletionRate,
  calculateDelayDays,
  calculateDurationDays,
  calculateEmployeeWorkload,
  computeProjectMetrics,
  generateSystemAlerts,
  isTaskOverdue,
} from './scheduling';

function formatYYYYMMDD(dateStr: string): string {
  return dateStr.replace(/-/g, '');
}

function toExcelDate(isoDate: string): Date | string {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(Date.UTC(y, m - 1, d));
}

function styleHeaderRow(
  ws: ExcelJS.Worksheet,
  headerRowNumber: number,
  colCount: number,
  bgColor = 'FF0F294A'
): void {
  const row = ws.getRow(headerRowNumber);
  row.height = 26;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgColor } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  }
}

function addSheetTitle(ws: ExcelJS.Worksheet, title: string, subtitle: string, colCount: number): number {
  ws.mergeCells(1, 1, 1, colCount);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = title;
  titleCell.font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FF0F172A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  ws.getRow(1).height = 28;

  ws.mergeCells(2, 1, 2, colCount);
  const subCell = ws.getCell(2, 1);
  subCell.value = subtitle;
  subCell.font = { name: 'Arial', size: 10, italic: true, color: { argb: 'FF475569' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left' };
  ws.getRow(2).height = 20;

  return 4; // header row starts at row 4
}

function styleDataRows(
  ws: ExcelJS.Worksheet,
  startRow: number,
  endRow: number,
  colCount: number,
  currencyCols: number[] = [],
  dateCols: number[] = [],
  percentCols: number[] = []
): void {
  const currencySet = new Set(currencyCols);
  const dateSet = new Set(dateCols);
  const percentSet = new Set(percentCols);

  for (let r = startRow; r <= endRow; r++) {
    const row = ws.getRow(r);
    row.height = 21;
    const isEven = (r - startRow) % 2 === 1;
    for (let c = 1; c <= colCount; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Arial', size: 10, color: { argb: 'FF0F172A' } };
      if (isEven) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };

      if (currencySet.has(c)) {
        cell.numFmt = '#,##0 "₫"';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (dateSet.has(c)) {
        cell.numFmt = 'dd/mm/yyyy';
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (percentSet.has(c)) {
        cell.numFmt = '0.0"%"';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (typeof cell.value === 'number') {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      }
    }
  }
}

function configureSheet(
  ws: ExcelJS.Worksheet,
  headerRow: number,
  colWidths: number[],
  enableFilter = true
): void {
  ws.views = [{ state: 'frozen', ySplit: headerRow }];
  if (enableFilter) {
    ws.autoFilter = {
      from: { row: headerRow, column: 1 },
      to: { row: headerRow, column: colWidths.length },
    };
  }
  colWidths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });
}

function addTotalsRow(
  ws: ExcelJS.Worksheet,
  rowIndex: number,
  values: (string | number | null)[],
  currencyCols: number[] = [],
  percentCols: number[] = []
): void {
  const row = ws.getRow(rowIndex);
  row.height = 24;
  values.forEach((val, idx) => {
    const c = idx + 1;
    const cell = row.getCell(c);
    cell.value = val;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF64748B' } },
      bottom: { style: 'medium', color: { argb: 'FF64748B' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
    if (currencyCols.includes(c)) {
      cell.numFmt = '#,##0 "₫"';
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else if (percentCols.includes(c)) {
      cell.numFmt = '0.0"%"';
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else if (typeof val === 'number') {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else {
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    }
  });
}

export async function exportFullWorkbookExcel(
  data: AppDatabaseSnapshot,
  reportDate: string
): Promise<string> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Multi-Project Management System';
  wb.created = new Date();

  const empMap = new Map(data.employees.map((e) => [e.id, e]));
  const deptMap = new Map(data.departments.map((d) => [d.id, d]));
  const projMap = new Map(data.projects.map((p) => [p.id, p]));
  const phaseMap = new Map(data.phases.map((ph) => [ph.id, ph]));
  const taskMap = new Map(data.tasks.map((t) => [t.id, t]));

  const projMetrics = data.projects.map((p) =>
    computeProjectMetrics(p, data.tasks, data.budgets, data.expenses, reportDate)
  );
  const alerts = generateSystemAlerts(
    data.projects,
    data.tasks,
    data.employees,
    data.milestones,
    data.budgets,
    data.expenses,
    reportDate
  );

  // === SHEET 1: TỔNG QUAN ===
  const ws1 = wb.addWorksheet('TỔNG QUAN');
  const h1 = addSheetTitle(
    ws1,
    'BÁO CÁO TỔNG QUAN HỆ THỐNG QUẢN LÝ TIẾN ĐỘ ĐA DỰ ÁN',
    `Ngày xuất báo cáo: ${reportDate} · Đơn vị tiền tệ: VNĐ`,
    4
  );
  ws1.getRow(h1).values = ['STT', 'CHỈ TIÊU TỔNG HỢP', 'GIÁ TRỊ', 'GHI CHÚ'];
  styleHeaderRow(ws1, h1, 4);

  const totalBudget = projMetrics.reduce((s, m) => s + m.plannedBudget, 0);
  const totalActual = projMetrics.reduce((s, m) => s + m.actualCost, 0);
  const completedTasks = data.tasks.filter((t) => t.status === 'Hoàn thành' || t.progress >= 100).length;
  const overdueTasks = data.tasks.filter((t) => isTaskOverdue(t, reportDate)).length;
  const inProgressTasks = data.tasks.filter((t) => t.status === 'Đang thực hiện').length;

  const overviewRows: Array<[number, string, number | string, string]> = [
    [1, 'Tổng số dự án', data.projects.length, 'Toàn danh mục'],
    [2, 'Số dự án đang thực hiện', data.projects.filter((p) => p.status === 'Đang thực hiện').length, 'Đang triển khai'],
    [3, 'Số dự án hoàn thành', data.projects.filter((p) => p.status === 'Hoàn thành').length, 'Đã nghiệm thu 100%'],
    [4, 'Số dự án tạm dừng', data.projects.filter((p) => p.status === 'Tạm dừng').length, 'Đang chờ xử lý'],
    [5, 'Số dự án chậm tiến độ', projMetrics.filter((m) => m.isDelayed).length, 'Chậm kế hoạch >= 10% hoặc quá hạn'],
    [6, 'Tổng số công việc', data.tasks.length, 'Thuộc tất cả dự án'],
    [7, 'Công việc đã hoàn thành', completedTasks, `${calculateCompletionRate(data.tasks)}% tổng công việc`],
    [8, 'Công việc đang thực hiện', inProgressTasks, 'Đang triển khai'],
    [9, 'Công việc quá hạn', overdueTasks, 'Cần ưu tiên xử lý'],
    [10, 'Tổng ngân sách dự kiến', totalBudget, 'VNĐ'],
    [11, 'Tổng chi phí thực tế', totalActual, `${totalBudget > 0 ? ((totalActual / totalBudget) * 100).toFixed(1) : 0}% ngân sách`],
    [12, 'Chênh lệch ngân sách', totalBudget - totalActual, totalBudget - totalActual >= 0 ? 'Trong hạn mức' : 'Vượt ngân sách'],
    [13, 'Tổng số cảnh báo hệ thống', alerts.length, 'Phát hiện tự động'],
  ];

  overviewRows.forEach((r, i) => {
    const row = ws1.getRow(h1 + 1 + i);
    row.values = r;
  });
  styleDataRows(ws1, h1 + 1, h1 + overviewRows.length, 4);
  [10, 11, 12].forEach((offset) => {
    const cell = ws1.getRow(h1 + offset).getCell(3);
    cell.numFmt = '#,##0 "₫"';
    cell.alignment = { vertical: 'middle', horizontal: 'right' };
  });
  configureSheet(ws1, h1, [8, 36, 24, 38], false);

  // === SHEET 2: DANH SÁCH DỰ ÁN ===
  const ws2 = wb.addWorksheet('DANH SÁCH DỰ ÁN');
  const h2 = addSheetTitle(ws2, 'DANH SÁCH DỰ ÁN', `Tổng hợp ${data.projects.length} dự án tại ngày ${reportDate}`, 12);
  ws2.getRow(h2).values = [
    'Mã dự án',
    'Tên dự án',
    'Người quản lý',
    'Phòng ban',
    'Ngày bắt đầu',
    'Ngày kết thúc',
    'Thời lượng (ngày)',
    'Ngân sách dự kiến',
    'Ưu tiên',
    'Trạng thái',
    'Tiến độ thực tế (%)',
    'Mô tả',
  ];
  styleHeaderRow(ws2, h2, 12);
  projMetrics.forEach((m, i) => {
    ws2.getRow(h2 + 1 + i).values = [
      m.project.code,
      m.project.name,
      empMap.get(m.project.managerId)?.fullName ?? '—',
      deptMap.get(m.project.departmentId)?.name ?? '—',
      toExcelDate(m.project.startDate),
      toExcelDate(m.project.endDate),
      m.durationDays,
      m.plannedBudget,
      m.project.priority,
      m.project.status,
      m.actualProgress,
      m.project.description,
    ];
  });
  styleDataRows(ws2, h2 + 1, h2 + projMetrics.length, 12, [8], [5, 6], [11]);
  const avgProg = projMetrics.length
    ? Math.round((projMetrics.reduce((s, m) => s + m.actualProgress, 0) / projMetrics.length) * 10) / 10
    : 0;
  addTotalsRow(
    ws2,
    h2 + 1 + projMetrics.length,
    ['TỔNG CỘNG', `${projMetrics.length} dự án`, '', '', '', '', projMetrics.reduce((s, m) => s + m.durationDays, 0), totalBudget, '', '', avgProg, ''],
    [8],
    [11]
  );
  configureSheet(ws2, h2, [12, 34, 22, 22, 14, 14, 16, 20, 12, 16, 16, 40]);

  // === SHEET 3: CHI TIẾT CÔNG VIỆC ===
  const ws3 = wb.addWorksheet('CHI TIẾT CÔNG VIỆC');
  const h3 = addSheetTitle(ws3, 'CHI TIẾT CÔNG VIỆC', `Tổng cộng ${data.tasks.length} công việc`, 15);
  ws3.getRow(h3).values = [
    'Mã CV',
    'Tên công việc',
    'Mã dự án',
    'Giai đoạn',
    'Người thực hiện',
    'Người giám sát',
    'Bắt đầu KH',
    'Kết thúc KH',
    'Bắt đầu TT',
    'Kết thúc TT',
    'Thời lượng (ngày)',
    'Tiền nhiệm',
    'Ưu tiên',
    'Trạng thái',
    'Hoàn thành (%)',
  ];
  styleHeaderRow(ws3, h3, 15);
  data.tasks.forEach((t, i) => {
    const preds = t.predecessorIds.map((pid) => taskMap.get(pid)?.code ?? pid).join(', ');
    ws3.getRow(h3 + 1 + i).values = [
      t.code,
      t.name,
      projMap.get(t.projectId)?.code ?? t.projectId,
      phaseMap.get(t.phaseId)?.name ?? '—',
      empMap.get(t.assigneeId)?.fullName ?? 'Chưa phân công',
      empMap.get(t.supervisorId)?.fullName ?? '—',
      toExcelDate(t.plannedStart),
      toExcelDate(t.plannedEnd),
      toExcelDate(t.actualStart),
      toExcelDate(t.actualEnd),
      calculateDurationDays(t.plannedStart, t.plannedEnd),
      preds || 'Không',
      t.priority,
      isTaskOverdue(t, reportDate) ? 'Quá hạn' : t.status,
      t.progress,
    ];
  });
  styleDataRows(ws3, h3 + 1, h3 + data.tasks.length, 15, [], [7, 8, 9, 10], [15]);
  configureSheet(ws3, h3, [11, 34, 12, 24, 20, 20, 13, 13, 13, 13, 15, 16, 12, 15, 14]);

  // === SHEET 4: TIẾN ĐỘ DỰ ÁN ===
  const ws4 = wb.addWorksheet('TIẾN ĐỘ DỰ ÁN');
  const h4 = addSheetTitle(ws4, 'BÁO CÁO TIẾN ĐỘ DỰ ÁN (KẾ HOẠCH VS THỰC TẾ)', `Đánh giá tại ngày ${reportDate}`, 11);
  ws4.getRow(h4).values = [
    'Mã dự án',
    'Tên dự án',
    'Số công việc',
    'CV Hoàn thành',
    'CV Quá hạn',
    'Tỷ lệ HT CV (%)',
    'Tiến độ KH (%)',
    'Tiến độ TT (%)',
    'Chênh lệch (%)',
    'Số ngày chậm',
    'Đánh giá',
  ];
  styleHeaderRow(ws4, h4, 11);
  projMetrics.forEach((m, i) => {
    ws4.getRow(h4 + 1 + i).values = [
      m.project.code,
      m.project.name,
      m.totalTasks,
      m.completedTasks,
      m.overdueTasks,
      m.completionRate,
      m.plannedProgress,
      m.actualProgress,
      m.scheduleVariance,
      m.delayDays,
      m.isDelayed ? 'Chậm tiến độ' : m.project.status === 'Hoàn thành' ? 'Đạt mục tiêu' : 'Đúng tiến độ',
    ];
  });
  styleDataRows(ws4, h4 + 1, h4 + projMetrics.length, 11, [], [], [6, 7, 8, 9]);
  configureSheet(ws4, h4, [12, 34, 13, 14, 13, 15, 15, 15, 15, 14, 18]);

  // === SHEET 5: GANTT DATA ===
  const ws5 = wb.addWorksheet('GANTT DATA');
  const h5 = addSheetTitle(ws5, 'DỮ LIỆU LỊCH TRÌNH GANTT', 'Phục vụ đồng bộ tiến độ và đường phụ thuộc', 9);
  ws5.getRow(h5).values = [
    'Dự án',
    'Mã CV',
    'Tên công việc',
    'Ngày bắt đầu',
    'Ngày kết thúc',
    'Thời lượng (ngày)',
    'Tiến độ (%)',
    'Công việc tiền nhiệm',
    'Phân loại hạn',
  ];
  styleHeaderRow(ws5, h5, 9);
  data.tasks.forEach((t, i) => {
    const preds = t.predecessorIds.map((pid) => taskMap.get(pid)?.code ?? pid).join(', ');
    const overdue = isTaskOverdue(t, reportDate);
    ws5.getRow(h5 + 1 + i).values = [
      projMap.get(t.projectId)?.name ?? t.projectId,
      t.code,
      t.name,
      toExcelDate(t.plannedStart),
      toExcelDate(t.plannedEnd),
      calculateDurationDays(t.plannedStart, t.plannedEnd),
      t.progress,
      preds || '—',
      overdue ? 'Trễ hạn' : t.progress >= 100 ? 'Hoàn thành' : 'Đúng hạn',
    ];
  });
  styleDataRows(ws5, h5 + 1, h5 + data.tasks.length, 9, [], [4, 5], [7]);
  configureSheet(ws5, h5, [30, 11, 34, 14, 14, 16, 13, 20, 16]);

  // === SHEET 6: NGUỒN LỰC ===
  const ws6 = wb.addWorksheet('NGUỒN LỰC');
  const h6 = addSheetTitle(ws6, 'PHÂN BỔ VÀ HIỆU SUẤT NGUỒN LỰC NHÂN SỰ', `Cập nhật tại ngày ${reportDate}`, 10);
  ws6.getRow(h6).values = [
    'Mã NV',
    'Họ và tên',
    'Chức vụ',
    'Phòng ban',
    'Nhóm',
    'Số dự án',
    'CV Đang làm',
    'Giờ phân bổ',
    'Tỷ lệ sử dụng (%)',
    'Tình trạng',
  ];
  styleHeaderRow(ws6, h6, 10);
  data.employees.forEach((emp, i) => {
    const w = calculateEmployeeWorkload(emp, data.tasks, reportDate);
    ws6.getRow(h6 + 1 + i).values = [
      emp.code,
      emp.fullName,
      emp.position,
      deptMap.get(emp.departmentId)?.name ?? '—',
      emp.teamName,
      w.projectIds.length,
      w.activeTasksCount,
      w.totalHoursAllocated,
      w.utilizationPct,
      w.isOverloaded ? 'Quá tải' : w.hasScheduleConflict ? 'Trùng lịch' : 'Ổn định',
    ];
  });
  styleDataRows(ws6, h6 + 1, h6 + data.employees.length, 10, [], [], [9]);
  configureSheet(ws6, h6, [11, 24, 24, 22, 20, 12, 13, 14, 18, 16]);

  // === SHEET 7: MILESTONE ===
  const ws7 = wb.addWorksheet('MILESTONE');
  const h7 = addSheetTitle(ws7, 'DANH SÁCH MỐC TIẾN ĐỘ (MILESTONE)', `Tổng số ${data.milestones.length} mốc quan trọng`, 8);
  ws7.getRow(h7).values = [
    'Mã mốc',
    'Tên mốc tiến độ',
    'Dự án',
    'Người phụ trách',
    'Thời hạn KH',
    'Ngày đạt TT',
    'Trạng thái',
    'Mô tả',
  ];
  styleHeaderRow(ws7, h7, 8);
  data.milestones.forEach((ms, i) => {
    ws7.getRow(h7 + 1 + i).values = [
      ms.code,
      ms.name,
      projMap.get(ms.projectId)?.name ?? '—',
      empMap.get(ms.ownerId)?.fullName ?? '—',
      toExcelDate(ms.dueDate),
      toExcelDate(ms.actualDate),
      ms.status,
      ms.description,
    ];
  });
  styleDataRows(ws7, h7 + 1, h7 + data.milestones.length, 8, [], [5, 6]);
  configureSheet(ws7, h7, [12, 32, 30, 22, 14, 14, 16, 36]);

  // === SHEET 8: NGÂN SÁCH ===
  const ws8 = wb.addWorksheet('NGÂN SÁCH');
  const h8 = addSheetTitle(ws8, 'QUẢN LÝ NGÂN SÁCH VÀ CHI PHÍ THỰC TẾ', 'Chênh lệch = Dự kiến - Thực tế', 9);
  ws8.getRow(h8).values = [
    'Mã dự án',
    'Tên dự án',
    'Ngân sách dự kiến',
    'CP Nhân công',
    'CP Thiết bị',
    'CP Vật tư',
    'CP Phát sinh',
    'Tổng chi phí TT',
    'Chênh lệch NS',
  ];
  styleHeaderRow(ws8, h8, 9);
  let sumLabor = 0;
  let sumEquip = 0;
  let sumMat = 0;
  let sumInc = 0;
  data.projects.forEach((p, i) => {
    const alloc = data.budgets.find((b) => b.projectId === p.id);
    const bm = calculateBudgetMetrics(p, alloc, data.expenses);
    sumLabor += bm.laborActual;
    sumEquip += bm.equipmentActual;
    sumMat += bm.materialActual;
    sumInc += bm.incidentalActual;
    ws8.getRow(h8 + 1 + i).values = [
      p.code,
      p.name,
      bm.plannedBudget,
      bm.laborActual,
      bm.equipmentActual,
      bm.materialActual,
      bm.incidentalActual,
      bm.totalActual,
      bm.variance,
    ];
  });
  styleDataRows(ws8, h8 + 1, h8 + data.projects.length, 9, [3, 4, 5, 6, 7, 8, 9]);
  addTotalsRow(
    ws8,
    h8 + 1 + data.projects.length,
    ['TỔNG CỘNG', '', totalBudget, sumLabor, sumEquip, sumMat, sumInc, totalActual, totalBudget - totalActual],
    [3, 4, 5, 6, 7, 8, 9]
  );
  configureSheet(ws8, h8, [12, 32, 18, 18, 18, 18, 18, 18, 18]);

  // === SHEET 9: BÁO CÁO TRỄ HẠN ===
  const ws9 = wb.addWorksheet('BÁO CÁO TRỄ HẠN');
  const overdueList = data.tasks.filter((t) => isTaskOverdue(t, reportDate));
  const h9 = addSheetTitle(ws9, 'BÁO CÁO CÔNG VIỆC CHẬM / TRỄ HẠN', `Phát hiện ${overdueList.length} công việc quá hạn tại ngày ${reportDate}`, 8);
  ws9.getRow(h9).values = [
    'Mã CV',
    'Tên công việc',
    'Dự án',
    'Người thực hiện',
    'Hạn kết thúc KH',
    'Số ngày chậm',
    'Tiến độ (%)',
    'Ghi chú xử lý',
  ];
  styleHeaderRow(ws9, h9, 8, 'FF991B1B');
  if (overdueList.length === 0) {
    ws9.getRow(h9 + 1).values = ['—', 'Không có công việc trễ hạn tại ngày báo cáo', '—', '—', '—', 0, 100, ''];
    styleDataRows(ws9, h9 + 1, h9 + 1, 8, [], [], [7]);
  } else {
    overdueList.forEach((t, i) => {
      const d = calculateDelayDays(t.plannedEnd, t.actualEnd, reportDate, t.progress, t.status);
      ws9.getRow(h9 + 1 + i).values = [
        t.code,
        t.name,
        projMap.get(t.projectId)?.name ?? '—',
        empMap.get(t.assigneeId)?.fullName ?? 'Chưa phân công',
        toExcelDate(t.plannedEnd),
        d,
        t.progress,
        t.notes,
      ];
    });
    styleDataRows(ws9, h9 + 1, h9 + overdueList.length, 8, [], [5], [7]);
  }
  configureSheet(ws9, h9, [11, 34, 30, 22, 16, 15, 13, 36]);

  // === SHEET 10: THỐNG KÊ ===
  const ws10 = wb.addWorksheet('THỐNG KÊ');
  const h10 = addSheetTitle(ws10, 'THỐNG KÊ THEO TRẠNG THÁI, PHÒNG BAN & CẢNH BÁO', `Tổng hợp dữ liệu tại ngày ${reportDate}`, 5);
  ws10.getRow(h10).values = ['NHÓM THỐNG KÊ', 'PHÂN LOẠI', 'SỐ LƯỢNG', 'TỶ LỆ (%)', 'CHI TIẾT'];
  styleHeaderRow(ws10, h10, 5);

  const statRows: Array<[string, string, number, number, string]> = [];
  const taskStatuses: TaskStatus[] = ['Hoàn thành', 'Đang thực hiện', 'Chưa bắt đầu', 'Tạm dừng', 'Quá hạn'];
  taskStatuses.forEach((st) => {
    const cnt =
      st === 'Quá hạn'
        ? overdueTasks
        : data.tasks.filter((t) => (st === 'Đang thực hiện' ? t.status === st && !isTaskOverdue(t, reportDate) : t.status === st)).length;
    const pct = data.tasks.length ? Math.round((cnt / data.tasks.length) * 1000) / 10 : 0;
    statRows.push(['Trạng thái công việc', st, cnt, pct, 'Tính trên tổng danh sách công việc']);
  });

  data.departments.forEach((dept) => {
    const dProjs = data.projects.filter((p) => p.departmentId === dept.id);
    const pct = data.projects.length ? Math.round((dProjs.length / data.projects.length) * 1000) / 10 : 0;
    statRows.push(['Dự án theo phòng ban', dept.name, dProjs.length, pct, `Mã phòng: ${dept.code}`]);
  });

  statRows.forEach((r, i) => {
    ws10.getRow(h10 + 1 + i).values = r;
  });
  styleDataRows(ws10, h10 + 1, h10 + statRows.length, 5, [], [], [4]);
  configureSheet(ws10, h10, [24, 28, 14, 14, 38]);

  // Download file
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const fileName = `BAO_CAO_QUAN_LY_TIEN_DO_DA_DU_AN_${formatYYYYMMDD(reportDate)}.xlsx`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return fileName;
}

export async function downloadSampleImportTemplateExcel(): Promise<string> {
  const wb = new ExcelJS.Workbook();
  const wsProj = wb.addWorksheet('DuAn');
  wsProj.addRow(['MaDuAn', 'TenDuAn', 'NguoiQuanLy', 'PhongBan', 'NgayBatDau', 'NgayKetThuc', 'NganSach', 'UuTien', 'TrangThai', 'MoTa']);
  wsProj.addRow(['DA-006', 'Triển khai kho lạnh miền Bắc', 'Nguyễn Minh Tuấn', 'Vận hành & Logistics', '2026-12-15', '2027-02-28', 1500000000, 'Cao', 'Đang thực hiện', 'Kho lạnh tiêu chuẩn GSP']);

  const wsTask = wb.addWorksheet('CongViec');
  wsTask.addRow(['MaCongViec', 'TenCongViec', 'MaDuAn', 'GiaiDoan', 'NguoiThucHien', 'NgayBatDau', 'NgayKetThuc', 'TrongSo', 'UuTien', 'TrangThai', 'PhanTram']);
  wsTask.addRow(['CV-601', 'Khảo sát mặt bằng kho lạnh', 'DA-006', 'Khảo sát & Thiết kế', 'Lê Hoàng Nam', '2026-12-15', '2026-12-25', 2, 'Cao', 'Đang thực hiện', 30]);

  const wsEmp = wb.addWorksheet('NhanSu');
  wsEmp.addRow(['MaNV', 'HoTen', 'ChucVu', 'PhongBan', 'Nhom', 'Email']);
  wsEmp.addRow(['NV-009', 'Nguyễn Hải Đăng', 'Kỹ sư Vận hành', 'Vận hành & Logistics', 'Đội Kho Lạnh', 'dang.nh@enterprise.vn']);

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const fileName = 'MAU_NHAP_DU_LIEU_DA_DU_AN.xlsx';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return fileName;
}

export interface ParsedImportProjectRow {
  rowNumber: number;
  code: string;
  name: string;
  managerName: string;
  departmentName: string;
  startDate: string;
  endDate: string;
  budget: number;
  priority: PriorityLevel;
  status: ProjectStatus;
  description: string;
}

export interface ParsedImportTaskRow {
  rowNumber: number;
  code: string;
  name: string;
  projectCode: string;
  phaseName: string;
  assigneeName: string;
  plannedStart: string;
  plannedEnd: string;
  weight: number;
  priority: PriorityLevel;
  status: TaskStatus;
  progress: number;
}

export interface ParsedImportEmployeeRow {
  rowNumber: number;
  code: string;
  fullName: string;
  position: string;
  departmentName: string;
  teamName: string;
  email: string;
}

export interface ExcelImportValidationIssue {
  sheet: string;
  row: number;
  field: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface ExcelImportPreview {
  fileName: string;
  projects: ParsedImportProjectRow[];
  tasks: ParsedImportTaskRow[];
  employees: ParsedImportEmployeeRow[];
  issues: ExcelImportValidationIssue[];
  hasBlockingErrors: boolean;
}

export function normalizeExcelCellToISO(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    const y = val.getUTCFullYear();
    const m = String(val.getUTCMonth() + 1).padStart(2, '0');
    const d = String(val.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(val).trim();
  if (!str) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const vnMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (vnMatch) {
    return `${vnMatch[3]}-${vnMatch[2].padStart(2, '0')}-${vnMatch[1].padStart(2, '0')}`;
  }
  return str;
}

export function isValidISODateString(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function cellText(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object' && 'text' in val) return String((val as { text: string }).text).trim();
  if (typeof val === 'object' && 'result' in val) return String((val as { result: unknown }).result ?? '').trim();
  return String(val).trim();
}

function cellNumber(val: ExcelJS.CellValue): number {
  if (typeof val === 'number') return val;
  const cleaned = cellText(val).replace(/[^\d.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export function validateParsedImportData(
  preview: Omit<ExcelImportPreview, 'issues' | 'hasBlockingErrors'>,
  existing: AppDatabaseSnapshot
): ExcelImportPreview {
  const issues: ExcelImportValidationIssue[] = [];
  const existingProjectCodes = new Set(existing.projects.map((p) => p.code.toUpperCase()));
  const existingTaskCodes = new Set(existing.tasks.map((t) => t.code.toUpperCase()));
  const existingEmpCodes = new Set(existing.employees.map((e) => e.code.toUpperCase()));

  const seenProjCodes = new Set<string>();
  for (const row of preview.projects) {
    if (!row.code) {
      issues.push({ sheet: 'Dự án', row: row.rowNumber, field: 'Mã dự án', message: 'Thiếu mã dự án bắt buộc.', severity: 'error' });
    } else {
      const upper = row.code.toUpperCase();
      if (seenProjCodes.has(upper)) {
        issues.push({ sheet: 'Dự án', row: row.rowNumber, field: 'Mã dự án', message: `Trùng mã dự án "${row.code}" trong file Excel.`, severity: 'error' });
      }
      if (existingProjectCodes.has(upper)) {
        issues.push({ sheet: 'Dự án', row: row.rowNumber, field: 'Mã dự án', message: `Mã dự án "${row.code}" đã tồn tại (sẽ cập nhật khi xác nhận).`, severity: 'warning' });
      }
      seenProjCodes.add(upper);
    }

    if (!row.name) {
      issues.push({ sheet: 'Dự án', row: row.rowNumber, field: 'Tên dự án', message: 'Thiếu tên dự án.', severity: 'error' });
    }
    if (!isValidISODateString(row.startDate)) {
      issues.push({ sheet: 'Dự án', row: row.rowNumber, field: 'Ngày bắt đầu', message: `Định dạng ngày không hợp lệ (${row.startDate || 'trống'}). Yêu cầu YYYY-MM-DD hoặc DD/MM/YYYY.`, severity: 'error' });
    }
    if (!isValidISODateString(row.endDate)) {
      issues.push({ sheet: 'Dự án', row: row.rowNumber, field: 'Ngày kết thúc', message: `Định dạng ngày không hợp lệ (${row.endDate || 'trống'}).`, severity: 'error' });
    }
    if (isValidISODateString(row.startDate) && isValidISODateString(row.endDate) && row.endDate < row.startDate) {
      issues.push({ sheet: 'Dự án', row: row.rowNumber, field: 'Ngày kết thúc', message: 'Ngày kết thúc nhỏ hơn ngày bắt đầu.', severity: 'error' });
    }
  }

  const seenTaskCodes = new Set<string>();
  const allProjectCodesAfter = new Set([...existingProjectCodes, ...seenProjCodes]);
  for (const row of preview.tasks) {
    if (!row.code) {
      issues.push({ sheet: 'Công việc', row: row.rowNumber, field: 'Mã CV', message: 'Thiếu mã công việc.', severity: 'error' });
    } else {
      const upper = row.code.toUpperCase();
      if (seenTaskCodes.has(upper)) {
        issues.push({ sheet: 'Công việc', row: row.rowNumber, field: 'Mã CV', message: `Trùng mã công việc "${row.code}" trong file.`, severity: 'error' });
      }
      if (existingTaskCodes.has(upper)) {
        issues.push({ sheet: 'Công việc', row: row.rowNumber, field: 'Mã CV', message: `Mã công việc "${row.code}" đã tồn tại (sẽ cập nhật khi xác nhận).`, severity: 'warning' });
      }
      seenTaskCodes.add(upper);
    }

    if (!row.name) {
      issues.push({ sheet: 'Công việc', row: row.rowNumber, field: 'Tên công việc', message: 'Thiếu tên công việc.', severity: 'error' });
    }
    if (!row.projectCode || !allProjectCodesAfter.has(row.projectCode.toUpperCase())) {
      issues.push({ sheet: 'Công việc', row: row.rowNumber, field: 'Mã dự án', message: `Mã dự án "${row.projectCode || 'trống'}" không tồn tại.`, severity: 'error' });
    }
    if (!isValidISODateString(row.plannedStart) || !isValidISODateString(row.plannedEnd)) {
      issues.push({ sheet: 'Công việc', row: row.rowNumber, field: 'Thời gian', message: 'Ngày bắt đầu hoặc kết thúc công việc không hợp lệ.', severity: 'error' });
    }
  }

  const seenEmpCodes = new Set<string>();
  for (const row of preview.employees) {
    if (!row.code) {
      issues.push({ sheet: 'Nhân sự', row: row.rowNumber, field: 'Mã NV', message: 'Thiếu mã nhân viên.', severity: 'error' });
    } else {
      const upper = row.code.toUpperCase();
      if (seenEmpCodes.has(upper)) {
        issues.push({ sheet: 'Nhân sự', row: row.rowNumber, field: 'Mã NV', message: `Trùng mã nhân viên "${row.code}" trong file.`, severity: 'error' });
      }
      if (existingEmpCodes.has(upper)) {
        issues.push({ sheet: 'Nhân sự', row: row.rowNumber, field: 'Mã NV', message: `Mã nhân viên "${row.code}" đã tồn tại (sẽ cập nhật khi xác nhận).`, severity: 'warning' });
      }
      seenEmpCodes.add(upper);
    }
    if (!row.fullName) {
      issues.push({ sheet: 'Nhân sự', row: row.rowNumber, field: 'Họ tên', message: 'Thiếu họ tên nhân viên.', severity: 'error' });
    }
  }

  if (preview.projects.length === 0 && preview.tasks.length === 0 && preview.employees.length === 0) {
    issues.push({
      sheet: 'Hệ thống',
      row: 0,
      field: 'Cấu trúc file',
      message: 'Không tìm thấy sheet DuAn/DANH SÁCH DỰ ÁN, CongViec/CHI TIẾT CÔNG VIỆC hoặc NhanSu/NGUỒN LỰC có dữ liệu hợp lệ.',
      severity: 'error',
    });
  }

  return {
    ...preview,
    issues,
    hasBlockingErrors: issues.some((i) => i.severity === 'error'),
  };
}

export async function parseAndValidateExcelFile(
  file: File,
  existing: AppDatabaseSnapshot
): Promise<ExcelImportPreview> {
  const buffer = await file.arrayBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const projects: ParsedImportProjectRow[] = [];
  const tasks: ParsedImportTaskRow[] = [];
  const employees: ParsedImportEmployeeRow[] = [];

  for (const ws of wb.worksheets) {
    const sName = ws.name.toLowerCase();
    // Locate header row (row 1 or row 4 if exported from system)
    let headerRowIdx = 1;
    for (let r = 1; r <= Math.min(6, ws.rowCount); r++) {
      const firstVal = cellText(ws.getRow(r).getCell(1).value).toLowerCase();
      if (firstVal.includes('mã') || firstVal.includes('ma')) {
        headerRowIdx = r;
        break;
      }
    }

    if (sName.includes('duan') || sName.includes('dự án') || sName.includes('danh sách dự án')) {
      for (let r = headerRowIdx + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const code = cellText(row.getCell(1).value);
        const name = cellText(row.getCell(2).value);
        if (!code && !name) continue;
        if (code.toUpperCase() === 'TỔNG CỘNG') continue;
        const rawPriority = cellText(row.getCell(8).value) || cellText(row.getCell(9).value);
        const isSystemExport = ws.getRow(headerRowIdx).getCell(7).value?.toString().toLowerCase().includes('thời lượng');
        projects.push({
          rowNumber: r,
          code,
          name,
          managerName: cellText(row.getCell(3).value),
          departmentName: cellText(row.getCell(4).value),
          startDate: normalizeExcelCellToISO(row.getCell(5).value),
          endDate: normalizeExcelCellToISO(row.getCell(6).value),
          budget: cellNumber(row.getCell(isSystemExport ? 8 : 7).value),
          priority: (['Cao', 'Trung bình', 'Thấp'].includes(rawPriority) ? rawPriority : 'Trung bình') as PriorityLevel,
          status: (['Chưa bắt đầu', 'Đang thực hiện', 'Hoàn thành', 'Tạm dừng'].includes(
            cellText(row.getCell(isSystemExport ? 10 : 9).value)
          )
            ? cellText(row.getCell(isSystemExport ? 10 : 9).value)
            : 'Chưa bắt đầu') as ProjectStatus,
          description: cellText(row.getCell(isSystemExport ? 12 : 10).value),
        });
      }
    } else if (sName.includes('congviec') || sName.includes('công việc')) {
      for (let r = headerRowIdx + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const code = cellText(row.getCell(1).value);
        const name = cellText(row.getCell(2).value);
        if (!code && !name) continue;
        const isSystemExport = ws.getRow(headerRowIdx).getCell(6).value?.toString().toLowerCase().includes('giám sát');
        const startCol = isSystemExport ? 7 : 6;
        const endCol = isSystemExport ? 8 : 7;
        const pctCol = isSystemExport ? 15 : 11;
        const statusCol = isSystemExport ? 14 : 10;
        const prioCol = isSystemExport ? 13 : 9;
        const rawStatus = cellText(row.getCell(statusCol).value);
        const rawPrio = cellText(row.getCell(prioCol).value);
        tasks.push({
          rowNumber: r,
          code,
          name,
          projectCode: cellText(row.getCell(3).value),
          phaseName: cellText(row.getCell(4).value),
          assigneeName: cellText(row.getCell(5).value),
          plannedStart: normalizeExcelCellToISO(row.getCell(startCol).value),
          plannedEnd: normalizeExcelCellToISO(row.getCell(endCol).value),
          weight: isSystemExport ? 2 : Math.max(1, cellNumber(row.getCell(8).value) || 2),
          priority: (['Cao', 'Trung bình', 'Thấp'].includes(rawPrio) ? rawPrio : 'Trung bình') as PriorityLevel,
          status: (['Chưa bắt đầu', 'Đang thực hiện', 'Hoàn thành', 'Tạm dừng', 'Quá hạn'].includes(rawStatus)
            ? rawStatus
            : 'Chưa bắt đầu') as TaskStatus,
          progress: Math.min(100, Math.max(0, cellNumber(row.getCell(pctCol).value))),
        });
      }
    } else if (sName.includes('nhansu') || sName.includes('nguồn lực') || sName.includes('nhân sự')) {
      for (let r = headerRowIdx + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const code = cellText(row.getCell(1).value);
        const fullName = cellText(row.getCell(2).value);
        if (!code && !fullName) continue;
        employees.push({
          rowNumber: r,
          code,
          fullName,
          position: cellText(row.getCell(3).value) || 'Chuyên viên',
          departmentName: cellText(row.getCell(4).value),
          teamName: cellText(row.getCell(5).value) || 'Nhóm Dự án',
          email: cellText(row.getCell(6).value) || `${code.toLowerCase()}@enterprise.vn`,
        });
      }
    }
  }

  return validateParsedImportData({ fileName: file.name, projects, tasks, employees }, existing);
}

export function applyValidatedImport(
  preview: ExcelImportPreview,
  current: AppDatabaseSnapshot
): AppDatabaseSnapshot {
  const next: AppDatabaseSnapshot = {
    ...current,
    departments: [...current.departments],
    employees: [...current.employees],
    projects: [...current.projects],
    phases: [...current.phases],
    tasks: [...current.tasks],
    budgets: [...current.budgets],
  };

  // 1. Employees
  for (const row of preview.employees) {
    const dept =
      next.departments.find((d) => d.name.toLowerCase() === row.departmentName.toLowerCase()) ??
      next.departments[0];
    const existingIdx = next.employees.findIndex(
      (e) => e.code.toUpperCase() === row.code.toUpperCase()
    );
    const empObj: Employee = {
      id: existingIdx >= 0 ? next.employees[existingIdx].id : `emp-imp-${Date.now()}-${row.rowNumber}`,
      code: row.code,
      fullName: row.fullName,
      position: row.position,
      departmentId: dept?.id ?? 'dept-1',
      teamName: row.teamName,
      skills: existingIdx >= 0 ? next.employees[existingIdx].skills : ['Triển khai dự án'],
      dailyCapacityHours: 8,
      hourlyRate: 350000,
      email: row.email,
    };
    if (existingIdx >= 0) next.employees[existingIdx] = empObj;
    else next.employees.push(empObj);
  }

  // 2. Projects
  const today = new Date().toISOString().slice(0, 10);
  for (const row of preview.projects) {
    const dept =
      next.departments.find((d) => d.name.toLowerCase() === row.departmentName.toLowerCase()) ??
      next.departments[0];
    const mgr =
      next.employees.find((e) => e.fullName.toLowerCase() === row.managerName.toLowerCase()) ??
      next.employees[0];
    const existingIdx = next.projects.findIndex(
      (p) => p.code.toUpperCase() === row.code.toUpperCase()
    );
    const projId =
      existingIdx >= 0 ? next.projects[existingIdx].id : `proj-imp-${Date.now()}-${row.rowNumber}`;
    const projObj: Project = {
      id: projId,
      code: row.code,
      name: row.name,
      managerId: mgr?.id ?? 'emp-1',
      departmentId: dept?.id ?? 'dept-1',
      startDate: row.startDate,
      endDate: row.endDate,
      budget: row.budget || 500000000,
      priority: row.priority,
      status: row.status,
      description: row.description,
      createdAt: existingIdx >= 0 ? next.projects[existingIdx].createdAt : today,
      updatedAt: today,
    };
    if (existingIdx >= 0) {
      next.projects[existingIdx] = projObj;
    } else {
      next.projects.push(projObj);
      next.phases.push({
        id: `ph-imp-${projId}-1`,
        projectId: projId,
        code: 'GD-01',
        name: 'Khảo sát & Thiết kế',
        order: 1,
      });
      next.budgets.push({
        id: `bud-imp-${projId}`,
        projectId: projId,
        plannedBudget: projObj.budget,
        laborPlanned: Math.round(projObj.budget * 0.5),
        equipmentPlanned: Math.round(projObj.budget * 0.25),
        materialPlanned: Math.round(projObj.budget * 0.15),
        incidentalPlanned: Math.round(projObj.budget * 0.1),
      });
    }
  }

  // 3. Tasks
  for (const row of preview.tasks) {
    const proj = next.projects.find(
      (p) => p.code.toUpperCase() === row.projectCode.toUpperCase()
    );
    if (!proj) continue;
    let phase = next.phases.find(
      (ph) => ph.projectId === proj.id && ph.name.toLowerCase() === row.phaseName.toLowerCase()
    );
    if (!phase) {
      phase = {
        id: `ph-imp-${proj.id}-${next.phases.length + 1}`,
        projectId: proj.id,
        code: `GD-0${next.phases.filter((p) => p.projectId === proj.id).length + 1}`,
        name: row.phaseName || 'Thực hiện',
        order: next.phases.filter((p) => p.projectId === proj.id).length + 1,
      };
      next.phases.push(phase);
    }
    const assignee = next.employees.find(
      (e) => e.fullName.toLowerCase() === row.assigneeName.toLowerCase()
    );
    const existingIdx = next.tasks.findIndex(
      (t) => t.code.toUpperCase() === row.code.toUpperCase()
    );
    const taskObj: Task = {
      id: existingIdx >= 0 ? next.tasks[existingIdx].id : `t-imp-${Date.now()}-${row.rowNumber}`,
      code: row.code,
      name: row.name,
      projectId: proj.id,
      phaseId: phase.id,
      assigneeId: assignee?.id ?? '',
      supervisorId: proj.managerId,
      plannedStart: row.plannedStart,
      plannedEnd: row.plannedEnd,
      actualStart: row.progress > 0 ? row.plannedStart : '',
      actualEnd: row.progress >= 100 ? row.plannedEnd : '',
      weight: row.weight,
      predecessorIds: existingIdx >= 0 ? next.tasks[existingIdx].predecessorIds : [],
      priority: row.priority,
      status: row.progress >= 100 ? 'Hoàn thành' : row.status,
      progress: row.progress,
      notes: existingIdx >= 0 ? next.tasks[existingIdx].notes : 'Nhập từ Excel',
    };
    if (existingIdx >= 0) next.tasks[existingIdx] = taskObj;
    else next.tasks.push(taskObj);
  }

  return next;
}
