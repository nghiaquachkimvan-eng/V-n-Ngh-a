import assert from 'node:assert/strict';
import test from 'node:test';
import { createSeedData } from '../data/seedData';
import {
  BACKUP_APP_IDENTIFIER,
  createBackupPayload,
  generateBackupFileName,
  parseAndValidateBackupJson,
  serializeBackupJson,
} from './backupService';

test('createBackupPayload & parseAndValidateBackupJson round-trip preserves all collections', () => {
  const seed = createSeedData();
  const json = serializeBackupJson(seed, '1.0.0');
  const result = parseAndValidateBackupJson(json);

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.preview.counts.projects, seed.projects.length);
    assert.equal(result.preview.counts.tasks, seed.tasks.length);
    assert.equal(result.preview.counts.users, seed.users.length);
    assert.equal(result.snapshot.projects[0]?.code, seed.projects[0]?.code);
  }
});

test('parseAndValidateBackupJson rejects corrupted JSON syntax', () => {
  const res = parseAndValidateBackupJson('{ invalid json :::');
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.ok(res.errors[0].includes('JSON'));
  }
});

test('parseAndValidateBackupJson rejects wrong appIdentifier and schemaVersion', () => {
  const seed = createSeedData();
  const payload = {
    ...createBackupPayload(seed),
    appIdentifier: 'OTHER_APP',
    schemaVersion: 99,
  };
  const res = parseAndValidateBackupJson(JSON.stringify(payload));
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.errors.length, 2);
  }
});

test('parseAndValidateBackupJson rejects snapshot missing required arrays or active users', () => {
  const seed = createSeedData();
  const broken = {
    appIdentifier: BACKUP_APP_IDENTIFIER,
    schemaVersion: 1,
    data: {
      ...seed,
      tasks: 'not-an-array',
    },
  };
  const res1 = parseAndValidateBackupJson(JSON.stringify(broken));
  assert.equal(res1.ok, false);

  const noUsers = {
    appIdentifier: BACKUP_APP_IDENTIFIER,
    schemaVersion: 1,
    data: {
      ...seed,
      users: [],
    },
  };
  const res2 = parseAndValidateBackupJson(JSON.stringify(noUsers));
  assert.equal(res2.ok, false);
});

test('generateBackupFileName formats deterministic timestamped JSON filename', () => {
  const name = generateBackupFileName(new Date(2026, 11, 10, 8, 5, 9));
  assert.equal(name, 'MPMS_SAO_LUU_20261210_080509.json');
});
