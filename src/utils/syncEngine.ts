import type {
  AppDatabaseSnapshot,
  SyncChange,
  SyncCollectionName,
} from '../types/pm';

const QUEUE_STORAGE_KEY = 'mpms_offline_delta_queue_v1';

export const DELTA_COLLECTIONS: SyncCollectionName[] = [
  'departments',
  'employees',
  'resources',
  'projects',
  'phases',
  'tasks',
  'subtasks',
  'dependencies',
  'milestones',
  'budgets',
  'expenses',
];

function serializeComparable(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(serializeComparable).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => !['version', 'updatedAt', 'updatedBy', 'updatedByOrg', 'deletedAt'].includes(k))
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${serializeComparable(obj[k])}`).join(',')}}`;
}

export function diffSnapshotsToChanges(
  prev: AppDatabaseSnapshot,
  next: AppDatabaseSnapshot
): SyncChange[] {
  const changes: SyncChange[] = [];
  const now = new Date().toISOString();

  for (const col of DELTA_COLLECTIONS) {
    const prevList = (prev[col] ?? []) as unknown as Array<Record<string, unknown>>;
    const nextList = (next[col] ?? []) as unknown as Array<Record<string, unknown>>;
    const prevMap = new Map(prevList.map((item) => [String(item.id), item]));
    const nextMap = new Map(nextList.map((item) => [String(item.id), item]));

    for (const [id, nextItem] of nextMap.entries()) {
      const prevItem = prevMap.get(id);
      if (!prevItem) {
        changes.push({
          collection: col,
          id,
          op: 'upsert',
          baseVersion: 0,
          baseData: null,
          data: nextItem,
          queuedAt: now,
        });
      } else if (serializeComparable(prevItem) !== serializeComparable(nextItem)) {
        changes.push({
          collection: col,
          id,
          op: 'upsert',
          baseVersion: typeof prevItem.version === 'number' ? prevItem.version : 1,
          baseData: prevItem,
          data: nextItem,
          queuedAt: now,
        });
      }
    }

    for (const [id, prevItem] of prevMap.entries()) {
      if (!nextMap.has(id)) {
        changes.push({
          collection: col,
          id,
          op: 'delete',
          baseVersion: typeof prevItem.version === 'number' ? prevItem.version : 1,
          baseData: prevItem,
          data: null,
          queuedAt: now,
        });
      }
    }
  }

  return changes;
}

export function loadOfflineDeltaQueue(): SyncChange[] {
  try {
    const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SyncChange[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineDeltaQueue(queue: SyncChange[]): void {
  try {
    localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue));
  } catch {
    // ignore storage errors
  }
}

export function mergeQueuedChanges(existing: SyncChange[], incoming: SyncChange[]): SyncChange[] {
  const map = new Map<string, SyncChange>();
  for (const item of existing) {
    map.set(`${item.collection}:${item.id}`, item);
  }
  for (const item of incoming) {
    const key = `${item.collection}:${item.id}`;
    const prev = map.get(key);
    if (prev) {
      map.set(key, {
        ...item,
        baseVersion: prev.baseVersion,
        baseData: prev.baseData ?? item.baseData,
      });
    } else {
      map.set(key, item);
    }
  }
  return Array.from(map.values());
}
