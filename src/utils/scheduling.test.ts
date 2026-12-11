import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDurationDays,
  calculateProjectProgress,
  calculatePlannedProgress,
  calculateScheduleVariance,
  calculateDelayDays,
  calculateCompletionRate,
  calculateBudgetMetrics,
  calculateEmployeeWorkload,
  generateSystemAlerts,
} from './scheduling';
import type { BudgetAllocation, Employee, Expense, Milestone, Project, Task } from '../types/pm';

const sampleTasks: Task[] = [
  {
    id: 't1',
    code: 'CV-001',
    name: 'Khảo sát hệ thống',
    projectId: 'p1',
    phaseId: 'ph1',
    assigneeId: 'e1',
    supervisorId: 'e2',
    plannedStart: '2026-11-02',
    plannedEnd: '2026-11-06',
    actualStart: '2026-11-02',
    actualEnd: '2026-11-06',
    weight: 2,
    predecessorIds: [],
    priority: 'Cao',
    status: 'Hoàn thành',
    progress: 100,
    notes: '',
  },
  {
    id: 't2',
    code: 'CV-002',
    name: 'Phát triển lõi',
    projectId: 'p1',
    phaseId: 'ph2',
    assigneeId: 'e1',
    supervisorId: 'e2',
    plannedStart: '2026-11-09',
    plannedEnd: '2026-11-20',
    actualStart: '2026-11-09',
    actualEnd: '',
    weight: 3,
    predecessorIds: ['t1'],
    priority: 'Cao',
    status: 'Đang thực hiện',
    progress: 50,
    notes: '',
  },
];

test('calculateDurationDays skips weekends and holidays accurately', () => {
  // 2026-11-02 (Mon) to 2026-11-06 (Fri) = 5 working days
  assert.equal(calculateDurationDays('2026-11-02', '2026-11-06'), 5);
  // With 1 holiday inside
  assert.equal(calculateDurationDays('2026-11-02', '2026-11-06', ['2026-11-04']), 4);
  // Spanning a weekend (Fri 2026-11-06 to Mon 2026-11-09 = 2 working days)
  assert.equal(calculateDurationDays('2026-11-06', '2026-11-09'), 2);
});

test('calculateProjectProgress computes weighted progress accurately', () => {
  // (2*100 + 3*50) / (2+3) = 350 / 5 = 70%
  assert.equal(calculateProjectProgress(sampleTasks), 70);
  assert.equal(calculateProjectProgress([]), 0);
});

test('calculatePlannedProgress clamps [0, 100] and handles not started / completed', () => {
  assert.equal(calculatePlannedProgress('2026-12-01', '2026-12-10', '2026-11-25'), 0);
  assert.equal(calculatePlannedProgress('2026-12-01', '2026-12-10', '2026-12-15'), 100);
  assert.equal(calculatePlannedProgress('2026-12-01', '2026-12-10', '2026-12-03', 'Hoàn thành'), 100);
});

test('calculateScheduleVariance, calculateDelayDays, and calculateCompletionRate', () => {
  assert.equal(calculateScheduleVariance(70, 85), -15);
  // 1 completed out of 2 = 50%
  assert.equal(calculateCompletionRate(sampleTasks), 50);
  // Unfinished task t2 with plannedEnd 2026-11-20 evaluated on 2026-11-25 => 5 days late
  assert.equal(calculateDelayDays('2026-11-20', '', '2026-11-25', 50, 'Đang thực hiện'), 5);
  // Completed task finished early => negative delay (-1 day)
  assert.equal(calculateDelayDays('2026-11-20', '2026-11-19', '2026-11-25', 100, 'Hoàn thành'), -1);
});

test('calculateBudgetMetrics computes variance and utilization %', () => {
  const project: Project = {
    id: 'p1',
    code: 'DA-001',
    name: 'Test Project',
    managerId: 'e1',
    departmentId: 'd1',
    startDate: '2026-11-01',
    endDate: '2026-12-30',
    budget: 100_000_000,
    priority: 'Cao',
    status: 'Đang thực hiện',
    description: '',
    createdAt: '2026-11-01',
    updatedAt: '2026-11-01',
  };
  const alloc: BudgetAllocation = {
    id: 'b1',
    projectId: 'p1',
    plannedBudget: 100_000_000,
    laborPlanned: 60_000_000,
    equipmentPlanned: 20_000_000,
    materialPlanned: 10_000_000,
    incidentalPlanned: 10_000_000,
  };
  const expenses: Expense[] = [
    { id: 'x1', projectId: 'p1', category: 'Nhân công', description: 'Lương', amount: 80_000_000, date: '2026-12-01', recordedBy: 'Admin' },
    { id: 'x2', projectId: 'p1', category: 'Thiết bị', description: 'Server', amount: 40_000_000, date: '2026-12-05', recordedBy: 'Admin' },
  ];
  const m = calculateBudgetMetrics(project, alloc, expenses);
  assert.equal(m.totalActual, 120_000_000);
  assert.equal(m.variance, -20_000_000);
  assert.equal(m.utilizationPct, 120);
});

test('generateSystemAlerts detects overdue tasks, over-budget, late milestones, and overload', () => {
  const emp: Employee = {
    id: 'e1',
    code: 'NV-001',
    fullName: 'Nguyễn Văn A',
    position: 'Kỹ sư',
    departmentId: 'd1',
    teamName: 'Core',
    skills: ['React'],
    dailyCapacityHours: 8,
    hourlyRate: 300000,
    email: 'a@corp.vn',
  };
  const proj: Project = {
    id: 'p1',
    code: 'DA-001',
    name: 'Kho thông minh',
    managerId: 'e1',
    departmentId: 'd1',
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    budget: 100_000_000,
    priority: 'Cao',
    status: 'Đang thực hiện',
    description: '',
    createdAt: '2026-11-01',
    updatedAt: '2026-11-01',
  };
  const ms: Milestone = {
    id: 'm1',
    code: 'MS-001',
    name: 'Nghiệm thu',
    projectId: 'p1',
    dueDate: '2026-11-25',
    actualDate: '',
    status: 'Chưa đạt',
    ownerId: 'e1',
    description: '',
  };
  const expenses: Expense[] = [
    { id: 'x1', projectId: 'p1', category: 'Nhân công', description: 'Over', amount: 110_000_000, date: '2026-12-01', recordedBy: 'Admin' },
  ];

  const workload = calculateEmployeeWorkload(emp, sampleTasks, '2026-12-10');
  assert.equal(workload.activeTasksCount, 1);

  const alerts = generateSystemAlerts([proj], sampleTasks, [emp], [ms], [], expenses, '2026-12-10');
  const categories = new Set(alerts.map((a) => a.category));
  assert.ok(categories.has('Công việc quá hạn'));
  assert.ok(categories.has('Dự án chậm tiến độ'));
  assert.ok(categories.has('Ngân sách vượt mức'));
  assert.ok(categories.has('Mốc tiến độ bị trễ'));
});
