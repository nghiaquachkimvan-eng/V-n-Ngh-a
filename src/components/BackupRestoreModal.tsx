import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  FolderOpen,
  HardDrive,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { ElectronAppInfo } from '../types/electron';
import { apiRequest } from '../utils/apiClient';
import {
  computeBackupCounts,
  exportBackupFile,
  parseAndValidateBackupJson,
  type BackupValidationResult,
} from '../utils/backupService';
import { ReAuthModal } from './ReAuthModal';

export const BackupRestoreModal: React.FC = () => {
  const {
    db,
    activeUser,
    serverMode,
    hasPermission,
    backupModalOpen,
    setBackupModalOpen,
    restoreFromBackup,
    recordBackupLog,
    refreshAuthContext,
    pushToast,
    syncStatus,
    syncNow,
  } = useApp();

  const [electronInfo, setElectronInfo] = useState<ElectronAppInfo | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [validation, setValidation] = useState<BackupValidationResult | null>(null);
  const [exporting, setExporting] = useState(false);
  const [reAuthOpen, setReAuthOpen] = useState(false);

  useEffect(() => {
    if (!backupModalOpen) return;
    if (window.electronAPI?.isElectron) {
      void window.electronAPI.getAppInfo().then(setElectronInfo);
    }
  }, [backupModalOpen]);

  if (!backupModalOpen || !db) return null;

  const canRestore = hasPermission('projects', 'restore') || activeUser?.role === 'Chủ sở hữu';
  const currentCounts = computeBackupCounts(db);

  const handleClose = () => {
    setValidation(null);
    setSelectedFileName('');
    setReAuthOpen(false);
    setBackupModalOpen(false);
  };

  const handleExportBackup = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const outcome = await exportBackupFile(db, electronInfo?.version ?? '1.0.0');
      if (outcome.canceled) {
        if (outcome.autoBackupPath) {
          pushToast('info', 'Đã lưu bản dự phòng tự động', outcome.autoBackupPath);
        }
        return;
      }
      const detail = outcome.savedPath
        ? `Lưu tại ${outcome.savedPath}`
        : `Tải xuống tệp ${outcome.fileName}`;
      recordBackupLog(detail);
      pushToast('success', 'Sao lưu dữ liệu thành công', detail);
    } catch (err) {
      pushToast(
        'error',
        'Lỗi sao lưu dữ liệu',
        err instanceof Error ? err.message : 'Không thể tạo tệp sao lưu.'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      setSelectedFileName(file.name);
      setValidation(parseAndValidateBackupJson(text));
    } catch {
      setSelectedFileName(file.name);
      setValidation({
        ok: false,
        errors: ['Không thể đọc nội dung tệp đã chọn.'],
      });
    }
  };

  const handleElectronOpen = async () => {
    if (!window.electronAPI?.isElectron) return;
    const res = await window.electronAPI.openBackupFile();
    if (res.canceled || !res.content) return;
    setSelectedFileName(res.filePath ?? 'Tệp sao lưu');
    setValidation(parseAndValidateBackupJson(res.content));
  };

  const handleConfirmRestoreClick = () => {
    if (!validation || !validation.ok || !canRestore) return;
    if (serverMode) {
      setReAuthOpen(true);
      return;
    }
    const { counts } = validation.preview;
    const summary = `Phục hồi ${counts.projects} dự án, ${counts.tasks} công việc, ${counts.employees} nhân sự từ ${selectedFileName}.`;
    restoreFromBackup(validation.snapshot, summary);
    handleClose();
  };

  const handleServerRestoreConfirm = async (
    reAuthPassword: string,
    reAuthTotpCode: string
  ): Promise<string | null> => {
    if (!validation || !validation.ok) return 'Tệp sao lưu không hợp lệ.';
    const res = await apiRequest<{ ok: boolean }>('/api/backup/restore', {
      method: 'POST',
      body: JSON.stringify({
        snapshot: validation.snapshot,
        fileName: selectedFileName,
        reAuthPassword,
        reAuthTotpCode,
      }),
    });
    if (!res.ok) return res.error || 'Không thể phục hồi dữ liệu trên máy chủ.';
    pushToast('success', 'Phục hồi dữ liệu máy chủ thành công', selectedFileName);
    await refreshAuthContext();
    handleClose();
    return null;
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="backup-restore-title"
      >
        <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2.5">
              <DatabaseBackup className="h-5 w-5 text-blue-600" />
              <h2 id="backup-restore-title" className="text-lg font-bold text-slate-900">
                Sao lưu & Phục hồi dữ liệu hệ thống
              </h2>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Đóng hộp thoại sao lưu"
              className="rounded p-1 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 space-y-5">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-start gap-3">
                <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900">
                      {syncStatus.serverEnabled
                        ? `Đang đồng bộ SQLite trực tuyến (Phiên bản #${syncStatus.revision})`
                        : 'Dữ liệu hiện tại đang lưu trữ cục bộ ngoại tuyến'}
                    </p>
                    {syncStatus.serverEnabled && (
                      <button
                        type="button"
                        onClick={() => void syncNow()}
                        disabled={syncStatus.syncing}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3 w-3 ${syncStatus.syncing ? 'animate-spin' : ''}`} />
                        <span>{syncStatus.syncing ? 'Đang đồng bộ...' : 'Đồng bộ ngay'}</span>
                      </button>
                    )}
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded border border-slate-200 bg-white px-2.5 py-1.5">
                      <p className="text-[11px] text-slate-500">Dự án</p>
                      <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {currentCounts.projects}
                      </p>
                    </div>
                    <div className="rounded border border-slate-200 bg-white px-2.5 py-1.5">
                      <p className="text-[11px] text-slate-500">Công việc</p>
                      <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {currentCounts.tasks}
                      </p>
                    </div>
                    <div className="rounded border border-slate-200 bg-white px-2.5 py-1.5">
                      <p className="text-[11px] text-slate-500">Nhân sự</p>
                      <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {currentCounts.employees}
                      </p>
                    </div>
                    <div className="rounded border border-slate-200 bg-white px-2.5 py-1.5">
                      <p className="text-[11px] text-slate-500">Khoản chi</p>
                      <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {currentCounts.expenses}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3 rounded-lg border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">1. Tạo bản sao lưu toàn bộ (.json)</h3>
                <p className="mt-1 text-xs text-slate-600">
                  Xuất toàn bộ dự án, giai đoạn, công việc, Gantt, nhân sự, ngân sách thành tệp dự phòng.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportBackup}
                disabled={exporting}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{exporting ? 'Đang sao lưu...' : 'Tạo bản sao lưu'}</span>
              </button>
            </div>

            <div className="space-y-3 rounded-lg border border-slate-200 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">2. Phục hồi dữ liệu từ tệp sao lưu</h3>
                  <p className="mt-1 text-xs text-slate-600">
                    Trên máy chủ bảo mật, thao tác phục hồi yêu cầu nhập lại mật khẩu xác nhận.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {electronInfo?.isElectron ? (
                    <button
                      type="button"
                      disabled={!canRestore}
                      onClick={handleElectronOpen}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      <span>Chọn tệp sao lưu...</span>
                    </button>
                  ) : (
                    <label
                      className={`inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${
                        canRestore ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Chọn tệp .json</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        disabled={!canRestore}
                        onChange={handleFileInput}
                        className="sr-only"
                      />
                    </label>
                  )}
                </div>
              </div>

              {!canRestore && (
                <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Tài khoản hiện tại không có quyền phục hồi dữ liệu toàn hệ thống.
                </p>
              )}

              {validation && (
                <div className="mt-3">
                  {validation.ok ? (
                    <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
                      <div className="flex items-center gap-2 font-bold">
                        <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                        <span>Tệp sao lưu hợp lệ: {selectedFileName}</span>
                      </div>
                      <p className="mt-1.5 text-emerald-800">
                        Gồm <strong className="font-mono">{validation.preview.counts.projects}</strong> dự án,{' '}
                        <strong className="font-mono">{validation.preview.counts.tasks}</strong> công việc,{' '}
                        <strong className="font-mono">{validation.preview.counts.employees}</strong> nhân sự,{' '}
                        <strong className="font-mono">{validation.preview.counts.expenses}</strong> khoản chi.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-md border border-red-200 bg-red-50 p-3.5 text-xs text-red-900">
                      <div className="flex items-center gap-2 font-bold">
                        <AlertTriangle className="h-4 w-4 text-red-600" />
                        <span>Không thể phục hồi từ tệp "{selectedFileName}"</span>
                      </div>
                      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-red-800">
                        {validation.errors.map((err, idx) => (
                          <li key={idx}>{err}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-md border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={!validation || !validation.ok || !canRestore}
              onClick={handleConfirmRestoreClick}
              className="rounded-md bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              Xác nhận phục hồi dữ liệu
            </button>
          </div>
        </div>
      </div>

      <ReAuthModal
        open={reAuthOpen}
        title="Xác thực trước khi phục hồi dữ liệu"
        description="Thao tác này sẽ ghi đè dữ liệu hiện tại trên máy chủ SQLite từ bản sao lưu đã chọn và được ghi vào Nhật ký kiểm toán."
        requireTotp={Boolean(activeUser?.totpEnabled)}
        danger
        confirmLabel="Xác nhận phục hồi"
        onCancel={() => setReAuthOpen(false)}
        onConfirm={handleServerRestoreConfirm}
      />
    </>
  );
};
