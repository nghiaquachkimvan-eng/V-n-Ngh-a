import React, { useMemo, useRef, useState } from 'react';
import { Download, FileImage, ZoomIn, ZoomOut } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Task } from '../types/pm';
import { exportGanttToPdf, exportGanttToPng } from '../utils/pdfService';
import {
  addDaysISO,
  calculateCalendarSpanDays,
  formatDateVN,
  isTaskOverdue,
  parseISODate,
} from '../utils/scheduling';

type ZoomMode = 'day' | 'week' | 'month' | 'quarter' | 'year';

const ZOOM_PX_PER_DAY: Record<ZoomMode, number> = {
  day: 32,
  week: 16,
  month: 7.5,
  quarter: 3.5,
  year: 1.6,
};

const ZOOM_LABELS: Record<ZoomMode, string> = {
  day: 'Ngày',
  week: 'Tuần',
  month: 'Tháng',
  quarter: 'Quý',
  year: 'Năm',
};

const ROW_H = 44;

export const GanttView: React.FC = () => {
  const {
    db,
    reportDate,
    updateTaskSchedule,
    canEditTask,
    pushToast,
    recordExportLog,
  } = useApp();

  const [projectFilter, setProjectFilter] = useState<string>('Tất cả');
  const [employeeFilter, setEmployeeFilter] = useState<string>('Tất cả');
  const [zoomMode, setZoomMode] = useState<ZoomMode>('week');
  const [scaleMultiplier, setScaleMultiplier] = useState<number>(1);
  const [dragPreview, setDragPreview] = useState<{
    taskId: string;
    start: string;
    end: string;
  } | null>(null);

  const dragStateRef = useRef<{
    task: Task;
    mode: 'move' | 'resize-right';
    startX: number;
    origStart: string;
    origEnd: string;
  } | null>(null);

  const tasks = useMemo(() => {
    if (!db) return [];
    return db.tasks
      .filter((t) => {
        if (projectFilter !== 'Tất cả' && t.projectId !== projectFilter) return false;
        if (employeeFilter !== 'Tất cả' && t.assigneeId !== employeeFilter) return false;
        return true;
      })
      .sort((a, b) => a.plannedStart.localeCompare(b.plannedStart));
  }, [db, projectFilter, employeeFilter]);

  const milestones = useMemo(() => {
    if (!db) return [];
    return db.milestones.filter((m) =>
      projectFilter === 'Tất cả' ? true : m.projectId === projectFilter
    );
  }, [db, projectFilter]);

  const { minDate, totalDays, ticks } = useMemo(() => {
    const allDates = [
      ...tasks.flatMap((t) => [t.plannedStart, t.plannedEnd]),
      ...milestones.map((m) => m.dueDate),
      reportDate,
    ]
      .filter(Boolean)
      .sort();

    const earliest = allDates[0] || reportDate;
    const latest = allDates[allDates.length - 1] || reportDate;
    const minD = addDaysISO(earliest, -5);
    const maxD = addDaysISO(latest, 10);
    const span = Math.max(21, calculateCalendarSpanDays(minD, maxD));

    const tickList: Array<{ date: string; label: string; offsetDays: number }> = [];
    const step =
      zoomMode === 'day'
        ? 1
        : zoomMode === 'week'
        ? 7
        : zoomMode === 'month'
        ? 15
        : zoomMode === 'quarter'
        ? 30
        : 60;

    for (let i = 0; i < span; i += step) {
      const d = addDaysISO(minD, i);
      const dt = parseISODate(d);
      const label =
        zoomMode === 'day'
          ? `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}`
          : zoomMode === 'year'
          ? `T${dt.getUTCMonth() + 1}/${dt.getUTCFullYear()}`
          : `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
      tickList.push({ date: d, label, offsetDays: i });
    }

    return { minDate: minD, totalDays: span, ticks: tickList };
  }, [tasks, milestones, reportDate, zoomMode]);

  if (!db) return null;

  const pxPerDay = ZOOM_PX_PER_DAY[zoomMode] * scaleMultiplier;
  const timelineWidth = Math.max(760, Math.round(totalDays * pxPerDay));
  const projMap = new Map(db.projects.map((p) => [p.id, p]));
  const empMap = new Map(db.employees.map((e) => [e.id, e]));

  const dayOffsetFromMin = (dateStr: string) => {
    const diff =
      (parseISODate(dateStr).getTime() - parseISODate(minDate).getTime()) / (24 * 60 * 60 * 1000);
    return diff;
  };

  const handleBarPointerDown = (
    e: React.PointerEvent,
    task: Task,
    mode: 'move' | 'resize-right'
  ) => {
    if (!canEditTask(task)) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStateRef.current = {
      task,
      mode,
      startX: e.clientX,
      origStart: task.plannedStart,
      origEnd: task.plannedEnd,
    };
    setDragPreview({
      taskId: task.id,
      start: task.plannedStart,
      end: task.plannedEnd,
    });
  };

  const handleBarPointerMove = (e: React.PointerEvent) => {
    const st = dragStateRef.current;
    if (!st) return;
    const deltaDays = Math.round((e.clientX - st.startX) / pxPerDay);
    if (st.mode === 'move') {
      setDragPreview({
        taskId: st.task.id,
        start: addDaysISO(st.origStart, deltaDays),
        end: addDaysISO(st.origEnd, deltaDays),
      });
    } else {
      const nextEnd = addDaysISO(st.origEnd, deltaDays);
      if (nextEnd >= st.origStart) {
        setDragPreview({
          taskId: st.task.id,
          start: st.origStart,
          end: nextEnd,
        });
      }
    }
  };

  const handleBarPointerUp = () => {
    const st = dragStateRef.current;
    if (!st) return;
    if (
      dragPreview &&
      dragPreview.taskId === st.task.id &&
      (dragPreview.start !== st.origStart || dragPreview.end !== st.origEnd)
    ) {
      updateTaskSchedule(st.task.id, dragPreview.start, dragPreview.end);
    }
    dragStateRef.current = null;
    setDragPreview(null);
  };

  const taskRowIndex = new Map(tasks.map((t, idx) => [t.id, idx]));
  const reportOffsetPx = dayOffsetFromMin(reportDate) * pxPerDay;

  const handleExportPng = () => {
    const fn = exportGanttToPng(tasks, db.projects, db.employees, milestones, reportDate);
    recordExportLog(fn);
    pushToast('success', 'Đã xuất ảnh Gantt', fn);
  };

  const handleExportPdf = () => {
    const fn = exportGanttToPdf(tasks, db.projects, db.employees, milestones, reportDate);
    recordExportLog(fn);
    pushToast('success', 'Đã xuất PDF Gantt', fn);
  };

  return (
    <div className="space-y-4">
      {/* Controls Bar */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Lọc Gantt theo dự án"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="max-w-[200px] rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-800"
          >
            <option value="Tất cả">Tất cả dự án ({db.projects.length})</option>
            {db.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc Gantt theo nhân viên"
            value={employeeFilter}
            onChange={(e) => setEmployeeFilter(e.target.value)}
            className="max-w-[165px] rounded-lg border border-[#DCE2EC] bg-slate-50/60 px-2.5 py-2 text-xs font-medium text-slate-800 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
          >
            <option value="Tất cả">Tất cả nhân sự</option>
            {db.employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.fullName}
              </option>
            ))}
          </select>

          {/* Zoom granularity */}
          <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-1" role="group" aria-label="Chế độ xem thời gian">
            {(Object.keys(ZOOM_LABELS) as ZoomMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setZoomMode(mode);
                  setScaleMultiplier(1);
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                  zoomMode === mode
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {ZOOM_LABELS[mode]}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setScaleMultiplier((s) => Math.max(0.6, +(s - 0.2).toFixed(1)))}
              aria-label="Thu nhỏ biểu đồ Gantt"
              className="rounded-lg border border-[#DCE2EC] bg-white p-1.5 text-slate-700 hover:bg-slate-50"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setScaleMultiplier((s) => Math.min(2, +(s + 0.2).toFixed(1)))}
              aria-label="Phóng to biểu đồ Gantt"
              className="rounded-lg border border-[#DCE2EC] bg-white p-1.5 text-slate-700 hover:bg-slate-50"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportPng}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE2EC] bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <FileImage className="h-3.5 w-3.5" />
            <span>Xuất ảnh PNG</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1220] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Xuất Gantt PDF</span>
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-3.5 rounded-sm bg-[#1D4ED8]" />
            <span>Đúng hạn / Đang thực hiện</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-3.5 rounded-sm bg-emerald-600" />
            <span>Hoàn thành 100%</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-3.5 rounded-sm bg-red-600" />
            <span>Quá hạn / Chậm tiến độ</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="font-bold text-amber-600">◆</span>
            <span>Mốc tiến độ (Milestone)</span>
          </span>
        </div>
        <span className="text-[11px] text-slate-500">
          Kéo thanh công việc để đổi ngày · Kéo mép phải thanh để đổi thời lượng
        </span>
      </div>

      {/* Split Gantt Surface */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex overflow-x-auto">
          {/* Left Panel: Task List */}
          <div className="w-[360px] shrink-0 border-r border-slate-200 bg-white">
            <div className="flex h-12 items-center justify-between border-b border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700">
              <span>Công việc ({tasks.length})</span>
              <span>Thời gian · %</span>
            </div>
            <div>
              {tasks.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">
                  Không có công việc phù hợp bộ lọc.
                </p>
              ) : (
                tasks.map((t) => {
                  const proj = projMap.get(t.projectId);
                  const emp = empMap.get(t.assigneeId);
                  const overdue = isTaskOverdue(t, reportDate);
                  return (
                    <div
                      key={t.id}
                      style={{ height: ROW_H }}
                      className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 text-xs hover:bg-slate-50"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-slate-900">
                          <span className="font-mono text-slate-500">{t.code}</span> · {t.name}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {proj?.code} · {emp?.fullName ?? 'Chưa gán'}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-mono text-[11px] text-slate-600 tabular-nums">
                          {formatDateVN(t.plannedStart).slice(0, 5)}–{formatDateVN(t.plannedEnd).slice(0, 5)}
                        </p>
                        <p
                          className={`font-mono text-[11px] font-bold tabular-nums ${
                            overdue
                              ? 'text-red-600'
                              : t.progress >= 100
                              ? 'text-emerald-700'
                              : 'text-blue-700'
                          }`}
                        >
                          {t.progress}%
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Panel: Timeline Bars & SVG Dependencies */}
          <div className="relative flex-1 overflow-x-auto">
            <div style={{ width: timelineWidth }} className="relative">
              {/* Time Scale Header */}
              <div className="relative h-12 border-b border-slate-200 bg-slate-50">
                {ticks.map((tick) => (
                  <div
                    key={tick.date}
                    style={{ left: tick.offsetDays * pxPerDay }}
                    className="absolute top-0 bottom-0 border-l border-slate-200 pl-1.5 pt-3 font-mono text-[11px] text-slate-600 whitespace-nowrap"
                  >
                    {tick.label}
                  </div>
                ))}
              </div>

              {/* Milestones strip inside timeline */}
              {milestones.map((ms) => {
                const mx = dayOffsetFromMin(ms.dueDate) * pxPerDay;
                if (mx < 0 || mx > timelineWidth) return null;
                const rowIdx = tasks.findIndex((t) => t.projectId === ms.projectId);
                const topPx = (rowIdx >= 0 ? rowIdx : 0) * ROW_H + 4;
                return (
                  <div
                    key={ms.id}
                    style={{ left: mx, top: topPx }}
                    title={`${ms.code}: ${ms.name} (${formatDateVN(ms.dueDate)}) · ${ms.status}`}
                    className="pointer-events-none absolute z-20 -translate-x-1/2 text-xs font-bold text-amber-600"
                  >
                    ◆
                  </div>
                );
              })}

              {/* Today Report Line */}
              {reportOffsetPx >= 0 && reportOffsetPx <= timelineWidth && (
                <div
                  style={{ left: reportOffsetPx }}
                  className="pointer-events-none absolute top-12 bottom-0 z-10 border-l-2 border-dashed border-red-500"
                >
                  <span className="ml-1 rounded bg-red-600 px-1 py-0.5 font-mono text-[10px] font-semibold text-white">
                    {formatDateVN(reportDate).slice(0, 5)}
                  </span>
                </div>
              )}

              {/* SVG Dependency Arrows */}
              <svg
                className="pointer-events-none absolute top-12 left-0 z-10"
                width={timelineWidth}
                height={Math.max(100, tasks.length * ROW_H)}
              >
                <defs>
                  <marker
                    id="gantt-arrow"
                    markerWidth="6"
                    markerHeight="6"
                    refX="5"
                    refY="3"
                    orient="auto"
                  >
                    <path d="M0,0 L6,3 L0,6 Z" fill="#64748B" />
                  </marker>
                </defs>
                {tasks.map((task, idx) =>
                  task.predecessorIds.map((predId) => {
                    const predIdx = taskRowIndex.get(predId);
                    if (predIdx === undefined) return null;
                    const pred = tasks[predIdx];
                    const x1 =
                      (dayOffsetFromMin(pred.plannedEnd) + 1) * pxPerDay;
                    const y1 = predIdx * ROW_H + ROW_H / 2;
                    const x2 = dayOffsetFromMin(task.plannedStart) * pxPerDay;
                    const y2 = idx * ROW_H + ROW_H / 2;
                    const midX = x1 + 10;
                    const pathD = `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`;
                    return (
                      <path
                        key={`${predId}-${task.id}`}
                        d={pathD}
                        fill="none"
                        stroke="#64748B"
                        strokeWidth={1.3}
                        markerEnd="url(#gantt-arrow)"
                      />
                    );
                  })
                )}
              </svg>

              {/* Task Rows */}
              <div className="relative">
                {tasks.map((t) => {
                  const activeDates =
                    dragPreview && dragPreview.taskId === t.id
                      ? { start: dragPreview.start, end: dragPreview.end }
                      : { start: t.plannedStart, end: t.plannedEnd };

                  const startOff = dayOffsetFromMin(activeDates.start);
                  const spanDays = calculateCalendarSpanDays(activeDates.start, activeDates.end);
                  const barLeft = Math.max(0, startOff * pxPerDay);
                  const barWidth = Math.max(22, spanDays * pxPerDay);
                  const overdue = isTaskOverdue(t, reportDate);
                  const editable = canEditTask(t);

                  const bgLight = overdue
                    ? 'bg-red-100 border-red-400'
                    : t.progress >= 100
                    ? 'bg-emerald-100 border-emerald-500'
                    : 'bg-blue-100 border-blue-500';

                  const bgFill = overdue
                    ? 'bg-red-600'
                    : t.progress >= 100
                    ? 'bg-emerald-600'
                    : 'bg-blue-600';

                  return (
                    <div
                      key={t.id}
                      style={{ height: ROW_H }}
                      className="relative border-b border-slate-100"
                    >
                      {/* Vertical Grid lines */}
                      {ticks.map((tick) => (
                        <div
                          key={tick.date}
                          style={{ left: tick.offsetDays * pxPerDay }}
                          className="pointer-events-none absolute top-0 bottom-0 border-l border-slate-100"
                        />
                      ))}

                      {/* Interactive Task Bar */}
                      <div
                        style={{ left: barLeft, width: barWidth, top: 9, height: 26 }}
                        onPointerDown={(e) => handleBarPointerDown(e, t, 'move')}
                        onPointerMove={handleBarPointerMove}
                        onPointerUp={handleBarPointerUp}
                        title={`${t.code}: ${t.name} (${formatDateVN(activeDates.start)} → ${formatDateVN(activeDates.end)}) · ${t.progress}%`}
                        className={`group absolute z-20 flex items-center overflow-hidden rounded border ${bgLight} ${
                          editable ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
                        }`}
                      >
                        <div
                          className={`h-full ${bgFill} transition-[width] duration-150`}
                          style={{ width: `${t.progress}%` }}
                        />
                        <span className="pointer-events-none absolute inset-0 flex items-center justify-between px-2 font-mono text-[11px] font-semibold text-slate-900">
                          <span className="truncate drop-shadow-sm">{t.code}</span>
                          <span>{t.progress}%</span>
                        </span>

                        {editable && (
                          <div
                            onPointerDown={(e) => handleBarPointerDown(e, t, 'resize-right')}
                            title="Kéo để thay đổi thời lượng"
                            className="absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize bg-slate-900/20 opacity-0 group-hover:opacity-100"
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
