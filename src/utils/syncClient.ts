import type {
  OnlineUserInfo,
  SoftLockInfo,
  SyncChange,
  SyncCollectionName,
  SyncConflict,
  UserAccount,
} from '../types/pm';
import {
  apiRequest,
  getAccessToken,
  isServerModeAvailable,
  resolveApiUrl,
} from './apiClient';

export interface ScopedSyncStateResponse {
  ok: boolean;
  revision: number;
  collections: Record<SyncCollectionName, Array<Record<string, unknown>>>;
  users: UserAccount[];
  onlineUsers: OnlineUserInfo[];
  softLocks: SoftLockInfo[];
  updatedAt: string;
}

export interface AppliedDeltaItem {
  collection: SyncCollectionName;
  id: string;
  op: 'upsert' | 'delete';
  version: number;
  data: Record<string, unknown> | null;
  merged?: boolean;
  deletedAt?: string;
}

export interface DeltaSyncResponse {
  ok: boolean;
  revision: number;
  applied: AppliedDeltaItem[];
  conflicts: SyncConflict[];
  rejected: Array<{ collection: SyncCollectionName; id: string; reason: string }>;
}

export interface SyncEventPayload {
  revision: number;
  updatedAt: string;
  updatedBy: string;
  updatedByOrg?: string;
  changes?: AppliedDeltaItem[];
}

export interface SyncStreamHandlers {
  onInit?: (payload: {
    revision: number;
    onlineUsers: OnlineUserInfo[];
    locks: SoftLockInfo[];
  }) => void;
  onDelta?: (payload: SyncEventPayload) => void;
  onPresence?: (onlineUsers: OnlineUserInfo[]) => void;
  onLocks?: (locks: SoftLockInfo[]) => void;
  onSync?: (payload: SyncEventPayload) => void;
  onError?: () => void;
}

export function canUseServerSync(): boolean {
  return isServerModeAvailable();
}

export async function fetchScopedServerState(): Promise<ScopedSyncStateResponse | null> {
  const res = await apiRequest<ScopedSyncStateResponse>('/api/sync/state', {
    method: 'GET',
  });
  if (!res.ok || !res.data?.collections) return null;
  return res.data;
}

export async function sendDeltaChanges(params: {
  clientId: string;
  changes: SyncChange[];
}): Promise<DeltaSyncResponse | null> {
  if (params.changes.length === 0) {
    return { ok: true, revision: 0, applied: [], conflicts: [], rejected: [] };
  }
  const res = await apiRequest<DeltaSyncResponse>('/api/sync/delta', {
    method: 'POST',
    body: JSON.stringify({
      clientId: params.clientId,
      changes: params.changes.map((c) => ({
        collection: c.collection,
        id: c.id,
        op: c.op,
        baseVersion: c.baseVersion,
        baseData: c.baseData ?? null,
        data: c.data ?? null,
        forceOverwrite: c.forceOverwrite,
      })),
    }),
  });
  if (!res.ok) return null;
  return res.data;
}

export async function acquireRecordLock(
  collection: SyncCollectionName,
  id: string
): Promise<{ ok: boolean; acquired: boolean; lock?: SoftLockInfo }> {
  const res = await apiRequest<{ ok: boolean; acquired: boolean; lock?: SoftLockInfo }>(
    '/api/sync/lock',
    {
      method: 'POST',
      body: JSON.stringify({ collection, id }),
    }
  );
  if (!res.ok) return { ok: false, acquired: false };
  return res.data;
}

export async function releaseRecordLock(
  collection: SyncCollectionName,
  id: string
): Promise<void> {
  await apiRequest('/api/sync/unlock', {
    method: 'POST',
    body: JSON.stringify({ collection, id }),
  });
}

export function subscribeServerSyncStream(
  clientId: string,
  handlers: SyncStreamHandlers
): () => void {
  if (!canUseServerSync() || typeof EventSource === 'undefined') {
    return () => {};
  }

  const token = getAccessToken();
  const qs = new URLSearchParams({ clientId });
  if (token) qs.set('token', token);
  const url = resolveApiUrl(`/api/sync/stream?${qs.toString()}`);

  const es = new EventSource(url, { withCredentials: true });

  const parseJson = <T,>(evt: MessageEvent): T | null => {
    try {
      return JSON.parse(evt.data) as T;
    } catch {
      return null;
    }
  };

  const handleInit = (evt: MessageEvent) => {
    const data = parseJson<{
      revision: number;
      onlineUsers: OnlineUserInfo[];
      locks: SoftLockInfo[];
    }>(evt);
    if (data) handlers.onInit?.(data);
  };

  const handleDelta = (evt: MessageEvent) => {
    const data = parseJson<SyncEventPayload>(evt);
    if (data) handlers.onDelta?.(data);
  };

  const handlePresence = (evt: MessageEvent) => {
    const data = parseJson<{ onlineUsers: OnlineUserInfo[] }>(evt);
    if (data && Array.isArray(data.onlineUsers)) {
      handlers.onPresence?.(data.onlineUsers);
    }
  };

  const handleLocks = (evt: MessageEvent) => {
    const data = parseJson<{ locks: SoftLockInfo[] }>(evt);
    if (data && Array.isArray(data.locks)) {
      handlers.onLocks?.(data.locks);
    }
  };

  const handleSync = (evt: MessageEvent) => {
    const data = parseJson<SyncEventPayload>(evt);
    if (data) handlers.onSync?.(data);
  };

  es.addEventListener('init', handleInit as EventListener);
  es.addEventListener('delta', handleDelta as EventListener);
  es.addEventListener('presence', handlePresence as EventListener);
  es.addEventListener('locks', handleLocks as EventListener);
  es.addEventListener('sync', handleSync as EventListener);
  es.onerror = () => {
    handlers.onError?.();
  };

  return () => {
    es.removeEventListener('init', handleInit as EventListener);
    es.removeEventListener('delta', handleDelta as EventListener);
    es.removeEventListener('presence', handlePresence as EventListener);
    es.removeEventListener('locks', handleLocks as EventListener);
    es.removeEventListener('sync', handleSync as EventListener);
    es.close();
  };
}
