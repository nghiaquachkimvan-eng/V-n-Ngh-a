import {
  ALL_ACTIONS,
  ALL_MODULES,
  ALL_ROLES,
  ROLE_RANK,
  type PermissionAction,
  type PermissionModule,
  type RolePermissionMatrix,
  type SyncCollectionName,
  type UserPermissionOverrides,
  type UserRole,
} from '../types.ts';

function allowAll(): Record<PermissionAction, boolean> {
  return {
    view: true,
    create: true,
    edit: true,
    delete: true,
    export: true,
    importExcel: true,
    backup: true,
    restore: true,
  };
}

function denyAll(): Record<PermissionAction, boolean> {
  return {
    view: false,
    create: false,
    edit: false,
    delete: false,
    export: false,
    importExcel: false,
    backup: false,
    restore: false,
  };
}

function viewOnly(canExport = false): Record<PermissionAction, boolean> {
  return {
    view: true,
    create: false,
    edit: false,
    delete: false,
    export: canExport,
    importExcel: false,
    backup: false,
    restore: false,
  };
}

export function buildDefaultPermissionMatrix(): RolePermissionMatrix {
  return {
    'Chủ sở hữu': {
      projects: allowAll(),
      tasks: allowAll(),
      gantt: allowAll(),
      resources: allowAll(),
      milestones: allowAll(),
      budget: allowAll(),
      reports: allowAll(),
      users: allowAll(),
      audit: { ...denyAll(), view: true, export: true },
      security: allowAll(),
    },
    'Quản trị viên': {
      projects: allowAll(),
      tasks: allowAll(),
      gantt: allowAll(),
      resources: allowAll(),
      milestones: allowAll(),
      budget: allowAll(),
      reports: allowAll(),
      users: { ...allowAll(), restore: false, backup: false },
      audit: { ...denyAll(), view: true, export: true },
      security: { ...denyAll(), view: true },
    },
    'Quản lý dự án': {
      projects: {
        view: true,
        create: true,
        edit: true,
        delete: false,
        export: true,
        importExcel: true,
        backup: true,
        restore: false,
      },
      tasks: {
        view: true,
        create: true,
        edit: true,
        delete: true,
        export: true,
        importExcel: true,
        backup: false,
        restore: false,
      },
      gantt: {
        view: true,
        create: true,
        edit: true,
        delete: false,
        export: true,
        importExcel: false,
        backup: false,
        restore: false,
      },
      resources: {
        view: true,
        create: true,
        edit: true,
        delete: false,
        export: true,
        importExcel: false,
        backup: false,
        restore: false,
      },
      milestones: {
        view: true,
        create: true,
        edit: true,
        delete: false,
        export: true,
        importExcel: false,
        backup: false,
        restore: false,
      },
      budget: {
        view: true,
        create: true,
        edit: true,
        delete: false,
        export: true,
        importExcel: false,
        backup: false,
        restore: false,
      },
      reports: viewOnly(true),
      users: viewOnly(false),
      audit: { ...denyAll(), view: true },
      security: denyAll(),
    },
    'Nhân viên': {
      projects: viewOnly(false),
      tasks: {
        view: true,
        create: false,
        edit: true,
        delete: false,
        export: false,
        importExcel: false,
        backup: false,
        restore: false,
      },
      gantt: viewOnly(false),
      resources: viewOnly(false),
      milestones: viewOnly(false),
      budget: denyAll(),
      reports: viewOnly(false),
      users: denyAll(),
      audit: { ...denyAll(), view: true },
      security: denyAll(),
    },
    'Người xem': {
      projects: viewOnly(true),
      tasks: viewOnly(false),
      gantt: viewOnly(false),
      resources: viewOnly(false),
      milestones: viewOnly(false),
      budget: denyAll(),
      reports: viewOnly(true),
      users: denyAll(),
      audit: denyAll(),
      security: denyAll(),
    },
  };
}

export function sanitizePermissionMatrix(raw: unknown): RolePermissionMatrix {
  const defaults = buildDefaultPermissionMatrix();
  if (!raw || typeof raw !== 'object') return defaults;
  const input = raw as Record<string, unknown>;
  for (const role of ALL_ROLES) {
    // Owner always keeps full rights except audit cannot be edited/deleted
    if (role === 'Chủ sở hữu') continue;
    const roleObj = input[role];
    if (!roleObj || typeof roleObj !== 'object') continue;
    const rMap = roleObj as Record<string, unknown>;
    for (const mod of ALL_MODULES) {
      const modObj = rMap[mod];
      if (!modObj || typeof modObj !== 'object') continue;
      const mMap = modObj as Record<string, unknown>;
      for (const act of ALL_ACTIONS) {
        if (typeof mMap[act] === 'boolean') {
          if (mod === 'audit' && ['create', 'edit', 'delete', 'restore', 'importExcel'].includes(act)) {
            defaults[role][mod][act] = false;
          } else {
            defaults[role][mod][act] = mMap[act] as boolean;
          }
        }
      }
    }
  }
  return defaults;
}

export function hasEffectivePermission(
  role: UserRole,
  matrix: RolePermissionMatrix,
  overrides: UserPermissionOverrides | null | undefined,
  module: PermissionModule,
  action: PermissionAction
): boolean {
  // Audit logs are strictly append-only even for Owner
  if (
    module === 'audit' &&
    (action === 'create' || action === 'edit' || action === 'delete' || action === 'restore' || action === 'importExcel')
  ) {
    return false;
  }
  if (role === 'Chủ sở hữu') return true;
  const userOverride = overrides?.[module]?.[action];
  if (typeof userOverride === 'boolean') return userOverride;
  return Boolean(matrix[role]?.[module]?.[action]);
}

export function canManageTargetRole(actorRole: UserRole, targetRole: UserRole): boolean {
  if (actorRole === 'Chủ sở hữu') return targetRole !== 'Chủ sở hữu';
  return ROLE_RANK[actorRole] > ROLE_RANK[targetRole];
}

export function canAssignRole(actorRole: UserRole, nextRole: UserRole): boolean {
  if (nextRole === 'Chủ sở hữu') return false; // only via ownership transfer
  if (actorRole === 'Chủ sở hữu') return true;
  return ROLE_RANK[actorRole] > ROLE_RANK[nextRole];
}

export function canAccessProject(
  role: UserRole,
  assignedProjectIds: string[],
  projectId: string | null | undefined
): boolean {
  if (!projectId) {
    return role === 'Chủ sở hữu' || role === 'Quản trị viên' || role === 'Người xem';
  }
  if (role === 'Chủ sở hữu' || role === 'Quản trị viên') return true;
  return assignedProjectIds.includes(projectId);
}

export function collectionToModule(collection: SyncCollectionName): PermissionModule {
  switch (collection) {
    case 'projects':
    case 'phases':
      return 'projects';
    case 'tasks':
    case 'subtasks':
      return 'tasks';
    case 'dependencies':
      return 'gantt';
    case 'departments':
    case 'employees':
    case 'resources':
      return 'resources';
    case 'milestones':
      return 'milestones';
    case 'budgets':
    case 'expenses':
      return 'budget';
  }
}
