import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'

import { NotificationsService } from '../notifications.service'

// Ночная очистка устаревших уведомлений (см. NotificationsService.purgeExpired).
@Injectable()
export class NotificationsRetentionWorker {
  private readonly logger = new Logger(NotificationsRetentionWorker.name)

  constructor(private readonly notificationsService: NotificationsService) {}

  // 4:00 — после остальных ночных чисток (3:00–3:45), чтобы не нагружать базу
  // одновременно.
  @Cron('0 4 * * *')
  async purgeExpiredNotifications() {
    try {
      const deleted = await this.notificationsService.purgeExpired()

      if (deleted > 0) {
        this.logger.log(`Удалено ${deleted} устаревших уведомлений`)
      }
    } catch (error) {
      this.logger.error('Не удалось очистить уведомления', error instanceof Error ? error.stack : String(error))
    }
  }
}
