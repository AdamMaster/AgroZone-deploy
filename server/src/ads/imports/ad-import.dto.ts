import { Type } from 'class-transformer'
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  IsUUID,
  Max,
  Matches,
  Min,
  ValidateNested,
  IsDefined
} from 'class-validator'
import { AdImportSource, Prisma } from '@/generated/prisma/client'

export const MAX_BATCH_ROWS = 100
export const MAX_SUBMISSION = 20

export class NewImportDto {
  @IsEnum(AdImportSource)
  source!: AdImportSource
}

export class RevisionDto {
  @IsInt()
  @Min(0)
  @Max(2147483646)
  revision!: number
}

export class ImportPhotosDto {
  @Matches(/^(0|[1-9]\d{0,9})$/)
  revision!: string

  // Индексы оставленных фото в текущей версии строки. Пустая строка снимает все.
  @Matches(/^(?:\d{1,2}(?:,\d{1,2}){0,14})?$/)
  keep!: string
}

class ImportRowDto {
  @IsUUID('4')
  id!: string

  @IsInt()
  @Min(1)
  @Max(2147483647)
  position!: number

  @IsDefined()
  @IsObject()
  payload!: Prisma.InputJsonObject
}

export class EditImportDto extends RevisionDto {
  @IsArray()
  @ArrayMaxSize(MAX_BATCH_ROWS)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ImportRowDto)
  rows!: ImportRowDto[]

  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(MAX_BATCH_ROWS)
  @IsUUID('4', { each: true })
  removeIds: string[] = []
}

class MatchInput {
  @IsString()
  @MaxLength(512)
  title!: string

  @IsOptional()
  @IsString()
  @MaxLength(256)
  categoryId?: string
}

export class PreviewMatchesDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_BATCH_ROWS)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => MatchInput)
  products!: MatchInput[]
}

class Confirmation {
  @IsUUID('4')
  rowId!: string

  @IsUUID()
  adId!: string
}

export class SelectRowsDto extends RevisionDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SUBMISSION)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => Confirmation)
  confirmed?: Confirmation[]

  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @ArrayMaxSize(MAX_SUBMISSION)
  @IsUUID('4', { each: true })
  rowIds!: string[]
}

export class ImportPageDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page: number = 1
}
