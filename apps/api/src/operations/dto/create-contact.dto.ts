import { IsBoolean, IsEmail, IsObject, IsOptional, IsString, MaxLength } from "class-validator";

export class CreateContactDto {
  @IsString()
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  source?: string;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  externalId?: string;

  /** UTMs/click IDs brutos da captura; normalizados na fundação do lead. */
  @IsOptional()
  @IsObject()
  attribution?: Record<string, unknown>;

  /** Consentimento explícito da captura; ausente nunca vira consentimento. */
  @IsOptional()
  @IsBoolean()
  consent?: boolean;
}
