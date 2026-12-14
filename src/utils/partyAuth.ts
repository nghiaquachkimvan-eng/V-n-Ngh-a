import type { StakeholderParty, UserAccount, UserRole } from '../types/pm';

export interface PartyMetadata {
  id: StakeholderParty;
  label: string;
  shortLabel: string;
  defaultRole: UserRole;
  defaultOrganization: string;
  description: string;
}

export const STAKEHOLDER_PARTIES: PartyMetadata[] = [
  {
    id: 'Ban điều hành',
    label: 'Ban điều hành',
    shortLabel: 'Điều hành',
    defaultRole: 'Quản trị viên',
    defaultOrganization: 'Ban Giám đốc & Quản trị hệ thống',
    description: 'Toàn quyền điều hành, tạo tài khoản các bên và phân quyền truy cập dự án.',
  },
  {
    id: 'Quản lý dự án',
    label: 'Quản lý dự án',
    shortLabel: 'PMO / QLDA',
    defaultRole: 'Quản lý dự án',
    defaultOrganization: 'Ban Quản lý Dự án (PMO)',
    description: 'Điều phối tiến độ, mốc quan trọng, chi phí và công việc trong các dự án được giao.',
  },
  {
    id: 'Đội ngũ triển khai',
    label: 'Đội ngũ triển khai',
    shortLabel: 'Triển khai',
    defaultRole: 'Nhân viên',
    defaultOrganization: 'Khối Kỹ thuật & Vận hành',
    description: 'Nhân sự nội bộ cập nhật phần trăm tiến độ và trạng thái đầu việc được phân công.',
  },
  {
    id: 'Đối tác & Nhà thầu',
    label: 'Đối tác & Nhà thầu',
    shortLabel: 'Đối tác',
    defaultRole: 'Quản lý dự án',
    defaultOrganization: 'Đơn vị Nhà thầu / Triển khai ngoài',
    description: 'Nhà thầu thi công hoặc đối tác kỹ thuật phối hợp cập nhật hạng mục được giao.',
  },
  {
    id: 'Chủ đầu tư & Giám sát',
    label: 'Chủ đầu tư & Giám sát',
    shortLabel: 'Chủ đầu tư',
    defaultRole: 'Người xem',
    defaultOrganization: 'Chủ đầu tư / Kiểm soát độc lập',
    description: 'Theo dõi tổng quan tiến độ, ngân sách, mốc bàn giao và báo cáo nghiệm thu.',
  },
];

export function getPartyMetadata(party: StakeholderParty): PartyMetadata {
  return STAKEHOLDER_PARTIES.find((p) => p.id === party) ?? STAKEHOLDER_PARTIES[0];
}

export function inferPartyFromRole(role: UserRole): StakeholderParty {
  switch (role) {
    case 'Chủ sở hữu':
    case 'Quản trị viên':
      return 'Ban điều hành';
    case 'Quản lý dự án':
      return 'Quản lý dự án';
    case 'Nhân viên':
      return 'Đội ngũ triển khai';
    case 'Người xem':
      return 'Chủ đầu tư & Giám sát';
  }
}

export function resolveUserParty(user: Pick<UserAccount, 'partyGroup' | 'role'>): StakeholderParty {
  if (
    user.partyGroup &&
    STAKEHOLDER_PARTIES.some((p) => p.id === user.partyGroup)
  ) {
    return user.partyGroup;
  }
  return inferPartyFromRole(user.role);
}

export function resolveUserOrganization(
  user: Pick<UserAccount, 'partyGroup' | 'role' | 'organization'>
): string {
  const trimmed = user.organization?.trim();
  if (trimmed) return trimmed;
  return getPartyMetadata(resolveUserParty(user)).defaultOrganization;
}

export function groupUsersByParty(
  users: UserAccount[]
): Record<StakeholderParty, UserAccount[]> {
  const grouped: Record<StakeholderParty, UserAccount[]> = {
    'Ban điều hành': [],
    'Quản lý dự án': [],
    'Đội ngũ triển khai': [],
    'Đối tác & Nhà thầu': [],
    'Chủ đầu tư & Giám sát': [],
  };

  for (const user of users) {
    const party = resolveUserParty(user);
    grouped[party].push(user);
  }

  return grouped;
}

export interface UserAccountValidationResult {
  valid: boolean;
  error?: string;
}

export function validateUserAccountInput(
  input: {
    id?: string;
    username: string;
    password: string;
    fullName: string;
  },
  existingUsers: UserAccount[]
): UserAccountValidationResult {
  const username = input.username.trim();
  const fullName = input.fullName.trim();
  const password = input.password;

  if (!username) {
    return { valid: false, error: 'Vui lòng nhập tên đăng nhập.' };
  }
  if (/\s/.test(username)) {
    return { valid: false, error: 'Tên đăng nhập không được chứa khoảng trắng.' };
  }
  if (!fullName) {
    return { valid: false, error: 'Vui lòng nhập họ và tên hiển thị.' };
  }
  if (!password || password.length < 3) {
    return { valid: false, error: 'Mật khẩu phải có ít nhất 3 ký tự.' };
  }

  const normalized = username.toLowerCase();
  const duplicate = existingUsers.find(
    (u) => u.id !== input.id && u.username.trim().toLowerCase() === normalized
  );
  if (duplicate) {
    return {
      valid: false,
      error: `Tên đăng nhập "${username}" đã tồn tại (${duplicate.fullName}).`,
    };
  }

  return { valid: true };
}
