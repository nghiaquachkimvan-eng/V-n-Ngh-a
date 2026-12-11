import test from 'node:test';
import assert from 'node:assert/strict';
import type { UserAccount } from '../types/pm';
import {
  groupUsersByParty,
  resolveUserOrganization,
  resolveUserParty,
  validateUserAccountInput,
} from './partyAuth';

const sampleUsers: UserAccount[] = [
  {
    id: 'usr-1',
    username: 'admin',
    password: '123',
    fullName: 'Nguyễn Minh Tuấn',
    role: 'Quản trị viên',
    employeeId: 'emp-1',
    assignedProjectIds: ['proj-1'],
    active: true,
  },
  {
    id: 'usr-custom',
    username: 'doitac1',
    password: '123',
    fullName: 'Trần Văn Hùng',
    role: 'Quản lý dự án',
    partyGroup: 'Đối tác & Nhà thầu',
    organization: 'Nhà thầu Điện lạnh Tân Tiến',
    employeeId: '',
    assignedProjectIds: ['proj-2', 'proj-4'],
    active: true,
  },
];

test('resolveUserParty falls back deterministically from role when partyGroup is missing', () => {
  assert.equal(resolveUserParty(sampleUsers[0]), 'Ban điều hành');
  assert.equal(resolveUserParty(sampleUsers[1]), 'Đối tác & Nhà thầu');
});

test('resolveUserOrganization uses custom organization or party default', () => {
  assert.equal(resolveUserOrganization(sampleUsers[1]), 'Nhà thầu Điện lạnh Tân Tiến');
  assert.equal(resolveUserOrganization(sampleUsers[0]), 'Ban Giám đốc & Quản trị hệ thống');
});

test('groupUsersByParty organizes accounts into all 5 stakeholder party buckets', () => {
  const grouped = groupUsersByParty(sampleUsers);
  assert.equal(grouped['Ban điều hành'].length, 1);
  assert.equal(grouped['Đối tác & Nhà thầu'].length, 1);
  assert.equal(grouped['Quản lý dự án'].length, 0);
  assert.equal(grouped['Đội ngũ triển khai'].length, 0);
  assert.equal(grouped['Chủ đầu tư & Giám sát'].length, 0);
});

test('validateUserAccountInput rejects duplicate usernames case-insensitively and allows self-edit', () => {
  const dup = validateUserAccountInput(
    { username: 'ADMIN', password: '123', fullName: 'Người mới' },
    sampleUsers
  );
  assert.equal(dup.valid, false);

  const space = validateUserAccountInput(
    { username: 'ten co cach', password: '123', fullName: 'Người mới' },
    sampleUsers
  );
  assert.equal(space.valid, false);

  const editSelf = validateUserAccountInput(
    { id: 'usr-1', username: 'admin', password: '123', fullName: 'Nguyễn Minh Tuấn (Sửa)' },
    sampleUsers
  );
  assert.equal(editSelf.valid, true);

  const fresh = validateUserAccountInput(
    { username: 'chudautu2', password: '123', fullName: 'Đơn vị Giám sát A' },
    sampleUsers
  );
  assert.equal(fresh.valid, true);
});
