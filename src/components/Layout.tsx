import React, { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Coins,
  DatabaseBackup,
  Download,
  Flag,
  FolderKanban,
  Layers,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Shield,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AppRoute } from '../types/pm';
import { exportFullWorkbookExcel } from '../utils/excelService';
import { resolveUserParty } from '../utils/partyAuth';

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.FC<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'multiproject', label: 'Đa dự án', icon: Layers },
  { id: 'projects', label: 'Quản lý dự án', icon: FolderKanban },
  { id: 'tasks', label: 'Công việc', icon: ListChecks },
  { id: 'gantt', label: 'Biểu đồ Gantt', icon: CalendarRange },
  { id: 'resources', label: 'Nguồn lực', icon: Users },
  { id: 'milestones', label: 'Mốc tiến độ', icon: Flag },
  { id: 'budget', label: 'Chi phí & Ngân sách', icon: Coins },
  { id: 'alerts', label: 'Cảnh báo & Nhật ký', icon: AlertTriangle },
  { id: 'reports', label: 'Báo cáo & Thống kê', icon: BarChart3 },
  { id: 'users', label: 'Phân quyền & Tài khoản', icon: Shield },
];

const ROUTE_TITLES: Record<AppRoute, string> = {
  dashboard: 'Tổng quan hệ thống',
  projects: 'Quản lý dự án',
  'project-detail': 'Chi tiết dự án',
  tasks: 'Quản lý công việc phân cấp',
  gantt: 'Biểu đồ tiến độ Gantt',
  multiproject: 'Điều phối tiến độ đa dự án',
  resources: 'Quản lý nguồn lực & Nhân sự',
  milestones: 'Quản lý mốc tiến độ (Milestone)',
  budget: 'Quản lý chi phí và ngân sách',
  alerts: 'Cảnh báo tự động & Nhật ký hoạt động',
  reports: 'Báo cáo và thống kê tổng hợp',
  users: 'Quản lý tài khoản và phân quyền',
};

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    db,
    activeUser,
    route,
    selectedProjectId,
    navigate,
    logout,
    alerts,
    readAlertIds,
    reportDate,
    setReportDate,
    setImportModalOpen,
    setBackupModalOpen,
    pushToast,
    recordExportLog,
    isViewerOnly,
  } = useApp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const unreadAlerts = alerts.filter((a) => !readAlertIds.has(a.id)).length;
  const selectedProj = db?.projects.find((p) => p.id === selectedProjectId);

  const handleExportExcel = async () => {
    if (!db || exporting) return;
    setExporting(true);
    try {
      const fileName = await exportFullWorkbookExcel(db, reportDate);
      recordExportLog(fileName);
      pushToast('success', 'Xuất Excel thành công', `Đã tải xuống ${fileName} (10 Sheet).`);
    } catch (err) {
      pushToast('error', 'Lỗi xuất Excel', err instanceof Error ? err.message : 'Không thể xuất file.');
    } finally {
      setExporting(false);
    }
  };

  const renderSidebarNav = (isMobile: boolean) => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3" aria-label="Điều hướng chính">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active =
          route === item.id || (item.id === 'projects' && route === 'project-detail');
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              navigate(item.id);
              if (isMobile) setMobileOpen(false);
            }}
            title={collapsed && !isMobile ? item.label : undefined}
            className={`flex w-full items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
              active
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3 overflow-hidden">
              <Icon className="h-4 w-4 shrink-0" />
              {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
            </span>
            {item.id === 'alerts' && unreadAlerts > 0 && (!collapsed || isMobile) && (
              <span className="font-mono text-xs font-semibold text-amber-300 tabular-nums">
                {unreadAlerts}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar (Navy) */}
      <aside
        className={`hidden shrink-0 flex-col bg-[#0F1E36] text-white transition-all duration-200 lg:flex no-print ${
          collapsed ? 'w-[70px]' : 'w-[256px]'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800 px-3.5">
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-white">
                MPMS Enterprise
              </p>
              <p className="truncate text-[11px] text-slate-400">Quản lý Tiến độ Đa Dự án</p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? 'Mở rộng menu bên trái' : 'Thu gọn menu bên trái'}
            className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {renderSidebarNav(false)}

        <div className="border-t border-slate-800 p-3 space-y-1">
          {!collapsed && activeUser && (
            <div className="mb-2 px-1">
              <p className="truncate text-xs font-semibold text-white">{activeUser.fullName}</p>
              <p className="truncate text-[11px] text-slate-300">
                {resolveUserParty(activeUser)}
              </p>
              <p className="truncate text-[11px] text-slate-400">{activeUser.role}</p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setBackupModalOpen(true)}
            title={collapsed ? 'Sao lưu & Phục hồi dữ liệu' : undefined}
            aria-label="Sao lưu và phục hồi dữ liệu"
            className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white whitespace-nowrap"
          >
            <DatabaseBackup className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sao lưu & Phục hồi</span>}
          </button>
          <button
            type="button"
            onClick={logout}
            title={collapsed ? 'Đổi bên / Đăng nhập tài khoản khác' : undefined}
            aria-label="Đổi bên đăng nhập hoặc đăng xuất"
            className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white whitespace-nowrap"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Đổi bên / Đăng xuất</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative flex w-72 max-w-[85vw] flex-col bg-[#0F1E36] text-white">
            <div className="flex h-16 items-center justify-between border-b border-slate-800 px-4">
              <div>
                <p className="text-sm font-bold text-white">MPMS Enterprise</p>
                <p className="text-[11px] text-slate-400">Quản lý Tiến độ Đa Dự án</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Đóng menu điều hướng"
                className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderSidebarNav(true)}
            <div className="border-t border-slate-800 p-3 space-y-1">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setBackupModalOpen(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                <DatabaseBackup className="h-4 w-4" />
                <span>Sao lưu & Phục hồi</span>
              </button>
              <button
                type="button"
                onClick={logout}
                className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                <LogOut className="h-4 w-4" />
                <span>Đổi bên / Đăng xuất ({activeUser?.fullName})</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 lg:px-6 no-print">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Mở menu điều hướng"
              className="rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="hidden items-center gap-2 text-xs text-slate-500 whitespace-nowrap sm:flex">
                <span>Hệ thống Đa Dự án</span>
                <span aria-hidden="true">/</span>
                <span className="truncate font-medium text-slate-700">
                  {route === 'project-detail' && selectedProj
                    ? `${selectedProj.code} · ${selectedProj.name}`
                    : ROUTE_TITLES[route]}
                </span>
              </div>
              <h1 className="truncate text-sm font-bold text-slate-900 sm:text-base">
                {route === 'project-detail' && selectedProj
                  ? selectedProj.name
                  : ROUTE_TITLES[route]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 sm:gap-2.5">
            <div className="hidden items-center gap-2 md:flex">
              <label htmlFor="global-report-date" className="text-xs font-medium text-slate-500 whitespace-nowrap">
                Ngày báo cáo:
              </label>
              <input
                id="global-report-date"
                type="date"
                value={reportDate}
                onChange={(e) => e.target.value && setReportDate(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              />
            </div>

            {!isViewerOnly && (
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                aria-label="Nhập dữ liệu Excel"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 sm:px-3"
              >
                <Upload className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">NHẬP DỮ LIỆU EXCEL</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0 sm:px-3.5"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{exporting ? 'Đang xuất...' : 'XUẤT EXCEL'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">
          <div className="mx-auto max-w-[1360px]">{children}</div>
        </main>
      </div>
    </div>
  );
};
