import { Injectable, Logger } from '@nestjs/common'
import { AD_ARCHIVE_RETENTION_DAYS, ARCHIVE_CLEANUP_MINUTE } from '../constants/ads.constants'
import { Cron } from '@nestjs/schedule'
import { PrismaService } from '@/prisma/prisma.service'
import { purgeAdWithPhotos } from './purge-ad-with-photos'
import { AdStatus } from '@/generated/prisma/client'

// Физически удаляет объявления, лежащие в архиве (ARCHIVED) — вместе с их
// фотографиями в S3.
//
// Переписка по объявлению эту чистку больше не блокирует и не страдает от
// неё: Conversation.adId — nullable, onDelete SetNull (см. schema.prisma),
// так что удаление Ad просто обнуляет ссылку в диалоге, а не сносит его
// каскадом. Диалог живёт своей жизнью и удаляется отдельно, только когда
// оба его участника удалили аккаунты (см. UserService.deleteAccount).
//
// Два независимых источника архивации — и у каждого свой срок:
//
// 1. Владелец удалил аккаунт (User.deletedAt) — предупреждать/ждать больше
//    некого, почта уже обезличена, восстановить объявление он не сможет.
//    Искусственной задержки нет — такие объявления попадают в самую
//    ближайшую ночную чистку.
// 2. Живой пользователь заархивировал объявление сам (Ad.archivedAt) — он
//    может зайти и восстановить его из архива, поэтому даём ему 30 дней на
//    то, чтобы передумать (тот же срок, что у обычного объявления до
//    истечения, см. AdsService.getExpirationDateFrom).
@Injectable()
export class AdsArchivePurgeWorker {
  private readonly logger = new Logger(AdsArchivePurgeWorker.name)

  constructor(private readonly prisma: PrismaService) {}

  @Cron(`${ARCHIVE_CLEANUP_MINUTE} 3 * * *`) // каждый день в 3:00
  async purgeArchivedAds() {
    const selfArchiveCutoff = new Date()
    selfArchiveCutoff.setDate(selfArchiveCutoff.getDate() - AD_ARCHIVE_RETENTION_DAYS)

    const eligible = {
      status: AdStatus.ARCHIVED,
      OR: [
        // Случай 1: аккаунт-владелец удалён — без задержки.
        { user: { deletedAt: { not: null } } },
        // Случай 2: живой аккаунт, объявление заархивировано 30+ дней назад.
        { archivedAt: { lte: selfArchiveCutoff }, user: { deletedAt: null } }
      ]
    }
    const adsToPurge = await this.prisma.ad.findMany({
      where: eligible,
      select: { id: true, images: true, updatedAt: true }
    })

    if (!adsToPurge.length) {
      return
    }

    this.logger.log(`Найдено ${adsToPurge.length} архивных объявлений на удаление`)

    for (const ad of adsToPurge) {
      try {
        await purgeAdWithPhotos(this.prisma, ad, { ...eligible, updatedAt: ad.updatedAt })
      } catch (error) {
        this.logger.error(`Не удалось удалить архивное объявление ${ad.id}`, error)
      }
    }
  }
}
