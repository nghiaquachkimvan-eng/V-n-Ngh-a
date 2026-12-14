/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AlertsLogsView } from './components/AlertsLogsView';
import { AuditLogView } from './components/AuditLogView';
import { BackupRestoreModal } from './components/BackupRestoreModal';
import { BudgetView } from './components/BudgetView';
import { ConfirmModal } from './components/ConfirmModal';
import { ConflictResolveModal } from './components/ConflictResolveModal';
import { DashboardView } from './components/DashboardView';
import { ExcelImportModal } from './components/ExcelImportModal';
import { GanttView } from './components/GanttView';
import { Layout } from './components/Layout';
import { LoginScreen } from './components/LoginScreen';
import { MilestonesView } from './components/MilestonesView';
import { MultiProjectView } from './components/MultiProjectView';
import { PermissionMatrixView } from './components/PermissionMatrixView';
import { ProjectDetailView } from './components/ProjectDetailView';
import { ProjectsView } from './components/ProjectsView';
import { ReportsView } from './components/ReportsView';
import { ResourcesView } from './components/ResourcesView';
import { SecuritySettingsView } from './components/SecuritySettingsView';
import { SetupOwnerScreen } from './components/SetupOwnerScreen';
import { TasksView } from './components/TasksView';
import { ToastContainer } from './components/ToastContainer';
import { UsersView } from './components/UsersView';
import { AppProvider, useApp } from './context/AppContext';

const MainShell: React.FC = () => {
  const {
    loading,
    serverMode,
    needsSetup,
    activeUser,
    route,
    completeServerLogin,
    syncConflicts,
    conflictModalOpen,
    setConflictModalOpen,
    resolveConflict,
  } = useApp();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          <p className="mt-3 text-sm font-medium text-slate-600">
            Đang khởi tạo cơ sở dữ liệu tiến độ đa dự án...
          </p>
        </div>
      </div>
    );
  }

  if (serverMode && needsSetup) {
    return (
      <>
        <SetupOwnerScreen onSetupComplete={(payload) => void completeServerLogin(payload)} />
        <ToastContainer />
      </>
    );
  }

  if (!activeUser) {
    return (
      <>
        <LoginScreen />
        <ToastContainer />
      </>
    );
  }

  const renderRoute = () => {
    switch (route) {
      case 'dashboard':
        return <DashboardView />;
      case 'projects':
        return <ProjectsView />;
      case 'project-detail':
        return <ProjectDetailView />;
      case 'tasks':
        return <TasksView />;
      case 'gantt':
        return <GanttView />;
      case 'multiproject':
        return <MultiProjectView />;
      case 'resources':
        return <ResourcesView />;
      case 'milestones':
        return <MilestonesView />;
      case 'budget':
        return <BudgetView />;
      case 'alerts':
        return <AlertsLogsView />;
      case 'reports':
        return <ReportsView />;
      case 'users':
        return <UsersView />;
      case 'permissions':
        return <PermissionMatrixView />;
      case 'audit':
        return <AuditLogView />;
      case 'security':
        return <SecuritySettingsView />;
    }
  };

  return (
    <>
      <Layout>{renderRoute()}</Layout>
      <ExcelImportModal />
      <BackupRestoreModal />
      <ConfirmModal />
      {conflictModalOpen && (
        <ConflictResolveModal
          conflicts={syncConflicts}
          onResolve={resolveConflict}
          onClose={() => setConflictModalOpen(false)}
        />
      )}
      <ToastContainer />
    </>
  );
};

export default function App() {
  return (
    <AppProvider>
      <MainShell />
    </AppProvider>
  );
}
