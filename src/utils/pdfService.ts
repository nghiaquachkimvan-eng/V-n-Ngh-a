import { jsPDF } from 'jspdf';
import type { Employee, Milestone, Project, Task } from '../types/pm';
import { formatDateVN, isTaskOverdue } from './scheduling';

export interface PdfTableReportOptions {
  title: string;
  subtitle: string;
  reportDate: string;
  summaryPairs: Array<{ label: string; value: string }>;
  columns: string[];
  rows: string[][];
  fileName: string;
}

/**
 * Renders crisp Vietnamese typography onto high-DPI offscreen canvases (2x scale)
 * and packages multi-page A4 Landscape PDF with header, export date, summary, table, and page numbers.
 */
export async function exportReportToPdf(options: PdfTableReportOptions): Promise<string> {
  const PAGE_W = 1600;
  const PAGE_H = 1130;
  const MARGIN = 64;
  const ROW_H = 38;
  const TABLE_W = PAGE_W - MARGIN * 2;
  const colW = TABLE_W / Math.max(1, options.columns.length);

  const pages: HTMLCanvasElement[] = [];

  const createPageCanvas = (pageNum: number, isFirstPage: boolean) => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d')!;

    // White background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    // Top Navy Accent Header Bar
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, PAGE_W, 88);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 22px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText('MULTI-PROJECT MANAGEMENT SYSTEM · BÁO CÁO QUẢN TRỊ', MARGIN, 42);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '14px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(`Ngày xuất: ${formatDateVN(options.reportDate)}`, PAGE_W - MARGIN - 190, 42);
    ctx.fillText(options.subtitle, MARGIN, 68);

    let y = 128;

    if (isFirstPage) {
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 28px "Plus Jakarta Sans", Arial, sans-serif';
      ctx.fillText(options.title, MARGIN, y);
      y += 32;

      // Summary grid
      if (options.summaryPairs.length > 0) {
        const boxCount = Math.min(4, options.summaryPairs.length);
        const boxW = (TABLE_W - (boxCount - 1) * 16) / boxCount;
        options.summaryPairs.slice(0, 4).forEach((pair, idx) => {
          const bx = MARGIN + idx * (boxW + 16);
          ctx.fillStyle = '#F8FAFC';
          ctx.fillRect(bx, y, boxW, 74);
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(bx, y, boxW, 74);

          ctx.fillStyle = '#475569';
          ctx.font = '13px "Plus Jakarta Sans", Arial, sans-serif';
          ctx.fillText(pair.label, bx + 16, y + 26);

          ctx.fillStyle = '#0F172A';
          ctx.font = 'bold 20px "Plus Jakarta Sans", Arial, sans-serif';
          ctx.fillText(pair.value, bx + 16, y + 54);
        });
        y += 96;
      }
    }

    // Table header
    ctx.fillStyle = '#1E3A8A';
    ctx.fillRect(MARGIN, y, TABLE_W, 42);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 13px "Plus Jakarta Sans", Arial, sans-serif';
    options.columns.forEach((col, ci) => {
      ctx.fillText(col.slice(0, 22), MARGIN + ci * colW + 10, y + 26);
    });

    pages.push(canvas);
    return { canvas, ctx, startY: y + 42, pageNum };
  };

  let current = createPageCanvas(1, true);
  let y = current.startY;

  options.rows.forEach((row, rIdx) => {
    if (y + ROW_H > PAGE_H - 72) {
      current = createPageCanvas(pages.length + 1, false);
      y = current.startY;
    }
    const { ctx } = current;
    if (rIdx % 2 === 1) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(MARGIN, y, TABLE_W, ROW_H);
    }
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(MARGIN, y + ROW_H);
    ctx.lineTo(MARGIN + TABLE_W, y + ROW_H);
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = '13px "Plus Jakarta Sans", Arial, sans-serif';
    row.forEach((cellVal, ci) => {
      const maxChars = Math.max(8, Math.floor((colW - 18) / 7));
      const txt = cellVal.length > maxChars ? `${cellVal.slice(0, maxChars - 1)}…` : cellVal;
      ctx.fillText(txt, MARGIN + ci * colW + 10, y + 24);
    });

    y += ROW_H;
  });

  // Stamp page numbers on every page
  const totalPages = pages.length;
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();

  pages.forEach((canvas, idx) => {
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#64748B';
    ctx.font = '13px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(`Hệ thống Quản lý Tiến độ Đa Dự Án`, MARGIN, PAGE_H - 28);
    ctx.fillText(`Trang ${idx + 1} / ${totalPages}`, PAGE_W - MARGIN - 90, PAGE_H - 28);

    if (idx > 0) pdf.addPage();
    const imgData = canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', 0, 0, pdfW, pdfH);
  });

  pdf.save(options.fileName);
  return options.fileName;
}

export function renderGanttCanvasSnapshot(
  tasks: Task[],
  projects: Project[],
  employees: Employee[],
  milestones: Milestone[],
  reportDate: string
): HTMLCanvasElement {
  const projMap = new Map(projects.map((p) => [p.id, p]));
  const empMap = new Map(employees.map((e) => [e.id, e]));

  const allDates = tasks.flatMap((t) => [t.plannedStart, t.plannedEnd]).filter(Boolean).sort();
  const minDate = allDates[0] || reportDate;
  const maxDate = allDates[allDates.length - 1] || reportDate;
  const minMs = Date.parse(`${minDate}T00:00:00Z`);
  const maxMs = Math.max(minMs + 7 * 86400000, Date.parse(`${maxDate}T00:00:00Z`));
  const totalDays = Math.max(1, Math.round((maxMs - minMs) / 86400000) + 1);

  const LEFT_W = 420;
  const TIMELINE_W = 1080;
  const WIDTH = LEFT_W + TIMELINE_W + 40;
  const ROW_H = 36;
  const HEADER_H = 110;
  const HEIGHT = Math.max(460, HEADER_H + tasks.length * ROW_H + 90);

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, WIDTH, 64);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 20px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('BIỂU ĐỒ TIẾN ĐỘ GANTT ĐA DỰ ÁN', 28, 40);
  ctx.font = '13px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText(`Ngày báo cáo: ${formatDateVN(reportDate)} · Phạm vi: ${formatDateVN(minDate)} - ${formatDateVN(maxDate)}`, WIDTH - 440, 40);

  // Column header
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(0, 64, WIDTH, 46);
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 13px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Công việc / Dự án / Phụ trách', 24, 92);
  ctx.fillText('Trục thời gian kế hoạch', LEFT_W + 16, 92);

  // Today marker line
  const repMs = Date.parse(`${reportDate}T00:00:00Z`);
  if (repMs >= minMs && repMs <= maxMs) {
    const rx = LEFT_W + ((repMs - minMs) / (totalDays * 86400000)) * TIMELINE_W;
    ctx.strokeStyle = '#DC2626';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(rx, 110);
    ctx.lineTo(rx, HEIGHT - 40);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  tasks.forEach((task, idx) => {
    const y = HEADER_H + idx * ROW_H;
    if (idx % 2 === 1) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, y, WIDTH, ROW_H);
    }
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(0, y + ROW_H);
    ctx.lineTo(WIDTH, y + ROW_H);
    ctx.stroke();

    const proj = projMap.get(task.projectId);
    const emp = empMap.get(task.assigneeId);
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 12px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(`${task.code} · ${task.name.slice(0, 34)}`, 20, y + 16);
    ctx.fillStyle = '#64748B';
    ctx.font = '11px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(`${proj?.code ?? ''} · ${emp?.fullName ?? 'Chưa gán'}`, 20, y + 30);

    const sMs = Date.parse(`${task.plannedStart}T00:00:00Z`);
    const eMs = Date.parse(`${task.plannedEnd}T00:00:00Z`);
    const barX = LEFT_W + ((sMs - minMs) / (totalDays * 86400000)) * TIMELINE_W;
    const barW = Math.max(18, (((eMs - sMs) / 86400000 + 1) / totalDays) * TIMELINE_W);
    const overdue = isTaskOverdue(task, reportDate);

    ctx.fillStyle = overdue ? '#FEE2E2' : task.progress >= 100 ? '#DCFCE7' : '#DBEAFE';
    ctx.fillRect(barX, y + 8, barW, 20);

    ctx.fillStyle = overdue ? '#DC2626' : task.progress >= 100 ? '#16A34A' : '#2563EB';
    ctx.fillRect(barX, y + 8, (barW * task.progress) / 100, 20);

    ctx.strokeStyle = overdue ? '#B91C1C' : task.progress >= 100 ? '#15803D' : '#1D4ED8';
    ctx.strokeRect(barX, y + 8, barW, 20);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 11px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(`${task.progress}%`, barX + barW + 6, y + 22);
  });

  // Milestones footer legend
  const legendY = HEIGHT - 30;
  ctx.fillStyle = '#475569';
  ctx.font = '12px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(`Mốc tiến độ liên quan: ${milestones.length} mốc · Xanh lá: Hoàn thành · Xanh dương: Đúng hạn · Đỏ: Trễ hạn`, 24, legendY);

  return canvas;
}

export function exportGanttToPng(
  tasks: Task[],
  projects: Project[],
  employees: Employee[],
  milestones: Milestone[],
  reportDate: string
): string {
  const canvas = renderGanttCanvasSnapshot(tasks, projects, employees, milestones, reportDate);
  const url = canvas.toDataURL('image/png');
  const fileName = `GANTT_TIEN_DO_${reportDate.replace(/-/g, '')}.png`;
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return fileName;
}

export function exportGanttToPdf(
  tasks: Task[],
  projects: Project[],
  employees: Employee[],
  milestones: Milestone[],
  reportDate: string
): string {
  const canvas = renderGanttCanvasSnapshot(tasks, projects, employees, milestones, reportDate);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();
  const ratio = Math.min(pdfW / canvas.width, pdfH / canvas.height);
  const w = canvas.width * ratio;
  const h = canvas.height * ratio;
  pdf.addImage(canvas.toDataURL('image/png'), 'PNG', (pdfW - w) / 2, 16, w, h - 16);
  const fileName = `GANTT_TIEN_DO_${reportDate.replace(/-/g, '')}.pdf`;
  pdf.save(fileName);
  return fileName;
}
