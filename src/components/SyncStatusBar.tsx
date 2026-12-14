import React from 'react';
import { AlertTriangle, CheckCircle2, CloudOff, RefreshCw, Users } from 'lucide-react';
import type { OnlineUserInfo, SyncConnectionState } from '../types/pm';

interface SyncStatusBarProps {
  connectionState: SyncConnectionState;
  pendingCount: number;
  conflictCount: number;
  onlineUsers: OnlineUserInfo[];
  onSyncNow: () => void;
  onOpenConflicts: () => void;
}

export const SyncStatusBar: React.FC<SyncStatusBarProps> = ({
  connectionState,
  pendingCount,
  conflictCount,
  onlineUsers,
  onSyncNow,
  onOpenConflicts,
}) => {
  const uniqueOnline = new Set(onlineUsers.map((u) => u.userId)).size;

  const renderState = () => {
    if (conflictCount > 0 || connectionState === 'conflict') {
      return (
        <button
          type="button"
          onClick={onOpenConflicts}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 hover:underline whitespace-nowrap shrink-0"
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          <span className="tabular-nums">Có xung đột ({conflictCount})</span>
        </button>
      );
    }
    if (connectionState === 'syncing') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 whitespace-nowrap shrink-0">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          <span>Đang đồng bộ</span>
        </span>
      );
    }
    if (connectionState === 'offline') {
      return (
        <button
          type="button"
          onClick={onSyncNow}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 hover:underline whitespace-nowrap shrink-0"
          title="Nhấn để thử đồng bộ lại với máy chủ"
        >
          <CloudOff className="h-3.5 w-3.5" />
          <span className="tabular-nums">
            Ngoại tuyến{pendingCount > 0 ? ` (${pendingCount} chờ)` : ''}
          </span>
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={onSyncNow}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap shrink-0"
        title="Nhấn để đồng bộ ngay"
      >
        <CheckCircle2 className="h-3.5 w-3.5" />
        <span>Đã đồng bộ</span>
      </button>
    );
  };

  return (
    <div className="hidden items-center gap-3 text-xs xl:flex whitespace-nowrap shrink-0">
      {renderState()}
      {uniqueOnline > 0 && connectionState !== 'offline' && (
        <>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span
            className="inline-flex items-center gap-1 text-xs text-slate-600 whitespace-nowrap shrink-0 tabular-nums"
            title={onlineUsers.map((u) => `${u.userName} (${u.organization || u.role})`).join(', ')}
          >
            <Users className="h-3.5 w-3.5 text-slate-400" />
            <span>{uniqueOnline} trực tuyến</span>
          </span>
        </>
      )}
    </div>
  );
};
