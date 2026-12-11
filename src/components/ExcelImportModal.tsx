import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  applyValidatedImport,
  downloadSampleImportTemplateExcel,
  parseAndValidateExcelFile,
  type ExcelImportPreview,
} from '../utils/excelService';

export const ExcelImportModal: React.FC = () => {
  const {
    db,
    importModalOpen,
    setImportModalOpen,
    applyImportedSnapshot,
    pushToast,
  } = useApp();

  const [preview, setPreview] = useState<ExcelImportPreview | null>(null);
  const [parsing, setParsing] = useState(false);

  if (!importModalOpen || !db) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    try {
      const parsed = await parseAndValidateExcelFile(file, db);
      setPreview(parsed);
    } catch (err) {
      pushToast('error', 'Không đọc được tệp Excel', err instanceof Error ? err.message : 'Định dạng tệp không hợp lệ.');
      setPreview(null);
    } finally {
      setParsing(false);
    }
  };

  const handleConfirmImport = () => {
    if (!preview || preview.hasBlockingErrors) return;
    const nextSnapshot = applyValidatedImport(preview, db);
    const summary = `Đã nhập ${preview.projects.length} dự án, ${preview.tasks.length} công việc, ${preview.employees.length} nhân sự từ ${preview.fileName}.`;
    applyImportedSnapshot(nextSnapshot, summary);
    setPreview(null);
    setImportModalOpen(false);
  };

  const handleDownloadTemplate = async () => {
    const fn = await downloadSampleImportTemplateExcel();
    pushToast('info', 'Đã tải tệp mẫu nhập dữ liệu', fn);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-import-title"
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 text-blue-600" />
            <h2 id="excel-import-title" className="text-lg font-bold text-slate-900">
              Nhập dữ liệu từ Excel (.xlsx)
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setPreview(null);
              setImportModalOpen(false);
            }}
            aria-label="Đóng hộp thoại nhập Excel"
            className="rounded p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div className="flex flex-col gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Chọn tệp Excel (.xlsx) chứa dữ liệu Dự án, Công việc, Nhân sự
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Hệ thống sẽ kiểm tra thiếu dữ liệu, trùng mã, sai định dạng ngày trước khi cho phép xác nhận nhập.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Tải file mẫu</span>
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700">
                <Upload className="h-3.5 w-3.5" />
                <span>{parsing ? 'Đang kiểm tra...' : 'Chọn tệp .xlsx'}</span>
                <input
                  type="file"
                  accept=".xlsx"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {preview && (
            <div className="space-y-4">
              {/* Summary Strip */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded border border-slate-200 p-3">
                  <p className="text-xs text-slate-500">Dự án đọc được</p>
                  <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                    {preview.projects.length}
                  </p>
                </div>
                <div className="rounded border border-slate-200 p-3">
                  <p className="text-xs text-slate-500">Công việc đọc được</p>
                  <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                    {preview.tasks.length}
                  </p>
                </div>
                <div className="rounded border border-slate-200 p-3">
                  <p className="text-xs text-slate-500">Nhân sự đọc được</p>
                  <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                    {preview.employees.length}
                  </p>
                </div>
              </div>

              {/* Validation Report */}
              {preview.issues.length > 0 ? (
                <div className="rounded-md border border-slate-200 p-4">
                  <h3 className="flex items-center gap-2 text-xs font-bold text-slate-900">
                    <AlertTriangle
                      className={`h-4 w-4 ${
                        preview.hasBlockingErrors ? 'text-red-600' : 'text-amber-600'
                      }`}
                    />
                    <span>
                      Kết quả kiểm tra dữ liệu ({preview.issues.length} thông báo)
                    </span>
                  </h3>
                  <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs">
                    {preview.issues.map((issue, idx) => (
                      <li
                        key={idx}
                        className={
                          issue.severity === 'error' ? 'text-red-700 font-medium' : 'text-amber-700'
                        }
                      >
                        [{issue.sheet} · Dòng {issue.row}] {issue.field}: {issue.message}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Dữ liệu hợp lệ 100%, không phát hiện lỗi hoặc trùng lặp xung đột.</span>
                </div>
              )}

              {/* Preview Table */}
              {preview.projects.length > 0 && (
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-slate-700">Xem trước Dự án:</p>
                  <div className="max-h-40 overflow-auto rounded border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Mã DA</th>
                          <th className="px-3 py-2">Tên dự án</th>
                          <th className="px-3 py-2">Bắt đầu</th>
                          <th className="px-3 py-2">Kết thúc</th>
                          <th className="px-3 py-2">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {preview.projects.slice(0, 10).map((p, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-1.5 font-mono">{p.code}</td>
                            <td className="px-3 py-1.5">{p.name}</td>
                            <td className="px-3 py-1.5 font-mono">{p.startDate}</td>
                            <td className="px-3 py-1.5 font-mono">{p.endDate}</td>
                            <td className="px-3 py-1.5">{p.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {preview.tasks.length > 0 && (
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-slate-700">Xem trước Công việc:</p>
                  <div className="max-h-40 overflow-auto rounded border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Mã CV</th>
                          <th className="px-3 py-2">Tên công việc</th>
                          <th className="px-3 py-2">Mã DA</th>
                          <th className="px-3 py-2">Thời gian</th>
                          <th className="px-3 py-2">% HT</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {preview.tasks.slice(0, 10).map((t, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-1.5 font-mono">{t.code}</td>
                            <td className="px-3 py-1.5">{t.name}</td>
                            <td className="px-3 py-1.5 font-mono">{t.projectCode}</td>
                            <td className="px-3 py-1.5 font-mono">
                              {t.plannedStart} → {t.plannedEnd}
                            </td>
                            <td className="px-3 py-1.5 font-mono">{t.progress}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={() => {
              setPreview(null);
              setImportModalOpen(false);
            }}
            className="rounded-md border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            disabled={!preview || preview.hasBlockingErrors}
            onClick={handleConfirmImport}
            className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Xác nhận nhập dữ liệu
          </button>
        </div>
      </div>
    </div>
  );
};
