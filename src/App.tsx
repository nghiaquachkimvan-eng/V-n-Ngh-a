/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AlertsLogsView } from './components/AlertsLogsView';
import { BackupRestoreModal } from './components/BackupRestoreModal';
import { BudgetView } from './components/BudgetView';
import { ConfirmModal } from './components/ConfirmModal';
import { DashboardView } from './components/DashboardView';
import { ExcelImportModal } from './components/ExcelImportModal';
import { GanttView } from './components/GanttView';
import { Layout } from './components/Layout';
import { LoginScreen } from './components/LoginScreen';
import { MilestonesView } from './components/MilestonesView';
import { MultiProjectView } from './components/MultiProjectView';
import { ProjectDetailView } from './components/ProjectDetailView';
import { ProjectsView } from './components/ProjectsView';
import { ReportsView } from './components/ReportsView';
import { ResourcesView } from './components/ResourcesView';
import { TasksView } from './components/TasksView';
import { ToastContainer } from './components/ToastContainer';
import { UsersView } from './components/UsersView';
import { AppProvider, useApp } from './context/AppContext';

const MainShell: React.FC = () => {
  const { loading, activeUser, route } = useApp();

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
    }
  };

  return (
    <>
      <Layout>{renderRoute()}</Layout>
      <ExcelImportModal />
      <BackupRestoreModal />
      <ConfirmModal />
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
