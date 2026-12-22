import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseGuards,
  UseInterceptors
} from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import { FilesInterceptor } from '@nestjs/platform-express'
import { AuthGuard } from '@/auth/guards/auth.guard'
import { CurrentUser } from '@/auth/decorators/decorators/user.decorator'
import { AdDraftThrottlerGuard } from '../guards/ad-draft-throttler.guard'
import { AD_DRAFT_THROTTLE, AD_MAX_FILE_SIZE } from '../constants/ads.constants'
import { AdImportService } from './ad-import.service'
import {
  EditImportDto,
  ImportPageDto,
  NewImportDto,
  PreviewMatchesDto,
  RevisionDto,
  SelectRowsDto,
  ImportPhotosDto
} from './ad-import.dto'

@Controller('ad-imports')
@UseGuards(AuthGuard, AdDraftThrottlerGuard)
export class AdImportController {
  constructor(private readonly imports: AdImportService) {}

  @Post()
  @Throttle(AD_DRAFT_THROTTLE)
  create(@CurrentUser('id') userId: string, @Body() dto: NewImportDto) {
    return this.imports.create(userId, dto.source)
  }

  @Post('matches')
  @Throttle(AD_DRAFT_THROTTLE)
  matches(@CurrentUser('id') userId: string, @Body() dto: PreviewMatchesDto) {
    return this.imports.matches(userId, dto.products)
  }

  @Get()
  list(@CurrentUser('id') userId: string, @Query() query: ImportPageDto) {
    return this.imports.list(userId, query.page)
  }

  @Get(':id')
  get(@CurrentUser('id') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.imports.get({ userId, id })
  }

  @Get(':id/statuses')
  statuses(@CurrentUser('id') userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.imports.statuses({ userId, id })
  }

  @Patch(':id')
  @Throttle({ default: { limit: 70, ttl: 60000 } })
  edit(@CurrentUser('id') userId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EditImportDto) {
    return this.imports.edit({ userId, id }, dto)
  }

  @Delete(':id')
  remove(@CurrentUser('id') userId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RevisionDto) {
    return this.imports.remove({ userId, id }, dto.revision)
  }

  @Post(':id/rows/:rowId/photos')
  @Throttle({ default: { limit: 110, ttl: 60000 } })
  @UseInterceptors(FilesInterceptor('files', 4, { limits: { fileSize: AD_MAX_FILE_SIZE, fields: 2, fieldSize: 100 } }))
  photos(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('rowId', ParseUUIDPipe) rowId: string,
    @Body() dto: ImportPhotosDto,
    @UploadedFiles() files: Express.Multer.File[]
  ) {
    return this.imports.photos({ userId, id }, rowId, dto, files ?? [])
  }

  @Post(':id/validate')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  validate(@CurrentUser('id') userId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SelectRowsDto) {
    return this.imports.processRows({ userId, id }, dto, false)
  }

  @Post(':id/submit')
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  submit(@CurrentUser('id') userId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SelectRowsDto) {
    return this.imports.processRows({ userId, id }, dto, true)
  }
}
