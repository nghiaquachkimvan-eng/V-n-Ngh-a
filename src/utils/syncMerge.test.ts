import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedData } from '../data/seedData';
import {
  isValidSnapshotShape,
  mergeActivityLogs,
  mergeCollectionById,
  mergeWorkspaceSnapshots,
} from './syncMerge';

test('isValidSnapshotShape accepts valid snapshots and rejects malformed inputs', () => {
  const seed = createSeedData();
  assert.equal(isValidSnapshotShape(seed), true);
  assert.equal(isValidSnapshotShape(null), false);
  assert.equal(isValidSnapshotShape({ projects: [] }), false);
});

test('mergeCollectionById preserves concurrent additions and independent updates', () => {
  const base = [
    { id: '1', name: 'A', val: 1 },
    { id: '2', name: 'B', val: 2 },
  ];
  const local = [
    { id: '1', name: 'A-local', val: 1 },
    { id: '2', name: 'B', val: 2 },
    { id: '3', name: 'C-local', val: 3 },
  ];
  const remote = [
    { id: '1', name: 'A', val: 1 },
    { id: '2', name: 'B-remote', val: 20 },
    { id: '4', name: 'D-remote', val: 4 },
  ];

  const merged = mergeCollectionById(base, local, remote);
  const byId = new Map(merged.map((x) => [x.id, x]));

  assert.equal(merged.length, 4);
  assert.equal(byId.get('1')?.name, 'A-local');
  assert.equal(byId.get('2')?.name, 'B-remote');
  assert.equal(byId.get('3')?.name, 'C-local');
  assert.equal(byId.get('4')?.name, 'D-remote');
});

test('mergeCollectionById honors deletion when other side did not modify the item', () => {
  const base = [
    { id: '1', name: 'Keep' },
    { id: '2', name: 'DeleteLocally' },
    { id: '3', name: 'DeleteRemotely' },
  ];
  const local = [
    { id: '1', name: 'Keep' },
    { id: '3', name: 'DeleteRemotely' },
  ];
  const remote = [
    { id: '1', name: 'Keep' },
    { id: '2', name: 'DeleteLocally' },
  ];

  const merged = mergeCollectionById(base, local, remote);
  assert.deepEqual(
    merged.map((x) => x.id),
    ['1']
  );
});

test('mergeWorkspaceSnapshots merges independent task and expense edits from two users', () => {
  const base = createSeedData();
  const userA = structuredClone(base);
  const userB = structuredClone(base);

  // User A updates first task progress
  userA.tasks[0] = { ...userA.tasks[0], progress: 95 };
  // User B adds a new expense
  userB.expenses.push({
    id: 'exp-sync-test',
    projectId: userB.projects[0].id,
    category: 'Vật tư',
    description: 'Vật tư bổ sung từ User B',
    amount: 12_000_000,
    date: '2026-12-10',
    recordedBy: 'User B',
  });

  const merged = mergeWorkspaceSnapshots(base, userA, userB);
  assert.equal(merged.tasks[0].progress, 95);
  assert.equal(
    merged.expenses.some((e) => e.id === 'exp-sync-test'),
    true
  );
});

test('mergeActivityLogs deduplicates by id and sorts descending by timestamp', () => {
  const seed = createSeedData();
  const logOld = { ...seed.activityLogs[0], id: 'l-1', timestamp: '2026-12-01 08:00' };
  const logNew = { ...seed.activityLogs[0], id: 'l-2', timestamp: '2026-12-10 15:30' };
  const merged = mergeActivityLogs([logOld, logNew], [logOld]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'l-2');
});
