import { Prisma, PrismaClient } from '@prisma/client';
import { PermissionAction, UserCategory } from '@fly-foreign/shared';
import * as fs from 'fs';
import * as path from 'path';
import { hashSecret } from '../src/auth/password.util';
import { DOCUMENTS_UPLOAD_ROOT } from '../src/documents/documents.service';

const prisma = new PrismaClient();

function makeSvgPhoto(title: string, subtitle: string, bg1: string, bg2: string): Buffer {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bg1}"/>
      <stop offset="100%" stop-color="${bg2}"/>
    </linearGradient>
  </defs>
  <rect width="400" height="400" rx="32" fill="url(#g)"/>
  <circle cx="200" cy="145" r="62" fill="rgba(255,255,255,0.24)"/>
  <path d="M92 340c0-60 48-108 108-108s108 48 108 108" fill="rgba(255,255,255,0.24)"/>
  <text x="200" y="164" font-family="Arial, sans-serif" font-size="48" font-weight="bold" fill="#ffffff" text-anchor="middle">${title}</text>
  <text x="200" y="372" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="rgba(255,255,255,0.92)" text-anchor="middle">${subtitle}</text>
</svg>`;
  return Buffer.from(svg, 'utf-8');
}

function makeDocSvg(docTitle: string, empName: string, code: string): Buffer {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
  <rect width="640" height="400" rx="20" fill="#f8fafc" stroke="#cbd5e1" stroke-width="4"/>
  <rect x="0" y="0" width="640" height="64" rx="16" fill="#E2136E"/>
  <text x="28" y="40" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#ffffff">FLY FOREIGN — ${docTitle}</text>
  <text x="32" y="130" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#0f172a">${empName}</text>
  <text x="32" y="170" font-family="Arial, sans-serif" font-size="18" fill="#475569">Document Ref: ${code}</text>
  <text x="32" y="210" font-family="Arial, sans-serif" font-size="16" fill="#64748b">Verified Digital KYC Record • Fly Foreign Enterprise ERP</text>
  <rect x="32" y="250" width="220" height="100" rx="12" fill="#e2e8f0"/>
  <text x="142" y="306" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#475569" text-anchor="middle">OFFICIAL DOCUMENT</text>
</svg>`;
  return Buffer.from(svg, 'utf-8');
}

const FIRST_NAMES = [
  'Ariful', 'Tanvir', 'Nusrat', 'Farhana', 'Mahmudul', 'Sadia', 'Rakibul', 'Tasnim',
  'Mehedi', 'Shamima', 'Imran', 'Sumaiya', 'Ashraful', 'Fariha', 'Naimur', 'Jannatul',
  'Shakib', 'Mitu', 'Kamrul', 'Rifat', 'Sharmin', 'Tariqul', 'Sabina', 'Fahim',
  'Maliha', 'Sajid', 'Roksana', 'Zahid', 'Lamia', 'Rezaul', 'Nabila', 'Hasibul',
  'Tania', 'Sohel', 'Anika', 'Rubel', 'Afia', 'Masud', 'Sanjida', 'Habibur',
  'Moushumi', 'Shafiq', 'Rumana', 'Kazi', 'Nafisa', 'Mizanur', 'Ishrat', 'Touhid',
  'Zarin', 'Aminul', 'Priya', 'Saiful',
];

const LAST_NAMES = [
  'Islam', 'Rahman', 'Ahmed', 'Hossain', 'Khatun', 'Akter', 'Hasan', 'Chowdhury',
  'Karim', 'Sultana', 'Miah', 'Siddiqui', 'Khan', 'Begum', 'Uddin', 'Sarker',
  'Biswas', 'Talukder', 'Patwary', 'Mahmud', 'Alam', 'Bhuiyan', 'Haque', 'Sikder',
  'Mollah', 'Das',
];

const JOB_PROFILES = [
  { jobCategory: 'Operations & Visa', position: 'Senior Visa Counselor', dept: 'Operations', salary: '38000', comm: '4.5' },
  { jobCategory: 'Operations & Visa', position: 'Visa Processing Officer', dept: 'Operations', salary: '28000', comm: '3.0' },
  { jobCategory: 'Student Consultancy', position: 'Student Admission Advisor', dept: 'Consultancy', salary: '32000', comm: '5.0' },
  { jobCategory: 'Student Consultancy', position: 'IELTS & Documentation Executive', dept: 'Consultancy', salary: '26000', comm: '2.5' },
  { jobCategory: 'Sales & Business Development', position: 'Sales Executive', dept: 'Sales', salary: '25000', comm: '6.0' },
  { jobCategory: 'Sales & Business Development', position: 'Business Development Officer', dept: 'Sales', salary: '35000', comm: '5.5' },
  { jobCategory: 'Finance & Accounts', position: 'Accounts Executive', dept: 'Finance', salary: '34000', comm: '0' },
  { jobCategory: 'HR & Administration', position: 'HR Executive', dept: 'HR', salary: '30000', comm: '0' },
  { jobCategory: 'Marketing & Digital', position: 'Digital Marketing Specialist', dept: 'Marketing', salary: '32000', comm: '2.0' },
  { jobCategory: 'IT & Systems', position: 'Software & IT Support Executive', dept: 'IT', salary: '40000', comm: '0' },
  { jobCategory: 'Customer Support', position: 'Client Relations Executive', dept: 'Support', salary: '24000', comm: '1.5' },
];

const EDU_LEVELS = ['SSC', 'HSC', 'Diploma', "Bachelor's Degree", "Master's Degree"];
const COLORS: Array<[string, string]> = [
  ['#E2136E', '#be185d'],
  ['#0f172a', '#334155'],
  ['#059669', '#047857'],
  ['#2563eb', '#1d4ed8'],
  ['#7c3aed', '#5b21b6'],
  ['#ea580c', '#c2410c'],
];

async function main() {
  const tenant = await prisma.tenant.findFirstOrThrow({ where: { code: 'FLY_FOREIGN' } });
  const company = await prisma.company.findFirstOrThrow({ where: { tenantId: tenant.id } });
  const branches = await prisma.branch.findMany({ where: { tenantId: tenant.id, deletedAt: null } });
  const contractTypes = await prisma.contractType.findMany({ where: { tenantId: tenant.id } });
  const adminUser = await prisma.user.findFirstOrThrow({
    where: { tenantId: tenant.id, email: 'yousuf91013@gmail.com' },
  });

  let empRole = await prisma.role.findFirst({ where: { tenantId: tenant.id, code: 'EMPLOYEE' } });
  if (!empRole) {
    empRole = await prisma.role.create({
      data: { tenantId: tenant.id, code: 'EMPLOYEE', name: 'General Employee', isSystem: true },
    });
    await prisma.rolePermission.createMany({
      data: [
        { roleId: empRole.id, resource: 'documents', action: PermissionAction.VIEW, scope: 'OWN' },
        { roleId: empRole.id, resource: 'onboarding', action: PermissionAction.VIEW, scope: 'OWN' },
      ],
      skipDuplicates: true,
    });
  }

  const passwordHash = await hashSecret('FlyForeign@2026');
  const existingEmps = await prisma.employeeProfile.findMany({ where: { tenantId: tenant.id } });
  const existingEmails = new Set(existingEmps.map((e) => e.email));

  const createdProfiles: Array<{ id: string; job: (typeof JOB_PROFILES)[0]; level: string; joinDate: Date; idx: number }> = [];

  for (let i = 0; i < 52; i++) {
    const first = FIRST_NAMES[i % FIRST_NAMES.length];
    const last = LAST_NAMES[(i * 3 + 1) % LAST_NAMES.length];
    const fullName = `${first} ${last}`;
    const email = `${first.toLowerCase()}.${last.toLowerCase()}.${i + 1}@flyforeign.com`;
    if (existingEmails.has(email)) continue;

    const branch = branches[i % branches.length];
    const job = JOB_PROFILES[i % JOB_PROFILES.length];
    const edu = EDU_LEVELS[(i + 2) % EDU_LEVELS.length];
    const empCode = `FF-EMP-2026-${String(3001 + i)}`;
    const mobileNumber = `+8801711${String(100000 + i * 1371).slice(0, 6)}`;
    const nomineeWa = `+8801815${String(200000 + i * 1231).slice(0, 6)}`;
    const levelCycle = i % 3 === 0 ? 'LEVEL_1' : i % 3 === 1 ? 'LEVEL_2' : 'LEVEL_3';
    const contractMonths = levelCycle === 'LEVEL_1' ? 3 : levelCycle === 'LEVEL_2' ? 6 : 12;
    const claimCycleDays = levelCycle === 'LEVEL_2' ? 15 : 30;
    const ct = contractTypes.find((c) =>
      levelCycle === 'LEVEL_1'
        ? c.code === 'LEVEL_1_3M'
        : levelCycle === 'LEVEL_2'
          ? c.code === 'LEVEL_2_6M'
          : c.code === 'LEVEL_3_12M',
    );
    const hasRef = i % 2 === 0;
    const joinDate = new Date(Date.now() - (i * 5 + 10) * 86400000);
    const endDate = new Date(joinDate);
    endDate.setMonth(endDate.getMonth() + contractMonths);

    const user = await prisma.user.create({
      data: {
        tenantId: tenant.id,
        username: empCode.toLowerCase(),
        email,
        passwordHash,
        category: UserCategory.EMPLOYEE,
        isActive: true,
      },
    });

    await prisma.userRoleAssignment.create({
      data: {
        userId: user.id,
        roleId: empRole.id,
        companyId: company.id,
        branchId: branch.id,
        assignedById: adminUser.id,
        reason: 'Standard employee onboarding approval',
      },
    });

    const dob = new Date(`${1990 + (i % 12)}-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 25) + 1).padStart(2, '0')}`);
    const presentAddress = `House ${10 + i}, Road ${(i % 15) + 1}, ${branch.city}, Bangladesh`;
    const permanentAddress = i % 2 === 0 ? presentAddress : `Village-${i + 1}, Sadar, Jessore, Bangladesh`;
    const nomineeStatus = i % 10 === 0 ? 'PENDING' : 'VERIFIED';

    await prisma.employeeOnboarding.create({
      data: {
        tenantId: tenant.id,
        companyId: company.id,
        branchId: branch.id,
        userId: user.id,
        generatedEmployeeId: empCode,
        status: 'APPROVED',
        firstName: first,
        lastName: last,
        fullName,
        dateOfBirth: dob,
        gender: i % 3 === 1 ? 'FEMALE' : 'MALE',
        email,
        mobileCountryCode: 'BD',
        mobileNumber,
        whatsappSameAsMobile: true,
        whatsappNumber: mobileNumber,
        presentAddress,
        permanentSameAsPresent: i % 2 === 0,
        permanentAddress,
        nationality: 'Bangladeshi',
        nidOrPassport: `199${i % 9}7512${String(10000 + i * 77).slice(0, 5)}`,
        educationLevel: edu,
        employeeCategory: UserCategory.EMPLOYEE,
        departmentName: job.dept,
        jobCategory: job.jobCategory,
        position: job.position,
        employmentLevel: levelCycle,
        employmentType: levelCycle === 'LEVEL_1' ? 'CONTRACT_3_MONTHS' : levelCycle === 'LEVEL_2' ? 'PROBATION' : 'PERMANENT',
        contractTypeId: ct?.id,
        joiningDate: joinDate,
        probationMonths: contractMonths,
        hasReference: hasRef,
        referenceName: hasRef ? `Md. Tariqul Islam #${i + 1}` : null,
        referenceContact: hasRef ? `+8801712${String(300000 + i * 91).slice(0, 6)}` : null,
        referenceRelationship: hasRef ? 'Former Supervisor' : null,
        referenceNotes: hasRef ? 'Verified corporate reference' : null,
        nomineeName: `${LAST_NAMES[(i + 5) % LAST_NAMES.length]} Begum`,
        nomineeRelation: i % 2 === 0 ? 'Mother' : 'Spouse',
        nomineeNid: `197${i % 9}6412${String(10000 + i * 63).slice(0, 5)}`,
        nomineeContact: nomineeWa,
        nomineeAddress: 'Jessore Sadar, Jessore-7400, Bangladesh',
        nomineeWhatsappCountryCode: 'BD',
        nomineeWhatsappNumber: nomineeWa,
        nomineeOtherInfo: 'Primary family nominee',
        nomineeVerificationStatus: nomineeStatus,
        nomineeVerifiedById: nomineeStatus === 'VERIFIED' ? adminUser.id : null,
        nomineeVerifiedAt: nomineeStatus === 'VERIFIED' ? new Date() : null,
        emergencyContacts: [
          { name: `${FIRST_NAMES[(i + 7) % FIRST_NAMES.length]} Rahman`, relationship: 'Father', phone: `+8801710${String(100000 + i * 53).slice(0, 6)}`, whatsappSame: true, address: 'Jessore, Bangladesh' },
          { name: `${FIRST_NAMES[(i + 11) % FIRST_NAMES.length]} Akter`, relationship: 'Sibling', phone: `+8801810${String(100000 + i * 47).slice(0, 6)}`, whatsappSame: true, address: 'Dhaka, Bangladesh' },
        ] as unknown as Prisma.InputJsonValue,
        bankDetails: {
          bankName: i % 2 === 0 ? 'Dutch-Bangla Bank (DBBL)' : 'BRAC Bank PLC',
          bankBranch: branch.city,
          accountHolderName: fullName,
          accountNumber: `10510100${String(10000 + i * 19).slice(0, 5)}`,
          routingNumber: '090261234',
          accountType: 'SAVINGS',
        } as unknown as Prisma.InputJsonValue,
        basicSalary: new Prisma.Decimal(job.salary),
        currency: 'BDT',
        legalConsentAccepted: true,
        legalConsentAt: joinDate,
        employeeSignedAt: joinDate,
        approvedById: adminUser.id,
        approvedAt: new Date(),
      },
    });

    const allowanceAmt = 2000 + (i % 4) * 500;
    const profile = await prisma.employeeProfile.create({
      data: {
        tenantId: tenant.id,
        companyId: company.id,
        branchId: branch.id,
        userId: user.id,
        employeeCode: empCode,
        fullName,
        email,
        mobileNumber,
        nationality: 'Bangladeshi',
        educationLevel: edu,
        presentAddress,
        permanentAddress,
        category: UserCategory.EMPLOYEE,
        jobCategory: job.jobCategory,
        position: job.position,
        employmentLevel: levelCycle,
        employmentType: levelCycle === 'LEVEL_1' ? 'CONTRACT_3_MONTHS' : levelCycle === 'LEVEL_2' ? 'PROBATION' : 'PERMANENT',
        contractTypeId: ct?.id,
        contractMonths,
        contractStartDate: joinDate,
        contractEndDate: endDate,
        contractStatus: 'ACTIVE',
        claimCycleDays,
        basicSalary: new Prisma.Decimal(job.salary),
        currency: 'BDT',
        salesCommissionRate: new Prisma.Decimal(job.comm),
        salesCommissionCategory: Number(job.comm) > 0 ? `${job.jobCategory} Commission` : null,
        allowancesTotal: new Prisma.Decimal(allowanceAmt),
        hasReference: hasRef,
        referenceName: hasRef ? `Md. Tariqul Islam #${i + 1}` : null,
        referenceContact: hasRef ? `+8801712${String(300000 + i * 91).slice(0, 6)}` : null,
        referenceRelationship: hasRef ? 'Former Supervisor' : null,
        referenceNotes: hasRef ? 'Verified corporate reference' : null,
        nomineeName: `${LAST_NAMES[(i + 5) % LAST_NAMES.length]} Begum`,
        nomineeRelation: i % 2 === 0 ? 'Mother' : 'Spouse',
        nomineeContact: nomineeWa,
        nomineeAddress: 'Jessore Sadar, Jessore-7400, Bangladesh',
        nomineeWhatsapp: nomineeWa,
        nomineeNid: `197${i % 9}6412${String(10000 + i * 63).slice(0, 5)}`,
        nomineeOtherInfo: 'Primary family nominee',
        nomineeVerificationStatus: nomineeStatus,
        joiningDate: joinDate,
        isActive: true,
      },
    });

    await prisma.employeeContractHistory.create({
      data: {
        tenantId: tenant.id,
        employeeId: profile.id,
        level: levelCycle,
        contractTypeId: ct?.id,
        contractMonths,
        claimCycleDays,
        startDate: joinDate,
        endDate,
        status: 'ACTIVE',
        approvedById: adminUser.id,
        notes: 'Initial contract assignment',
      },
    });

    await prisma.employeeAllowance.create({
      data: {
        tenantId: tenant.id,
        employeeId: profile.id,
        kind: 'ALLOWANCE',
        title: 'Transport & Mobile Allowance',
        amount: new Prisma.Decimal(allowanceAmt),
        currency: 'BDT',
        frequency: levelCycle === 'LEVEL_2' ? 'BI_WEEKLY' : 'MONTHLY',
      },
    });

    await prisma.employeeCompensationHistory.create({
      data: {
        tenantId: tenant.id,
        employeeId: profile.id,
        changeKind: 'BASIC_SALARY',
        title: 'Initial Basic Salary',
        amount: new Prisma.Decimal(job.salary),
        currency: 'BDT',
        effectiveFrom: joinDate,
        createdById: adminUser.id,
      },
    });

    if (levelCycle === 'LEVEL_2') {
      await prisma.benefitClaim.create({
        data: {
          tenantId: tenant.id,
          employeeId: profile.id,
          periodStart: new Date('2026-11-16'),
          periodEnd: new Date('2026-11-30'),
          amount: new Prisma.Decimal(Math.round(Number(job.salary) / 2)),
          currency: 'BDT',
          status: i % 2 === 0 ? 'PAID' : 'APPROVED',
          paidAt: i % 2 === 0 ? new Date() : null,
          reviewedById: adminUser.id,
          notes: 'Level 2 15-day cycle claim',
        },
      });
    }

    // Save real SVG photos & KYC documents to disk + DocumentRecord
    const initials = `${first[0]}${last[0]}`.toUpperCase();
    const [c1, c2] = COLORS[i % COLORS.length];
    const docs: Array<[string, string, Buffer]> = [
      ['PERSONAL_PHOTO', `${first}_${last}_Photo.svg`, makeSvgPhoto(initials, fullName, c1, c2)],
      ['FAMILY_PHOTO', `${first}_Family_Photo.svg`, makeDocSvg('FAMILY PHOTO', fullName, empCode)],
      ['NID_FRONT', `${first}_NID_Front.svg`, makeDocSvg('NID FRONT', fullName, empCode)],
      ['NID_BACK', `${first}_NID_Back.svg`, makeDocSvg('NID BACK', fullName, empCode)],
      ['NOMINEE_PHOTO', `${first}_Nominee_Photo.svg`, makeSvgPhoto('NM', 'Nominee Photo', '#334155', '#0f172a')],
      ['NOMINEE_NID_FRONT', `${first}_Nominee_NID.svg`, makeDocSvg('NOMINEE NID', fullName, empCode)],
      [`EDU_${edu.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`, `${first}_${edu}.svg`, makeDocSvg(edu.toUpperCase(), fullName, empCode)],
    ];

    for (const [docType, fileName, buf] of docs) {
      const relKey = path.join(tenant.id, profile.id, `${docType}_${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`).replace(/\\/g, '/');
      const absPath = path.resolve(DOCUMENTS_UPLOAD_ROOT, relKey);
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      fs.writeFileSync(absPath, buf);

      await prisma.documentRecord.create({
        data: {
          tenantId: tenant.id,
          companyId: company.id,
          ownerType: 'EMPLOYEE',
          ownerId: profile.id,
          documentType: docType,
          fileName,
          mimeType: 'image/svg+xml',
          fileSizeBytes: buf.length,
          storageKey: relKey,
          uploadedById: user.id,
          isVerified: true,
        },
      });
    }

    createdProfiles.push({ id: profile.id, job, level: levelCycle, joinDate, idx: i });
  }

  // Link Reporting Managers across created profiles
  if (createdProfiles.length > 5) {
    const managers = await prisma.employeeProfile.findMany({
      where: { tenantId: tenant.id },
      take: 5,
      orderBy: { createdAt: 'asc' },
    });
    for (const cp of createdProfiles) {
      const mgr = managers[cp.idx % managers.length];
      if (mgr && mgr.id !== cp.id) {
        await prisma.employeeProfile.update({
          where: { id: cp.id },
          data: {
            reportingManagerId: mgr.id,
            reportingManagerName: `${mgr.fullName} (${mgr.employeeCode})`,
          },
        });
      }
    }
  }

  const total = await prisma.employeeProfile.count({ where: { tenantId: tenant.id } });
  const totalDocs = await prisma.documentRecord.count({ where: { tenantId: tenant.id } });
  console.log(`Seeded ${createdProfiles.length} employees. Total employees: ${total}, Total documents: ${totalDocs}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
