import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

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
    { sectionName: 'Passport & Identity', name: 'New Passport (Digital Image)', isRequired: true },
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
    { name: 'Applicant Passport', isRequired: true },
    { name: 'Sponsor Passport', isRequired: true },
    { name: 'Marriage / Birth Certificate', isRequired: true },
    { name: 'Relationship Proof', isRequired: true },
    { name: 'Financial & Accommodation Proof', isRequired: true },
  ],
  INTERNATIONAL_STUDY: [
    { sectionName: 'Bangladesh Documents', name: 'University Choice', isRequired: true },
    { sectionName: 'Bangladesh Documents', name: 'Full Passport Scan', isRequired: true },
    { sectionName: 'Bangladesh Documents', name: 'Certificate & Transcript', isRequired: true },
    { sectionName: 'Bangladesh Documents', name: 'Commitment Agreement', isRequired: true },
    { sectionName: 'Bangladesh Documents', name: 'Payment Invoice', isRequired: true },
    { sectionName: 'Bangladesh Documents', name: 'Medical Certificate', isRequired: true },
    { sectionName: 'Bangladesh Documents', name: 'Embassy Interview Documents', isRequired: false },
    { sectionName: 'Malaysia Documents', name: 'University Offer Letter', isRequired: true },
    { sectionName: 'Malaysia Documents', name: 'EMGS Payment Invoice', isRequired: true },
    { sectionName: 'Malaysia Documents', name: 'EMGS Status', isRequired: true },
    { sectionName: 'Malaysia Documents', name: 'EMGS Approval', isRequired: true },
    { sectionName: 'Malaysia Documents', name: 'Eval Approval', isRequired: true },
    { sectionName: 'Malaysia Documents', name: 'Evisa Application & Payment Receipt', isRequired: true },
    { sectionName: 'Malaysia Documents', name: 'Malaysia Evisa', isRequired: true },
    { sectionName: 'Malaysia Documents', name: 'University Balance Payment Receipt', isRequired: true },
    { sectionName: 'Malaysia Documents', name: 'Accommodation Confirmation', isRequired: true },
    { sectionName: 'Malaysia Documents', name: 'Air Ticket', isRequired: true },
    { sectionName: 'Malaysia Documents', name: 'MDAC Registration', isRequired: true },
    { sectionName: 'Malaysia Documents', name: 'Digital Arrival Card', isRequired: true },
    { sectionName: 'Malaysia Documents', name: 'Malaysia 1 Year Visa', isRequired: false },
    { sectionName: 'Malaysia Documents', name: 'Final Video Script', isRequired: false },
  ],
  AIR_TICKET: [
    { name: 'Passport Copy', isRequired: true },
    { name: 'Visa Copy', isRequired: false },
    { name: 'Booking Confirmation / PNR', isRequired: true },
    { name: 'Air Ticket (Issued PDF / Image)', isRequired: true },
  ],
  FOREIGN_MEDICAL: [
    { sectionName: 'Bangladesh Medical', name: 'Bangladesh Medical Certificate', isRequired: true },
    { sectionName: 'Bangladesh Medical', name: 'Diagnostic & Lab Reports', isRequired: true },
    { sectionName: 'Hospital & Travel', name: 'Foreign Hospital Appointment Letter', isRequired: true },
    { sectionName: 'Hospital & Travel', name: 'Patient & Attendant Passport Scan', isRequired: true },
  ],
  DIGITAL_PRODUCTS: [
    { name: 'E-Sim Card (QR / Activation Proof)', isRequired: true },
    { name: 'E-Arrival Card', isRequired: true },
  ],
  AIRPORT_PICKUPS: [
    { name: 'Flight Itinerary & Arrival Time', isRequired: true },
    { name: 'Airport Pickup Voucher', isRequired: true },
    { name: 'Driver & Vehicle Confirmation', isRequired: false },
  ],
};

@Injectable()
export class ConfigCenterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async ensureSeeded(tenantId: string) {
    for (const cat of INITIAL_CATEGORIES) {
      let existingCat = await this.prisma.businessCategory.findUnique({
        where: { tenantId_code: { tenantId, code: cat.code } },
      });
      if (!existingCat) {
        existingCat = await this.prisma.businessCategory.create({
          data: {
            tenantId,
            code: cat.code,
            name: cat.name,
            sortOrder: cat.sortOrder,
          },
        });
      }
      const templates = INITIAL_DOC_TEMPLATES[cat.code] ?? [];
      if (templates.length > 0) {
        const existingDocs = await this.prisma.documentTemplate.findMany({
          where: { tenantId, categoryId: existingCat.id },
          select: { name: true },
        });
        const existingNames = new Set(existingDocs.map((d) => d.name));
        for (let i = 0; i < templates.length; i += 1) {
          if (!existingNames.has(templates[i].name)) {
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
          }
        }
      }
    }
  }

  async listCategories(tenantId: string) {
    await this.ensureSeeded(tenantId);
    return this.prisma.businessCategory.findMany({
      where: { tenantId },
      include: {
        customFields: { orderBy: { sortOrder: 'asc' } },
        documentTemplates: { orderBy: { sortOrder: 'asc' } },
      },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async createCategory(
    tenantId: string,
    actorId: string,
    input: { code: string; name: string; description?: string; sortOrder?: number },
  ) {
    const cat = await this.prisma.businessCategory.create({
      data: {
        tenantId,
        code: input.code.toUpperCase().replace(/\s+/g, '_'),
        name: input.name,
        description: input.description,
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
    const category = await this.prisma.businessCategory.findFirst({
      where: { id: categoryId, tenantId },
    });
    if (!category) throw new NotFoundException('Category not found');

    const doc = await this.prisma.documentTemplate.create({
      data: {
        tenantId,
        categoryId,
        sectionName: input.sectionName,
        country: input.country,
        name: input.name,
        instructions: input.instructions,
        isRequired: input.isRequired ?? true,
        allowedFormats: input.allowedFormats ?? 'PDF,JPG,JPEG,PNG',
        maxSizeMb: input.maxSizeMb ?? 2,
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
}
