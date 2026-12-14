import React, { useEffect, useMemo, useState } from 'react';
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
  History,
  KeyRound,
  Layers,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Search,
  Shield,
  ShieldCheck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AppRoute, PermissionModule } from '../types/pm';
import { exportFullWorkbookExcel } from '../utils/excelService';
import { resolveUserParty } from '../utils/partyAuth';
import { CommandPalette } from './CommandPalette';
import { SyncStatusBar } from './SyncStatusBar';

interface NavItem {
  id: AppRoute;
  label: string;
  group: string;
  icon: React.FC<{ className?: string }>;
  module?: PermissionModule;
}

const NAV_GROUPS: Array<{ key: string; label: string; items: NavItem[] }> = [
  {
    key: 'planning',
    label: 'Điều phối',
    items: [
      { id: 'dashboard', label: 'Tổng quan', group: 'Điều phối', icon: LayoutDashboard },
      { id: 'multiproject', label: 'Đa dự án', group: 'Điều phối', icon: Layers, module: 'projects' },
      { id: 'projects', label: 'Dự án', group: 'Điều phối', icon: FolderKanban, module: 'projects' },
      { id: 'tasks', label: 'Công việc', group: 'Điều phối', icon: ListChecks, module: 'tasks' },
      { id: 'gantt', label: 'Biểu đồ Gantt', group: 'Điều phối', icon: CalendarRange, module: 'gantt' },
    ],
  },
  {
    key: 'operations',
    label: 'Vận hành',
    items: [
      { id: 'resources', label: 'Nguồn lực', group: 'Vận hành', icon: Users, module: 'resources' },
      { id: 'milestones', label: 'Mốc tiến độ', group: 'Vận hành', icon: Flag, module: 'milestones' },
      { id: 'budget', label: 'Ngân sách', group: 'Vận hành', icon: Coins, module: 'budget' },
    ],
  },
  {
    key: 'insights',
    label: 'Phân tích',
    items: [
      { id: 'alerts', label: 'Cảnh báo', group: 'Phân tích', icon: AlertTriangle },
      { id: 'reports', label: 'Báo cáo', group: 'Phân tích', icon: BarChart3, module: 'reports' },
    ],
  },
  {
    key: 'admin',
    label: 'Quản trị',
    items: [
      { id: 'users', label: 'Tài khoản', group: 'Quản trị', icon: Shield, module: 'users' },
      { id: 'permissions', label: 'Phân quyền', group: 'Quản trị', icon: KeyRound, module: 'users' },
      { id: 'audit', label: 'Nhật ký', group: 'Quản trị', icon: History, module: 'audit' },
      { id: 'security', label: 'Bảo mật & Phiên', group: 'Quản trị', icon: ShieldCheck },
    ],
  },
];

const ROUTE_TITLES: Record<AppRoute, string> = {
  dashboard: 'Tổng quan',
  projects: 'Quản lý dự án',
  'project-detail': 'Chi tiết dự án',
  tasks: 'Công việc phân cấp',
  gantt: 'Biểu đồ tiến độ Gantt',
  multiproject: 'Điều phối đa dự án',
  resources: 'Nguồn lực & Nhân sự',
  milestones: 'Mốc tiến độ',
  budget: 'Ngân sách & Chi phí',
  alerts: 'Cảnh báo & Thông báo',
  reports: 'Báo cáo & Thống kê',
  users: 'Tài khoản các bên',
  permissions: 'Ma trận phân quyền',
  audit: 'Nhật ký kiểm toán',
  security: 'Bảo mật & Phiên đăng nhập',
};

function getInitials(name?: string): string {
  if (!name) return 'MP';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

const BrandMark: React.FC = () => (
  <svg
    viewBox="0 0 32 32"
    className="h-7 w-7 shrink-0"
    aria-hidden="true"
  >
    <rect x="0" y="0" width="32" height="32" rx="8" fill="#1D4ED8" />
    <rect x="6" y="8" width="14" height="3.5" rx="1.75" fill="#FFFFFF" />
    <rect x="10" y="14.25" width="16" height="3.5" rx="1.75" fill="#93C5FD" />
    <rect x="6" y="20.5" width="11" height="3.5" rx="1.75" fill="#FFFFFF" opacity="0.85" />
    <polygon points="22.5,19.7 25,22.2 22.5,24.7 20,22.2" fill="#FBBF24" />
  </svg>
);

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    db,
    activeUser,
    route,
    selectedProjectId,
    navigate,
    logout,
    alerts,
    securityAlerts,
    readAlertIds,
    reportDate,
    setReportDate,
    setImportModalOpen,
    setBackupModalOpen,
    pushToast,
    recordExportLog,
    hasPermission,
    syncConnectionState,
    pendingSyncCount,
    syncConflicts,
    onlineUsers,
    syncNow,
    setConflictModalOpen,
    serverMode,
  } = useApp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const unreadAlerts =
    alerts.filter((a) => !readAlertIds.has(a.id)).length +
    securityAlerts.filter((a) => !a.read).length;
  const selectedProj = db?.projects.find((p) => p.id === selectedProjectId);

  const visibleGroups = useMemo(() => {
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.module || hasPermission(item.module, 'view')),
    })).filter((g) => g.items.length > 0);
  }, [hasPermission]);

  const flatVisibleRoutes = useMemo(
    () =>
      visibleGroups.flatMap((g) =>
        g.items.map((i) => ({ id: i.id, label: i.label, group: g.label, module: i.module }))
      ),
    [visibleGroups]
  );

  const canImportExcel =
    hasPermission('projects', 'importExcel') || hasPermission('tasks', 'importExcel');
  const canExportExcel = hasPermission('reports', 'export');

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
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-3" aria-label="Điều hướng chính">
      {visibleGroups.map((group) => (
        <div key={group.key} className="space-y-0.5">
          {(!collapsed || isMobile) && (
            <p className="mb-1.5 px-2.5 text-[11px] font-medium tracking-wide text-slate-400">
              {group.label}
            </p>
          )}
          {group.items.map((item) => {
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
                aria-current={active ? 'page' : undefined}
                className={`group flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium whitespace-nowrap ${
                  active
                    ? 'bg-white/10 text-white'
                    : 'text-slate-300/85 hover:bg-white/[0.06] hover:text-white'
                } ${collapsed && !isMobile ? 'justify-center px-0' : ''}`}
              >
                <span className={`flex items-center gap-2.5 overflow-hidden ${collapsed && !isMobile ? 'justify-center' : ''}`}>
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-blue-400' : 'text-slate-400 group-hover:text-slate-200'
                    }`}
                  />
                  {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                </span>
                {item.id === 'alerts' && unreadAlerts > 0 && (!collapsed || isMobile) && (
                  <span className="font-mono text-[11px] font-semibold text-amber-300 tabular-nums">
                    {unreadAlerts}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#F4F5F7] text-[#0F172A]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-slate-800/80 bg-[#0B1220] text-white transition-[width] duration-200 lg:flex no-print ${
          collapsed ? 'w-[68px]' : 'w-[248px]'
        }`}
      >
        {/* Brand Row */}
        <div className="flex h-16 items-center justify-between px-4">
          {!collapsed ? (
            <button
              type="button"
              onClick={() => navigate('dashboard')}
              className="flex min-w-0 items-center gap-2.5 text-left"
            >
              <BrandMark />
              <span className="font-display truncate text-[15px] font-bold tracking-tight text-white">
                MPMS
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('dashboard')}
              aria-label="Về trang tổng quan"
              className="mx-auto"
            >
              <BrandMark />
            </button>
          )}
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Thu gọn menu bên trái"
              className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Expand button when collapsed */}
        {collapsed && (
          <div className="flex justify-center pb-2">
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Mở rộng menu bên trái"
              className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Quick Search / Command Palette Trigger */}
        <div className="px-3 pb-2">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Tìm nhanh (Ctrl+K)"
            className={`flex w-full items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2 text-xs text-slate-300 hover:border-white/20 hover:bg-white/[0.08] ${
              collapsed ? 'justify-center px-0' : 'justify-between'
            }`}
          >
            <span className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              {!collapsed && <span className="text-slate-300">Tìm nhanh...</span>}
            </span>
            {!collapsed && (
              <kbd className="font-mono text-[10px] text-slate-400">Ctrl K</kbd>
            )}
          </button>
        </div>

        {renderSidebarNav(false)}

        {/* Footer Profile & Utilities */}
        <div className="border-t border-white/10 p-3 space-y-2">
          {!collapsed && activeUser && (
            <button
              type="button"
              onClick={() => navigate('security')}
              className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left hover:bg-white/[0.06]"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600/25 font-display text-xs font-bold text-blue-300">
                {getInitials(activeUser.fullName)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-white">
                  {activeUser.fullName}
                </span>
                <span className="block truncate text-[11px] text-slate-400">
                  {activeUser.role} · {resolveUserParty(activeUser)}
                </span>
              </span>
            </button>
          )}
          <div className={`flex items-center gap-1 ${collapsed ? 'flex-col' : ''}`}>
            <button
              type="button"
              onClick={() => setBackupModalOpen(true)}
              title="Sao lưu & Phục hồi dữ liệu"
              aria-label="Sao lưu và phục hồi dữ liệu"
              className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-300 hover:bg-white/[0.08] hover:text-white ${
                collapsed ? 'w-full' : 'flex-1'
              }`}
            >
              <DatabaseBackup className="h-3.5 w-3.5 shrink-0" />
              {!collapsed && <span className="truncate">Sao lưu</span>}
            </button>
            <button
              type="button"
              onClick={logout}
              title="Đăng xuất"
              aria-label="Đăng xuất khỏi hệ thống"
              className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-300 hover:bg-red-500/15 hover:text-red-300 ${
                collapsed ? 'w-full' : 'flex-1'
              }`}
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              {!collapsed && <span className="truncate">Đăng xuất</span>}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="animate-ui-in relative flex w-72 max-w-[85vw] flex-col bg-[#0B1220] text-white">
            <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
              <div className="flex items-center gap-2.5">
                <BrandMark />
                <span className="font-display text-sm font-bold text-white">MPMS</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Đóng menu điều hướng"
                className="rounded-md p-1.5 text-slate-300 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderSidebarNav(true)}
            <div className="border-t border-white/10 p-3 space-y-1.5">
              {activeUser && (
                <div className="flex items-center gap-2.5 px-2 pb-1">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600/25 font-display text-xs font-bold text-blue-300">
                    {getInitials(activeUser.fullName)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">
                      {activeUser.fullName}
                    </p>
                    <p className="truncate text-[11px] text-slate-400">{activeUser.role}</p>
                  </div>
                </div>
              )}
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    setBackupModalOpen(true);
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10"
                >
                  <DatabaseBackup className="h-3.5 w-3.5" />
                  <span>Sao lưu</span>
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-red-500/20 hover:text-red-200"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Đăng xuất</span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Single-Line Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[#E2E6EE] bg-white/90 px-4 backdrop-blur-md sm:h-16 lg:px-7 no-print">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Mở menu điều hướng"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm whitespace-nowrap">
              {route === 'project-detail' && selectedProj ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('projects')}
                    className="hidden text-slate-500 hover:text-slate-900 sm:inline"
                  >
                    Dự án
                  </button>
                  <span className="hidden text-slate-300 sm:inline" aria-hidden="true">/</span>
                  <h1 className="font-display truncate text-[15px] font-bold tracking-tight text-slate-900 sm:text-base">
                    {selectedProj.name}
                  </h1>
                </>
              ) : (
                <h1 className="font-display truncate text-[15px] font-bold tracking-tight text-slate-900 sm:text-[17px]">
                  {ROUTE_TITLES[route]}
                </h1>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 sm:gap-2.5">
            {serverMode && (
              <SyncStatusBar
                connectionState={syncConnectionState}
                pendingCount={pendingSyncCount}
                conflictCount={syncConflicts.length}
                onlineUsers={onlineUsers}
                onSyncNow={() => void syncNow()}
                onOpenConflicts={() => setConflictModalOpen(true)}
              />
            )}

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Tìm nhanh dự án và phân hệ"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
            >
              <Search className="h-4 w-4" />
            </button>

            <div className="hidden items-center gap-1.5 md:flex">
              <label
                htmlFor="global-report-date"
                className="sr-only"
              >
                Ngày báo cáo
              </label>
              <input
                id="global-report-date"
                type="date"
                title="Ngày đánh giá tiến độ"
                value={reportDate}
                onChange={(e) => e.target.value && setReportDate(e.target.value)}
                className="rounded-lg border border-[#DCE2EC] bg-slate-50/70 px-2.5 py-1.5 font-mono text-xs text-slate-700 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            {canImportExcel && (
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                aria-label="Nhập dữ liệu Excel"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE2EC] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Nhập Excel</span>
              </button>
            )}

            {canExportExcel && (
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={exporting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{exporting ? 'Đang xuất...' : 'Xuất Excel'}</span>
              </button>
            )}
          </div>
        </header>

        {/* Forced password change banner */}
        {activeUser?.mustChangePassword && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 lg:px-7 no-print">
            <span>
              <strong>Yêu cầu bảo mật:</strong> Bạn đang dùng mật khẩu tạm. Hãy đổi sang mật khẩu mạnh mới ngay để tiếp tục an toàn.
            </span>
            <button
              type="button"
              onClick={() => navigate('security')}
              className="rounded-md bg-amber-700 px-3 py-1 font-semibold text-white hover:bg-amber-800 whitespace-nowrap"
            >
              Đổi mật khẩu
            </button>
          </div>
        )}

        <main className="flex-1 px-4 py-5 lg:px-7 lg:py-6">
          <div key={route} className="animate-ui-in mx-auto max-w-[1380px]">
            {children}
          </div>
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        routes={flatVisibleRoutes}
        projects={db?.projects ?? []}
        tasks={db?.tasks ?? []}
        onSelectRoute={(r, projId) => navigate(r, projId)}
      />
    </div>
  );
};
