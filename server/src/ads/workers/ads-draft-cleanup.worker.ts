import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'

import { purgeAdWithPhotos } from './purge-ad-with-photos'
import { FileService } from '@/file/file.service'
import { AdStatus } from '@/generated/prisma/client'
import { PrismaService } from '@/prisma/prisma.service'

import { AD_DRAFT_RETENTION_DAYS, DRAFT_CLEANUP_MINUTE } from '../constants/ads.constants'

const DAY_MS = 24 * 60 * 60 * 1000

// Черновики, которые не менялись AD_DRAFT_RETENTION_DAYS дней, удаляются вместе
// с фото в S3: иначе брошенные черновики копились бы вечно (у каждого до 15
// фото). «Не менялся» — это Ad.updatedAt: любое сохранение формы продлевает срок
// заново, а переход в черновик из другого статуса (например, из отклонённых)
// начинает отсчёт с этого момента.
//
@Injectable()
export class AdsDraftCleanupWorker {
  private readonly logger = new Logger(AdsDraftCleanupWorker.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly fileService: FileService
  ) {}

  // Через полчаса после чистки архива (3:00), чтобы не грузить S3 одновременно.
  @Cron(`${DRAFT_CLEANUP_MINUTE} 3 * * *`)
  async cleanupDrafts() {
    const now = Date.now()

    await this.purgeExpiredDrafts(now).catch(error => this.logger.error('Не удалось удалить старые черновики', error))
  }

  private async purgeExpiredDrafts(now: number) {
    const cutoff = new Date(now - AD_DRAFT_RETENTION_DAYS * DAY_MS)

    const expired = { status: AdStatus.DRAFT, updatedAt: { lte: cutoff } }
    const drafts = await this.prisma.ad.findMany({
      where: expired,
      select: { id: true, images: true }
    })

    if (drafts.length === 0) return

    this.logger.log(`Найдено ${drafts.length} старых черновиков на удаление`)

    for (const draft of drafts) {
      try {
        // Повторная проверка в самом DELETE защищает от сохранения и отправки на модерацию.
        await purgeAdWithPhotos(this.prisma, draft, expired)
      } catch (error) {
        this.logger.error(`Не удалось удалить старый черновик ${draft.id}`, error)
      }
    }
  }

  @Cron('*/1 * * * *', { waitForCompletion: true })
  async deleteQueuedPhotos() {
    const queue = this.prisma.draftPhotoDeletion
    const now = new Date()
    const jobs = await queue.findMany({
      where: { dueAt: { lte: now } },
      orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
      take: 100
    })
    for (const job of jobs) {
      try {
        // Резервируем задание до обращения к S3. После остановки процесса оно снова станет доступно.
        const delay = Math.min(60, 2 ** job.attempts) * 60_000
        const { count } = await queue.updateMany({
          where: { id: job.id, attempts: job.attempts },
          data: { attempts: { increment: 1 }, dueAt: new Date(Date.now() + delay) }
        })
        if (!count) continue
        const [reference] = await this.prisma.$queryRaw<{ used: boolean }[]>`
          SELECT EXISTS (
            SELECT 1 FROM ads WHERE ${job.url} = ANY(images)
              OR EXISTS (SELECT 1 FROM jsonb_each_text(
                CASE WHEN jsonb_typeof(feed_source_images) = 'object' THEN feed_source_images ELSE '{}'::jsonb END
              ) AS source WHERE source.value = ${job.url})
            UNION ALL
            SELECT 1 FROM ad_import_rows WHERE ${job.url} = ANY(images)
          ) AS used
        `
        if (!reference.used) await this.fileService.deleteFileByUrl(job.url)
        await queue.deleteMany({ where: { id: job.id, attempts: job.attempts + 1 } })
      } catch (error) {
        this.logger.error(`Ошибка удаления фото черновика, задание ${job.id}`, error)
      }
    }
  }
}
