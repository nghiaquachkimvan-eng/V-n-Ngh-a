import { createSeedData } from '../data/seedData';
import type { AppDatabaseSnapshot } from '../types/pm';

const DB_NAME = 'MPMS_Enterprise_DB';
const DB_VERSION = 1;
const STORE_NAME = 'app_snapshot';
const SNAPSHOT_KEY = 'primary_workspace_v1';
const SESSION_USER_KEY = 'mpms_active_user_id';
const LOCAL_FALLBACK_KEY = 'mpms_snapshot_fallback_v1';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB không khả dụng trong trình duyệt này.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Không thể mở cơ sở dữ liệu IndexedDB.'));
  });
}

export async function loadDatabaseSnapshot(): Promise<AppDatabaseSnapshot> {
  try {
    const db = await openDatabase();
    const existing = await new Promise<AppDatabaseSnapshot | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(SNAPSHOT_KEY);
      req.onsuccess = () => resolve(req.result as AppDatabaseSnapshot | undefined);
      req.onerror = () => reject(req.error);
    });

    if (existing && Array.isArray(existing.projects)) {
      return existing;
    }

    const seed = createSeedData();
    await saveDatabaseSnapshot(seed);
    return seed;
  } catch {
    try {
      const raw = localStorage.getItem(LOCAL_FALLBACK_KEY);
      if (raw) {
        return JSON.parse(raw) as AppDatabaseSnapshot;
      }
    } catch {
      // Ignore parse error
    }
    const seed = createSeedData();
    try {
      localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(seed));
    } catch {
      // Ignore storage quota error
    }
    return seed;
  }
}

export async function saveDatabaseSnapshot(snapshot: AppDatabaseSnapshot): Promise<void> {
  try {
    localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore localStorage quota error
  }

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(snapshot, SNAPSHOT_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback already saved to localStorage
  }
}

export async function resetDatabaseToSeed(): Promise<AppDatabaseSnapshot> {
  const seed = createSeedData();
  await saveDatabaseSnapshot(seed);
  return seed;
}

export function getSavedSessionUserId(): string | null {
  try {
    return localStorage.getItem(SESSION_USER_KEY);
  } catch {
    return null;
  }
}

export function saveSessionUserId(userId: string | null): void {
  try {
    if (userId) {
      localStorage.setItem(SESSION_USER_KEY, userId);
    } else {
      localStorage.removeItem(SESSION_USER_KEY);
    }
  } catch {
    // Ignore storage error
  }
}
