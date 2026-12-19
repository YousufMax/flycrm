import { PrismaClient } from '@prisma/client';
import {
  ALL_PERMISSION_ACTIONS,
  DataScope,
  DEFAULT_ROLES,
  PermissionAction,
  RBAC_MODULES,
  RoleCategory,
  UserCategory,
} from '@fly-foreign/shared';
import { hashSecret } from '../src/auth/password.util';

const prisma = new PrismaClient();

async function main() {
  const tenant = await prisma.tenant.upsert({
    where: { code: 'FLY_FOREIGN' },
    update: {},
    create: {
      code: 'FLY_FOREIGN',
      name: 'Fly Foreign Enterprise Group',
    },
  });

  const company = await prisma.company.upsert({
    where: {
      tenantId_code: { tenantId: tenant.id, code: 'FF-HQ' },
    },
    update: {},
    create: {
      tenantId: tenant.id,
      code: 'FF-HQ',
      legalName: 'Fly Foreign International Ltd.',
      brandName: 'Fly Foreign',
      baseCurrency: 'BDT',
      invoicePrefix: 'FF-INV',
      primaryColor: '#0a0f1e',
    },
  });

  const branch = await prisma.branch.upsert({
    where: {
      companyId_code: { companyId: company.id, code: 'DHK-MAIN' },
    },
    update: {},
    create: {
      tenantId: tenant.id,
      companyId: company.id,
      code: 'DHK-MAIN',
      name: 'Dhaka Head Office',
      country: 'Bangladesh',
      city: 'Dhaka',
      address: 'Headquarters, Dhaka, Bangladesh',
      timezone: 'Asia/Dhaka',
    },
  });

  await prisma.branch.upsert({
    where: {
      companyId_code: { companyId: company.id, code: 'JSR-L3' },
    },
    update: {
      name: 'Jessore - Jess Tower (Level 3, Room 309)',
      address: 'Jessore, Jess Tower, Level 3, Room 309',
    },
    create: {
      tenantId: tenant.id,
      companyId: company.id,
      code: 'JSR-L3',
      name: 'Jessore - Jess Tower (Level 3, Room 309)',
      country: 'Bangladesh',
      city: 'Jessore',
      address: 'Jessore, Jess Tower, Level 3, Room 309',
      timezone: 'Asia/Dhaka',
    },
  });

  await prisma.branch.upsert({
    where: {
      companyId_code: { companyId: company.id, code: 'JSR-L4' },
    },
    update: {
      name: 'Jessore - Jess Tower (Level 4, Rooms 401 & 402)',
      address: 'Jessore, Jess Tower, Level 4, Rooms 401 and 402',
    },
    create: {
      tenantId: tenant.id,
      companyId: company.id,
      code: 'JSR-L4',
      name: 'Jessore - Jess Tower (Level 4, Rooms 401 & 402)',
      country: 'Bangladesh',
      city: 'Jessore',
      address: 'Jessore, Jess Tower, Level 4, Rooms 401 and 402',
      timezone: 'Asia/Dhaka',
    },
  });

  const defaultContractTypes = [
    {
      code: 'LEVEL_1_3M',
      name: 'Level 1 – 3 Months Contract',
      description: 'Initial 3-month employment contract following assigned salary & benefits policy.',
      defaultMonths: 3,
      claimCycleDays: 30,
    },
    {
      code: 'LEVEL_2_6M',
      name: 'Level 2 – 6 Months Contract (15-Day Claim)',
      description: '6-month contract with 15-day eligible salary & benefits claim cycle.',
      defaultMonths: 6,
      claimCycleDays: 15,
    },
    {
      code: 'LEVEL_3_12M',
      name: 'Level 3 – 12 Months Contract',
      description: '12-month contract following assigned salary & benefits policy.',
      defaultMonths: 12,
      claimCycleDays: 30,
    },
    {
      code: 'CUSTOM_POST_L3',
      name: 'Custom Arrangement (Post-Level 3)',
      description: 'Custom contract duration & arrangement assigned after completing Level 3.',
      defaultMonths: 12,
      claimCycleDays: 30,
    },
  ];

  for (const ct of defaultContractTypes) {
    await prisma.contractType.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: ct.code } },
      update: {},
      create: {
        tenantId: tenant.id,
        ...ct,
      },
    });
  }

  await prisma.attendancePolicy.create({
    data: {
      tenantId: tenant.id,
      companyId: company.id,
      branchId: branch.id,
      name: 'Default Office Policy (10:00 AM - 8:00 PM)',
      officeStartTime: '10:00',
      officeEndTime: '20:00',
      breakMinutes: 60,
      weeklyHoliday: 'FRIDAY',
      effectiveFrom: new Date('2026-01-01'),
    },
  });

  // Seed all 46+ Enterprise Default Roles across 6 categories
  const roleMap = new Map<string, string>();
  for (const roleDef of DEFAULT_ROLES) {
    const role = await prisma.role.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: roleDef.code } },
      update: {
        name: roleDef.name,
        category: roleDef.category,
        description: roleDef.description,
        isSystem: roleDef.isSystem,
        isOwnership: roleDef.isOwnership,
        sensitiveFieldsVisible:
          roleDef.category === RoleCategory.OWNERSHIP ||
          roleDef.category === RoleCategory.EXECUTIVE_MANAGEMENT ||
          roleDef.code === 'SUPER_ADMIN' ||
          roleDef.code === 'HR_MANAGER' ||
          roleDef.code === 'FINANCE_MANAGER',
      },
      create: {
        tenantId: tenant.id,
        code: roleDef.code,
        name: roleDef.name,
        category: roleDef.category,
        description: roleDef.description,
        isSystem: roleDef.isSystem,
        isOwnership: roleDef.isOwnership,
        sensitiveFieldsVisible:
          roleDef.category === RoleCategory.OWNERSHIP ||
          roleDef.category === RoleCategory.EXECUTIVE_MANAGEMENT ||
          roleDef.code === 'SUPER_ADMIN' ||
          roleDef.code === 'HR_MANAGER' ||
          roleDef.code === 'FINANCE_MANAGER',
      },
    });
    roleMap.set(roleDef.code, role.id);

    // Seed baseline granular permissions per role category
    if (roleDef.category === RoleCategory.OWNERSHIP) {
      for (const mod of RBAC_MODULES) {
        for (const action of ALL_PERMISSION_ACTIONS) {
          await prisma.rolePermission.upsert({
            where: { roleId_resource_action: { roleId: role.id, resource: mod.code, action } },
            update: { scope: DataScope.GLOBAL, isEnabled: true },
            create: { roleId: role.id, resource: mod.code, action, scope: DataScope.GLOBAL, isEnabled: true },
          });
        }
      }
    } else if (roleDef.code === 'SUPER_ADMIN' || roleDef.category === RoleCategory.SYSTEM_ADMINISTRATION) {
      for (const mod of RBAC_MODULES.filter((m) => !m.isOwnershipProtected)) {
        for (const action of ALL_PERMISSION_ACTIONS) {
          await prisma.rolePermission.upsert({
            where: { roleId_resource_action: { roleId: role.id, resource: mod.code, action } },
            update: { scope: roleDef.defaultScope, isEnabled: true },
            create: { roleId: role.id, resource: mod.code, action, scope: roleDef.defaultScope, isEnabled: true },
          });
        }
      }
      // Super Admin can VIEW/MANAGE roles_permissions (non-ownership) and system_config VIEW
      for (const action of [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT, PermissionAction.MANAGE, PermissionAction.ASSIGN]) {
        await prisma.rolePermission.upsert({
          where: { roleId_resource_action: { roleId: role.id, resource: 'roles_permissions', action } },
          update: { scope: DataScope.GLOBAL, isEnabled: true },
          create: { roleId: role.id, resource: 'roles_permissions', action, scope: DataScope.GLOBAL, isEnabled: true },
        });
      }
    } else if (roleDef.category === RoleCategory.EXECUTIVE_MANAGEMENT) {
      for (const mod of RBAC_MODULES.filter((m) => !m.isOwnershipProtected)) {
        for (const action of [PermissionAction.VIEW, PermissionAction.APPROVE, PermissionAction.REJECT, PermissionAction.EXPORT, PermissionAction.PRINT]) {
          await prisma.rolePermission.upsert({
            where: { roleId_resource_action: { roleId: role.id, resource: mod.code, action } },
            update: { scope: roleDef.defaultScope, isEnabled: true },
            create: { roleId: role.id, resource: mod.code, action, scope: roleDef.defaultScope, isEnabled: true },
          });
        }
      }
    } else if (roleDef.category === RoleCategory.DEPARTMENT_MANAGEMENT || roleDef.category === RoleCategory.TEAM_LEADERSHIP) {
      for (const mod of ['dashboard', 'employees', 'onboarding', 'crm', 'leads', 'customers', 'attendance', 'leave_management', 'reports', 'documents']) {
        for (const action of [PermissionAction.VIEW, PermissionAction.CREATE, PermissionAction.EDIT, PermissionAction.APPROVE, PermissionAction.ASSIGN]) {
          await prisma.rolePermission.upsert({
            where: { roleId_resource_action: { roleId: role.id, resource: mod, action } },
            update: { scope: roleDef.defaultScope, isEnabled: true },
            create: { roleId: role.id, resource: mod, action, scope: roleDef.defaultScope, isEnabled: true },
          });
        }
      }
    } else {
      for (const mod of ['dashboard', 'attendance', 'leave_management', 'documents', 'notifications']) {
        await prisma.rolePermission.upsert({
          where: { roleId_resource_action: { roleId: role.id, resource: mod, action: PermissionAction.VIEW } },
          update: { scope: roleDef.defaultScope, isEnabled: true },
          create: { roleId: role.id, resource: mod, action: PermissionAction.VIEW, scope: roleDef.defaultScope, isEnabled: true },
        });
      }
    }
  }

  // Emergency Recovery Admin role (isolated, always protected)
  await prisma.role.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'EMERGENCY_RECOVERY_ADMIN' } },
    update: { isSystem: true, isEmergencyRecovery: true, isOwnership: true },
    create: {
      tenantId: tenant.id,
      code: 'EMERGENCY_RECOVERY_ADMIN',
      name: 'Emergency Recovery Administrator',
      category: RoleCategory.SYSTEM_ADMINISTRATION,
      description: 'Protected break-glass emergency recovery role',
      isSystem: true,
      isEmergencyRecovery: true,
      isOwnership: true,
      sensitiveFieldsVisible: true,
    },
  });

  const superAdminRole = await prisma.role.findUniqueOrThrow({
    where: { tenantId_code: { tenantId: tenant.id, code: 'SUPER_ADMIN' } },
  });
  const ownerRoleId = roleMap.get('OWNER')!;

  const initialPassword = process.env.SEED_ADMIN_PASSWORD ?? 'ChangeMe@2026!';
  const passwordHash = await hashSecret(initialPassword);

  const adminUser = await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: 'admin@flyforeign.local' } },
    update: {},
    create: {
      tenantId: tenant.id,
      username: 'superadmin',
      email: 'admin@flyforeign.local',
      passwordHash,
      category: UserCategory.SUPER_ADMIN,
      isActive: true,
    },
  });

  const existingAdminRole = await prisma.userRoleAssignment.findFirst({
    where: { userId: adminUser.id, roleId: superAdminRole.id },
  });
  if (!existingAdminRole) {
    await prisma.userRoleAssignment.create({
      data: {
        userId: adminUser.id,
        roleId: superAdminRole.id,
        companyId: company.id,
        branchId: branch.id,
      },
    });
  }

  const ownerPass = process.env.OWNER_ADMIN_PASSWORD ?? 'Yousuf5656';
  const ownerHash = await hashSecret(ownerPass);
  const ownerUser = await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: 'yousuf91013@gmail.com' } },
    update: { passwordHash: ownerHash, isActive: true },
    create: {
      tenantId: tenant.id,
      username: 'yousuf',
      email: 'yousuf91013@gmail.com',
      passwordHash: ownerHash,
      category: UserCategory.SUPER_ADMIN,
      isActive: true,
    },
  });

  const existingOwnerRole = await prisma.userRoleAssignment.findFirst({
    where: { userId: ownerUser.id, roleId: ownerRoleId },
  });
  if (!existingOwnerRole) {
    await prisma.userRoleAssignment.create({
      data: {
        userId: ownerUser.id,
        roleId: ownerRoleId,
        companyId: company.id,
        branchId: branch.id,
        reason: 'Initial Company Owner assignment',
      },
    });
  }

  const infoAdminPass = process.env.INFO_ADMIN_PASSWORD ?? 'superadmin123';
  const infoAdminHash = await hashSecret(infoAdminPass);
  const infoAdminUser = await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: 'admin@flyforeign.info' } },
    update: { passwordHash: infoAdminHash, isActive: true, isSuspended: false },
    create: {
      tenantId: tenant.id,
      username: 'admin_flyforeign',
      email: 'admin@flyforeign.info',
      passwordHash: infoAdminHash,
      category: UserCategory.SUPER_ADMIN,
      isActive: true,
    },
  });

  const existingInfoRole = await prisma.userRoleAssignment.findFirst({
    where: { userId: infoAdminUser.id, roleId: ownerRoleId },
  });
  if (!existingInfoRole) {
    await prisma.userRoleAssignment.create({
      data: {
        userId: infoAdminUser.id,
        roleId: ownerRoleId,
        companyId: company.id,
        branchId: branch.id,
        reason: 'Super Admin owner assignment',
      },
    });
  }

  const existingOwnerSuperAdmin = await prisma.userRoleAssignment.findFirst({
    where: { userId: ownerUser.id, roleId: superAdminRole.id },
  });
  if (!existingOwnerSuperAdmin) {
    await prisma.userRoleAssignment.create({
      data: {
        userId: ownerUser.id,
        roleId: superAdminRole.id,
        companyId: company.id,
        branchId: branch.id,
      },
    });
  }

  console.log('Seeded Fly Foreign ERP initial tenant, company, branch, policy, and Super Admin.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
