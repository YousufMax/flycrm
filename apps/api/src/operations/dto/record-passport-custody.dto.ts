import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class RecordPassportCustodyDto {
  @IsOptional()
  @IsUUID()
  applicantId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  applicantName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  passportNumber?: string;

  @IsBoolean()
  passportReceived!: boolean;

  @IsBoolean()
  docsReceivedInOffice!: boolean;

  @IsBoolean()
  officeHoldsPassport!: boolean;

  @IsBoolean()
  officeHoldsDocs!: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  heldCategories?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(150)
  submittedByName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  receivedByName?: string;

  @IsBoolean()
  deliveryRequired!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  deliveryMethod?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  deliveryAddress?: string;

  @IsOptional()
  @IsString()
  receivedPhotoDataUrl?: string;

  @IsOptional()
  @IsString()
  deliveryPhotoDataUrl?: string;

  @IsOptional()
  @IsBoolean()
  clearReceivedPhoto?: boolean;

  @IsOptional()
  @IsBoolean()
  clearDeliveryPhoto?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  receiverName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  receiverPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalRemarks?: string;

  @IsOptional()
  @IsBoolean()
  markDelivered?: boolean;

  @IsOptional()
  @IsBoolean()
  skipPhotoPolicy?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  photoPolicyExceptionReason?: string;
}
