import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { REPORT_DATE_DEFAULT } from '../data/seedData';
import {
  getSavedSessionUserId,
  loadDatabaseSnapshot,
  resetDatabaseToSeed,
  saveDatabaseSnapshot,
  saveSessionUserId,
} from '../db/indexedDb';
import type {
  ActivityLog,
  AppDatabaseSnapshot,
  AppRoute,
  Department,
  Employee,
  Expense,
  Milestone,
  OnlineUserInfo,
  PermissionAction,
  PermissionModule,
  Phase,
  Project,
  ResourceItem,
  RolePermissionMatrix,
  SecurityAlertItem,
  SecuritySettings,
  SoftLockInfo,
  Subtask,
  SyncChange,
  SyncCollectionName,
  SyncConflict,
  SyncConnectionState,
  SystemNotification,
  Task,
  UserAccount,
} from '../types/pm';
import {
  computeProjectMetrics,
  generateNextCode,
  generateSystemAlerts,
  type ProjectComputedMetrics,
} from '../utils/scheduling';
import { exportFullWorkbookExcel } from '../utils/excelService';
import {
  resolveUserOrganization,
  resolveUserParty,
  validateUserAccountInput,
} from '../utils/partyAuth';
import {
  apiRequest,
  attemptTokenRefresh,
  isServerModeAvailable,
  setAccessToken,
} from '../utils/apiClient';
import { checkClientPermission } from '../utils/security';
import {
  DELTA_COLLECTIONS,
  diffSnapshotsToChanges,
  loadOfflineDeltaQueue,
  mergeQueuedChanges,
  saveOfflineDeltaQueue,
} from '../utils/syncEngine';
import {
  acquireRecordLock,
  fetchScopedServerState,
  releaseRecordLock,
  sendDeltaChanges,
  subscribeServerSyncStream,
  type AppliedDeltaItem,
} from '../utils/syncClient';

export interface SyncStatusInfo {
  serverEnabled: boolean;
  revision: number;
  lastSyncedAt: string | null;
  lastUpdatedBy: string | null;
  syncing: boolean;
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

export interface ConfirmDialogState {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
}

export interface ServerAuthPayload {
  user: UserAccount;
  permissionMatrix: RolePermissionMatrix;
  securitySettings: SecuritySettings;
  accessToken: string;
}

interface AppContextValue {
  db: AppDatabaseSnapshot | null;
  loading: boolean;
  activeUser: UserAccount | null;
  route: AppRoute;
  selectedProjectId: string | null;
  reportDate: string;
  setReportDate: (date: string) => void;
  navigate: (route: AppRoute, projectId?: string | null) => void;
  toasts: ToastItem[];
  pushToast: (type: ToastItem['type'], title: string, message?: string) => void;
  dismissToast: (id: string) => void;
  confirmDialog: ConfirmDialogState;
  requestConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string
  ) => void;
  closeConfirm: () => void;
  importModalOpen: boolean;
  setImportModalOpen: (open: boolean) => void;
  backupModalOpen: boolean;
  setBackupModalOpen: (open: boolean) => void;

  // Server Security & Setup state
  serverMode: boolean;
  needsSetup: boolean;
  demoMode: boolean;
  permissionMatrix: RolePermissionMatrix | null;
  securitySettings: SecuritySettings | null;
  securityAlerts: SecurityAlertItem[];
  hasPermission: (module: PermissionModule, action: PermissionAction) => boolean;
  completeServerLogin: (payload: ServerAuthPayload) => Promise<void>;
  refreshAuthContext: () => Promise<void>;
  enterOfflineMode: () => void;
  markSecurityAlertRead: (id: string) => Promise<void>;

  // Sync, Conflicts, Presence, Soft Locks
  onlineUsers: OnlineUserInfo[];
  softLocks: SoftLockInfo[];
  syncConnectionState: SyncConnectionState;
  pendingSyncCount: number;
  syncConflicts: SyncConflict[];
  conflictModalOpen: boolean;
  setConflictModalOpen: (open: boolean) => void;
  resolveConflict: (conflict: SyncConflict, choice: 'local' | 'server') => Promise<void>;
  acquireLock: (collection: SyncCollectionName, id: string) => Promise<{ ok: boolean; acquired: boolean; lock?: SoftLockInfo }>;
  releaseLock: (collection: SyncCollectionName, id: string) => Promise<void>;

  // Auth & RBAC
  login: (username: string, password: string) => boolean;
  loginAsQuickUser: (userId: string) => void;
  logout: () => void;
  canManageAll: boolean;
  canManageProject: (projectId: string) => boolean;
  canEditTask: (task: Task) => boolean;
  isViewerOnly: boolean;

  // Computed metrics & alerts
  projectMetricsList: ProjectComputedMetrics[];
  alerts: SystemNotification[];
  readAlertIds: Set<string>;
  markAlertRead: (id: string) => void;
  markAllAlertsRead: () => void;

  // Mutations
  saveProject: (
    proj: Omit<Project, 'id' | 'code' | 'createdAt' | 'updatedAt'> & {
      id?: string;
      code?: string;
    }
  ) => Project | null;
  duplicateProject: (projectId: string) => void;
  deleteProject: (projectId: string) => void;
  addPhase: (projectId: string, name: string) => Phase | null;

  saveTask: (task: Omit<Task, 'id' | 'code'> & { id?: string; code?: string }) => Task | null;
  duplicateTask: (taskId: string) => void;
  deleteTask: (taskId: string) => void;
  updateTaskProgress: (taskId: string, progress: number) => void;
  updateTaskSchedule: (taskId: string, plannedStart: string, plannedEnd: string) => void;

  saveSubtask: (sub: Omit<Subtask, 'id'> & { id?: string }) => void;
  toggleSubtask: (subtaskId: string) => void;
  deleteSubtask: (subtaskId: string) => void;

  saveEmployee: (emp: Omit<Employee, 'id' | 'code'> & { id?: string; code?: string }) => void;
  deleteEmployee: (empId: string) => void;
  saveDepartment: (dept: Omit<Department, 'id' | 'code'> & { id?: string; code?: string }) => void;
  saveResource: (res: Omit<ResourceItem, 'id' | 'code'> & { id?: string; code?: string }) => void;
  deleteResource: (resId: string) => void;

  saveMilestone: (ms: Omit<Milestone, 'id' | 'code'> & { id?: string; code?: string }) => void;
  deleteMilestone: (msId: string) => void;

  addExpense: (exp: Omit<Expense, 'id' | 'recordedBy'>) => void;
  deleteExpense: (expId: string) => void;
  updateProjectBudgetPlan: (
    projectId: string,
    plannedBudget: number,
    labor: number,
    equip: number,
    mat: number,
    inc: number
  ) => void;

  saveUserAccount: (u: Omit<UserAccount, 'id'> & { id?: string }) => boolean;
  deleteUserAccount: (userId: string) => void;

  applyImportedSnapshot: (nextDb: AppDatabaseSnapshot, summaryText: string) => void;
  restoreFromBackup: (nextDb: AppDatabaseSnapshot, summaryText: string) => void;
  recordBackupLog: (details: string) => void;
  recordExportLog: (reportName: string) => void;
  resetDemoData: () => Promise<void>;
  syncStatus: SyncStatusInfo;
  syncNow: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function nowTimestamp(): string {
  const d = new Date();
  const iso = d.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}

function mergeScopedCollectionsIntoSnapshot(
  base: AppDatabaseSnapshot,
  collections: Record<SyncCollectionName, Array<Record<string, unknown>>>,
  users?: UserAccount[]
): AppDatabaseSnapshot {
  const next: AppDatabaseSnapshot = {
    ...base,
    departments: (collections.departments ?? base.departments) as unknown as Department[],
    employees: (collections.employees ?? base.employees) as unknown as Employee[],
    resources: (collections.resources ?? base.resources) as unknown as ResourceItem[],
    projects: (collections.projects ?? base.projects) as unknown as Project[],
    phases: (collections.phases ?? base.phases) as unknown as Phase[],
    tasks: (collections.tasks ?? base.tasks) as unknown as Task[],
    subtasks: (collections.subtasks ?? base.subtasks) as unknown as Subtask[],
    dependencies: (collections.dependencies ?? base.dependencies) as unknown as AppDatabaseSnapshot['dependencies'],
    milestones: (collections.milestones ?? base.milestones) as unknown as Milestone[],
    budgets: (collections.budgets ?? base.budgets) as unknown as AppDatabaseSnapshot['budgets'],
    expenses: (collections.expenses ?? base.expenses) as unknown as Expense[],
    users: users && users.length > 0 ? users : base.users,
  };
  return next;
}

function applyDeltaItemsToSnapshot(
  prev: AppDatabaseSnapshot,
  items: AppliedDeltaItem[]
): AppDatabaseSnapshot {
  if (items.length === 0) return prev;
  const next = { ...prev } as Record<string, unknown>;
  for (const item of items) {
    if (!DELTA_COLLECTIONS.includes(item.collection)) continue;
    const list = (Array.isArray(next[item.collection])
      ? [...(next[item.collection] as Array<Record<string, unknown>>)]
      : []) as Array<Record<string, unknown>>;
    const idx = list.findIndex((rec) => String(rec.id) === item.id);
    if (item.op === 'delete') {
      if (idx >= 0) list.splice(idx, 1);
    } else if (item.data) {
      const merged = { ...item.data, version: item.version };
      if (idx >= 0) list[idx] = merged;
      else list.push(merged);
    }
    next[item.collection] = list;
  }
  return next as unknown as AppDatabaseSnapshot;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<AppDatabaseSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [serverMode, setServerMode] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [serverUser, setServerUser] = useState<UserAccount | null>(null);
  const [offlineUserId, setOfflineUserId] = useState<string | null>(() => getSavedSessionUserId());
  const [permissionMatrix, setPermissionMatrix] = useState<RolePermissionMatrix | null>(null);
  const [securitySettings, setSecuritySettings] = useState<SecuritySettings | null>(null);
  const [securityAlerts, setSecurityAlerts] = useState<SecurityAlertItem[]>([]);

  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [reportDate, setReportDate] = useState<string>(REPORT_DATE_DEFAULT);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [readAlertIds, setReadAlertIds] = useState<Set<string>>(new Set());
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>({
    open: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const [onlineUsers, setOnlineUsers] = useState<OnlineUserInfo[]>([]);
  const [softLocks, setSoftLocks] = useState<SoftLockInfo[]>([]);
  const [syncConnectionState, setSyncConnectionState] =
    useState<SyncConnectionState>('offline');
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(
    () => loadOfflineDeltaQueue().length
  );
  const [syncConflicts, setSyncConflicts] = useState<SyncConflict[]>([]);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);

  const [syncStatus, setSyncStatus] = useState<SyncStatusInfo>({
    serverEnabled: false,
    revision: 0,
    lastSyncedAt: null,
    lastUpdatedBy: null,
    syncing: false,
  });

  const clientIdRef = useRef<string>(
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `client-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  const syncRevRef = useRef<number>(0);
  const pushQueueRef = useRef<Promise<void>>(Promise.resolve());
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);

  const activeUser = useMemo(() => {
    if (serverMode) return serverUser;
    if (!db || !offlineUserId) return null;
    return db.users.find((u) => u.id === offlineUserId && u.active) ?? null;
  }, [serverMode, serverUser, db, offlineUserId]);

  const activeUserRef = useRef<UserAccount | null>(null);
  activeUserRef.current = activeUser;

  const pushToast = useCallback((type: ToastItem['type'], title: string, message?: string) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, title, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4400);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const hasPermission = useCallback(
    (module: PermissionModule, action: PermissionAction): boolean => {
      return checkClientPermission(
        activeUser?.role,
        permissionMatrix,
        activeUser?.permissionOverrides,
        module,
        action
      );
    },
    [activeUser, permissionMatrix]
  );

  const fetchSecurityAlerts = useCallback(async (user: UserAccount | null) => {
    if (!user || (user.role !== 'Chủ sở hữu' && user.role !== 'Quản trị viên')) {
      setSecurityAlerts([]);
      return;
    }
    const res = await apiRequest<{ ok: boolean; alerts: SecurityAlertItem[] }>(
      '/api/security/alerts',
      { method: 'GET' }
    );
    if (res.ok && Array.isArray(res.data.alerts)) {
      setSecurityAlerts(res.data.alerts);
    }
  }, []);

  const markSecurityAlertRead = useCallback(async (id: string) => {
    setSecurityAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, read: true } : a)));
    if (serverMode) {
      await apiRequest(`/api/security/alerts/${encodeURIComponent(id)}/read`, {
        method: 'POST',
      });
    }
  }, [serverMode]);

  const pullScopedStateFromServer = useCallback(
    async (notifyIfUpdated: boolean): Promise<boolean> => {
      if (!serverMode || !activeUserRef.current) return false;
      const scoped = await fetchScopedServerState();
      if (!scoped) {
        setSyncConnectionState('offline');
        return false;
      }

      const updated = scoped.revision > syncRevRef.current;
      syncRevRef.current = scoped.revision;
      setOnlineUsers(scoped.onlineUsers ?? []);
      setSoftLocks(scoped.softLocks ?? []);
      setDb((prev) => {
        const base = prev;
        if (!base) return base;
        const merged = mergeScopedCollectionsIntoSnapshot(base, scoped.collections, scoped.users);
        void saveDatabaseSnapshot(merged);
        return merged;
      });
      setSyncStatus({
        serverEnabled: true,
        revision: scoped.revision,
        lastSyncedAt: scoped.updatedAt,
        lastUpdatedBy: activeUserRef.current?.fullName ?? null,
        syncing: false,
      });
      setSyncConnectionState((prev) => (syncConflicts.length > 0 ? 'conflict' : 'synced'));
      if (notifyIfUpdated && updated) {
        pushToast('info', 'Đã đồng bộ dữ liệu mới từ máy chủ');
      }
      return updated;
    },
    [serverMode, pushToast, syncConflicts.length]
  );

  const flushOfflineQueue = useCallback(async () => {
    if (!serverMode || !activeUserRef.current) return;
    const queued = loadOfflineDeltaQueue();
    if (queued.length === 0) {
      setPendingSyncCount(0);
      return;
    }

    setSyncConnectionState('syncing');
    setSyncStatus((prev) => ({ ...prev, syncing: true }));

    const res = await sendDeltaChanges({
      clientId: clientIdRef.current,
      changes: queued,
    });

    if (!res) {
      setSyncConnectionState('offline');
      setSyncStatus((prev) => ({ ...prev, syncing: false }));
      return;
    }

    const conflictKeys = new Set(res.conflicts.map((c) => `${c.collection}:${c.id}`));
    const rejectedKeys = new Set(res.rejected.map((r) => `${r.collection}:${r.id}`));
    const remaining = queued.filter(
      (q) => conflictKeys.has(`${q.collection}:${q.id}`)
    );
    saveOfflineDeltaQueue(remaining);
    setPendingSyncCount(remaining.length);

    if (res.revision > syncRevRef.current) {
      syncRevRef.current = res.revision;
    }

    if (res.applied.length > 0) {
      setDb((prev) => {
        if (!prev) return prev;
        const next = applyDeltaItemsToSnapshot(prev, res.applied);
        void saveDatabaseSnapshot(next);
        return next;
      });
    }

    if (res.conflicts.length > 0) {
      setSyncConflicts((prev) => {
        const map = new Map(prev.map((c) => [`${c.collection}:${c.id}`, c]));
        for (const c of res.conflicts) {
          map.set(`${c.collection}:${c.id}`, c);
        }
        return Array.from(map.values());
      });
      setSyncConnectionState('conflict');
      pushToast(
        'error',
        `Phát hiện ${res.conflicts.length} xung đột dữ liệu`,
        'Nhấn "Có xung đột" ở thanh trên cùng để chọn bản giữ lại.'
      );
    } else if (rejectedKeys.size > 0) {
      setSyncConnectionState('synced');
      pushToast(
        'error',
        'Một số thay đổi bị máy chủ từ chối',
        res.rejected[0]?.reason || 'Tài khoản không có quyền thực hiện thao tác này.'
      );
      void pullScopedStateFromServer(false);
    } else {
      setSyncConnectionState('synced');
    }

    setSyncStatus({
      serverEnabled: true,
      revision: syncRevRef.current,
      lastSyncedAt: new Date().toISOString(),
      lastUpdatedBy: activeUserRef.current?.fullName ?? null,
      syncing: false,
    });
  }, [serverMode, pushToast, pullScopedStateFromServer]);

  const enqueueDeltaChanges = useCallback(
    (changes: SyncChange[]) => {
      if (changes.length === 0) return;
      try {
        broadcastChannelRef.current?.postMessage({
          type: 'local-update',
          clientId: clientIdRef.current,
        });
      } catch {
        // ignore BroadcastChannel errors
      }
      if (!serverMode || !activeUserRef.current) return;

      const merged = mergeQueuedChanges(loadOfflineDeltaQueue(), changes);
      saveOfflineDeltaQueue(merged);
      setPendingSyncCount(merged.length);

      pushQueueRef.current = pushQueueRef.current.then(async () => {
        await flushOfflineQueue();
      });
    },
    [serverMode, flushOfflineQueue]
  );

  const resolveConflict = useCallback(
    async (conflict: SyncConflict, choice: 'local' | 'server') => {
      const key = `${conflict.collection}:${conflict.id}`;
      if (choice === 'server') {
        setDb((prev) => {
          if (!prev) return prev;
          const next = applyDeltaItemsToSnapshot(prev, [
            {
              collection: conflict.collection,
              id: conflict.id,
              op: 'upsert',
              version: conflict.serverVersion,
              data: conflict.serverData,
            },
          ]);
          void saveDatabaseSnapshot(next);
          return next;
        });
        const remainingQueue = loadOfflineDeltaQueue().filter(
          (q) => `${q.collection}:${q.id}` !== key
        );
        saveOfflineDeltaQueue(remainingQueue);
        setPendingSyncCount(remainingQueue.length);
        setSyncConflicts((prev) => {
          const next = prev.filter((c) => `${c.collection}:${c.id}` !== key);
          setSyncConnectionState(next.length > 0 ? 'conflict' : 'synced');
          if (next.length === 0) setConflictModalOpen(false);
          return next;
        });
        pushToast('info', 'Đã giữ bản trên máy chủ', conflict.label);
      } else {
        const res = await sendDeltaChanges({
          clientId: clientIdRef.current,
          changes: [
            {
              collection: conflict.collection,
              id: conflict.id,
              op: 'upsert',
              baseVersion: conflict.serverVersion,
              data: conflict.localData,
              forceOverwrite: true,
            },
          ],
        });
        if (res && res.applied.length > 0) {
          syncRevRef.current = Math.max(syncRevRef.current, res.revision);
          setDb((prev) => {
            if (!prev) return prev;
            const next = applyDeltaItemsToSnapshot(prev, res.applied);
            void saveDatabaseSnapshot(next);
            return next;
          });
          const remainingQueue = loadOfflineDeltaQueue().filter(
            (q) => `${q.collection}:${q.id}` !== key
          );
          saveOfflineDeltaQueue(remainingQueue);
          setPendingSyncCount(remainingQueue.length);
          setSyncConflicts((prev) => {
            const next = prev.filter((c) => `${c.collection}:${c.id}` !== key);
            setSyncConnectionState(next.length > 0 ? 'conflict' : 'synced');
            if (next.length === 0) setConflictModalOpen(false);
            return next;
          });
          pushToast('success', 'Đã lưu bản thay đổi của bạn', conflict.label);
        } else {
          pushToast('error', 'Không thể ghi đè xung đột', 'Vui lòng thử lại khi kết nối ổn định.');
        }
      }
    },
    [pushToast]
  );

  const syncNow = useCallback(async () => {
    if (!serverMode || !activeUserRef.current) return;
    setSyncConnectionState('syncing');
    setSyncStatus((prev) => ({ ...prev, syncing: true }));
    await flushOfflineQueue();
    const updated = await pullScopedStateFromServer(false);
    setSyncStatus((prev) => ({ ...prev, syncing: false }));
    if (updated) {
      pushToast('success', 'Đã đồng bộ dữ liệu mới nhất từ máy chủ');
    } else if (syncConflicts.length === 0) {
      pushToast('info', 'Dữ liệu hiện tại đã là phiên bản mới nhất');
    }
  }, [serverMode, flushOfflineQueue, pullScopedStateFromServer, pushToast, syncConflicts.length]);

  const hydrateServerWorkspace = useCallback(
    async (user: UserAccount) => {
      const localSnap = await loadDatabaseSnapshot();
      const scoped = await fetchScopedServerState();
      if (scoped) {
        syncRevRef.current = scoped.revision;
        const merged = mergeScopedCollectionsIntoSnapshot(
          localSnap,
          scoped.collections,
          scoped.users
        );
        setDb(merged);
        void saveDatabaseSnapshot(merged);
        setOnlineUsers(scoped.onlineUsers ?? []);
        setSoftLocks(scoped.softLocks ?? []);
        setSyncStatus({
          serverEnabled: true,
          revision: scoped.revision,
          lastSyncedAt: scoped.updatedAt,
          lastUpdatedBy: user.fullName,
          syncing: false,
        });
        setSyncConnectionState(loadOfflineDeltaQueue().length > 0 ? 'syncing' : 'synced');
        if (loadOfflineDeltaQueue().length > 0) {
          void flushOfflineQueue();
        }
      } else {
        setDb(localSnap);
        setSyncConnectionState('offline');
      }
      void fetchSecurityAlerts(user);
    },
    [fetchSecurityAlerts, flushOfflineQueue]
  );

  const refreshAuthContext = useCallback(async () => {
    if (!serverMode) return;
    const me = await apiRequest<{
      ok: boolean;
      user: UserAccount;
      permissionMatrix: RolePermissionMatrix;
      securitySettings: SecuritySettings;
    }>('/api/auth/me', { method: 'GET' });
    if (me.ok && me.data.user) {
      setServerUser(me.data.user);
      setPermissionMatrix(me.data.permissionMatrix);
      setSecuritySettings(me.data.securitySettings);
      await hydrateServerWorkspace(me.data.user);
    } else {
      setAccessToken(null);
      setServerUser(null);
    }
  }, [serverMode, hydrateServerWorkspace]);

  const completeServerLogin = useCallback(
    async (payload: ServerAuthPayload) => {
      setAccessToken(payload.accessToken);
      setServerMode(true);
      setNeedsSetup(false);
      setServerUser(payload.user);
      setPermissionMatrix(payload.permissionMatrix);
      setSecuritySettings(payload.securitySettings);
      setRoute('dashboard');
      await hydrateServerWorkspace(payload.user);
    },
    [hydrateServerWorkspace]
  );

  const enterOfflineMode = useCallback(() => {
    setServerMode(false);
    setNeedsSetup(false);
    setSyncConnectionState('offline');
    if (!offlineUserId && db?.users[0]) {
      setOfflineUserId(db.users[0].id);
    }
  }, [offlineUserId, db]);

  // Initial startup: check server health -> auth session -> workspace or offline fallback
  useEffect(() => {
    let mounted = true;
    async function init() {
      const localSnap = await loadDatabaseSnapshot();
      if (!mounted) return;
      setDb(localSnap);

      if (isServerModeAvailable()) {
        const health = await apiRequest<{
          ok: boolean;
          needsSetup: boolean;
          demoMode: boolean;
          revision: number;
        }>('/api/health', { method: 'GET' }, false);

        if (!mounted) return;

        if (health.ok) {
          setServerMode(true);
          setNeedsSetup(Boolean(health.data.needsSetup));
          setDemoMode(Boolean(health.data.demoMode));
          setSyncStatus((prev) => ({
            ...prev,
            serverEnabled: true,
            revision: health.data.revision ?? 0,
          }));

          if (!health.data.needsSetup) {
            let me = await apiRequest<{
              ok: boolean;
              user: UserAccount;
              permissionMatrix: RolePermissionMatrix;
              securitySettings: SecuritySettings;
            }>('/api/auth/me', { method: 'GET' }, false);

            if (!me.ok && me.status === 401) {
              const refreshed = await attemptTokenRefresh();
              if (refreshed) {
                me = await apiRequest('/api/auth/me', { method: 'GET' }, false);
              }
            }

            if (mounted && me.ok && me.data.user) {
              setServerUser(me.data.user);
              setPermissionMatrix(me.data.permissionMatrix);
              setSecuritySettings(me.data.securitySettings);
              await hydrateServerWorkspace(me.data.user);
            } else {
              setSyncConnectionState('synced');
            }
          }
          if (mounted) setLoading(false);
          return;
        }
      }

      // Offline / Electron standalone mode
      if (mounted) {
        setServerMode(false);
        setSyncConnectionState('offline');
        setLoading(false);
      }
    }

    void init();
    return () => {
      mounted = false;
    };
  }, [hydrateServerWorkspace]);

  // SSE subscription & BroadcastChannel when authenticated in server mode
  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('mpms_sync_channel');
      broadcastChannelRef.current = bc;
      bc.onmessage = (evt: MessageEvent<{ type?: string; clientId?: string }>) => {
        if (evt.data?.clientId === clientIdRef.current) return;
        if (!serverMode) {
          void loadDatabaseSnapshot().then((snap) => setDb(snap));
        }
      };
    }

    if (!serverMode || !activeUser) {
      return () => {
        broadcastChannelRef.current?.close();
        broadcastChannelRef.current = null;
      };
    }

    const unsubscribe = subscribeServerSyncStream(clientIdRef.current, {
      onInit: (payload) => {
        setOnlineUsers(payload.onlineUsers ?? []);
        setSoftLocks(payload.locks ?? []);
        setSyncConnectionState((prev) =>
          syncConflicts.length > 0 ? 'conflict' : 'synced'
        );
        if (payload.revision > syncRevRef.current) {
          void pullScopedStateFromServer(false);
        }
      },
      onDelta: (payload) => {
        if (payload.revision > syncRevRef.current) {
          syncRevRef.current = payload.revision;
        }
        if (payload.changes && payload.changes.length > 0) {
          setDb((prev) => {
            if (!prev) return prev;
            const next = applyDeltaItemsToSnapshot(prev, payload.changes!);
            void saveDatabaseSnapshot(next);
            return next;
          });
          setSyncStatus({
            serverEnabled: true,
            revision: syncRevRef.current,
            lastSyncedAt: payload.updatedAt,
            lastUpdatedBy: payload.updatedBy,
            syncing: false,
          });
          pushToast(
            'info',
            'Cập nhật trực tuyến mới',
            `Nhập bởi: ${payload.updatedBy}${payload.updatedByOrg ? ` - ${payload.updatedByOrg}` : ''}`
          );
        }
      },
      onPresence: (users) => setOnlineUsers(users),
      onLocks: (locks) => setSoftLocks(locks),
      onSync: (payload) => {
        if (payload.revision > syncRevRef.current) {
          void pullScopedStateFromServer(true);
        }
      },
      onError: () => {
        setSyncConnectionState((prev) =>
          prev === 'conflict' ? 'conflict' : 'offline'
        );
      },
    });

    const handleOnline = () => {
      void flushOfflineQueue().then(() => pullScopedStateFromServer(false));
    };
    const handleOffline = () => setSyncConnectionState('offline');

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      unsubscribe();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      broadcastChannelRef.current?.close();
      broadcastChannelRef.current = null;
    };
  }, [
    serverMode,
    activeUser,
    pullScopedStateFromServer,
    flushOfflineQueue,
    pushToast,
    syncConflicts.length,
  ]);

  const acquireLock = useCallback(
    async (collection: SyncCollectionName, id: string) => {
      if (!serverMode || !activeUserRef.current) return { ok: true, acquired: true };
      return acquireRecordLock(collection, id);
    },
    [serverMode]
  );

  const releaseLock = useCallback(
    async (collection: SyncCollectionName, id: string) => {
      if (!serverMode || !activeUserRef.current) return;
      await releaseRecordLock(collection, id);
    },
    [serverMode]
  );

  const requestConfirm = useCallback(
    (title: string, message: string, onConfirm: () => void, confirmLabel = 'Xác nhận xóa') => {
      setConfirmDialog({ open: true, title, message, onConfirm, confirmLabel });
    },
    []
  );

  const closeConfirm = useCallback(() => {
    setConfirmDialog((prev) => ({ ...prev, open: false }));
  }, []);

  const persistSnapshot = useCallback(
    (updater: (prev: AppDatabaseSnapshot) => AppDatabaseSnapshot) => {
      setDb((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        void saveDatabaseSnapshot(next);
        const changes = diffSnapshotsToChanges(prev, next);
        if (changes.length > 0) {
          enqueueDeltaChanges(changes);
        }
        return next;
      });
    },
    [enqueueDeltaChanges]
  );

  const appendLog = useCallback(
    (
      snapshot: AppDatabaseSnapshot,
      action: ActivityLog['action'],
      entityType: string,
      entityName: string,
      details: string,
      userOverride?: UserAccount
    ): ActivityLog[] => {
      const actor = userOverride ?? activeUser;
      if (!actor) return snapshot.activityLogs;
      const entry: ActivityLog = {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowTimestamp(),
        userId: actor.id,
        userName: actor.fullName,
        userRole: actor.role,
        action,
        entityType,
        entityName,
        details,
      };
      return [entry, ...snapshot.activityLogs].slice(0, 120);
    },
    [activeUser]
  );

  const navigate = useCallback((nextRoute: AppRoute, projectId?: string | null) => {
    setRoute(nextRoute);
    if (projectId !== undefined) {
      setSelectedProjectId(projectId);
    }
  }, []);

  // Offline-only login fallback (used only when serverMode is false)
  const login = useCallback(
    (username: string, password: string): boolean => {
      if (!db || serverMode) return false;
      const matched = db.users.find(
        (u) =>
          u.username.trim().toLowerCase() === username.trim().toLowerCase() &&
          u.password === password
      );
      if (!matched) {
        pushToast('error', 'Đăng nhập thất bại', 'Tên đăng nhập hoặc mật khẩu không chính xác.');
        return false;
      }
      if (!matched.active) {
        pushToast('error', 'Tài khoản đang bị khóa', `Tài khoản "${matched.username}" đã bị tạm khóa.`);
        return false;
      }
      const party = resolveUserParty(matched);
      const org = resolveUserOrganization(matched);
      setOfflineUserId(matched.id);
      saveSessionUserId(matched.id);
      persistSnapshot((prev) => ({
        ...prev,
        activityLogs: appendLog(
          prev,
          'Đăng nhập',
          'Tài khoản',
          matched.fullName,
          `${party} (${org}) · Vai trò: ${matched.role}`,
          matched
        ),
      }));
      pushToast('success', 'Đăng nhập ngoại tuyến thành công', `${matched.fullName} · ${party}`);
      return true;
    },
    [db, serverMode, pushToast, persistSnapshot, appendLog]
  );

  const loginAsQuickUser = useCallback(
    (userId: string) => {
      if (!db || (serverMode && !demoMode)) return;
      const found = db.users.find((u) => u.id === userId);
      if (!found || !found.active) return;
      setOfflineUserId(found.id);
      saveSessionUserId(found.id);
      pushToast('info', 'Đã chuyển tài khoản', found.fullName);
    },
    [db, serverMode, demoMode, pushToast]
  );

  const logout = useCallback(() => {
    if (serverMode) {
      void apiRequest('/api/auth/logout', { method: 'POST' }).finally(() => {
        setAccessToken(null);
        setServerUser(null);
        setSecurityAlerts([]);
        setOnlineUsers([]);
        setSoftLocks([]);
        setSyncConflicts([]);
        setConflictModalOpen(false);
        setRoute('dashboard');
      });
      return;
    }
    if (activeUser) {
      persistSnapshot((prev) => ({
        ...prev,
        activityLogs: appendLog(
          prev,
          'Đăng xuất',
          'Tài khoản',
          activeUser.fullName,
          'Đăng xuất khỏi hệ thống'
        ),
      }));
    }
    setOfflineUserId(null);
    saveSessionUserId(null);
  }, [serverMode, activeUser, persistSnapshot, appendLog]);

  const canManageAll =
    activeUser?.role === 'Chủ sở hữu' || activeUser?.role === 'Quản trị viên';
  const isViewerOnly = activeUser?.role === 'Người xem';

  const canManageProject = useCallback(
    (projectId: string) => {
      if (!activeUser) return false;
      if (activeUser.role === 'Chủ sở hữu' || activeUser.role === 'Quản trị viên') return true;
      if (activeUser.role === 'Quản lý dự án') {
        return activeUser.assignedProjectIds.includes(projectId);
      }
      return false;
    },
    [activeUser]
  );

  const canEditTask = useCallback(
    (task: Task) => {
      if (!activeUser) return false;
      if (activeUser.role === 'Chủ sở hữu' || activeUser.role === 'Quản trị viên') return true;
      if (hasPermission('tasks', 'edit')) {
        if (activeUser.role === 'Quản lý dự án') {
          return activeUser.assignedProjectIds.includes(task.projectId);
        }
        if (activeUser.role === 'Nhân viên') {
          return (
            task.assigneeId === activeUser.employeeId ||
            activeUser.assignedProjectIds.includes(task.projectId)
          );
        }
      }
      return false;
    },
    [activeUser, hasPermission]
  );

  // Computed metrics & alerts
  const projectMetricsList = useMemo(() => {
    if (!db) return [];
    return db.projects.map((p) =>
      computeProjectMetrics(p, db.tasks, db.budgets, db.expenses, reportDate)
    );
  }, [db, reportDate]);

  const alerts = useMemo(() => {
    if (!db) return [];
    return generateSystemAlerts(
      db.projects,
      db.tasks,
      db.employees,
      db.milestones,
      db.budgets,
      db.expenses,
      reportDate
    );
  }, [db, reportDate]);

  const markAlertRead = useCallback((id: string) => {
    setReadAlertIds((prev) => new Set([...prev, id]));
  }, []);

  const markAllAlertsRead = useCallback(() => {
    setReadAlertIds(new Set(alerts.map((a) => a.id)));
  }, [alerts]);

  // CRUD Operations (optimistic local + delta sync queue)
  const saveProject: AppContextValue['saveProject'] = useCallback(
    (input) => {
      if (!db) return null;
      const isEdit = Boolean(input.id);
      if (!hasPermission('projects', isEdit ? 'edit' : 'create')) {
        pushToast('error', 'Không có quyền', 'Tài khoản hiện tại không được phép tạo/sửa dự án.');
        return null;
      }
      if (input.id && !canManageProject(input.id)) {
        pushToast('error', 'Không có quyền', 'Bạn chỉ được chỉnh sửa dự án được phân công.');
        return null;
      }

      const today = new Date().toISOString().slice(0, 10);
      const id = input.id ?? `proj-${Date.now()}`;
      const code = input.code?.trim() || generateNextCode('DA', db.projects.map((p) => p.code));
      const existingProj = db.projects.find((p) => p.id === id);

      const saved: Project = {
        id,
        code,
        name: input.name.trim(),
        managerId: input.managerId,
        departmentId: input.departmentId,
        startDate: input.startDate,
        endDate: input.endDate,
        budget: Number(input.budget) || 0,
        priority: input.priority,
        status: input.status,
        description: input.description.trim(),
        createdAt: existingProj?.createdAt ?? today,
        updatedAt: today,
        version: existingProj?.version,
        updatedBy: activeUser?.fullName,
        updatedByOrg: activeUser?.organization || activeUser?.partyGroup,
      };

      persistSnapshot((prev) => {
        const projects = isEdit
          ? prev.projects.map((p) => (p.id === id ? saved : p))
          : [saved, ...prev.projects];

        let phases = prev.phases;
        let budgets = prev.budgets;
        let users = prev.users;

        if (!isEdit) {
          phases = [
            ...prev.phases,
            { id: `ph-${id}-1`, projectId: id, code: 'GD-01', name: 'Khởi động & Khảo sát', order: 1 },
            { id: `ph-${id}-2`, projectId: id, code: 'GD-02', name: 'Triển khai thực hiện', order: 2 },
            { id: `ph-${id}-3`, projectId: id, code: 'GD-03', name: 'Kiểm thử & Bàn giao', order: 3 },
          ];
          budgets = [
            ...prev.budgets,
            {
              id: `bud-${id}`,
              projectId: id,
              plannedBudget: saved.budget,
              laborPlanned: Math.round(saved.budget * 0.5),
              equipmentPlanned: Math.round(saved.budget * 0.25),
              materialPlanned: Math.round(saved.budget * 0.15),
              incidentalPlanned: Math.round(saved.budget * 0.1),
            },
          ];
          if (activeUser && activeUser.role === 'Quản lý dự án') {
            users = prev.users.map((u) =>
              u.id === activeUser.id
                ? { ...u, assignedProjectIds: Array.from(new Set([...u.assignedProjectIds, id])) }
                : u
            );
          }
        } else {
          budgets = prev.budgets.map((b) =>
            b.projectId === id ? { ...b, plannedBudget: saved.budget } : b
          );
        }

        return {
          ...prev,
          projects,
          phases,
          budgets,
          users,
          activityLogs: appendLog(
            prev,
            isEdit ? 'Cập nhật' : 'Tạo mới',
            'Dự án',
            `${saved.code} - ${saved.name}`,
            isEdit ? 'Cập nhật thông tin hồ sơ dự án.' : 'Tạo mới dự án và 3 giai đoạn mặc định.'
          ),
        };
      });

      pushToast('success', isEdit ? 'Đã cập nhật dự án' : 'Đã tạo dự án mới', `${saved.code} · ${saved.name}`);
      return saved;
    },
    [db, hasPermission, activeUser, canManageProject, persistSnapshot, appendLog, pushToast]
  );

  const duplicateProject = useCallback(
    (projectId: string) => {
      if (!db || !canManageAll) {
        pushToast('error', 'Không có quyền', 'Chỉ Chủ sở hữu/Quản trị viên mới có thể sao chép toàn bộ dự án.');
        return;
      }
      const src = db.projects.find((p) => p.id === projectId);
      if (!src) return;
      const newProjId = `proj-${Date.now()}`;
      const newCode = generateNextCode('DA', db.projects.map((p) => p.code));
      const today = new Date().toISOString().slice(0, 10);

      const newProj: Project = {
        ...src,
        id: newProjId,
        code: newCode,
        name: `${src.name} (Bản sao)`,
        status: 'Chưa bắt đầu',
        createdAt: today,
        updatedAt: today,
        version: undefined,
      };

      const phaseMap = new Map<string, string>();
      const newPhases: Phase[] = db.phases
        .filter((ph) => ph.projectId === projectId)
        .map((ph, idx) => {
          const nid = `ph-${newProjId}-${idx + 1}`;
          phaseMap.set(ph.id, nid);
          return { ...ph, id: nid, projectId: newProjId, version: undefined };
        });

      const existingTaskCodes = db.tasks.map((t) => t.code);
      const taskMap = new Map<string, string>();
      const srcTasks = db.tasks.filter((t) => t.projectId === projectId);
      srcTasks.forEach((t, idx) => {
        taskMap.set(t.id, `t-${newProjId}-${idx + 1}`);
      });

      const newTasks: Task[] = srcTasks.map((t) => {
        const nextCode = generateNextCode('CV', existingTaskCodes);
        existingTaskCodes.push(nextCode);
        return {
          ...t,
          id: taskMap.get(t.id)!,
          code: nextCode,
          projectId: newProjId,
          phaseId: phaseMap.get(t.phaseId) ?? newPhases[0]?.id ?? '',
          predecessorIds: t.predecessorIds.map((pid) => taskMap.get(pid)).filter(Boolean) as string[],
          status: 'Chưa bắt đầu',
          progress: 0,
          actualStart: '',
          actualEnd: '',
          version: undefined,
        };
      });

      const srcBudget = db.budgets.find((b) => b.projectId === projectId);
      persistSnapshot((prev) => ({
        ...prev,
        projects: [newProj, ...prev.projects],
        phases: [...prev.phases, ...newPhases],
        tasks: [...prev.tasks, ...newTasks],
        budgets: srcBudget
          ? [...prev.budgets, { ...srcBudget, id: `bud-${newProjId}`, projectId: newProjId, version: undefined }]
          : prev.budgets,
        activityLogs: appendLog(
          prev,
          'Sao chép',
          'Dự án',
          `${newProj.code} - ${newProj.name}`,
          `Sao chép từ dự án ${src.code} kèm ${newTasks.length} công việc.`
        ),
      }));
      pushToast('success', 'Đã sao chép dự án', `${newProj.code} · ${newProj.name}`);
    },
    [db, canManageAll, persistSnapshot, appendLog, pushToast]
  );

  const deleteProject = useCallback(
    (projectId: string) => {
      if (!db || !hasPermission('projects', 'delete')) {
        pushToast('error', 'Không có quyền', 'Bạn không được phép xóa dự án.');
        return;
      }
      const target = db.projects.find((p) => p.id === projectId);
      if (!target) return;

      persistSnapshot((prev) => {
        const taskIds = new Set(prev.tasks.filter((t) => t.projectId === projectId).map((t) => t.id));
        return {
          ...prev,
          projects: prev.projects.filter((p) => p.id !== projectId),
          phases: prev.phases.filter((ph) => ph.projectId !== projectId),
          tasks: prev.tasks.filter((t) => t.projectId !== projectId),
          subtasks: prev.subtasks.filter((s) => !taskIds.has(s.taskId)),
          dependencies: prev.dependencies.filter((d) => d.projectId !== projectId),
          milestones: prev.milestones.filter((m) => m.projectId !== projectId),
          budgets: prev.budgets.filter((b) => b.projectId !== projectId),
          expenses: prev.expenses.filter((e) => e.projectId !== projectId),
          activityLogs: appendLog(prev, 'Xóa', 'Dự án', `${target.code} - ${target.name}`, 'Đã xóa mềm dự án và dữ liệu liên quan.'),
        };
      });

      if (selectedProjectId === projectId) {
        setSelectedProjectId(null);
        if (route === 'project-detail') setRoute('projects');
      }
      pushToast('success', 'Đã xóa dự án', `${target.code} · ${target.name}`);
    },
    [db, hasPermission, persistSnapshot, appendLog, selectedProjectId, route, pushToast]
  );

  const addPhase = useCallback(
    (projectId: string, name: string): Phase | null => {
      if (!db || !canManageProject(projectId)) {
        pushToast('error', 'Không có quyền', 'Bạn không có quyền thêm giai đoạn cho dự án này.');
        return null;
      }
      const trimmed = name.trim();
      if (!trimmed) return null;
      const projPhases = db.phases.filter((p) => p.projectId === projectId);
      const nextPhase: Phase = {
        id: `ph-${Date.now()}`,
        projectId,
        code: `GD-0${projPhases.length + 1}`,
        name: trimmed,
        order: projPhases.length + 1,
      };
      persistSnapshot((prev) => ({
        ...prev,
        phases: [...prev.phases, nextPhase],
        activityLogs: appendLog(prev, 'Tạo mới', 'Giai đoạn', trimmed, `Thêm vào dự án ${projectId}`),
      }));
      pushToast('success', 'Đã thêm giai đoạn', trimmed);
      return nextPhase;
    },
    [db, canManageProject, persistSnapshot, appendLog, pushToast]
  );

  const saveTask: AppContextValue['saveTask'] = useCallback(
    (input) => {
      if (!db) return null;
      const isEdit = Boolean(input.id);
      if (!hasPermission('tasks', isEdit ? 'edit' : 'create')) {
        pushToast('error', 'Không có quyền', 'Bạn không có quyền tạo/sửa công việc.');
        return null;
      }
      if (!isEdit && !canManageProject(input.projectId)) {
        pushToast('error', 'Không có quyền', 'Bạn không có quyền tạo công việc cho dự án này.');
        return null;
      }

      const id = input.id ?? `t-${Date.now()}`;
      const existing = db.tasks.find((t) => t.id === id);
      const code = input.code?.trim() || generateNextCode('CV', db.tasks.map((t) => t.code));
      const progress = Math.min(100, Math.max(0, Number(input.progress) || 0));
      const derivedStatus = progress >= 100 ? 'Hoàn thành' : input.status;

      const saved: Task = {
        ...input,
        id,
        code,
        name: input.name.trim(),
        progress,
        status: derivedStatus,
        actualEnd: progress >= 100 ? (input.actualEnd || reportDate) : input.actualEnd,
        version: existing?.version,
        updatedBy: activeUser?.fullName,
        updatedByOrg: activeUser?.organization || activeUser?.partyGroup,
      };

      persistSnapshot((prev) => {
        const tasks = isEdit
          ? prev.tasks.map((t) => (t.id === id ? saved : t))
          : [...prev.tasks, saved];
        const cleanDeps = prev.dependencies.filter((d) => d.toTaskId !== id);
        const newDeps = saved.predecessorIds.map((predId, idx) => ({
          id: `dep-${id}-${idx}-${Date.now()}`,
          projectId: saved.projectId,
          fromTaskId: predId,
          toTaskId: id,
          type: 'FS' as const,
        }));
        return {
          ...prev,
          tasks,
          dependencies: [...cleanDeps, ...newDeps],
          activityLogs: appendLog(
            prev,
            isEdit ? 'Cập nhật' : 'Tạo mới',
            'Công việc',
            `${saved.code} - ${saved.name}`,
            `Tiến độ ${saved.progress}% · Trạng thái: ${saved.status}`
          ),
        };
      });

      pushToast('success', isEdit ? 'Đã cập nhật công việc' : 'Đã tạo công việc mới', `${saved.code} · ${saved.name}`);
      return saved;
    },
    [db, hasPermission, canManageProject, reportDate, activeUser, persistSnapshot, appendLog, pushToast]
  );

  const duplicateTask = useCallback(
    (taskId: string) => {
      if (!db) return;
      const src = db.tasks.find((t) => t.id === taskId);
      if (!src || !canManageProject(src.projectId)) {
        pushToast('error', 'Không có quyền', 'Bạn không có quyền sao chép công việc này.');
        return;
      }
      const nextCode = generateNextCode('CV', db.tasks.map((t) => t.code));
      const copy: Task = {
        ...src,
        id: `t-${Date.now()}`,
        code: nextCode,
        name: `${src.name} (Bản sao)`,
        status: 'Chưa bắt đầu',
        progress: 0,
        actualStart: '',
        actualEnd: '',
        version: undefined,
      };
      persistSnapshot((prev) => ({
        ...prev,
        tasks: [...prev.tasks, copy],
        activityLogs: appendLog(prev, 'Sao chép', 'Công việc', `${copy.code} - ${copy.name}`, `Sao chép từ ${src.code}`),
      }));
      pushToast('success', 'Đã sao chép công việc', `${copy.code} · ${copy.name}`);
    },
    [db, canManageProject, persistSnapshot, appendLog, pushToast]
  );

  const deleteTask = useCallback(
    (taskId: string) => {
      if (!db) return;
      const target = db.tasks.find((t) => t.id === taskId);
      if (!target || !hasPermission('tasks', 'delete') || !canManageProject(target.projectId)) {
        pushToast('error', 'Không có quyền', 'Bạn không có quyền xóa công việc này.');
        return;
      }
      persistSnapshot((prev) => ({
        ...prev,
        tasks: prev.tasks
          .filter((t) => t.id !== taskId)
          .map((t) => ({
            ...t,
            predecessorIds: t.predecessorIds.filter((pid) => pid !== taskId),
          })),
        subtasks: prev.subtasks.filter((s) => s.taskId !== taskId),
        dependencies: prev.dependencies.filter((d) => d.fromTaskId !== taskId && d.toTaskId !== taskId),
        activityLogs: appendLog(prev, 'Xóa', 'Công việc', `${target.code} - ${target.name}`, 'Đã xóa mềm công việc.'),
      }));
      pushToast('success', 'Đã xóa công việc', `${target.code} · ${target.name}`);
    },
    [db, hasPermission, canManageProject, persistSnapshot, appendLog, pushToast]
  );

  const updateTaskProgress = useCallback(
    (taskId: string, rawProgress: number) => {
      if (!db) return;
      const target = db.tasks.find((t) => t.id === taskId);
      if (!target || !canEditTask(target)) {
        pushToast('error', 'Không có quyền', 'Bạn chỉ được cập nhật công việc được giao.');
        return;
      }
      const progress = Math.min(100, Math.max(0, Math.round(rawProgress)));
      const nextStatus =
        progress >= 100
          ? 'Hoàn thành'
          : progress > 0 && target.status === 'Chưa bắt đầu'
          ? 'Đang thực hiện'
          : target.status;

      persistSnapshot((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                progress,
                status: nextStatus,
                actualStart: progress > 0 && !t.actualStart ? reportDate : t.actualStart,
                actualEnd: progress >= 100 ? (t.actualEnd || reportDate) : '',
                updatedBy: activeUser?.fullName,
                updatedByOrg: activeUser?.organization || activeUser?.partyGroup,
              }
            : t
        ),
        activityLogs: appendLog(
          prev,
          'Cập nhật',
          'Tiến độ công việc',
          `${target.code} - ${target.name}`,
          `Cập nhật hoàn thành: ${progress}%`
        ),
      }));
      pushToast('success', 'Đã cập nhật tiến độ', `${target.code}: ${progress}%`);
    },
    [db, canEditTask, reportDate, activeUser, persistSnapshot, appendLog, pushToast]
  );

  const updateTaskSchedule = useCallback(
    (taskId: string, plannedStart: string, plannedEnd: string) => {
      if (!db) return;
      const target = db.tasks.find((t) => t.id === taskId);
      if (!target || !canEditTask(target)) {
        pushToast('error', 'Không có quyền', 'Bạn không có quyền điều chỉnh lịch trình công việc này.');
        return;
      }
      if (plannedEnd < plannedStart) return;
      persistSnapshot((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                plannedStart,
                plannedEnd,
                updatedBy: activeUser?.fullName,
                updatedByOrg: activeUser?.organization || activeUser?.partyGroup,
              }
            : t
        ),
        activityLogs: appendLog(
          prev,
          'Cập nhật',
          'Lịch trình Gantt',
          `${target.code} - ${target.name}`,
          `Đổi lịch: ${plannedStart} → ${plannedEnd}`
        ),
      }));
      pushToast('success', 'Đã cập nhật lịch trình', `${target.code}: ${plannedStart} → ${plannedEnd}`);
    },
    [db, canEditTask, activeUser, persistSnapshot, appendLog, pushToast]
  );

  // Subtasks
  const saveSubtask = useCallback(
    (sub: Omit<Subtask, 'id'> & { id?: string }) => {
      if (!db || !hasPermission('tasks', sub.id ? 'edit' : 'create')) return;
      const id = sub.id ?? `sub-${Date.now()}`;
      const existing = db.subtasks.find((s) => s.id === id);
      const saved: Subtask = { ...sub, id, version: existing?.version };
      persistSnapshot((prev) => ({
        ...prev,
        subtasks: sub.id
          ? prev.subtasks.map((s) => (s.id === id ? saved : s))
          : [...prev.subtasks, saved],
        activityLogs: appendLog(prev, sub.id ? 'Cập nhật' : 'Tạo mới', 'Công việc con', saved.title, 'Lưu công việc con'),
      }));
      pushToast('success', 'Đã lưu công việc con', saved.title);
    },
    [db, hasPermission, persistSnapshot, appendLog, pushToast]
  );

  const toggleSubtask = useCallback(
    (subtaskId: string) => {
      if (!db || !hasPermission('tasks', 'edit')) return;
      persistSnapshot((prev) => ({
        ...prev,
        subtasks: prev.subtasks.map((s) =>
          s.id === subtaskId ? { ...s, completed: !s.completed } : s
        ),
      }));
    },
    [db, hasPermission, persistSnapshot]
  );

  const deleteSubtask = useCallback(
    (subtaskId: string) => {
      if (!db || !hasPermission('tasks', 'delete')) return;
      persistSnapshot((prev) => ({
        ...prev,
        subtasks: prev.subtasks.filter((s) => s.id !== subtaskId),
      }));
      pushToast('success', 'Đã xóa công việc con');
    },
    [db, hasPermission, persistSnapshot, pushToast]
  );

  // Resources & Employees
  const saveEmployee: AppContextValue['saveEmployee'] = useCallback(
    (input) => {
      if (!db || !hasPermission('resources', input.id ? 'edit' : 'create')) {
        pushToast('error', 'Không có quyền', 'Bạn không có quyền quản lý hồ sơ nhân sự.');
        return;
      }
      const isEdit = Boolean(input.id);
      const id = input.id ?? `emp-${Date.now()}`;
      const existing = db.employees.find((e) => e.id === id);
      const code = input.code?.trim() || generateNextCode('NV', db.employees.map((e) => e.code));
      const saved: Employee = { ...input, id, code, version: existing?.version };
      persistSnapshot((prev) => ({
        ...prev,
        employees: isEdit
          ? prev.employees.map((e) => (e.id === id ? saved : e))
          : [...prev.employees, saved],
        activityLogs: appendLog(prev, isEdit ? 'Cập nhật' : 'Tạo mới', 'Nhân sự', `${saved.code} - ${saved.fullName}`, saved.position),
      }));
      pushToast('success', isEdit ? 'Đã cập nhật nhân sự' : 'Đã thêm nhân sự', saved.fullName);
    },
    [db, hasPermission, persistSnapshot, appendLog, pushToast]
  );

  const deleteEmployee = useCallback(
    (empId: string) => {
      if (!db || !hasPermission('resources', 'delete')) return;
      const emp = db.employees.find((e) => e.id === empId);
      if (!emp) return;
      persistSnapshot((prev) => ({
        ...prev,
        employees: prev.employees.filter((e) => e.id !== empId),
        tasks: prev.tasks.map((t) => (t.assigneeId === empId ? { ...t, assigneeId: '' } : t)),
        activityLogs: appendLog(prev, 'Xóa', 'Nhân sự', `${emp.code} - ${emp.fullName}`, 'Đã xóa mềm nhân sự.'),
      }));
      pushToast('success', 'Đã xóa nhân sự', emp.fullName);
    },
    [db, hasPermission, persistSnapshot, appendLog, pushToast]
  );

  const saveDepartment: AppContextValue['saveDepartment'] = useCallback(
    (input) => {
      if (!db || !hasPermission('resources', input.id ? 'edit' : 'create')) return;
      const isEdit = Boolean(input.id);
      const id = input.id ?? `dept-${Date.now()}`;
      const existing = db.departments.find((d) => d.id === id);
      const code = input.code?.trim() || generateNextCode('PB', db.departments.map((d) => d.code));
      const saved: Department = { ...input, id, code, version: existing?.version };
      persistSnapshot((prev) => ({
        ...prev,
        departments: isEdit
          ? prev.departments.map((d) => (d.id === id ? saved : d))
          : [...prev.departments, saved],
        activityLogs: appendLog(prev, isEdit ? 'Cập nhật' : 'Tạo mới', 'Phòng ban', saved.name, saved.code),
      }));
      pushToast('success', 'Đã lưu phòng ban', saved.name);
    },
    [db, hasPermission, persistSnapshot, appendLog, pushToast]
  );

  const saveResource: AppContextValue['saveResource'] = useCallback(
    (input) => {
      if (!db || !hasPermission('resources', input.id ? 'edit' : 'create')) return;
      const isEdit = Boolean(input.id);
      const id = input.id ?? `res-${Date.now()}`;
      const existing = db.resources.find((r) => r.id === id);
      const code = input.code?.trim() || generateNextCode('NL', db.resources.map((r) => r.code));
      const saved: ResourceItem = { ...input, id, code, version: existing?.version };
      persistSnapshot((prev) => ({
        ...prev,
        resources: isEdit
          ? prev.resources.map((r) => (r.id === id ? saved : r))
          : [...prev.resources, saved],
        activityLogs: appendLog(prev, isEdit ? 'Cập nhật' : 'Tạo mới', 'Nguồn lực', `${saved.code} - ${saved.name}`, saved.type),
      }));
      pushToast('success', 'Đã lưu nguồn lực', saved.name);
    },
    [db, hasPermission, persistSnapshot, appendLog, pushToast]
  );

  const deleteResource = useCallback(
    (resId: string) => {
      if (!db || !hasPermission('resources', 'delete')) return;
      persistSnapshot((prev) => ({
        ...prev,
        resources: prev.resources.filter((r) => r.id !== resId),
      }));
      pushToast('success', 'Đã xóa nguồn lực');
    },
    [db, hasPermission, persistSnapshot, pushToast]
  );

  // Milestones
  const saveMilestone: AppContextValue['saveMilestone'] = useCallback(
    (input) => {
      if (!db || !hasPermission('milestones', input.id ? 'edit' : 'create') || !canManageProject(input.projectId)) {
        pushToast('error', 'Không có quyền', 'Bạn không có quyền quản lý mốc tiến độ dự án này.');
        return;
      }
      const isEdit = Boolean(input.id);
      const id = input.id ?? `ms-${Date.now()}`;
      const existing = db.milestones.find((m) => m.id === id);
      const code = input.code?.trim() || generateNextCode('MS', db.milestones.map((m) => m.code));
      const saved: Milestone = { ...input, id, code, version: existing?.version };
      persistSnapshot((prev) => ({
        ...prev,
        milestones: isEdit
          ? prev.milestones.map((m) => (m.id === id ? saved : m))
          : [...prev.milestones, saved],
        activityLogs: appendLog(prev, isEdit ? 'Cập nhật' : 'Tạo mới', 'Milestone', `${saved.code} - ${saved.name}`, `Trạng thái: ${saved.status}`),
      }));
      pushToast('success', isEdit ? 'Đã cập nhật mốc tiến độ' : 'Đã tạo mốc tiến độ', saved.name);
    },
    [db, hasPermission, canManageProject, persistSnapshot, appendLog, pushToast]
  );

  const deleteMilestone = useCallback(
    (msId: string) => {
      if (!db) return;
      const ms = db.milestones.find((m) => m.id === msId);
      if (!ms || !hasPermission('milestones', 'delete') || !canManageProject(ms.projectId)) return;
      persistSnapshot((prev) => ({
        ...prev,
        milestones: prev.milestones.filter((m) => m.id !== msId),
        activityLogs: appendLog(prev, 'Xóa', 'Milestone', `${ms.code} - ${ms.name}`, 'Đã xóa mềm mốc tiến độ'),
      }));
      pushToast('success', 'Đã xóa mốc tiến độ', ms.name);
    },
    [db, hasPermission, canManageProject, persistSnapshot, appendLog, pushToast]
  );

  // Budget & Expenses
  const addExpense: AppContextValue['addExpense'] = useCallback(
    (input) => {
      if (!db || !hasPermission('budget', 'create') || !canManageProject(input.projectId)) {
        pushToast('error', 'Không có quyền', 'Bạn không có quyền ghi nhận chi phí dự án này.');
        return;
      }
      const saved: Expense = {
        ...input,
        id: `exp-${Date.now()}`,
        recordedBy: activeUser?.fullName ?? 'Hệ thống',
        updatedBy: activeUser?.fullName,
        updatedByOrg: activeUser?.organization || activeUser?.partyGroup,
      };
      persistSnapshot((prev) => ({
        ...prev,
        expenses: [saved, ...prev.expenses],
        activityLogs: appendLog(prev, 'Tạo mới', 'Chi phí', saved.description, `${saved.category}: ${saved.amount.toLocaleString('vi-VN')} ₫`),
      }));
      pushToast('success', 'Đã ghi nhận chi phí', saved.description);
    },
    [db, hasPermission, canManageProject, activeUser, persistSnapshot, appendLog, pushToast]
  );

  const deleteExpense = useCallback(
    (expId: string) => {
      if (!db) return;
      const target = db.expenses.find((e) => e.id === expId);
      if (!target || !hasPermission('budget', 'delete') || !canManageProject(target.projectId)) return;
      persistSnapshot((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== expId),
        activityLogs: appendLog(prev, 'Xóa', 'Chi phí', target.description, 'Đã xóa mềm khoản chi phí'),
      }));
      pushToast('success', 'Đã xóa khoản chi');
    },
    [db, hasPermission, canManageProject, persistSnapshot, appendLog, pushToast]
  );

  const updateProjectBudgetPlan = useCallback(
    (projectId: string, plannedBudget: number, labor: number, equip: number, mat: number, inc: number) => {
      if (!db || !hasPermission('budget', 'edit') || !canManageProject(projectId)) return;
      persistSnapshot((prev) => {
        const exists = prev.budgets.some((b) => b.projectId === projectId);
        const budgets = exists
          ? prev.budgets.map((b) =>
              b.projectId === projectId
                ? {
                    ...b,
                    plannedBudget,
                    laborPlanned: labor,
                    equipmentPlanned: equip,
                    materialPlanned: mat,
                    incidentalPlanned: inc,
                  }
                : b
            )
          : [
              ...prev.budgets,
              {
                id: `bud-${projectId}`,
                projectId,
                plannedBudget,
                laborPlanned: labor,
                equipmentPlanned: equip,
                materialPlanned: mat,
                incidentalPlanned: inc,
              },
            ];
        const projects = prev.projects.map((p) => (p.id === projectId ? { ...p, budget: plannedBudget } : p));
        return {
          ...prev,
          budgets,
          projects,
          activityLogs: appendLog(prev, 'Cập nhật', 'Ngân sách', projectId, `Cập nhật ngân sách dự kiến: ${plannedBudget.toLocaleString('vi-VN')} ₫`),
        };
      });
      pushToast('success', 'Đã cập nhật kế hoạch ngân sách');
    },
    [db, hasPermission, canManageProject, persistSnapshot, appendLog, pushToast]
  );

  // Offline-only user CRUD helpers (UsersView calls /api/users directly when serverMode=true)
  const saveUserAccount: AppContextValue['saveUserAccount'] = useCallback(
    (input) => {
      if (!db || !canManageAll) {
        pushToast('error', 'Không có quyền', 'Chỉ Quản trị viên mới có quyền tạo hoặc chỉnh sửa tài khoản.');
        return false;
      }
      const validation = validateUserAccountInput(input, db.users);
      if (!validation.valid) {
        pushToast('error', 'Thông tin tài khoản chưa hợp lệ', validation.error);
        return false;
      }
      const isEdit = Boolean(input.id);
      const id = input.id ?? `usr-${Date.now()}`;
      const isSelf = id === activeUser?.id;
      const party = resolveUserParty(input);
      const org = resolveUserOrganization(input);
      const saved: UserAccount = {
        ...input,
        id,
        username: input.username.trim(),
        fullName: input.fullName.trim(),
        partyGroup: party,
        organization: org,
        active: isSelf ? true : input.active,
      };
      persistSnapshot((prev) => ({
        ...prev,
        users: isEdit ? prev.users.map((u) => (u.id === id ? saved : u)) : [...prev.users, saved],
        activityLogs: appendLog(
          prev,
          isEdit ? 'Cập nhật' : 'Tạo mới',
          'Tài khoản',
          `${saved.fullName} (${saved.username})`,
          `Bên: ${party} · Đơn vị: ${org} · Vai trò: ${saved.role}`
        ),
      }));
      pushToast('success', isEdit ? 'Đã cập nhật tài khoản' : 'Đã tạo tài khoản mới', `${saved.fullName} · ${party}`);
      return true;
    },
    [db, canManageAll, activeUser, persistSnapshot, appendLog, pushToast]
  );

  const deleteUserAccount = useCallback(
    (userId: string) => {
      if (!db || !canManageAll || userId === activeUser?.id) return;
      persistSnapshot((prev) => ({
        ...prev,
        users: prev.users.filter((u) => u.id !== userId),
      }));
      pushToast('success', 'Đã xóa tài khoản');
    },
    [db, canManageAll, activeUser, persistSnapshot, pushToast]
  );

  const applyImportedSnapshot = useCallback(
    (nextDb: AppDatabaseSnapshot, summaryText: string) => {
      setDb((prev) => {
        const updated: AppDatabaseSnapshot = {
          ...nextDb,
          activityLogs: appendLog(nextDb, 'Nhập Excel', 'Hệ thống', 'Tệp Excel .xlsx', summaryText),
        };
        void saveDatabaseSnapshot(updated);
        if (prev && serverMode) {
          const changes = diffSnapshotsToChanges(prev, updated);
          if (changes.length > 0) enqueueDeltaChanges(changes);
        }
        return updated;
      });
      if (serverMode) {
        void apiRequest('/api/events/export', {
          method: 'POST',
          body: JSON.stringify({ fileName: 'Excel Import', format: 'EXCEL_IMPORT', details: summaryText }),
        });
      }
      pushToast('success', 'Nhập dữ liệu Excel thành công', summaryText);
    },
    [appendLog, serverMode, enqueueDeltaChanges, pushToast]
  );

  const restoreFromBackup = useCallback(
    (nextDb: AppDatabaseSnapshot, summaryText: string) => {
      const updated: AppDatabaseSnapshot = {
        ...nextDb,
        activityLogs: appendLog(nextDb, 'Phục hồi', 'Cơ sở dữ liệu', 'Bản sao lưu .json', summaryText),
      };
      setDb(updated);
      void saveDatabaseSnapshot(updated);
      pushToast('success', 'Phục hồi dữ liệu thành công', summaryText);
    },
    [appendLog, pushToast]
  );

  const recordBackupLog = useCallback(
    (details: string) => {
      persistSnapshot((prev) => ({
        ...prev,
        activityLogs: appendLog(prev, 'Sao lưu', 'Cơ sở dữ liệu', 'Tệp sao lưu .json', details),
      }));
      if (serverMode) {
        void apiRequest('/api/events/export', {
          method: 'POST',
          body: JSON.stringify({ fileName: 'MPMS_Backup.json', format: 'BACKUP_JSON', details }),
        });
      }
    },
    [persistSnapshot, appendLog, serverMode]
  );

  const recordExportLog = useCallback(
    (reportName: string) => {
      persistSnapshot((prev) => ({
        ...prev,
        activityLogs: appendLog(
          prev,
          'Xuất báo cáo',
          'Báo cáo',
          reportName,
          `Xuất tệp tại ngày ${reportDate}`
        ),
      }));
      if (serverMode) {
        const format = reportName.toLowerCase().endsWith('.pdf') ? 'PDF' : 'EXCEL';
        void apiRequest('/api/events/export', {
          method: 'POST',
          body: JSON.stringify({ fileName: reportName, format }),
        });
      }
    },
    [persistSnapshot, appendLog, reportDate, serverMode]
  );

  const resetDemoData = useCallback(async () => {
    if (serverMode) {
      pushToast(
        'info',
        'Dùng mục Cài đặt bảo mật',
        'Trên máy chủ bảo mật, thao tác xóa/nạp lại dữ liệu yêu cầu Chủ sở hữu xác thực 2FA.'
      );
      setRoute('security');
      return;
    }
    const fresh = await resetDatabaseToSeed();
    setDb(fresh);
    setOfflineUserId('usr-1');
    saveSessionUserId('usr-1');
    pushToast('info', 'Đã khôi phục dữ liệu mẫu ban đầu');
  }, [serverMode, pushToast]);

  // Listen to native Electron menu actions (Ctrl+S backup, Ctrl+E export, Ctrl+I import)
  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.isElectron) return;
    const unsubscribe = api.onMenuAction((action) => {
      if (action === 'open-backup') {
        setBackupModalOpen(true);
      } else if (action === 'import-excel') {
        setImportModalOpen(true);
      } else if (action === 'export-excel' && db) {
        void exportFullWorkbookExcel(db, reportDate)
          .then((fileName) => {
            recordExportLog(fileName);
            pushToast('success', 'Xuất Excel thành công', `Đã tạo ${fileName} (10 Sheet).`);
          })
          .catch((err) => {
            pushToast('error', 'Lỗi xuất Excel', err instanceof Error ? err.message : 'Không thể xuất file.');
          });
      }
    });
    return unsubscribe;
  }, [db, reportDate, recordExportLog, pushToast]);

  return (
    <AppContext.Provider
      value={{
        db,
        loading,
        activeUser,
        route,
        selectedProjectId,
        reportDate,
        setReportDate,
        navigate,
        toasts,
        pushToast,
        dismissToast,
        confirmDialog,
        requestConfirm,
        closeConfirm,
        importModalOpen,
        setImportModalOpen,
        backupModalOpen,
        setBackupModalOpen,
        serverMode,
        needsSetup,
        demoMode,
        permissionMatrix,
        securitySettings,
        securityAlerts,
        hasPermission,
        completeServerLogin,
        refreshAuthContext,
        enterOfflineMode,
        markSecurityAlertRead,
        onlineUsers,
        softLocks,
        syncConnectionState,
        pendingSyncCount,
        syncConflicts,
        conflictModalOpen,
        setConflictModalOpen,
        resolveConflict,
        acquireLock,
        releaseLock,
        login,
        loginAsQuickUser,
        logout,
        canManageAll,
        canManageProject,
        canEditTask,
        isViewerOnly,
        projectMetricsList,
        alerts,
        readAlertIds,
        markAlertRead,
        markAllAlertsRead,
        saveProject,
        duplicateProject,
        deleteProject,
        addPhase,
        saveTask,
        duplicateTask,
        deleteTask,
        updateTaskProgress,
        updateTaskSchedule,
        saveSubtask,
        toggleSubtask,
        deleteSubtask,
        saveEmployee,
        deleteEmployee,
        saveDepartment,
        saveResource,
        deleteResource,
        saveMilestone,
        deleteMilestone,
        addExpense,
        deleteExpense,
        updateProjectBudgetPlan,
        saveUserAccount,
        deleteUserAccount,
        applyImportedSnapshot,
        restoreFromBackup,
        recordBackupLog,
        recordExportLog,
        resetDemoData,
        syncStatus,
        syncNow,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
