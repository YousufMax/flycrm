import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { findCountryByNameOrCode } from '@fly-foreign/shared';
import { Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

const DEFAULT_SYSTEM_SETTINGS: Record<string, unknown> = {
  COUNTRIES: [
    'UAE / Dubai',
    'Malaysia',
    'Schengen / UK',
    'Saudi Arabia',
    'Thailand',
    'Singapore',
    'USA / Canada',
    'Australia',
    'Turkey',
    'India',
  ],
  APPLICATION_STATUSES: [
    'New Application',
    'Information Pending',
    'Documents Pending',
    'Documents Received',
    'Document Verification',
    'Processing Started',
    'Under Review',
    'Submitted',
    'Embassy / University / External Processing',
    'Additional Documents Required',
    'Approved',
    'Rejected',
    'Completed',
    'Passport Received',
    'Ready for Delivery',
    'Delivered',
    'On Hold',
    'Cancelled',
  ],
  PAYMENT_METHODS: ['CASH', 'BANK', 'MOBILE_BANKING', 'CARD', 'ONLINE_GATEWAY'],
  CURRENCIES: ['BDT', 'USD', 'MYR', 'AED', 'EUR', 'GBP', 'SAR'],
  INVOICE_TERMS:
    'Goods/services once processed are subject to embassy, university, or airline policies. Flight delays, schedule changes, or visa outcomes remain under the issuing authority.',
  SIGNATURES: {
    consultantTitle: 'Consultant',
    ceoTitle: 'Chief Executive Officer',
    officeAdminTitle: 'Office Admin / Authorized Signatory',
  },
  COMMISSION_RULES: [
    { category: 'TOURIST_VISA', basis: 'PERCENT_MARGIN', defaultRate: 10 },
    { category: 'INTERNATIONAL_STUDY', basis: 'FIXED', defaultRate: 3000 },
    { category: 'AIR_TICKET', basis: 'PERCENT_MARGIN', defaultRate: 5 },
    { category: 'TOUR_PACKAGE', basis: 'FIXED', defaultRate: 1500 },
  ],
  NOTIF_PROVIDERS: {
    inAppEnabled: true,
    emailEnabled: false,
    smsEnabled: false,
    whatsappEnabled: false,
    providerNote: 'Configure provider webhooks via environment variables (no hardcoded keys).',
  },
};

const INITIAL_CATEGORIES = [
  { code: 'TOURIST_VISA', name: 'Tourist Visa', sortOrder: 1 },
  { code: 'TOUR_PACKAGE', name: 'Tour Package', sortOrder: 2 },
  { code: 'INTERNATIONAL_STUDY', name: 'International Study', sortOrder: 3 },
  { code: 'DIGITAL_PRODUCTS', name: 'Digital Products', sortOrder: 4 },
  { code: 'FAMILY_VISA', name: 'Family Visa', sortOrder: 5 },
  { code: 'AIRPORT_PICKUPS', name: 'Airport Pickups', sortOrder: 6 },
  { code: 'ATTRACTION_TOUR', name: 'Attraction & Tour', sortOrder: 7 },
  { code: 'FOREIGN_MEDICAL', name: 'Foreign Medical', sortOrder: 8 },
  { code: 'PARTNERSHIP', name: 'Partnership', sortOrder: 9 },
  { code: 'HOTEL_RESERVATION', name: 'Hotel Reservation', sortOrder: 10 },
  { code: 'AIR_TICKET', name: 'Air Ticket', sortOrder: 11 },
];

const INITIAL_DOC_TEMPLATES: Record<
  string,
  Array<{ sectionName?: string; country?: string; name: string; isRequired: boolean }>
> = {
  TOURIST_VISA: [
    { sectionName: 'Passport & Identity', name: 'Previous Passport (JPG)', isRequired: false },
    { sectionName: 'Passport & Identity', name: 'New Passport (Digital Image)', isRequired: false },
    { sectionName: 'Passport & Identity', name: 'Full Passport Scan', isRequired: true },
    { sectionName: 'Passport & Identity', name: 'Passport-Size Photograph', isRequired: true },
    { sectionName: 'Passport & Identity', name: 'National ID', isRequired: true },
    { sectionName: 'Travel & Financial', name: 'Hotel Booking', isRequired: true },
    { sectionName: 'Travel & Financial', name: 'Air Ticket', isRequired: true },
    { sectionName: 'Travel & Financial', name: 'Bank Statement', isRequired: true },
    { sectionName: 'Business / Employment', name: 'Business Documents / Trade License', isRequired: false },
    { sectionName: 'Country Specific', country: 'UAE / Dubai', name: 'Dubai Visa Photo & Sponsor ID', isRequired: false },
    { sectionName: 'Country Specific', country: 'Malaysia', name: 'Malaysia Return Ticket & Hotel Voucher', isRequired: false },
    { sectionName: 'Country Specific', country: 'Schengen / UK', name: 'Travel Insurance & Embassy Appointment', isRequired: false },
  ],
  FAMILY_VISA: [
    { sectionName: 'Identity & Civil Proof', name: 'Applicant Passport', isRequired: true },
    { sectionName: 'Identity & Civil Proof', name: 'Sponsor Passport', isRequired: true },
    { sectionName: 'Identity & Civil Proof', name: 'Applicant & Sponsor Photographs', isRequired: true },
    { sectionName: 'Relationship & Financial', name: 'Marriage / Birth Certificate', isRequired: true },
    { sectionName: 'Relationship & Financial', name: 'Relationship Proof', isRequired: true },
    { sectionName: 'Relationship & Financial', name: 'Financial & Accommodation Proof', isRequired: true },
  ],
  INTERNATIONAL_STUDY: [
    { sectionName: 'Bangladesh Documents', name: 'Full Passport Scan', isRequired: true },
    { sectionName: 'Bangladesh Documents', name: 'Certificate & Transcript', isRequired: true },
    { sectionName: 'Bangladesh Documents', name: 'National ID / Birth Certificate', isRequired: false },
    { sectionName: 'Bangladesh Documents', name: 'Commitment Agreement', isRequired: true },
    { sectionName: 'Bangladesh Documents', name: 'Payment Invoice', isRequired: true },
    { sectionName: 'University & Admission', name: 'University Choice', isRequired: true },
    { sectionName: 'University & Admission', name: 'University Offer Letter', isRequired: true },
    { sectionName: 'University & Admission', name: 'University Balance Payment Receipt', isRequired: true },
    { sectionName: 'EMGS', name: 'EMGS Payment Invoice', isRequired: true },
    { sectionName: 'EMGS', name: 'EMGS Status', isRequired: true },
    { sectionName: 'EMGS', name: 'EMGS Approval', isRequired: true },
    { sectionName: 'Immigration & Visa', name: 'Eval Approval', isRequired: true },
    { sectionName: 'Immigration & Visa', name: 'Evisa Application & Payment Receipt', isRequired: true },
    { sectionName: 'Immigration & Visa', name: 'Embassy Interview Documents', isRequired: false },
    { sectionName: 'Immigration & Visa', name: 'Malaysia Evisa', isRequired: true },
    { sectionName: 'Immigration & Visa', name: 'Malaysia 1 Year Visa', isRequired: false },
    { sectionName: 'Arrival & Post-Arrival', name: 'Medical Certificate', isRequired: true },
    { sectionName: 'Arrival & Post-Arrival', name: 'Accommodation Confirmation', isRequired: true },
    { sectionName: 'Arrival & Post-Arrival', name: 'Air Ticket', isRequired: true },
    { sectionName: 'Arrival & Post-Arrival', name: 'MDAC Registration', isRequired: true },
    { sectionName: 'Arrival & Post-Arrival', name: 'Digital Arrival Card', isRequired: true },
    { sectionName: 'Arrival & Post-Arrival', name: 'Final Video Script', isRequired: false },
  ],
  TOUR_PACKAGE: [
    { sectionName: 'Package & Booking', name: 'Traveler Passport Scans', isRequired: true },
    { sectionName: 'Package & Booking', name: 'Tour Itinerary & Inclusions Sheet', isRequired: true },
    { sectionName: 'Package & Booking', name: 'Hotel & Transport Vouchers', isRequired: true },
    { sectionName: 'Package & Booking', name: 'Air Ticket Confirmation', isRequired: false },
  ],
  HOTEL_RESERVATION: [
    { sectionName: 'Guest & Booking', name: 'Lead Guest Passport Copy', isRequired: true },
    { sectionName: 'Guest & Booking', name: 'Hotel Confirmation Voucher', isRequired: true },
    { sectionName: 'Guest & Booking', name: 'Supplier / Hotel Payment Receipt', isRequired: false },
  ],
  ATTRACTION_TOUR: [
    { sectionName: 'Tickets & Identity', name: 'Visitor Passport / Photo ID', isRequired: true },
    { sectionName: 'Tickets & Identity', name: 'Attraction E-Ticket / Entry Pass', isRequired: true },
    { sectionName: 'Tickets & Identity', name: 'Activity Booking Confirmation', isRequired: false },
  ],
  AIR_TICKET: [
    { sectionName: 'Flight & Passenger', name: 'Passport Copy', isRequired: true },
    { sectionName: 'Flight & Passenger', name: 'Visa Copy', isRequired: false },
    { sectionName: 'Flight & Passenger', name: 'Booking Confirmation / PNR', isRequired: true },
    { sectionName: 'Flight & Passenger', name: 'Air Ticket (Issued PDF / Image)', isRequired: true },
  ],
  FOREIGN_MEDICAL: [
    { sectionName: 'Bangladesh Medical', name: 'Bangladesh Medical Certificate', isRequired: true },
    { sectionName: 'Bangladesh Medical', name: 'Diagnostic & Lab Reports', isRequired: true },
    { sectionName: 'Hospital & Travel', name: 'Foreign Hospital Appointment Letter', isRequired: true },
    { sectionName: 'Hospital & Travel', name: 'Patient & Attendant Passport Scan', isRequired: true },
  ],
  DIGITAL_PRODUCTS: [
    { sectionName: 'Digital Delivery', name: 'E-Sim Card (QR / Activation Proof)', isRequired: true },
    { sectionName: 'Digital Delivery', name: 'E-Arrival Card', isRequired: true },
  ],
  AIRPORT_PICKUPS: [
    { sectionName: 'Arrival Dispatch', name: 'Flight Itinerary & Arrival Time', isRequired: true },
    { sectionName: 'Arrival Dispatch', name: 'Airport Pickup Voucher', isRequired: true },
    { sectionName: 'Arrival Dispatch', name: 'Driver & Vehicle Confirmation', isRequired: false },
  ],
  PARTNERSHIP: [
    { sectionName: 'Partner Onboarding', name: 'Partner Company Trade License', isRequired: true },
    { sectionName: 'Partner Onboarding', name: 'Signed MOU / Commission Agreement', isRequired: true },
    { sectionName: 'Partner Onboarding', name: 'Authorized Contact NID / Passport', isRequired: true },
  ],
};

const INITIAL_CUSTOM_FIELDS: Record<
  string,
  Array<{
    fieldKey: string;
    label: string;
    fieldType: string;
    placeholder?: string;
    isRequired?: boolean;
    options?: string[];
  }>
> = {
  INTERNATIONAL_STUDY: [
    { fieldKey: 'university_name', label: 'University Name', fieldType: 'TEXT', placeholder: 'e.g. Taylor’s / APU / UM Malaysia', isRequired: true },
    { fieldKey: 'intake_period', label: 'Intake Session', fieldType: 'TEXT', placeholder: 'e.g. September 2026' },
    { fieldKey: 'emgs_reference', label: 'EMGS Application / Tracking ID', fieldType: 'TEXT', placeholder: 'EMGS reference code' },
    { fieldKey: 'emgs_status', label: 'EMGS Progress % / Stage', fieldType: 'DROPDOWN', options: ['Pending Submission', 'EMGS 15% Verification', 'EMGS 35% Pending', 'EMGS 70% Approved', 'eVAL Issued'] },
  ],
  TOUR_PACKAGE: [
    { fieldKey: 'package_name', label: 'Package Name', fieldType: 'TEXT', placeholder: 'e.g. 5N/6D Bali & Singapore Explorer', isRequired: true },
    { fieldKey: 'travel_date', label: 'Departure Date', fieldType: 'DATE', isRequired: true },
    { fieldKey: 'return_date', label: 'Return Date', fieldType: 'DATE' },
    { fieldKey: 'travelers_count', label: 'Adult / Child Count', fieldType: 'TEXT', placeholder: 'e.g. 2 Adults, 1 Child' },
    { fieldKey: 'hotel_name', label: 'Hotel & Room Plan', fieldType: 'TEXT', placeholder: 'Hotel name & meal plan' },
  ],
  HOTEL_RESERVATION: [
    { fieldKey: 'city_name', label: 'City', fieldType: 'TEXT', placeholder: 'e.g. Kuala Lumpur / Dubai', isRequired: true },
    { fieldKey: 'hotel_name', label: 'Hotel Name', fieldType: 'TEXT', placeholder: 'Property name', isRequired: true },
    { fieldKey: 'check_in_date', label: 'Check-In Date', fieldType: 'DATE', isRequired: true },
    { fieldKey: 'check_out_date', label: 'Check-Out Date', fieldType: 'DATE', isRequired: true },
    { fieldKey: 'room_details', label: 'Room Type & Count', fieldType: 'TEXT', placeholder: 'e.g. 1 Deluxe King Room' },
    { fieldKey: 'booking_ref', label: 'Booking Confirmation No.', fieldType: 'TEXT', placeholder: 'Hotel PNR / confirmation ID' },
  ],
  ATTRACTION_TOUR: [
    { fieldKey: 'attraction_name', label: 'Attraction / Activity', fieldType: 'TEXT', placeholder: 'e.g. Burj Khalifa At The Top / Genting SkyWorlds', isRequired: true },
    { fieldKey: 'activity_date', label: 'Visit / Activity Date', fieldType: 'DATE', isRequired: true },
    { fieldKey: 'ticket_count', label: 'Number of Travelers', fieldType: 'NUMBER', placeholder: 'e.g. 2' },
    { fieldKey: 'booking_ref', label: 'Voucher / Booking Reference', fieldType: 'TEXT', placeholder: 'Confirmation ID' },
  ],
  FOREIGN_MEDICAL: [
    { fieldKey: 'hospital_name', label: 'Foreign Hospital & City', fieldType: 'TEXT', placeholder: 'e.g. Mount Elizabeth / Bumrungrad / Sunway Medical', isRequired: true },
    { fieldKey: 'doctor_department', label: 'Doctor / Department', fieldType: 'TEXT', placeholder: 'Specialty & Doctor name' },
    { fieldKey: 'appointment_date', label: 'Hospital Appointment Date', fieldType: 'DATE' },
    { fieldKey: 'attendant_name', label: 'Medical Attendant Name', fieldType: 'TEXT', placeholder: 'Accompanying relative' },
  ],
  PARTNERSHIP: [
    { fieldKey: 'partner_company', label: 'Partner Company Name', fieldType: 'TEXT', placeholder: 'Agency / University / Supplier name', isRequired: true },
    { fieldKey: 'partner_category', label: 'Partner Category', fieldType: 'DROPDOWN', options: ['University Partner', 'B2B Travel Agent', 'Medical Hospital', 'Hotel / Tour Operator'] },
    { fieldKey: 'contact_person', label: 'Authorized Contact Person', fieldType: 'TEXT', placeholder: 'Full name & designation' },
    { fieldKey: 'agreement_terms', label: 'Commission / Service Agreement Ref', fieldType: 'TEXT', placeholder: 'MOU reference / margin rule' },
  ],
};

@Injectable()
export class ConfigCenterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async ensureSeeded(tenantId: string) {
    const seedFlag = await this.prisma.systemSetting.findUnique({
      where: {
        tenantId_settingKey: {
          tenantId,
          settingKey: 'DOC_TEMPLATES_SEEDED_V1',
        },
      },
    });

    for (const cat of INITIAL_CATEGORIES) {
      let isNewCat = false;
      let existingCat = await this.prisma.businessCategory.findUnique({
        where: { tenantId_code: { tenantId, code: cat.code } },
      });
      if (!existingCat) {
        isNewCat = true;
        existingCat = await this.prisma.businessCategory.create({
          data: {
            tenantId,
            code: cat.code,
            name: cat.name,
            sortOrder: cat.sortOrder,
          },
        });
      }

      if (isNewCat || !seedFlag) {
        const templates = INITIAL_DOC_TEMPLATES[cat.code] ?? [];
        if (templates.length > 0) {
          const existingDocs = await this.prisma.documentTemplate.findMany({
            where: { tenantId, categoryId: existingCat.id },
            select: { id: true, name: true, sectionName: true },
          });
          const existingByName = new Map(existingDocs.map((d) => [d.name, d]));
          for (let i = 0; i < templates.length; i += 1) {
            const found = existingByName.get(templates[i].name);
            if (!found) {
              await this.prisma.documentTemplate.create({
                data: {
                  tenantId,
                  categoryId: existingCat.id,
                  sectionName: templates[i].sectionName,
                  country: templates[i].country,
                  name: templates[i].name,
                  isRequired: templates[i].isRequired,
                  maxSizeMb: 2,
                  sortOrder: i + 1,
                },
              });
            } else if (templates[i].sectionName && found.sectionName !== templates[i].sectionName) {
              await this.prisma.documentTemplate.update({
                where: { id: found.id },
                data: { sectionName: templates[i].sectionName, sortOrder: i + 1 },
              });
            }
          }
        }
      }

      const fields = INITIAL_CUSTOM_FIELDS[cat.code] ?? [];
      if (fields.length > 0) {
        const existingFields = await this.prisma.customFieldDefinition.findMany({
          where: { tenantId, categoryId: existingCat.id },
          select: { fieldKey: true },
        });
        const existingKeys = new Set(existingFields.map((f) => f.fieldKey));
        for (let i = 0; i < fields.length; i += 1) {
          if (!existingKeys.has(fields[i].fieldKey)) {
            await this.prisma.customFieldDefinition.create({
              data: {
                tenantId,
                categoryId: existingCat.id,
                fieldKey: fields[i].fieldKey,
                label: fields[i].label,
                fieldType: fields[i].fieldType,
                placeholder: fields[i].placeholder,
                isRequired: fields[i].isRequired ?? false,
                optionsJson: (fields[i].options ?? []) as unknown as Prisma.InputJsonValue,
                sortOrder: i + 1,
                employeeVisible: true,
                customerVisible: false,
                invoiceVisible: false,
              },
            });
          }
        }
      }
    }

    if (!seedFlag) {
      await this.prisma.systemSetting.upsert({
        where: {
          tenantId_settingKey: {
            tenantId,
            settingKey: 'DOC_TEMPLATES_SEEDED_V1',
          },
        },
        update: {
          valueJson: { seeded: true, seededAt: new Date().toISOString() },
        },
        create: {
          tenantId,
          settingKey: 'DOC_TEMPLATES_SEEDED_V1',
          valueJson: { seeded: true, seededAt: new Date().toISOString() },
        },
      });
    }
  }

  async listCategories(tenantId: string) {
    await this.ensureSeeded(tenantId);
    const rows = await this.prisma.businessCategory.findMany({
      where: { tenantId },
      include: {
        customFields: { orderBy: { sortOrder: 'asc' } },
        documentTemplates: { orderBy: { sortOrder: 'asc' } },
      },
      orderBy: [{ name: 'asc' }, { sortOrder: 'asc' }],
    });
    return rows.sort((a, b) =>
      a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }),
    );
  }

  async createCategory(
    tenantId: string,
    actorId: string,
    input: { code: string; name: string; description?: string; sortOrder?: number },
  ) {
    const cleanName = (input.name || '').trim();
    const cleanCode = (input.code || cleanName)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!cleanCode || !cleanName) {
      throw new BadRequestException('Category Code and Display Name are required.');
    }
    if (cleanName.length > 120) {
      throw new BadRequestException('Category Display Name must be 120 characters or less.');
    }
    if (cleanCode.length > 60) {
      throw new BadRequestException(
        'Category Code must be 60 characters or less. Enter a shorter Code (optional).',
      );
    }
    const duplicate = await this.prisma.businessCategory.findFirst({
      where: { tenantId, code: cleanCode },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException(`Category code "${cleanCode}" already exists.`);
    }
    const cat = await this.prisma.businessCategory.create({
      data: {
        tenantId,
        code: cleanCode,
        name: cleanName,
        description: input.description?.trim() || undefined,
        sortOrder: input.sortOrder ?? 99,
      },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CATEGORY_CREATED',
      entityType: 'BusinessCategory',
      entityId: cat.id,
      afterJson: cat,
    });
    return cat;
  }

  async toggleCategoryPaymentUpload(
    tenantId: string,
    actorId: string,
    categoryId: string,
    allowCustomerPaymentUpload: boolean,
  ) {
    const existing = await this.prisma.businessCategory.findFirst({
      where: { id: categoryId, tenantId },
    });
    if (!existing) throw new NotFoundException('Category not found');

    const updated = await this.prisma.businessCategory.update({
      where: { id: categoryId },
      data: { allowCustomerPaymentUpload },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CATEGORY_PAYMENT_UPLOAD_TOGGLED',
      entityType: 'BusinessCategory',
      entityId: categoryId,
      afterJson: { allowCustomerPaymentUpload },
    });
    return updated;
  }

  async toggleCategory(
    tenantId: string,
    actorId: string,
    categoryId: string,
    isEnabled: boolean,
  ) {
    const existing = await this.prisma.businessCategory.findFirst({
      where: { id: categoryId, tenantId },
    });
    if (!existing) throw new NotFoundException('Category not found');

    const updated = await this.prisma.businessCategory.update({
      where: { id: categoryId },
      data: { isEnabled },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CATEGORY_UPDATED',
      entityType: 'BusinessCategory',
      entityId: categoryId,
      afterJson: { isEnabled },
    });
    return updated;
  }

  async addCustomField(
    tenantId: string,
    actorId: string,
    categoryId: string,
    input: {
      fieldKey: string;
      label: string;
      fieldType: string;
      placeholder?: string;
      isRequired?: boolean;
      defaultValue?: string;
      options?: string[];
      employeeVisible?: boolean;
      customerVisible?: boolean;
      invoiceVisible?: boolean;
    },
  ) {
    const category = await this.prisma.businessCategory.findFirst({
      where: { id: categoryId, tenantId },
    });
    if (!category) throw new NotFoundException('Category not found');

    const field = await this.prisma.customFieldDefinition.create({
      data: {
        tenantId,
        categoryId,
        fieldKey: input.fieldKey.toLowerCase().replace(/\s+/g, '_'),
        label: input.label,
        fieldType: input.fieldType,
        placeholder: input.placeholder,
        isRequired: input.isRequired ?? false,
        defaultValue: input.defaultValue,
        optionsJson: (input.options ?? []) as unknown as Prisma.InputJsonValue,
        employeeVisible: input.employeeVisible ?? true,
        customerVisible: input.customerVisible ?? false,
        invoiceVisible: input.invoiceVisible ?? false,
      },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CUSTOM_FIELD_ADDED',
      entityType: 'CustomFieldDefinition',
      entityId: field.id,
      afterJson: field,
    });
    return field;
  }

  async addDocumentTemplate(
    tenantId: string,
    actorId: string,
    categoryId: string,
    input: {
      sectionName?: string;
      country?: string;
      name: string;
      instructions?: string;
      isRequired?: boolean;
      allowedFormats?: string;
      maxSizeMb?: number;
      hasExpiry?: boolean;
    },
  ) {
    const cleanName = (input.name || '').trim();
    if (!cleanName) throw new BadRequestException('Document name is required');

    const category = await this.prisma.businessCategory.findFirst({
      where: { id: categoryId, tenantId },
    });
    if (!category) throw new NotFoundException('Category not found');

    const existingSameName = await this.prisma.documentTemplate.findFirst({
      where: {
        tenantId,
        categoryId,
        name: { equals: cleanName, mode: 'insensitive' },
      },
    });
    if (existingSameName) {
      const safeMb =
        input.maxSizeMb !== undefined
          ? Math.min(50, Math.max(1, Math.round(Number(input.maxSizeMb) || 2)))
          : undefined;
      return this.prisma.documentTemplate.update({
        where: { id: existingSameName.id },
        data: {
          isEnabled: true,
          ...(input.isRequired !== undefined ? { isRequired: input.isRequired } : {}),
          ...(safeMb !== undefined ? { maxSizeMb: safeMb } : {}),
        },
      });
    }

    const safeCreateMb = Math.min(
      50,
      Math.max(1, Math.round(Number(input.maxSizeMb ?? 2) || 2)),
    );

    const doc = await this.prisma.documentTemplate.create({
      data: {
        tenantId,
        categoryId,
        sectionName: input.sectionName?.trim() || null,
        country: input.country?.trim() || null,
        name: cleanName,
        instructions: input.instructions,
        isRequired: input.isRequired ?? true,
        allowedFormats: input.allowedFormats ?? 'PDF,JPG,JPEG,PNG',
        maxSizeMb: safeCreateMb,
        hasExpiry: input.hasExpiry ?? false,
      },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DOCUMENT_TEMPLATE_ADDED',
      entityType: 'DocumentTemplate',
      entityId: doc.id,
      afterJson: doc,
    });
    return doc;
  }

  async updateDocumentTemplate(
    tenantId: string,
    actorId: string,
    templateId: string,
    input: {
      name?: string;
      isRequired?: boolean;
      isEnabled?: boolean;
      maxSizeMb?: number;
      country?: string | null;
    },
  ) {
    const existing = await this.prisma.documentTemplate.findFirst({
      where: { id: templateId, tenantId },
    });
    if (!existing) throw new NotFoundException('Document template not found');

    const cleanName = input.name !== undefined ? input.name.trim() : undefined;
    if (cleanName !== undefined && !cleanName) {
      throw new BadRequestException('Document name cannot be empty');
    }

    const safeMb =
      input.maxSizeMb !== undefined
        ? Math.min(50, Math.max(1, Math.round(Number(input.maxSizeMb) || 2)))
        : undefined;

    const updated = await this.prisma.documentTemplate.update({
      where: { id: templateId },
      data: {
        ...(cleanName !== undefined ? { name: cleanName } : {}),
        ...(input.isRequired !== undefined ? { isRequired: input.isRequired } : {}),
        ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
        ...(safeMb !== undefined ? { maxSizeMb: safeMb } : {}),
        ...(input.country !== undefined
          ? { country: input.country ? input.country.trim() : null }
          : {}),
      },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DOCUMENT_TEMPLATE_UPDATED',
      entityType: 'DocumentTemplate',
      entityId: templateId,
      afterJson: updated,
    });
    return updated;
  }

  async deleteDocumentTemplate(
    tenantId: string,
    actorId: string,
    templateId: string,
  ) {
    const existing = await this.prisma.documentTemplate.findFirst({
      where: { id: templateId, tenantId },
    });
    if (!existing) throw new NotFoundException('Document template not found');

    await this.prisma.documentTemplate.delete({
      where: { id: templateId },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DOCUMENT_TEMPLATE_DELETED',
      entityType: 'DocumentTemplate',
      entityId: templateId,
      beforeJson: { name: existing.name, categoryId: existing.categoryId },
    });
    return { deleted: true, id: templateId };
  }

  async toggleDocumentTemplate(
    tenantId: string,
    actorId: string,
    templateId: string,
    isEnabled: boolean,
  ) {
    const existing = await this.prisma.documentTemplate.findFirst({
      where: { id: templateId, tenantId },
    });
    if (!existing) throw new NotFoundException('Document template not found');

    const updated = await this.prisma.documentTemplate.update({
      where: { id: templateId },
      data: { isEnabled },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DOCUMENT_TEMPLATE_TOGGLED',
      entityType: 'DocumentTemplate',
      entityId: templateId,
      afterJson: { isEnabled },
    });
    return updated;
  }

  async updateCategoryDetails(
    tenantId: string,
    actorId: string,
    categoryId: string,
    input: {
      name?: string;
      description?: string;
      sortOrder?: number;
      subcategories?: string[];
    },
  ) {
    const existing = await this.prisma.businessCategory.findFirst({
      where: { id: categoryId, tenantId },
    });
    if (!existing) throw new NotFoundException('Category not found');

    const updated = await this.prisma.businessCategory.update({
      where: { id: categoryId },
      data: {
        ...(input.name ? { name: input.name.trim() } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: Number(input.sortOrder) } : {}),
        ...(input.subcategories !== undefined
          ? { subcategoriesJson: input.subcategories as unknown as Prisma.InputJsonValue }
          : {}),
      },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CATEGORY_DETAILS_UPDATED',
      entityType: 'BusinessCategory',
      entityId: categoryId,
      afterJson: input,
    });
    return updated;
  }

  async updateCustomField(
    tenantId: string,
    actorId: string,
    fieldId: string,
    input: {
      label?: string;
      fieldType?: string;
      isRequired?: boolean;
      isEnabled?: boolean;
      conditionFieldKey?: string;
      conditionEqualsValue?: string;
    },
  ) {
    const existing = await this.prisma.customFieldDefinition.findFirst({
      where: { id: fieldId, tenantId },
    });
    if (!existing) throw new NotFoundException('Custom field not found');

    const conditionJson =
      input.conditionFieldKey !== undefined
        ? input.conditionFieldKey.trim()
          ? ({
              fieldKey: input.conditionFieldKey.trim(),
              equals: input.conditionEqualsValue ?? '',
            } as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull
        : undefined;

    const updated = await this.prisma.customFieldDefinition.update({
      where: { id: fieldId },
      data: {
        ...(input.label ? { label: input.label.trim() } : {}),
        ...(input.fieldType ? { fieldType: input.fieldType } : {}),
        ...(input.isRequired !== undefined ? { isRequired: input.isRequired } : {}),
        ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
        ...(conditionJson !== undefined ? { conditionJson } : {}),
      },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CUSTOM_FIELD_UPDATED',
      entityType: 'CustomFieldDefinition',
      entityId: fieldId,
      afterJson: input,
    });
    return updated;
  }

  async deleteCustomField(tenantId: string, actorId: string, fieldId: string) {
    const existing = await this.prisma.customFieldDefinition.findFirst({
      where: { id: fieldId, tenantId },
    });
    if (!existing) throw new NotFoundException('Custom field not found');
    await this.prisma.customFieldDefinition.delete({ where: { id: fieldId } });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'CUSTOM_FIELD_DELETED',
      entityType: 'CustomFieldDefinition',
      entityId: fieldId,
      beforeJson: { fieldKey: existing.fieldKey, label: existing.label },
    });
    return { deleted: true, id: fieldId };
  }

  // ---- Partners Management (Phase 7.11) ----
  async listPartners(tenantId: string) {
    return this.prisma.partner.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createPartner(
    tenantId: string,
    actorId: string,
    input: {
      name: string;
      companyName?: string;
      contactPerson?: string;
      country?: string;
      phone?: string;
      email?: string;
      partnerCategory?: string;
      commissionAgreement?: string;
      serviceAgreement?: string;
      notes?: string;
    },
  ) {
    if (!input.name || !input.name.trim()) {
      throw new BadRequestException('Partner name is required.');
    }
    const comp = await this.prisma.company.findFirst({ where: { tenantId } });
    if (!comp) throw new NotFoundException('No company configured');

    const created = await this.prisma.partner.create({
      data: {
        tenantId,
        companyId: comp.id,
        name: input.name.trim(),
        companyName: input.companyName?.trim() || null,
        contactPerson: input.contactPerson?.trim() || null,
        country: input.country?.trim() || null,
        phone: input.phone?.trim() || null,
        email: input.email?.trim() || null,
        partnerCategory: input.partnerCategory || 'B2B_AGENCY',
        commissionAgreement: input.commissionAgreement?.trim() || null,
        serviceAgreement: input.serviceAgreement?.trim() || null,
        notes: input.notes?.trim() || null,
      },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'PARTNER_CREATED',
      entityType: 'Partner',
      entityId: created.id,
      afterJson: { name: created.name, partnerCategory: created.partnerCategory },
    });
    return created;
  }

  async togglePartner(
    tenantId: string,
    actorId: string,
    partnerId: string,
    isActive: boolean,
  ) {
    const existing = await this.prisma.partner.findFirst({
      where: { id: partnerId, tenantId },
    });
    if (!existing) throw new NotFoundException('Partner not found');
    const updated = await this.prisma.partner.update({
      where: { id: partnerId },
      data: { isActive },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'PARTNER_STATUS_UPDATED',
      entityType: 'Partner',
      entityId: partnerId,
      afterJson: { isActive },
    });
    return updated;
  }

  async updatePartner(
    tenantId: string,
    actorId: string,
    partnerId: string,
    input: {
      name?: string;
      companyName?: string;
      country?: string;
      phone?: string;
      partnerCategory?: string;
      commissionAgreement?: string;
    },
  ) {
    const existing = await this.prisma.partner.findFirst({
      where: { id: partnerId, tenantId },
    });
    if (!existing) throw new NotFoundException('Partner not found');
    const updated = await this.prisma.partner.update({
      where: { id: partnerId },
      data: {
        ...(input.name ? { name: input.name.trim() } : {}),
        ...(input.companyName !== undefined ? { companyName: input.companyName.trim() || null } : {}),
        ...(input.country !== undefined ? { country: input.country.trim() || null } : {}),
        ...(input.phone !== undefined ? { phone: input.phone.trim() || null } : {}),
        ...(input.partnerCategory ? { partnerCategory: input.partnerCategory } : {}),
        ...(input.commissionAgreement !== undefined
          ? { commissionAgreement: input.commissionAgreement.trim() || null }
          : {}),
      },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'PARTNER_UPDATED',
      entityType: 'Partner',
      entityId: partnerId,
      afterJson: input,
    });
    return updated;
  }

  async deletePartner(tenantId: string, actorId: string, partnerId: string) {
    const existing = await this.prisma.partner.findFirst({
      where: { id: partnerId, tenantId },
    });
    if (!existing) throw new NotFoundException('Partner not found');
    await this.prisma.partner.delete({ where: { id: partnerId } });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'PARTNER_DELETED',
      entityType: 'Partner',
      entityId: partnerId,
      beforeJson: { name: existing.name },
    });
    return { deleted: true, id: partnerId };
  }

  // ---- System Settings Engine (Phase 20) ----
  async listSystemSettings(tenantId: string) {
    const rows = await this.prisma.systemSetting.findMany({
      where: { tenantId },
    });
    const map: Record<string, unknown> = { ...DEFAULT_SYSTEM_SETTINGS };
    for (const r of rows) {
      map[r.settingKey] = r.valueJson;
    }
    return map;
  }

  async getPublicCompanySettings() {
    const tenant = await this.prisma.tenant.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (!tenant) {
      return {
        companyName: 'Fly Foreign',
        email: '',
        phone: '',
        website: '',
        address: '',
        logoUrl: null,
      };
    }
    const full = await this.getCompanySettings(tenant.id);
    return {
      companyName: full.companyName,
      email: full.email,
      phone: full.phone,
      website: full.website,
      address: full.address,
      logoUrl: full.logoUrl,
    };
  }

  async getCompanySettings(tenantId: string) {
    const [row, company] = await Promise.all([
      this.prisma.systemSetting.findUnique({
        where: {
          tenantId_settingKey: { tenantId, settingKey: 'COMPANY_SETTINGS' },
        },
      }),
      this.prisma.company.findFirst({
        where: { tenantId, deletedAt: null },
        orderBy: { createdAt: 'asc' },
        select: { id: true, brandName: true, legalName: true },
      }),
    ]);

    const saved = (row?.valueJson ?? {}) as Record<string, unknown>;
    return {
      companyName:
        typeof saved.companyName === 'string' && saved.companyName.trim()
          ? saved.companyName.trim()
          : company?.brandName || 'Fly Foreign',
      email: typeof saved.email === 'string' ? saved.email : '',
      phone: typeof saved.phone === 'string' ? saved.phone : '',
      website: typeof saved.website === 'string' ? saved.website : '',
      address: typeof saved.address === 'string' ? saved.address : '',
      logoUrl: typeof saved.logoUrl === 'string' ? saved.logoUrl : null,
      footerText: typeof saved.footerText === 'string' ? saved.footerText : '',
      termsEnabled: saved.termsEnabled !== false,
      termsText: typeof saved.termsText === 'string' ? saved.termsText : '',
      updatedAt: row?.updatedAt?.toISOString() ?? null,
    };
  }

  async updateCompanySettings(
    tenantId: string,
    actorId: string,
    body: {
      companyName?: string;
      email?: string;
      phone?: string;
      website?: string;
      address?: string;
      footerText?: string;
      termsEnabled?: boolean;
      termsText?: string;
      logoUrl?: string | null;
    },
  ) {
    const current = await this.getCompanySettings(tenantId);

    const companyName = (body.companyName ?? current.companyName).trim();
    if (!companyName) {
      throw new BadRequestException('Company Name is required.');
    }
    if (companyName.length > 150) {
      throw new BadRequestException('Company Name must be 150 characters or fewer.');
    }

    const email = (body.email ?? current.email).trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('Please enter a valid company email address.');
    }

    const phone = (body.phone ?? current.phone).trim();
    if (phone.length > 40) {
      throw new BadRequestException('Phone number must be 40 characters or fewer.');
    }

    const website = (body.website ?? current.website).trim();
    if (website.length > 200) {
      throw new BadRequestException('Website must be 200 characters or fewer.');
    }
    if (website) {
      const lowered = website.toLowerCase();
      if (
        lowered.startsWith('javascript:') ||
        lowered.startsWith('data:') ||
        lowered.startsWith('vbscript:')
      ) {
        throw new BadRequestException('Invalid website URL scheme. Use https:// or http://.');
      }
      if (/^[a-z][a-z0-9+.-]*:/i.test(website) && !/^https?:\/\//i.test(website)) {
        throw new BadRequestException('Website URL must start with http:// or https://.');
      }
    }

    const address = (body.address ?? current.address).trim();
    if (address.length > 400) {
      throw new BadRequestException('Company address must be 400 characters or fewer.');
    }

    const footerText = (body.footerText ?? current.footerText).trim();
    if (footerText.length > 500) {
      throw new BadRequestException('Footer information must be 500 characters or fewer.');
    }

    const termsText = (body.termsText ?? current.termsText).trim();
    if (termsText.length > 3000) {
      throw new BadRequestException('Terms & Conditions must be 3000 characters or fewer.');
    }

    const termsEnabled =
      typeof body.termsEnabled === 'boolean'
        ? body.termsEnabled
        : current.termsEnabled;

    let logoUrl = current.logoUrl;
    if (body.logoUrl === null || body.logoUrl === '') {
      logoUrl = null;
    } else if (typeof body.logoUrl === 'string' && body.logoUrl.startsWith('data:image/')) {
      if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(body.logoUrl)) {
        throw new BadRequestException('Invalid logo image format. Use PNG, JPEG, or WEBP.');
      }
      if (body.logoUrl.length > 700_000) {
        throw new BadRequestException('Logo image is too large. Maximum allowed size is 500 KB.');
      }
      logoUrl = body.logoUrl;
    }

    const nextValue = {
      companyName,
      email,
      phone,
      website,
      address,
      logoUrl,
      footerText,
      termsEnabled,
      termsText,
    };

    const saved = await this.prisma.systemSetting.upsert({
      where: {
        tenantId_settingKey: { tenantId, settingKey: 'COMPANY_SETTINGS' },
      },
      update: {
        valueJson: nextValue as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
      create: {
        tenantId,
        settingKey: 'COMPANY_SETTINGS',
        valueJson: nextValue as unknown as Prisma.InputJsonValue,
        updatedById: actorId,
      },
    });

    // Keep Company.brandName aligned with centralized company settings
    const primaryCompany = await this.prisma.company.findFirst({
      where: { tenantId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (primaryCompany) {
      await this.prisma.company.update({
        where: { id: primaryCompany.id },
        data: { brandName: companyName },
      });
    }

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'COMPANY_SETTINGS_UPDATED',
      entityType: 'SystemSetting',
      entityId: saved.id,
      afterJson: {
        companyName,
        email,
        phone,
        website,
        hasLogo: Boolean(logoUrl),
        termsEnabled,
      },
    });

    return {
      ...nextValue,
      updatedAt: saved.updatedAt.toISOString(),
    };
  }

  async uploadCompanyLogo(
    tenantId: string,
    actorId: string,
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
  ) {
    const maxBytes = 500 * 1024;
    if (file.size > maxBytes) {
      throw new BadRequestException('Logo file exceeds 500 KB limit.');
    }
    const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
    const mime = (file.mimetype || '').toLowerCase();
    if (!allowedMimes.has(mime)) {
      throw new BadRequestException('Only PNG, JPEG, or WEBP logo images are allowed.');
    }
    const b = file.buffer;
    const isJpeg = b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    const isPng =
      b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
    const isWebp =
      b.length >= 12 &&
      b.subarray(0, 4).toString('ascii') === 'RIFF' &&
      b.subarray(8, 12).toString('ascii') === 'WEBP';
    if (!isJpeg && !isPng && !isWebp) {
      throw new BadRequestException('Invalid image signature. Upload a valid PNG, JPEG, or WEBP file.');
    }

    const normalizedMime = isPng ? 'image/png' : isWebp ? 'image/webp' : 'image/jpeg';
    const dataUrl = `data:${normalizedMime};base64,${b.toString('base64')}`;
    return this.updateCompanySettings(tenantId, actorId, { logoUrl: dataUrl });
  }

  async removeCompanyLogo(tenantId: string, actorId: string) {
    return this.updateCompanySettings(tenantId, actorId, { logoUrl: null });
  }

  async upsertSystemSetting(
    tenantId: string,
    actorId: string,
    settingKey: string,
    valueJson: unknown,
  ) {
    const key = settingKey.trim().toUpperCase();
    if (!key) throw new BadRequestException('Setting key is required');
    const saved = await this.prisma.systemSetting.upsert({
      where: { tenantId_settingKey: { tenantId, settingKey: key } },
      update: {
        valueJson: valueJson as Prisma.InputJsonValue,
        updatedById: actorId,
      },
      create: {
        tenantId,
        settingKey: key,
        valueJson: valueJson as Prisma.InputJsonValue,
        updatedById: actorId,
      },
    });
    await this.auditService.log({
      tenantId,
      actorId,
      action: 'SYSTEM_SETTING_UPDATED',
      entityType: 'SystemSetting',
      entityId: saved.id,
      afterJson: { settingKey: key },
    });
    return saved;
  }

  // ---- Database Backup Export & Recovery Verification (Phase 2, 23, 24 #30) ----
  async exportDatabaseSnapshot(tenantId: string, actorId: string) {
    const [
      companies,
      branches,
      customers,
      applicants,
      serviceCases,
      invoices,
      payments,
      creditNotes,
      journals,
      employees,
      commissions,
      categories,
      partners,
      settings,
    ] = await Promise.all([
      this.prisma.company.findMany({ where: { tenantId } }),
      this.prisma.branch.findMany({ where: { tenantId } }),
      this.prisma.customer.findMany({ where: { tenantId } }),
      this.prisma.applicant.findMany({ where: { tenantId } }),
      this.prisma.serviceCase.findMany({ where: { tenantId } }),
      this.prisma.invoice.findMany({ where: { tenantId } }),
      this.prisma.payment.findMany({ where: { tenantId } }),
      this.prisma.creditNote.findMany({ where: { tenantId } }),
      this.prisma.journalEntry.findMany({
        where: { tenantId },
        include: { lines: true },
      }),
      this.prisma.employeeProfile.findMany({ where: { tenantId } }),
      this.prisma.commissionSnapshot.findMany({ where: { tenantId } }),
      this.prisma.businessCategory.findMany({
        where: { tenantId },
        include: { customFields: true, documentTemplates: true },
      }),
      this.prisma.partner.findMany({ where: { tenantId } }),
      this.prisma.systemSetting.findMany({ where: { tenantId } }),
    ]);

    const payload = {
      format: 'FLY_FOREIGN_ERP_SNAPSHOT_V1',
      tenantId,
      exportedAt: new Date().toISOString(),
      counts: {
        companies: companies.length,
        branches: branches.length,
        customers: customers.length,
        applicants: applicants.length,
        serviceCases: serviceCases.length,
        invoices: invoices.length,
        payments: payments.length,
        creditNotes: creditNotes.length,
        journals: journals.length,
        employees: employees.length,
        commissions: commissions.length,
        categories: categories.length,
        partners: partners.length,
        settings: settings.length,
      },
      data: {
        companies,
        branches,
        customers,
        applicants,
        serviceCases,
        invoices,
        payments,
        creditNotes,
        journals,
        employees,
        commissions,
        categories,
        partners,
        settings,
      },
    };

    const checksumSha256 = createHash('sha256')
      .update(JSON.stringify(payload.data))
      .digest('hex');

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DATABASE_BACKUP_EXPORTED',
      entityType: 'Tenant',
      entityId: tenantId,
      afterJson: { counts: payload.counts, checksumSha256 },
    });

    return { ...payload, checksumSha256 };
  }

  async verifyBackupSnapshot(
    tenantId: string,
    actorId: string,
    snapshot: {
      format?: string;
      checksumSha256?: string;
      counts?: Record<string, number>;
      data?: Record<string, unknown[]>;
    },
  ) {
    if (snapshot?.format !== 'FLY_FOREIGN_ERP_SNAPSHOT_V1' || !snapshot.data) {
      throw new BadRequestException('Invalid Fly Foreign backup snapshot format.');
    }
    const computedChecksum = createHash('sha256')
      .update(JSON.stringify(snapshot.data))
      .digest('hex');

    const checksumValid =
      !snapshot.checksumSha256 || snapshot.checksumSha256 === computedChecksum;
    if (!checksumValid) {
      throw new BadRequestException(
        'Backup integrity check failed: SHA-256 checksum mismatch.',
      );
    }

    const verifiedCounts: Record<string, number> = {};
    for (const [k, arr] of Object.entries(snapshot.data)) {
      verifiedCounts[k] = Array.isArray(arr) ? arr.length : 0;
    }

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'DATABASE_BACKUP_RECOVERY_VERIFIED',
      entityType: 'Tenant',
      entityId: tenantId,
      afterJson: { checksumValid: true, verifiedCounts },
    });

    return {
      restorable: true,
      checksumValid: true,
      computedChecksum,
      verifiedCounts,
      verifiedAt: new Date().toISOString(),
    };
  }

  // ---------------------------------------------------------------------------
  // Air Ticket Route-Based Automatic Pricing (AIR_TICKET service only)
  // ---------------------------------------------------------------------------
  private async getAirTicketCategory(tenantId: string) {
    const cat = await this.prisma.businessCategory.findFirst({
      where: { tenantId, code: 'AIR_TICKET' },
    });
    if (!cat) {
      throw new NotFoundException('Air Ticket service category is not configured.');
    }
    return cat;
  }

  private parsePositivePrice(raw: unknown, label: string): Prisma.Decimal {
    const str = String(raw ?? '').trim().replace(/,/g, '');
    const num = Number(str);
    if (!str || !Number.isFinite(num) || num <= 0) {
      throw new BadRequestException(`${label} must be a valid number greater than zero.`);
    }
    const dec = new Prisma.Decimal(num.toFixed(2));
    if (dec.lte(0)) {
      throw new BadRequestException(`${label} must be greater than zero.`);
    }
    return dec;
  }

  private formatAirTicketRoute(row: {
    id: string;
    serviceCategoryId: string;
    fromCountryCode: string;
    fromCountry: string;
    toCountryCode: string;
    toCountry: string;
    oneWayPrice: Prisma.Decimal;
    returnPrice: Prisma.Decimal;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: row.id,
      serviceCategoryId: row.serviceCategoryId,
      fromCountryCode: row.fromCountryCode,
      fromCountry: row.fromCountry,
      toCountryCode: row.toCountryCode,
      toCountry: row.toCountry,
      oneWayPrice: Number(row.oneWayPrice),
      returnPrice: Number(row.returnPrice),
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async listAirTicketRoutes(
    tenantId: string,
    filters?: { search?: string; status?: string },
  ) {
    const q = (filters?.search ?? '').trim();
    const st = (filters?.status ?? 'ALL').toUpperCase();
    const rows = await this.prisma.airTicketRoutePrice.findMany({
      where: {
        tenantId,
        ...(st === 'ACTIVE' ? { isActive: true } : st === 'INACTIVE' ? { isActive: false } : {}),
        ...(q
          ? {
              OR: [
                { fromCountry: { contains: q, mode: 'insensitive' } },
                { fromCountryCode: { contains: q, mode: 'insensitive' } },
                { toCountry: { contains: q, mode: 'insensitive' } },
                { toCountryCode: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ isActive: 'desc' }, { fromCountry: 'asc' }, { toCountry: 'asc' }],
    });
    return rows.map((r) => this.formatAirTicketRoute(r));
  }

  async lookupAirTicketPrice(
    tenantId: string,
    params: { fromCountry: string; toCountry: string; ticketType?: string },
  ) {
    const fromMeta = findCountryByNameOrCode(params.fromCountry);
    const toMeta = findCountryByNameOrCode(params.toCountry);
    if (!fromMeta || !toMeta) {
      throw new BadRequestException('Please select valid Departure and Arrival countries.');
    }
    const ticketType =
      String(params.ticketType ?? 'ONE_WAY').toUpperCase() === 'RETURN' ? 'RETURN' : 'ONE_WAY';

    const route = await this.prisma.airTicketRoutePrice.findFirst({
      where: {
        tenantId,
        fromCountryCode: fromMeta.code,
        toCountryCode: toMeta.code,
        isActive: true,
      },
    });

    if (!route) {
      return {
        configured: false,
        fromCountryCode: fromMeta.code,
        fromCountry: fromMeta.name,
        toCountryCode: toMeta.code,
        toCountry: toMeta.name,
        ticketType,
        price: null,
        oneWayPrice: null,
        returnPrice: null,
        message: `Price is not configured for ${fromMeta.name} → ${toMeta.name}. Please ask Admin to set it in System Settings → Service Types → Air Ticket.`,
      };
    }

    const price = ticketType === 'RETURN' ? Number(route.returnPrice) : Number(route.oneWayPrice);
    return {
      configured: true,
      routeId: route.id,
      fromCountryCode: route.fromCountryCode,
      fromCountry: route.fromCountry,
      toCountryCode: route.toCountryCode,
      toCountry: route.toCountry,
      ticketType,
      price,
      oneWayPrice: Number(route.oneWayPrice),
      returnPrice: Number(route.returnPrice),
    };
  }

  async createAirTicketRoute(
    tenantId: string,
    actorId: string,
    body: {
      fromCountry: string;
      toCountry: string;
      oneWayPrice: number | string;
      returnPrice: number | string;
    },
  ) {
    const fromMeta = findCountryByNameOrCode(body.fromCountry);
    const toMeta = findCountryByNameOrCode(body.toCountry);
    if (!fromMeta || !toMeta) {
      throw new BadRequestException('Please select valid Departure and Arrival countries.');
    }
    if (fromMeta.code === toMeta.code) {
      throw new BadRequestException('Departure and Arrival countries cannot be the same.');
    }

    const oneWayPrice = this.parsePositivePrice(body.oneWayPrice, 'One-Way / Single Ticket price');
    const returnPrice = this.parsePositivePrice(body.returnPrice, 'Return Ticket price');

    const existing = await this.prisma.airTicketRoutePrice.findUnique({
      where: {
        tenantId_fromCountryCode_toCountryCode: {
          tenantId,
          fromCountryCode: fromMeta.code,
          toCountryCode: toMeta.code,
        },
      },
    });
    if (existing) {
      throw new ConflictException(
        existing.isActive
          ? `An active route already exists for ${fromMeta.name} → ${toMeta.name}. Edit the existing route instead.`
          : `A deactivated route already exists for ${fromMeta.name} → ${toMeta.name}. Reactivate or edit it instead.`,
      );
    }

    const airTicketCat = await this.getAirTicketCategory(tenantId);
    const created = await this.prisma.airTicketRoutePrice.create({
      data: {
        tenantId,
        serviceCategoryId: airTicketCat.id,
        fromCountryCode: fromMeta.code,
        fromCountry: fromMeta.name,
        toCountryCode: toMeta.code,
        toCountry: toMeta.name,
        oneWayPrice,
        returnPrice,
        isActive: true,
        createdById: actorId,
        updatedById: actorId,
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'AIR_TICKET_ROUTE_CREATED',
      entityType: 'AirTicketRoutePrice',
      entityId: created.id,
      afterJson: this.formatAirTicketRoute(created),
    });

    return this.formatAirTicketRoute(created);
  }

  async updateAirTicketRoute(
    tenantId: string,
    actorId: string,
    id: string,
    body: {
      oneWayPrice?: number | string;
      returnPrice?: number | string;
      isActive?: boolean;
    },
  ) {
    const existing = await this.prisma.airTicketRoutePrice.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new NotFoundException('Air ticket route configuration not found.');
    }

    const nextOneWay =
      body.oneWayPrice !== undefined
        ? this.parsePositivePrice(body.oneWayPrice, 'One-Way / Single Ticket price')
        : existing.oneWayPrice;
    const nextReturn =
      body.returnPrice !== undefined
        ? this.parsePositivePrice(body.returnPrice, 'Return Ticket price')
        : existing.returnPrice;
    const nextActive = body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive;

    const updated = await this.prisma.airTicketRoutePrice.update({
      where: { id: existing.id },
      data: {
        oneWayPrice: nextOneWay,
        returnPrice: nextReturn,
        isActive: nextActive,
        updatedById: actorId,
      },
    });

    await this.auditService.log({
      tenantId,
      actorId,
      action: 'AIR_TICKET_ROUTE_UPDATED',
      entityType: 'AirTicketRoutePrice',
      entityId: updated.id,
      beforeJson: this.formatAirTicketRoute(existing),
      afterJson: this.formatAirTicketRoute(updated),
    });

    return this.formatAirTicketRoute(updated);
  }
}
