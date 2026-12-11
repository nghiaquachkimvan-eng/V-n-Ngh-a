import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AppDatabaseSnapshot } from './src/types/pm.ts';
import { isValidSnapshotShape, mergeWorkspaceSnapshots } from './src/utils/syncMerge.ts';

interface StoredWorkspaceState {
  revision: number;
  updatedAt: string;
  updatedBy: string;
  snapshot: AppDatabaseSnapshot | null;
}

interface SyncPushBody {
  clientId?: string;
  actorName?: string;
  baseRevision?: number;
  baseSnapshot?: unknown;
  snapshot?: unknown;
  mode?: 'merge' | 'replace';
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '.data');
const WORKSPACE_FILE = path.join(DATA_DIR, 'mpms-shared-workspace.json');

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadWorkspaceState(): StoredWorkspaceState {
  ensureDataDir();
  try {
    if (fs.existsSync(WORKSPACE_FILE)) {
      const raw = fs.readFileSync(WORKSPACE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoredWorkspaceState>;
      if (
        typeof parsed.revision === 'number' &&
        (parsed.snapshot === null || isValidSnapshotShape(parsed.snapshot))
      ) {
        return {
          revision: parsed.revision,
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
          updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : 'Hệ thống',
          snapshot: parsed.snapshot ?? null,
        };
      }
    }
  } catch (err) {
    console.error('Failed to load workspace state file, starting fresh:', err);
  }
  return {
    revision: 0,
    updatedAt: new Date().toISOString(),
    updatedBy: 'Hệ thống',
    snapshot: null,
  };
}

function saveWorkspaceState(state: StoredWorkspaceState): void {
  ensureDataDir();
  const tempFile = `${WORKSPACE_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(state), 'utf8');
  fs.renameSync(tempFile, WORKSPACE_FILE);
}

let workspaceState: StoredWorkspaceState = loadWorkspaceState();
const sseClients = new Set<express.Response>();

function broadcastSyncEvent(payload: {
  revision: number;
  updatedAt: string;
  updatedBy: string;
  clientId: string;
}): void {
  const dataLine = `event: sync\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(dataLine);
    } catch {
      sseClients.delete(res);
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProduction = process.env.NODE_ENV === 'production';

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      revision: workspaceState.revision,
      hasSnapshot: workspaceState.snapshot !== null,
      updatedAt: workspaceState.updatedAt,
    });
  });

  app.get('/api/sync/state', (_req, res) => {
    res.json({
      revision: workspaceState.revision,
      updatedAt: workspaceState.updatedAt,
      updatedBy: workspaceState.updatedBy,
      hasSnapshot: workspaceState.snapshot !== null,
      snapshot: workspaceState.snapshot,
    });
  });

  app.post('/api/sync/push', (req, res) => {
    const body = (req.body ?? {}) as SyncPushBody;
    if (!isValidSnapshotShape(body.snapshot)) {
      res.status(400).json({ ok: false, error: 'Dữ liệu đồng bộ không đúng cấu trúc hệ thống.' });
      return;
    }

    const clientId = typeof body.clientId === 'string' ? body.clientId : 'unknown-client';
    const actorName =
      typeof body.actorName === 'string' && body.actorName.trim()
        ? body.actorName.trim()
        : 'Thành viên nhóm';
    const mode = body.mode === 'replace' ? 'replace' : 'merge';
    const baseRevision = typeof body.baseRevision === 'number' ? body.baseRevision : 0;

    let nextSnapshot: AppDatabaseSnapshot;
    let merged = false;

    if (mode === 'replace' || workspaceState.snapshot === null) {
      nextSnapshot = body.snapshot;
    } else if (baseRevision >= workspaceState.revision) {
      nextSnapshot = body.snapshot;
    } else {
      const baseSnap = isValidSnapshotShape(body.baseSnapshot) ? body.baseSnapshot : null;
      nextSnapshot = mergeWorkspaceSnapshots(baseSnap, body.snapshot, workspaceState.snapshot);
      merged = true;
    }

    const nextState: StoredWorkspaceState = {
      revision: workspaceState.revision + 1,
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
      snapshot: nextSnapshot,
    };

    workspaceState = nextState;
    saveWorkspaceState(nextState);

    broadcastSyncEvent({
      revision: nextState.revision,
      updatedAt: nextState.updatedAt,
      updatedBy: nextState.updatedBy,
      clientId,
    });

    res.json({
      ok: true,
      merged,
      revision: nextState.revision,
      updatedAt: nextState.updatedAt,
      updatedBy: nextState.updatedBy,
      snapshot: nextState.snapshot,
    });
  });

  app.get('/api/sync/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(
      `event: init\ndata: ${JSON.stringify({
        revision: workspaceState.revision,
        updatedAt: workspaceState.updatedAt,
        updatedBy: workspaceState.updatedBy,
      })}\n\n`
    );

    sseClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`MPMS Server running on http://0.0.0.0:${port}`);
  });
}

void startServer();
