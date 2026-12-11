import type { ActivityLog, AppDatabaseSnapshot } from '../types/pm';

function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableSerialize(obj[k])}`).join(',')}}`;
}

function itemsEqual(a: unknown, b: unknown): boolean {
  return stableSerialize(a) === stableSerialize(b);
}

const REQUIRED_COLLECTION_KEYS: Array<keyof AppDatabaseSnapshot> = [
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
  'users',
  'activityLogs',
];

export function isValidSnapshotShape(data: unknown): data is AppDatabaseSnapshot {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return false;
  }
  const record = data as Record<string, unknown>;
  for (const key of REQUIRED_COLLECTION_KEYS) {
    if (!Array.isArray(record[key])) {
      return false;
    }
  }
  return true;
}

/**
 * 3-way merge for ID-keyed collections:
 * - Preserves additions made in either local or remote.
 * - Preserves deletions made locally when remote did not touch the item (and vice versa).
 * - When both modified the same item concurrently, local change wins for that item
 *   so the pushing user's deliberate edit isn't silently lost.
 */
export function mergeCollectionById<T extends { id: string }>(
  base: T[] | null | undefined,
  local: T[],
  remote: T[]
): T[] {
  const baseMap = new Map<string, T>((base ?? []).map((item) => [item.id, item]));
  const localMap = new Map<string, T>(local.map((item) => [item.id, item]));
  const remoteMap = new Map<string, T>(remote.map((item) => [item.id, item]));

  const orderedIds: string[] = [];
  const seen = new Set<string>();
  const addId = (id: string) => {
    if (!seen.has(id)) {
      seen.add(id);
      orderedIds.push(id);
    }
  };

  for (const item of remote) addId(item.id);
  for (const item of local) addId(item.id);

  const merged: T[] = [];
  for (const id of orderedIds) {
    const inBase = baseMap.get(id);
    const inLocal = localMap.get(id);
    const inRemote = remoteMap.get(id);

    if (inLocal && inRemote) {
      if (!inBase) {
        // Both added same id -> local wins
        merged.push(inLocal);
      } else {
        const localChanged = !itemsEqual(inBase, inLocal);
        const remoteChanged = !itemsEqual(inBase, inRemote);
        if (localChanged) {
          merged.push(inLocal);
        } else if (remoteChanged) {
          merged.push(inRemote);
        } else {
          merged.push(inRemote);
        }
      }
    } else if (inLocal && !inRemote) {
      if (!inBase) {
        // Added locally after base -> keep
        merged.push(inLocal);
      } else if (!itemsEqual(inBase, inLocal)) {
        // Deleted remotely, edited locally -> keep local edit
        merged.push(inLocal);
      }
      // Otherwise deleted remotely -> omit
    } else if (!inLocal && inRemote) {
      if (!inBase) {
        // Added remotely after base -> keep
        merged.push(inRemote);
      } else if (!itemsEqual(inBase, inRemote)) {
        // Deleted locally, edited remotely -> keep remote edit
        merged.push(inRemote);
      }
      // Otherwise deleted locally -> omit
    }
  }

  return merged;
}

export function mergeActivityLogs(local: ActivityLog[], remote: ActivityLog[]): ActivityLog[] {
  const map = new Map<string, ActivityLog>();
  for (const item of remote) {
    map.set(item.id, item);
  }
  for (const item of local) {
    map.set(item.id, item);
  }
  return Array.from(map.values())
    .sort((a, b) => (b.timestamp > a.timestamp ? 1 : b.timestamp < a.timestamp ? -1 : 0))
    .slice(0, 120);
}

export function mergeWorkspaceSnapshots(
  base: AppDatabaseSnapshot | null | undefined,
  local: AppDatabaseSnapshot,
  remote: AppDatabaseSnapshot
): AppDatabaseSnapshot {
  return {
    departments: mergeCollectionById(base?.departments, local.departments, remote.departments),
    employees: mergeCollectionById(base?.employees, local.employees, remote.employees),
    resources: mergeCollectionById(base?.resources, local.resources, remote.resources),
    projects: mergeCollectionById(base?.projects, local.projects, remote.projects),
    phases: mergeCollectionById(base?.phases, local.phases, remote.phases),
    tasks: mergeCollectionById(base?.tasks, local.tasks, remote.tasks),
    subtasks: mergeCollectionById(base?.subtasks, local.subtasks, remote.subtasks),
    dependencies: mergeCollectionById(base?.dependencies, local.dependencies, remote.dependencies),
    milestones: mergeCollectionById(base?.milestones, local.milestones, remote.milestones),
    budgets: mergeCollectionById(base?.budgets, local.budgets, remote.budgets),
    expenses: mergeCollectionById(base?.expenses, local.expenses, remote.expenses),
    users: mergeCollectionById(base?.users, local.users, remote.users),
    activityLogs: mergeActivityLogs(local.activityLogs, remote.activityLogs),
  };
}
