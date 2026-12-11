import type {
  BudgetAllocation,
  Employee,
  Expense,
  Milestone,
  Project,
  SystemNotification,
  Task,
} from '../types/pm';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function parseISODate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function formatISODate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(dateStr: string, days: number): string {
  const dt = parseISODate(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatISODate(dt);
}

export function formatDateVN(dateStr: string): string {
  if (!dateStr) return '—';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatVND(amount: number): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function formatCompactVND(amount: number): string {
  if (Math.abs(amount) >= 1_000_000_000) {
    return `${(amount / 1_000_000_000).toFixed(2)} tỷ`;
  }
  if (Math.abs(amount) >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(0)} tr`;
  }
  return formatVND(amount);
}

/**
 * 1. Thời lượng công việc / dự án (bao gồm cả ngày bắt đầu và kết thúc, tối thiểu 1 ngày nếu hợp lệ).
 * Ngày kết thúc - Ngày bắt đầu (calendar days inclusive or diff).
 * Công thức: Nếu end >= start => diffDays + 1 (tối thiểu 1 ngày làm việc thực tế).
 */
export function calculateDurationDays(
  startDate: string,
  endDate: string,
  holidays: string[] = []
): number {
  if (!startDate || !endDate) return 0;
  const start = parseISODate(startDate);
  const end = parseISODate(endDate);
  if (end.getTime() < start.getTime()) return 0;

  const holidaySet = new Set(holidays);
  let workingDays = 0;
  let totalDays = 0;
  const cursor = new Date(start.getTime());

  while (cursor.getTime() <= end.getTime()) {
    totalDays += 1;
    const dayOfWeek = cursor.getUTCDay();
    const iso = formatISODate(cursor);
    if (dayOfWeek !== 0 && dayOfWeek !== 6 && !holidaySet.has(iso)) {
      workingDays += 1;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return workingDays > 0 ? workingDays : totalDays;
}

export function calculateCalendarSpanDays(startDate: string, endDate: string): number {
  if (!startDate || !endDate) return 0;
  const start = parseISODate(startDate);
  const end = parseISODate(endDate);
  const diff = Math.round((end.getTime() - start.getTime()) / MS_PER_DAY);
  return Math.max(1, diff + 1);
}

/**
 * 2. Tiến độ dự án = Tổng (Trọng số công việc × % hoàn thành) / Tổng trọng số công việc
 */
export function calculateProjectProgress(tasks: Task[]): number {
  if (!tasks.length) return 0;
  let weightedSum = 0;
  let totalWeight = 0;

  for (const task of tasks) {
    const w = task.weight > 0 ? task.weight : 1;
    const pct = Math.min(100, Math.max(0, task.progress));
    weightedSum += w * pct;
    totalWeight += w;
  }

  if (totalWeight === 0) return 0;
  return Math.round((weightedSum / totalWeight) * 10) / 10;
}

/**
 * 6. Tiến độ kế hoạch tại ngày báo cáo (0% - 100%)
 * Xử lý chính xác trường hợp chưa bắt đầu, hoàn thành, tạm dừng và ngày nghỉ.
 */
export function calculatePlannedProgress(
  startDate: string,
  endDate: string,
  reportDate: string,
  status?: string,
  holidays: string[] = []
): number {
  if (status === 'Hoàn thành') return 100;
  if (!startDate || !endDate || !reportDate) return 0;

  const start = parseISODate(startDate);
  const end = parseISODate(endDate);
  const report = parseISODate(reportDate);

  if (report.getTime() < start.getTime()) return 0;
  if (report.getTime() >= end.getTime()) return 100;

  const totalWorking = calculateDurationDays(startDate, endDate, holidays);
  if (totalWorking <= 0) return 0;

  const elapsedWorking = calculateDurationDays(startDate, reportDate, holidays);
  const ratio = (elapsedWorking / totalWorking) * 100;
  return Math.round(Math.min(100, Math.max(0, ratio)) * 10) / 10;
}

/**
 * Tiến độ kế hoạch của toàn dự án dựa trên trọng số từng công việc tại ngày báo cáo
 */
export function calculateProjectPlannedProgress(
  project: Project,
  projectTasks: Task[],
  reportDate: string,
  holidays: string[] = []
): number {
  if (project.status === 'Hoàn thành') return 100;
  if (project.status === 'Chưa bắt đầu' && parseISODate(reportDate).getTime() < parseISODate(project.startDate).getTime()) {
    return 0;
  }
  if (!projectTasks.length) {
    return calculatePlannedProgress(project.startDate, project.endDate, reportDate, project.status, holidays);
  }
  let weightedPlanned = 0;
  let totalWeight = 0;
  for (const t of projectTasks) {
    const w = t.weight > 0 ? t.weight : 1;
    const planned = calculatePlannedProgress(t.plannedStart, t.plannedEnd, reportDate, t.status, holidays);
    weightedPlanned += w * planned;
    totalWeight += w;
  }
  if (totalWeight === 0) return 0;
  return Math.round((weightedPlanned / totalWeight) * 10) / 10;
}

/**
 * 3. Chênh lệch tiến độ = Tiến độ thực tế - Tiến độ kế hoạch
 */
export function calculateScheduleVariance(actualProgress: number, plannedProgress: number): number {
  return Math.round((actualProgress - plannedProgress) * 10) / 10;
}

/**
 * 4. Số ngày chậm = Ngày kết thúc thực tế - Ngày kết thúc kế hoạch
 * Nếu công việc/dự án chưa hoàn thành nhưng quá hạn tại ngày báo cáo: Ngày báo cáo - Ngày kết thúc kế hoạch.
 */
export function calculateDelayDays(
  plannedEnd: string,
  actualEnd: string,
  reportDate: string,
  progress: number,
  status?: string
): number {
  if (!plannedEnd) return 0;
  if (status === 'Tạm dừng') return 0;
  const pEnd = parseISODate(plannedEnd);

  if (actualEnd && progress >= 100) {
    const aEnd = parseISODate(actualEnd);
    return Math.round((aEnd.getTime() - pEnd.getTime()) / MS_PER_DAY);
  }

  if (progress < 100 && reportDate) {
    const rep = parseISODate(reportDate);
    if (rep.getTime() > pEnd.getTime()) {
      return Math.round((rep.getTime() - pEnd.getTime()) / MS_PER_DAY);
    }
  }
  return 0;
}

/**
 * 5. Tỷ lệ hoàn thành = Số công việc hoàn thành / Tổng số công việc × 100%
 */
export function calculateCompletionRate(tasks: Task[]): number {
  if (!tasks.length) return 0;
  const completedCount = tasks.filter((t) => t.status === 'Hoàn thành' || t.progress >= 100).length;
  return Math.round((completedCount / tasks.length) * 1000) / 10;
}

export function isTaskOverdue(task: Task, reportDate: string): boolean {
  if (task.status === 'Hoàn thành' || task.progress >= 100 || task.status === 'Tạm dừng') {
    return false;
  }
  if (!task.plannedEnd) return false;
  return parseISODate(reportDate).getTime() > parseISODate(task.plannedEnd).getTime();
}

export function isProjectDelayed(
  project: Project,
  projectTasks: Task[],
  reportDate: string
): boolean {
  if (project.status === 'Hoàn thành' || project.status === 'Tạm dừng') return false;
  const actualProgress = calculateProjectProgress(projectTasks);
  const plannedProgress = calculateProjectPlannedProgress(project, projectTasks, reportDate);
  const overdueByDate =
    parseISODate(reportDate).getTime() > parseISODate(project.endDate).getTime() &&
    actualProgress < 100;
  const variance = calculateScheduleVariance(actualProgress, plannedProgress);
  return overdueByDate || variance <= -10;
}

export interface ProjectComputedMetrics {
  project: Project;
  durationDays: number;
  actualProgress: number;
  plannedProgress: number;
  scheduleVariance: number;
  completionRate: number;
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  overdueTasks: number;
  isDelayed: boolean;
  delayDays: number;
  plannedBudget: number;
  actualCost: number;
  budgetVariance: number;
  budgetUtilizationPct: number;
}

export interface BudgetMetrics {
  plannedBudget: number;
  laborActual: number;
  equipmentActual: number;
  materialActual: number;
  incidentalActual: number;
  totalActual: number;
  variance: number;
  utilizationPct: number;
}

export function calculateBudgetMetrics(
  project: Project,
  allocation: BudgetAllocation | undefined,
  expenses: Expense[]
): BudgetMetrics {
  const plannedBudget = allocation?.plannedBudget ?? project.budget;
  let laborActual = 0;
  let equipmentActual = 0;
  let materialActual = 0;
  let incidentalActual = 0;

  for (const exp of expenses) {
    if (exp.projectId !== project.id) continue;
    if (exp.category === 'Nhân công') laborActual += exp.amount;
    else if (exp.category === 'Thiết bị') equipmentActual += exp.amount;
    else if (exp.category === 'Vật tư') materialActual += exp.amount;
    else incidentalActual += exp.amount;
  }

  const totalActual = laborActual + equipmentActual + materialActual + incidentalActual;
  const variance = plannedBudget - totalActual;
  const utilizationPct = plannedBudget > 0 ? Math.round((totalActual / plannedBudget) * 1000) / 10 : 0;

  return {
    plannedBudget,
    laborActual,
    equipmentActual,
    materialActual,
    incidentalActual,
    totalActual,
    variance,
    utilizationPct,
  };
}

export function computeProjectMetrics(
  project: Project,
  allTasks: Task[],
  budgets: BudgetAllocation[],
  expenses: Expense[],
  reportDate: string
): ProjectComputedMetrics {
  const projectTasks = allTasks.filter((t) => t.projectId === project.id);
  const actualProgress =
    project.status === 'Hoàn thành'
      ? 100
      : calculateProjectProgress(projectTasks);
  const plannedProgress = calculateProjectPlannedProgress(project, projectTasks, reportDate);
  const scheduleVariance = calculateScheduleVariance(actualProgress, plannedProgress);
  const completionRate = calculateCompletionRate(projectTasks);
  const completedTasks = projectTasks.filter((t) => t.status === 'Hoàn thành' || t.progress >= 100).length;
  const overdueTasks = projectTasks.filter((t) => isTaskOverdue(t, reportDate)).length;
  const inProgressTasks = projectTasks.filter((t) => t.status === 'Đang thực hiện').length;
  const delayed = isProjectDelayed(project, projectTasks, reportDate);
  const delayDays = calculateDelayDays(
    project.endDate,
    project.status === 'Hoàn thành' ? project.endDate : '',
    reportDate,
    actualProgress,
    project.status
  );

  const alloc = budgets.find((b) => b.projectId === project.id);
  const bMetrics = calculateBudgetMetrics(project, alloc, expenses);

  return {
    project,
    durationDays: calculateDurationDays(project.startDate, project.endDate),
    actualProgress,
    plannedProgress,
    scheduleVariance,
    completionRate,
    totalTasks: projectTasks.length,
    completedTasks,
    inProgressTasks,
    overdueTasks,
    isDelayed: delayed,
    delayDays,
    plannedBudget: bMetrics.plannedBudget,
    actualCost: bMetrics.totalActual,
    budgetVariance: bMetrics.variance,
    budgetUtilizationPct: bMetrics.utilizationPct,
  };
}

export interface EmployeeWorkload {
  employee: Employee;
  projectIds: string[];
  assignedTasks: Task[];
  activeTasksCount: number;
  completedTasksCount: number;
  totalHoursAllocated: number;
  utilizationPct: number;
  isOverloaded: boolean;
  overlappingTaskPairs: Array<{ taskA: Task; taskB: Task }>;
  hasScheduleConflict: boolean;
}

export function datesOverlap(startA: string, endA: string, startB: string, endB: string): boolean {
  if (!startA || !endA || !startB || !endB) return false;
  return (
    parseISODate(startA).getTime() <= parseISODate(endB).getTime() &&
    parseISODate(startB).getTime() <= parseISODate(endA).getTime()
  );
}

export function calculateEmployeeWorkload(
  employee: Employee,
  allTasks: Task[],
  reportDate: string
): EmployeeWorkload {
  const assignedTasks = allTasks.filter((t) => t.assigneeId === employee.id);
  const activeTasks = assignedTasks.filter(
    (t) => t.status !== 'Hoàn thành' && t.status !== 'Tạm dừng' && t.progress < 100
  );
  const completedTasksCount = assignedTasks.filter(
    (t) => t.status === 'Hoàn thành' || t.progress >= 100
  ).length;

  const projectIds = Array.from(new Set(assignedTasks.map((t) => t.projectId)));

  // Calculate allocated hours based on active tasks remaining effort & concurrent daily load around reportDate
  let totalHoursAllocated = 0;
  let concurrentLoadAtReportDate = 0;

  for (const t of activeTasks) {
    const dur = Math.max(1, calculateDurationDays(t.plannedStart, t.plannedEnd));
    const remainingRatio = Math.max(0.1, (100 - t.progress) / 100);
    // Assume each active task consumes ~4h/day average per assignee
    totalHoursAllocated += Math.round(dur * 4 * remainingRatio);

    if (datesOverlap(t.plannedStart, t.plannedEnd, reportDate, addDaysISO(reportDate, 7))) {
      concurrentLoadAtReportDate += 4;
    }
  }

  // Detect overlapping tasks across different projects or concurrent tasks exceeding daily capacity
  const overlappingTaskPairs: Array<{ taskA: Task; taskB: Task }> = [];
  for (let i = 0; i < activeTasks.length; i++) {
    for (let j = i + 1; j < activeTasks.length; j++) {
      const a = activeTasks[i];
      const b = activeTasks[j];
      if (datesOverlap(a.plannedStart, a.plannedEnd, b.plannedStart, b.plannedEnd)) {
        overlappingTaskPairs.push({ taskA: a, taskB: b });
      }
    }
  }

  // Utilization % based on concurrent load vs daily capacity (with baseline from active task volume)
  const cap = employee.dailyCapacityHours || 8;
  const effectiveLoad = Math.max(concurrentLoadAtReportDate, activeTasks.length * 3);
  const utilizationPct = Math.round((effectiveLoad / cap) * 100);
  const isOverloaded = utilizationPct > 100 || overlappingTaskPairs.length >= 2;
  const hasScheduleConflict = overlappingTaskPairs.some(
    (p) => p.taskA.projectId !== p.taskB.projectId
  );

  return {
    employee,
    projectIds,
    assignedTasks,
    activeTasksCount: activeTasks.length,
    completedTasksCount,
    totalHoursAllocated,
    utilizationPct,
    isOverloaded,
    overlappingTaskPairs,
    hasScheduleConflict,
  };
}

export interface ScheduleConflict {
  id: string;
  type: 'Trùng lịch nhân sự đa dự án' | 'Phụ thuộc công việc mâu thuẫn';
  severity: 'critical' | 'warning';
  title: string;
  detail: string;
  projectIds: string[];
  taskIds: string[];
}

export function detectScheduleConflicts(
  projects: Project[],
  tasks: Task[],
  employees: Employee[],
  reportDate: string
): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const taskMap = new Map(tasks.map((t) => [t.id, t]));

  // 1. Cross-project employee double booking
  for (const emp of employees) {
    const workload = calculateEmployeeWorkload(emp, tasks, reportDate);
    for (const pair of workload.overlappingTaskPairs) {
      if (pair.taskA.projectId !== pair.taskB.projectId) {
        const pA = projectMap.get(pair.taskA.projectId);
        const pB = projectMap.get(pair.taskB.projectId);
        conflicts.push({
          id: `conflict-emp-${emp.id}-${pair.taskA.id}-${pair.taskB.id}`,
          type: 'Trùng lịch nhân sự đa dự án',
          severity: 'warning',
          title: `${emp.fullName} trùng lịch giữa ${pA?.code ?? ''} và ${pB?.code ?? ''}`,
          detail: `Công việc "${pair.taskA.name}" (${formatDateVN(pair.taskA.plannedStart)}–${formatDateVN(pair.taskA.plannedEnd)}) trùng thời gian với "${pair.taskB.name}" (${formatDateVN(pair.taskB.plannedStart)}–${formatDateVN(pair.taskB.plannedEnd)}).`,
          projectIds: [pair.taskA.projectId, pair.taskB.projectId],
          taskIds: [pair.taskA.id, pair.taskB.id],
        });
      }
    }
  }

  // 2. Dependency date violations (successor starts before predecessor ends)
  for (const task of tasks) {
    for (const predId of task.predecessorIds) {
      const pred = taskMap.get(predId);
      if (!pred) continue;
      if (parseISODate(task.plannedStart).getTime() < parseISODate(pred.plannedEnd).getTime()) {
        const proj = projectMap.get(task.projectId);
        conflicts.push({
          id: `conflict-dep-${pred.id}-${task.id}`,
          type: 'Phụ thuộc công việc mâu thuẫn',
          severity: 'critical',
          title: `Xung đột phụ thuộc tại ${proj?.code ?? ''}: ${task.code}`,
          detail: `"${task.name}" bắt đầu (${formatDateVN(task.plannedStart)}) trước khi công việc tiền nhiệm "${pred.name}" kết thúc (${formatDateVN(pred.plannedEnd)}).`,
          projectIds: [task.projectId],
          taskIds: [pred.id, task.id],
        });
      }
    }
  }

  return conflicts;
}

export function generateSystemAlerts(
  projects: Project[],
  tasks: Task[],
  employees: Employee[],
  milestones: Milestone[],
  budgets: BudgetAllocation[],
  expenses: Expense[],
  reportDate: string
): SystemNotification[] {
  const alerts: SystemNotification[] = [];
  const reportMs = parseISODate(reportDate).getTime();
  const soonWindowMs = 7 * MS_PER_DAY;
  const projectMap = new Map(projects.map((p) => [p.id, p]));

  // 1 & 2 & 7: Overdue tasks, due soon tasks, unassigned tasks
  for (const task of tasks) {
    const proj = projectMap.get(task.projectId);
    if (!task.assigneeId) {
      alerts.push({
        id: `alert-unassigned-${task.id}`,
        category: 'Công việc chưa phân công',
        severity: 'warning',
        title: `Chưa phân công: ${task.code} - ${task.name}`,
        message: `Công việc thuộc dự án "${proj?.name ?? ''}" chưa có người thực hiện.`,
        projectId: task.projectId,
        taskId: task.id,
        createdAt: reportDate,
        read: false,
      });
    }

    if (isTaskOverdue(task, reportDate)) {
      const days = calculateDelayDays(task.plannedEnd, task.actualEnd, reportDate, task.progress, task.status);
      alerts.push({
        id: `alert-overdue-${task.id}`,
        category: 'Công việc quá hạn',
        severity: 'critical',
        title: `Quá hạn ${days} ngày: ${task.code} - ${task.name}`,
        message: `Dự án "${proj?.name ?? ''}" · Hạn kế hoạch ${formatDateVN(task.plannedEnd)} · Tiến độ ${task.progress}%.`,
        projectId: task.projectId,
        taskId: task.id,
        createdAt: reportDate,
        read: false,
      });
    } else if (task.status !== 'Hoàn thành' && task.status !== 'Tạm dừng' && task.progress < 100 && task.plannedEnd) {
      const endMs = parseISODate(task.plannedEnd).getTime();
      if (endMs >= reportMs && endMs - reportMs <= soonWindowMs) {
        const left = Math.round((endMs - reportMs) / MS_PER_DAY);
        alerts.push({
          id: `alert-duesoon-${task.id}`,
          category: 'Công việc sắp đến hạn',
          severity: 'warning',
          title: `Sắp đến hạn (còn ${left} ngày): ${task.code} - ${task.name}`,
          message: `Dự án "${proj?.name ?? ''}" · Hạn ${formatDateVN(task.plannedEnd)} · Đạt ${task.progress}%.`,
          projectId: task.projectId,
          taskId: task.id,
          createdAt: reportDate,
          read: false,
        });
      }
    }
  }

  // 3 & 6: Delayed projects & Over-budget projects
  for (const proj of projects) {
    const metrics = computeProjectMetrics(proj, tasks, budgets, expenses, reportDate);
    if (metrics.isDelayed) {
      alerts.push({
        id: `alert-proj-delay-${proj.id}`,
        category: 'Dự án chậm tiến độ',
        severity: 'critical',
        title: `Dự án chậm tiến độ: ${proj.code} - ${proj.name}`,
        message: `Thực tế ${metrics.actualProgress}% so với kế hoạch ${metrics.plannedProgress}% (chênh lệch ${metrics.scheduleVariance}%).`,
        projectId: proj.id,
        createdAt: reportDate,
        read: false,
      });
    }
    if (metrics.actualCost > metrics.plannedBudget) {
      const over = metrics.actualCost - metrics.plannedBudget;
      alerts.push({
        id: `alert-budget-over-${proj.id}`,
        category: 'Ngân sách vượt mức',
        severity: 'critical',
        title: `Vượt ngân sách: ${proj.code} - ${proj.name}`,
        message: `Chi phí thực tế ${formatVND(metrics.actualCost)} vượt dự kiến ${formatVND(over)} (${metrics.budgetUtilizationPct}%).`,
        projectId: proj.id,
        createdAt: reportDate,
        read: false,
      });
    }
  }

  // 4: Late milestones
  for (const ms of milestones) {
    if (ms.status === 'Hoàn thành') continue;
    const dueMs = parseISODate(ms.dueDate).getTime();
    if (ms.status === 'Trễ hạn' || reportMs > dueMs) {
      const proj = projectMap.get(ms.projectId);
      const lateDays = Math.max(1, Math.round((reportMs - dueMs) / MS_PER_DAY));
      alerts.push({
        id: `alert-ms-late-${ms.id}`,
        category: 'Mốc tiến độ bị trễ',
        severity: 'critical',
        title: `Trễ mốc ${ms.code}: ${ms.name}`,
        message: `Dự án "${proj?.name ?? ''}" · Hạn mốc ${formatDateVN(ms.dueDate)} (trễ ${lateDays} ngày).`,
        projectId: ms.projectId,
        milestoneId: ms.id,
        createdAt: reportDate,
        read: false,
      });
    }
  }

  // 5: Overloaded employees
  for (const emp of employees) {
    const workload = calculateEmployeeWorkload(emp, tasks, reportDate);
    if (workload.isOverloaded) {
      alerts.push({
        id: `alert-emp-overload-${emp.id}`,
        category: 'Nhân sự quá tải',
        severity: 'warning',
        title: `Nhân sự quá tải: ${emp.fullName} (${workload.utilizationPct}%)`,
        message: `Đang phụ trách ${workload.activeTasksCount} công việc trên ${workload.projectIds.length} dự án.`,
        employeeId: emp.id,
        createdAt: reportDate,
        read: false,
      });
    }
  }

  return alerts;
}

export function generateNextCode(prefix: string, existingCodes: string[]): string {
  let maxNum = 0;
  for (const code of existingCodes) {
    const match = code.match(/(\d+)$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
}
